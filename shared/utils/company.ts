// What the chart page says about a company or a fund beside its quote: who it is, how big, how
// its price has done, and when it next reports. Slow facts, from the stock feed's fundamentals;
// any of them may be missing (a fund has no earnings, a young listing no 52 weeks).
import { normalizeSymbol } from './instruments'

/** When in the day a company reports, against the regular session. */
export type EarningsHour = 'before' | 'after' | 'during'

export interface NextEarnings {
  /** The calendar date the report is due: `2027-02-24`. */
  date: string
  hour?: EarningsHour
  /** What analysts expect per share, in the listing's currency. */
  epsEstimate?: number
}

/** The spans a price return is given over, shortest first. */
export const RETURN_SPANS = ['5D', '13W', '26W', 'YTD', '52W'] as const
export type ReturnSpan = typeof RETURN_SPANS[number]

export interface PriceReturn {
  span: ReturnSpan
  /** In percent: `12.5` is +12.5%. */
  pct: number
}

export interface CompanyFacts {
  symbol: string
  /** `NVIDIA Corp`: the feed's text, shown as text. */
  name?: string
  /** `Semiconductors` */
  industry?: string
  /** In the listing's currency, not millions of it. */
  marketCap?: number
  /** Price to trailing twelve months' earnings; left out for a company with no profit. */
  pe?: number
  beta?: number
  /** The indicated dividend for a year, in percent of the price. */
  dividendYield?: number
  low52?: number
  high52?: number
  /** In the order of RETURN_SPANS; only the spans the feed gave. */
  returns: PriceReturn[]
  earnings?: NextEarnings
}

export interface CompanyResponse {
  /** Null for something that is not a company or a fund (a Treasury yield). */
  facts: CompanyFacts | null
  /** False when there is no feed to ask (no key set): there are no made-up fundamentals. */
  available: boolean
  fetchedAt: number
}

export interface NamesResponse {
  /** `{ "NVDA": "Nvidia Corp" }`; a ticker with no known name has an empty one. */
  names: Record<string, string>
  /** False when some of the tickers asked about are not in `names`: ask again for those. */
  complete: boolean
  /** False when there is no feed to ask (no key set). */
  available: boolean
}

const MAX_NAME = 80

/** Names as they may be kept and shown, whatever they were read from (the feed's answer, the
 *  browser's storage): a ticker to one short line of text each, and nothing else. */
export function normalizeNames(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const names: Record<string, string> = {}
  for (const [symbol, name] of Object.entries(value)) {
    if (normalizeSymbol(symbol) !== symbol || typeof name !== 'string') continue
    names[symbol] = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
  }
  return names
}

/** Whether there is anything to list: a symbol the feed knows nothing about has only its name. */
export function hasFigures(facts: CompanyFacts): boolean {
  return facts.returns.length > 0 || facts.earnings !== undefined
    || [facts.marketCap, facts.pe, facts.beta, facts.dividendYield, facts.low52, facts.high52].some(v => v !== undefined)
}

/** `3_480_000_000_000` → `3.48T`; `48_210_000_000` → `48.2B`; `912_400_000` → `912M`. Three
 *  figures are as many as anyone reads of a size. */
export function formatMarketCap(value: number): string {
  for (const [unit, size] of [['T', 1e12], ['B', 1e9], ['M', 1e6]] as const) {
    if (value >= size) {
      const scaled = value / size
      return `${scaled.toFixed(scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2)}${unit}`
    }
  }
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)
}

/** Where a price sits between the year's low and high, from 0 to 1. Undefined when the range is
 *  not one (no figures, or a high at or under the low). A price outside it reads as its end. */
export function rangePosition(last: number | undefined, low: number | undefined, high: number | undefined): number | undefined {
  if (last === undefined || low === undefined || high === undefined || !(high > low)) return undefined
  return Math.min(1, Math.max(0, (last - low) / (high - low)))
}

const EARNINGS_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })

/** `2027-02-24` → `Feb 24`: the next report is never a year away, and the row is narrow. A
 *  calendar date, so it is read back in UTC and is the same day for every reader. Empty for
 *  anything that is not a date. */
export function formatEarningsDate(date: string): string {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : Number.NaN
  return Number.isNaN(at) ? '' : EARNINGS_DAY.format(at)
}

/** How the hour of a report is said. */
export const EARNINGS_HOURS: Record<EarningsHour, string> = {
  before: 'before open',
  after: 'after close',
  during: 'during session'
}

/** How a span is named in a row. */
export const RETURN_LABELS: Record<ReturnSpan, string> = {
  '5D': '5 days',
  '13W': '13 weeks',
  '26W': '26 weeks',
  'YTD': 'Year to date',
  '52W': '52 weeks'
}
