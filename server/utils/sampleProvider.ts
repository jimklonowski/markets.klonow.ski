// Made-up quotes, for building and showing the board with no feed key set. Every figure
// is a function of the symbol and the clock alone: no state, the same answer on every Worker, and
// a price that drifts as the page polls. The desk that uses it (quoteProvider.ts) flags its source
// as `sample`, which is what puts "sample data" on the page.
import { instrumentFor } from '#shared/utils/instruments'
import type { Quote } from '#shared/utils/quotes'
import type { QuoteFeed } from './quoteProvider'

/** Roughly where each of the board's own figures sat when this was written; a reader's ticker
 *  gets a level from its name. */
const LEVELS: Record<string, number> = {
  SPY: 608, QQQ: 532, DIA: 449, IWM: 236, VIXY: 44.6,
  GLD: 244, SLV: 28.2, PPLT: 86.4, CPER: 26.1,
  USOIL: 70.4, UKOIL: 74.1, NATGAS: 3.2, GASOLINE: 3.05, USDIDX: 121.5,
  US2Y: 4.24, US10Y: 4.39, US30Y: 4.58, T10Y2Y: 0.15, REAL10Y: 2.05, BE10Y: 2.3, FEDFUNDS: 4.5,
  CPI: 2.7, UNRATE: 4.2, GDP: 2.8,
  // The coins; one with a peg starts at its peg.
  ...{ 'BTC-USD': 48_500, 'ETH-USD': 1_540, 'SOL-USD': 59, 'XRP-USD': 0.76, 'DOGE-USD': 0.047 }
}

const MINUTE = 60_000
const SPARK_POINTS = 32
const SPARK_STEP = 10 * MINUTE

/** FNV-1a: a symbol as a number that looks nothing like its neighbour's. */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** A smooth wander between -1 and 1: four sine waves, their speeds and phases the seed's. `t` is
 *  in minutes; the slowest wave takes about a day to come round. */
function wander(seed: number, t: number): number {
  let sum = 0
  let weight = 0
  for (let k = 1; k <= 4; k++) {
    const phase = ((seed >>> (k * 6)) & 63) / 10
    const speed = (0.004 + ((seed >>> k) & 7) / 4000) * k * k
    sum += Math.sin(t * speed + phase) / k
    weight += 1 / k
  }
  return sum / weight
}

const round = (value: number, places: number) => Number(value.toFixed(places))

export function sampleQuote(symbol: string, now: number): Quote {
  const seed = hash(symbol)
  const { kind, peg, kraken } = instrumentFor(symbol)
  const priced = kind === 'price' || kind === 'fine'
  const level = peg ?? LEVELS[symbol] ?? 20 + (seed % 48_000) / 100
  // A price swings a percent or so of itself; a coin with a peg a few hundredths of a cent round
  // it; a rate a few hundredths of a point.
  const places = kind === 'percent' ? 1 : kind === 'fine' ? 4 : 2
  const swing = peg === undefined ? 0.012 : 0.0006
  const at = (time: number) => round(
    priced ? level * (1 + swing * wander(seed, time / MINUTE)) : level + 0.04 * wander(seed, time / MINUTE),
    places
  )

  const spark = Array.from({ length: SPARK_POINTS }, (_, i) => at(now - (SPARK_POINTS - 1 - i) * SPARK_STEP))
  const last = spark[SPARK_POINTS - 1]!
  const previousClose = round(level, places)
  const change = round(last - previousClose, places)

  return {
    symbol,
    last,
    change,
    ...(priced
      ? {
          changePct: round((change / previousClose) * 100, 2),
          open: spark[0]!,
          high: Math.max(...spark),
          low: Math.min(...spark)
        }
      : {}),
    // A coin has no close, and one with a peg no line (krakenFeed.ts): the sample is shaped
    // like the feed it stands in for.
    ...(kraken ? {} : { previousClose }),
    ...(peg === undefined ? { spark } : {}),
    asOf: now
  }
}

export const sampleFeed: QuoteFeed = {
  id: 'sample',
  // The figures move with the clock, so there is nothing to gain from holding one for long.
  ttlMs: 5_000,
  async quotes(symbols, now) {
    return symbols.map(symbol => sampleQuote(symbol, now))
  }
}
