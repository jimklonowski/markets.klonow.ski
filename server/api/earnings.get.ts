// GET /api/earnings?symbols=NVDA,AAPL,…  Who reports on each of the next few trading days: those
// of the tickers named that do, then the day's largest others. `symbols` may be left out.
//
// With no Finnhub key there is no calendar (`available: false`): no made-up reports.
import { EARNINGS_DAYS, pickReports } from '#shared/utils/earnings'
import type { EarningsResponse } from '#shared/utils/earnings'
import { MAX_WATCHLIST, parseSymbols } from '#shared/utils/instruments'
import { sessionDays } from '#shared/utils/marketClock'

export default defineEventHandler(async (event): Promise<EarningsResponse> => {
  const watched = new Set(parseSymbols(getQuery(event).symbols, MAX_WATCHLIST))
  const now = Date.now()
  const { finnhubApiKey } = useRuntimeConfig(event)
  if (!finnhubApiKey) return { days: [], available: false, fetchedAt: now }

  const days = await Promise.all(sessionDays(now, EARNINGS_DAYS).map(async (date) => {
    const reports = await cachedReports(date, now, () => finnhubReports(finnhubApiKey, date, now))
    return reports ? pickReports(date, reports, watched) : null
  }))
  const answered = days.filter(day => day !== null)
  if (!answered.length) throw createError({ statusCode: 502, statusMessage: 'The earnings feed did not answer' })

  // Each reader's list is their own; an answer with a day missing is not one to keep.
  setHeader(event, 'cache-control', answered.length === days.length ? 'private, max-age=900' : 'no-store')
  return { days: answered, available: true, fetchedAt: now }
})
