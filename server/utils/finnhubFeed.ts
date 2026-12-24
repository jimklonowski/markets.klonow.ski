// Stock and fund quotes from Finnhub (finnhub.io): one request per symbol to /quote, which
// answers with single letters.
//
//   { "c": 261.74, "d": 2.29, "dp": 0.88, "h": 263.31, "l": 260.68, "o": 261.07, "pc": 259.45, "t": 1582641000 }
//
// current, change, change in percent, the day's high, low and open, the previous close, and the
// time of the last trade in seconds. A symbol it does not know comes back as zeros, not an error.
//
// The free plan allows 60 requests a minute (and no more than 30 in one second). A quote is held
// for TTL_MS, so a symbol costs one request per that interval however many readers poll for it;
// and for QUIET_TTL_MS overnight, at a weekend and on a holiday, when nothing trades and the
// same figure would come back (the hours before and after the bell do trade, and are not quiet).
// That alone is not enough: nine funds and a full watchlist are 39 symbols, 78 requests a minute.
// So the feed counts what it has spent and asks for no more than it may; the symbols left over
// keep their last figure and come first next time (quoteCache.ts). The count is this Worker
// instance's own, like the cache: two busy instances could still overrun, and Finnhub's 429 is
// then handled the same way.
import { nyseTrading } from '#shared/utils/marketClock'
import type { Quote } from '#shared/utils/quotes'
import type { QuoteFeed } from './quoteProvider'

const ENDPOINT = 'https://finnhub.io/api/v1/quote'
const TTL_MS = 30_000
const QUIET_TTL_MS = 5 * 60_000
const TIMEOUT_MS = 5_000
/** Under the 60 allowed, with room for a second instance's first board. */
const PER_MINUTE = 45
/** Under the 30 allowed in one second. */
const PER_CALL = 25

/** How many requests may still be made: at most `perMinute` in any minute, `perCall` at once. */
export class CallBudget {
  private spent: number[] = []

  constructor(private perMinute = PER_MINUTE, private perCall = PER_CALL) {}

  /** Takes up to `wanted` requests out of what the last minute has left; returns how many. */
  take(wanted: number, now: number): number {
    this.spent = this.spent.filter(at => now - at < 60_000)
    const granted = Math.max(0, Math.min(wanted, this.perCall, this.perMinute - this.spent.length))
    for (let i = 0; i < granted; i++) this.spent.push(now)
    return granted
  }
}

/** The instance's one budget: a feed is made per request, the limit is the key's. The news
 *  (finnhubNews.ts) spends from it too. */
export const finnhubBudget = new CallBudget()

interface FinnhubQuote {
  c?: number | null
  d?: number | null
  dp?: number | null
  h?: number | null
  l?: number | null
  o?: number | null
  pc?: number | null
  t?: number | null
}

/** A figure Finnhub gave; its zero means "none". */
const some = (value: number | null | undefined) => (typeof value === 'number' && value > 0 ? value : undefined)

/** Finnhub's answer as a quote, or null for a symbol it has nothing on. */
export function fromFinnhub(symbol: string, body: FinnhubQuote | null | undefined): Quote | null {
  const last = some(body?.c)
  const time = some(body?.t)
  if (!body || last === undefined || time === undefined) return null
  const previousClose = some(body.pc)
  const change = typeof body.d === 'number' ? body.d : previousClose === undefined ? 0 : last - previousClose
  return {
    symbol,
    last,
    change,
    ...(typeof body.dp === 'number' ? { changePct: body.dp } : {}),
    ...(some(body.o) === undefined ? {} : { open: some(body.o) }),
    ...(some(body.h) === undefined ? {} : { high: some(body.h) }),
    ...(some(body.l) === undefined ? {} : { low: some(body.l) }),
    ...(previousClose === undefined ? {} : { previousClose }),
    asOf: time * 1000
  }
}

export function finnhubFeed(apiKey: string, fetcher: typeof fetch = fetch, budget: CallBudget = finnhubBudget): QuoteFeed {
  async function one(symbol: string): Promise<Quote | null> {
    try {
      // The key goes in a header, not the address: addresses end up in logs.
      const response = await fetcher(`${ENDPOINT}?symbol=${encodeURIComponent(symbol)}`, {
        headers: { 'X-Finnhub-Token': apiKey },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      // 429 is the rate limit; anything else not OK is theirs to fix. Either way, no quote now.
      if (!response.ok) return null
      return fromFinnhub(symbol, await response.json() as FinnhubQuote)
    }
    catch {
      return null
    }
  }

  return {
    id: 'finnhub',
    ttlMs: TTL_MS,
    ttlAt: now => (nyseTrading(now) ? TTL_MS : QUIET_TTL_MS),
    async quotes(symbols, now) {
      // From the front: the caller puts the symbols it has waited longest for first.
      const affordable = symbols.slice(0, budget.take(symbols.length, now))
      return (await Promise.all(affordable.map(one))).filter(q => q !== null)
    }
  }
}
