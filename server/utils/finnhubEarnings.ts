// A day's earnings reports from Finnhub, everyone's: /calendar/earnings?from=…&to=…
//
//   { "earningsCalendar": [ { "date": "2027-01-28", "hour": "amc", "symbol": "AAPL",
//     "epsEstimate": 2.96, "revenueEstimate": 138400000000, … }, … ] }
//
// Asked for one day at a time: an answer holds only so many rows, and in the busy weeks of a
// quarter a whole week does not fit. A day is the same for every reader, so it is held for hours
// and costs one request of the allowance the quotes spend.
import { normalizeSymbol } from '#shared/utils/instruments'
import type { EarningsReport } from '#shared/utils/earnings'
import { finnhubBudget } from './finnhubFeed'
import type { CallBudget } from './finnhubFeed'
import { earningsHour } from './finnhubCompany'

const ENDPOINT = 'https://finnhub.io/api/v1/calendar/earnings'
const TIMEOUT_MS = 6_000
const HOUR_MS = 60 * 60_000

/** The calendar's rows for one day, each symbol once; anything that is not one is dropped. */
export function reportsFromFinnhub(body: unknown, date: string): EarningsReport[] {
  const list = body && typeof body === 'object' ? (body as { earningsCalendar?: unknown }).earningsCalendar : undefined
  if (!Array.isArray(list)) return []
  const reports = new Map<string, EarningsReport>()
  for (const row of list as (Record<string, unknown> | null)[]) {
    if (!row || typeof row !== 'object' || row.date !== date) continue
    const symbol = normalizeSymbol(row.symbol)
    if (!symbol || reports.has(symbol)) continue
    const { epsEstimate, revenueEstimate } = row
    const hour = earningsHour(row.hour)
    reports.set(symbol, {
      symbol,
      ...(hour ? { hour } : {}),
      ...(typeof epsEstimate === 'number' && Number.isFinite(epsEstimate) ? { epsEstimate } : {}),
      ...(typeof revenueEstimate === 'number' && Number.isFinite(revenueEstimate) && revenueEstimate > 0 ? { revenueEstimate } : {})
    })
  }
  return [...reports.values()]
}

/** Everyone who reports on a day, or null when the feed could not be asked or did not answer. */
export async function finnhubReports(apiKey: string, date: string, now: number, fetcher: typeof fetch = fetch, budget: CallBudget = finnhubBudget): Promise<EarningsReport[] | null> {
  if (!budget.take(1, now)) return null
  try {
    // The key goes in a header, not the address: addresses end up in logs.
    const response = await fetcher(`${ENDPOINT}?from=${date}&to=${date}`, {
      headers: { 'X-Finnhub-Token': apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    if (!response.ok) return null
    const body = await response.json() as { earningsCalendar?: unknown } | null
    // An error comes without a list: that is no answer, not "nobody reports".
    return Array.isArray(body?.earningsCalendar) ? reportsFromFinnhub(body, date) : null
  }
  catch {
    return null
  }
}

const TTL_MS = 6 * HOUR_MS
/** How long a day's list the feed can no longer refresh is still better than none. */
const STALE_MS = 48 * HOUR_MS
const MAX_DAYS = 20

const days = new Map<string, { reports: EarningsReport[], storedAt: number }>()

/** A day's reports: from memory while they are fresh, else from `load`; and when `load` has no
 *  answer (null), the last one it gave, if that is not too old. Per Worker instance. */
export async function cachedReports(date: string, now: number, load: () => Promise<EarningsReport[] | null>): Promise<EarningsReport[] | null> {
  const entry = days.get(date)
  if (entry && now - entry.storedAt < TTL_MS) return entry.reports

  const reports = await load()
  if (reports) {
    days.delete(date)
    days.set(date, { reports, storedAt: now })
    if (days.size > MAX_DAYS) days.delete(days.keys().next().value!)
    return reports
  }
  if (entry && now - entry.storedAt < STALE_MS) return entry.reports
  days.delete(date)
  return null
}
