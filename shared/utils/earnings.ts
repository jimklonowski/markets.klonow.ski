// Who reports in the week ahead: a few companies for each trading day, the reader's own first.
import type { EarningsHour } from './company'

export interface EarningsReport {
  symbol: string
  hour?: EarningsHour
  /** What analysts expect per share. */
  epsEstimate?: number
  /** What analysts expect in sales: how the day's reports are ranked, since the calendar does
   *  not say how big a company is. */
  revenueEstimate?: number
}

export interface EarningsDay {
  /** `2026-12-28` */
  date: string
  reports: EarningsReport[]
  /** How many more report that day than are listed. */
  more: number
}

export interface EarningsResponse {
  /** The trading days ahead, today first. A day the feed did not answer for is left out. */
  days: EarningsDay[]
  /** False when there is no feed to ask (no key set): there are no made-up reports. */
  available: boolean
  fetchedAt: number
}

/** How many trading days ahead are listed. */
export const EARNINGS_DAYS = 5
/** How many of a day's reports are listed, beyond the reader's own. */
export const EARNINGS_PER_DAY = 4

/** A day's list: every one of the reader's tickers that reports, then the largest others by
 *  expected sales, up to `limit` in all (the reader's own are never cut). A company nobody has
 *  an estimate for is only counted. */
export function pickReports(date: string, reports: readonly EarningsReport[], watched: ReadonlySet<string>, limit = EARNINGS_PER_DAY): EarningsDay {
  const bySales = [...reports].sort((a, b) => (b.revenueEstimate ?? 0) - (a.revenueEstimate ?? 0) || a.symbol.localeCompare(b.symbol))
  const own = bySales.filter(report => watched.has(report.symbol))
  const others = bySales.filter(report => !watched.has(report.symbol) && report.revenueEstimate !== undefined)
  const listed = [...own, ...others.slice(0, Math.max(0, limit - own.length))]
  return { date, reports: listed, more: reports.length - listed.length }
}
