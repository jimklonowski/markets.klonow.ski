// GET /api/company?symbol=NVDA  A company's or a fund's slow facts: its name, its size, the
// year's range, how the price has done, when it next reports.
//
// With no Finnhub key there is no feed for them, and the answer says so (`available: false`):
// there are no made-up fundamentals the way there are sample quotes.
import type { CompanyResponse } from '#shared/utils/company'
import { instrumentFor, isTicker, normalizeSymbol } from '#shared/utils/instruments'

export default defineEventHandler(async (event): Promise<CompanyResponse> => {
  const symbol = normalizeSymbol(getQuery(event).symbol)
  if (!symbol) throw createError({ statusCode: 400, statusMessage: 'symbol: a ticker' })

  const now = Date.now()
  const { finnhubApiKey } = useRuntimeConfig(event)
  if (!finnhubApiKey) return { facts: null, available: false, fetchedAt: now }
  // A Treasury yield, CPI or a coin is not a company.
  if (!isTicker(instrumentFor(symbol))) return { facts: null, available: true, fetchedAt: now }

  const feed = finnhubCompany(finnhubApiKey)
  const facts = await cachedCompany(symbol, now, () => feed.facts(symbol, now))
  if (!facts) throw createError({ statusCode: 502, statusMessage: 'The company feed did not answer' })
  // The watchlist's tiles want the name too: it is known now, and need not be asked for again.
  if (facts.name) rememberName(symbol, facts.name, now)

  // The same for every reader, and slow to change: a browser may hold it for a quarter of an hour.
  setHeader(event, 'cache-control', 'public, max-age=900')
  return { facts, available: true, fetchedAt: now }
})
