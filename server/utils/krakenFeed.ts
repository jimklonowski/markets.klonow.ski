// Coin prices from Kraken (kraken.com), whose public market data asks for no key. One request to
// /Ticker answers for every pair asked about:
//
//   { "error": [], "result": { "XXBTZUSD": { "c": ["48539.00000", "0.00232101"], "o": "49244.10000",
//     "h": ["49425.50000", "50275.50000"], "l": ["47647.30000", "47647.30000"], … } } }
//
// `c` is the last trade (its price, then its size), `o` the price the day opened at, which on
// Kraken is midnight UTC, `h` and `l` the high and the low (today's, then the last 24 hours').
// Every figure is a string. A pair Kraken does not know fails the whole request, so only the
// board's own coins (the instruments with a `kraken` pair) are ever asked for.
//
// Coins never stop trading, so there is no close to measure from: the move is since the day's
// open. For a coin with a peg it is the distance from the peg instead.
//
// The sparkline is a month of daily closes from /OHLC, one request a coin, kept for hours: it is
// the days before today, and today's end of it is the price just read. A coin with a peg has
// none: drawn to fill its own box, a line that never leaves 0.999 to 1.001 looks like a storm.
import { instrumentFor } from '#shared/utils/instruments'
import type { Quote } from '#shared/utils/quotes'
import type { QuoteFeed } from './quoteProvider'

const TICKER = 'https://api.kraken.com/0/public/Ticker'
const OHLC = 'https://api.kraken.com/0/public/OHLC'
/** One request a minute for the whole board's coins, however many readers poll. */
const TTL_MS = 60_000
const TIMEOUT_MS = 5_000
const DAY_MS = 24 * 60 * 60_000
const SPARK_DAYS = 30
/** The days before today do not change; this only decides how late a new day joins the line. */
const SPARK_TTL_MS = 6 * 60 * 60_000
/** After a failure, long enough not to ask again with every poll. */
const SPARK_RETRY_MS = 5 * 60_000

/** Differences of decimals, without the binary dust; eight places is as fine as Kraken quotes. */
const tidy = (value: number, places = 8) => Number(value.toFixed(places))

/** One of Kraken's figures, which come as strings; nothing for what is not a price. */
function figure(value: unknown): number | undefined {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(number) && number > 0 ? number : undefined
}

/** The first of a pair of figures: the last trade's price, today's high. */
const first = (value: unknown) => figure(Array.isArray(value) ? value[0] : undefined)

export interface KrakenTicker {
  c?: unknown
  o?: unknown
  h?: unknown
  l?: unknown
}

/** Kraken's ticker as a quote, or null when it holds no last trade. The move is from the day's
 *  open, or with `peg` from the price the coin promises to hold. */
export function fromKraken(symbol: string, ticker: KrakenTicker | null | undefined, now: number, peg?: number): Quote | null {
  const last = first(ticker?.c)
  if (!ticker || last === undefined) return null
  const open = figure(ticker.o)
  const high = first(ticker.h)
  const low = first(ticker.l)
  const from = peg ?? open
  const change = from === undefined ? 0 : tidy(last - from)
  return {
    symbol,
    last,
    change,
    ...(from === undefined ? {} : { changePct: tidy((change / from) * 100, 2) }),
    ...(open === undefined ? {} : { open }),
    ...(high === undefined ? {} : { high }),
    ...(low === undefined ? {} : { low }),
    // Kraken does not say when the last trade was; a coin trades every few seconds.
    asOf: now
  }
}

/** The closes of the days before today, oldest first, from Kraken's daily candles
 *  (`[time, open, high, low, close, …]`, the last of them the day still running). Null when
 *  there are none to draw. */
export function closesFromKraken(candles: unknown): number[] | null {
  if (!Array.isArray(candles)) return null
  const closes = candles.slice(0, -1).flatMap(candle => figure(Array.isArray(candle) ? candle[4] : undefined) ?? [])
  return closes.length ? closes.slice(-(SPARK_DAYS - 1)) : null
}

/** A coin's closes, or null for a request that failed, and the time until which that stands. */
export type KrakenSparks = Map<string, { closes: readonly number[] | null, until: number }>

/** The instance's own: a feed is made per request. */
const keptSparks: KrakenSparks = new Map()

export function krakenFeed(fetcher: typeof fetch = fetch, sparks: KrakenSparks = keptSparks): QuoteFeed {
  /** The `result` of one of Kraken's answers, or null: it says its errors in a 200. */
  async function ask(address: string): Promise<Record<string, unknown> | null> {
    try {
      const response = await fetcher(address, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!response.ok) return null
      const body = await response.json() as { error?: unknown, result?: unknown } | null
      if (!body || (Array.isArray(body.error) && body.error.length) || !body.result || typeof body.result !== 'object') return null
      return body.result as Record<string, unknown>
    }
    catch {
      return null
    }
  }

  async function closes(pair: string, now: number): Promise<readonly number[] | null> {
    const kept = sparks.get(pair)
    if (kept && now < kept.until) return kept.closes
    const since = Math.floor((now - (SPARK_DAYS + 1) * DAY_MS) / 1000)
    const found = closesFromKraken((await ask(`${OHLC}?pair=${pair}&interval=1440&since=${since}`))?.[pair])
    // A failure keeps the line it had and is asked about again soon.
    sparks.set(pair, { closes: found ?? kept?.closes ?? null, until: now + (found ? SPARK_TTL_MS : SPARK_RETRY_MS) })
    return found ?? kept?.closes ?? null
  }

  return {
    id: 'kraken',
    ttlMs: TTL_MS,
    async quotes(symbols, now) {
      const coins = symbols.map(instrumentFor).flatMap(coin => (coin.kraken ? { ...coin, pair: coin.kraken } : []))
      if (!coins.length) return []
      const [tickers, lines] = await Promise.all([
        ask(`${TICKER}?pair=${coins.map(coin => coin.pair).join(',')}`),
        Promise.all(coins.map(coin => (coin.peg === undefined ? closes(coin.pair, now) : null)))
      ])
      return coins.flatMap((coin, i) => {
        const quote = fromKraken(coin.symbol, tickers?.[coin.pair] as KrakenTicker | undefined, now, coin.peg)
        if (!quote) return []
        const line = lines[i]
        return line?.length ? { ...quote, spark: [...line, quote.last] } : quote
      })
    }
  }
}
