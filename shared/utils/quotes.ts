// A quote as the board reads it, whatever feed it came from, and how its figures are written.
import type { FigureKind } from './instruments'

export interface Quote {
  symbol: string
  /** The last price, or the latest reading of a rate. */
  last: number
  /** The move since the previous close (or the previous reading, or for a coin the start of the
   *  day), in the figure's own units. For a coin with a peg, how far it is from the peg. */
  change: number
  /** The same move in percent. Left out for a rate: a percentage of a percentage misleads. */
  changePct?: number
  open?: number
  high?: number
  low?: number
  previousClose?: number
  /** Recent figures, oldest first, for the tile's sparkline. */
  spark?: readonly number[]
  /** When the figure was true, in milliseconds since the epoch. */
  asOf: number
}

/** Where the quotes came from, said on the page: nobody should read a sample as the market. */
export interface QuoteSource {
  id: string
  /** Named in the footer: `Finnhub, FRED`. */
  label: string
  /** Made-up figures, for building the page without a feed. */
  sample: boolean
  /** A line a feed's terms ask to be shown wherever its data is. */
  notice?: string
}

export interface QuotesResponse {
  quotes: Quote[]
  /** Symbols asked for that the feed has nothing on. */
  missing: string[]
  source: QuoteSource
  fetchedAt: number
}

export type Direction = 'up' | 'down' | 'flat'

// A real minus sign: a hyphen sits lower and shorter than the plus it is read against.
const MINUS = '−'

const GROUPED_2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const GROUPED_0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** `6104.218` → `6,104.22`; six figures and up drop the cents (`104,220`), which a tile has no
 *  room for and nobody reads. */
function price(value: number): string {
  return (Math.abs(value) >= 100_000 ? GROUPED_0 : GROUPED_2).format(Math.abs(value))
}

/** How many decimals a fine price is quoted to: a coin at 0.0472, a dollar coin at 0.9990. */
const FINE_PLACES = 4

/** The figure itself: `6,104.22`, `0.0472`, `4.39%`, `2.7%`. */
export function formatFigure(value: number, kind: FigureKind): string {
  const sign = value < 0 ? MINUS : ''
  if (kind === 'price') return sign + price(value)
  if (kind === 'fine') return sign + Math.abs(value).toFixed(FINE_PLACES)
  return `${sign}${Math.abs(value).toFixed(kind === 'yield' ? 2 : 1)}%`
}

export function direction(change: number): Direction {
  return change > 0 ? 'up' : change < 0 ? 'down' : 'flat'
}

export interface Move {
  direction: Direction
  /** ▲ or ▼, so the direction is never told by color alone. */
  arrow: string
  /** `+18.40`, `−0.0010`, `−2.0 bp`, `+0.1 pt` */
  change: string
  /** `+0.30%`, or empty where the quote has no percentage. */
  pct: string
}

/** A quote's move, written for its kind: a price in its own units and percent, a yield in basis
 *  points, a rate in points. */
export function formatMove(quote: Pick<Quote, 'change' | 'changePct'>, kind: FigureKind): Move {
  // A move too small to show is no move: the arrow never disagrees with the figure beside it
  // (▲ +0.0 pt). A tenth of a basis point for a yield, a tenth of a point for a rate, the last
  // decimal of a fine price.
  const moved = kind === 'price' ? quote.change : Number(quote.change.toFixed(kind === 'yield' ? 3 : kind === 'fine' ? FINE_PLACES : 1))
  const dir = direction(moved)
  const sign = dir === 'down' ? MINUS : dir === 'up' ? '+' : ''
  const size = Math.abs(moved)
  const change = kind === 'price'
    ? sign + price(size)
    : kind === 'fine'
      ? sign + size.toFixed(FINE_PLACES)
      : kind === 'yield' ? `${sign}${(size * 100).toFixed(1)} bp` : `${sign}${size.toFixed(1)} pt`
  const pct = quote.changePct === undefined
    ? ''
    : `${quote.changePct < 0 ? MINUS : quote.changePct > 0 ? '+' : ''}${Math.abs(quote.changePct).toFixed(2)}%`
  return { direction: dir, arrow: dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■', change, pct }
}

/**
 * A series as the `points` of an SVG polyline in a `width` by `height` box, the lowest figure
 * `pad` above the bottom edge and the highest `pad` below the top. Empty for fewer than two
 * figures; a series that never moves is a line through the middle.
 */
export function sparkPoints(series: readonly number[], width = 100, height = 28, pad = 2): string {
  if (series.length < 2) return ''
  const min = Math.min(...series)
  const span = Math.max(...series) - min
  const step = (width - pad * 2) / (series.length - 1)
  return series
    .map((v, i) => {
      const y = span === 0 ? height / 2 : height - pad - ((v - min) / span) * (height - pad * 2)
      return `${(pad + i * step).toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

/** Where a figure falls in the same box, top to bottom, for a line drawn across the sparkline at
 *  it (zero, under a spread). Null when the series never reaches it, or has nothing to scale by. */
export function sparkLevel(series: readonly number[], value: number, height = 28, pad = 2): number | null {
  if (series.length < 2) return null
  const min = Math.min(...series)
  const max = Math.max(...series)
  if (max === min || value < min || value > max) return null
  return Number((height - pad - ((value - min) / (max - min)) * (height - pad * 2)).toFixed(1))
}

/** When a quote is from, for the status line: `14:32` for one from today, `Dec 16 16:00` for an
 *  older one (the market is shut, or the feed has stopped). In the reader's time zone unless one
 *  is named. */
export function formatAsOf(asOf: number, now: number, timeZone?: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(asOf)
  if (day.format(asOf) === day.format(now)) return time
  return `${new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(asOf)} ${time}`
}

/** The calendar date a dated reading (a FRED observation) is for: `2026-12-16`. Such a reading's
 *  `asOf` is that date's midnight in UTC, so it is read back in UTC and not the reader's zone. */
export function formatReadingDate(asOf: number): string {
  return new Date(asOf).toISOString().slice(0, 10)
}
