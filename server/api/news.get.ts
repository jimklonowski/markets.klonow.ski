// GET /api/news            the market's headlines
// GET /api/news?symbol=NVDA  one ticker's, from the last week
//
// Headlines and links only. With no Finnhub key there is no news feed, and the answer says so
// (`available: false`): there is no made-up news the way there are sample quotes.
import { instrumentFor, isTicker, normalizeSymbol } from '#shared/utils/instruments'
import type { NewsResponse } from '#shared/utils/news'

const GENERAL_TTL_MS = 5 * 60_000
const COMPANY_TTL_MS = 15 * 60_000
const GENERAL_LIMIT = 14
const COMPANY_LIMIT = 8

export default defineEventHandler(async (event): Promise<NewsResponse> => {
  const asked = getQuery(event).symbol
  const symbol = asked === undefined ? null : normalizeSymbol(asked)
  if (asked !== undefined && !symbol) {
    throw createError({ statusCode: 400, statusMessage: 'symbol: a ticker' })
  }

  const now = Date.now()
  const { finnhubApiKey } = useRuntimeConfig(event)
  if (!finnhubApiKey) return { items: [], available: false, fetchedAt: now }

  const feed = finnhubNews(finnhubApiKey)
  // A Treasury yield, CPI or a coin is not a company: its page gets the market's news.
  const company = symbol && isTicker(instrumentFor(symbol)) ? symbol : null
  const items = company
    ? await cachedNews(`company:${company}`, COMPANY_TTL_MS, now, () => feed.company(company, now, COMPANY_LIMIT))
    : await cachedNews('general', GENERAL_TTL_MS, now, () => feed.general(now, GENERAL_LIMIT))

  if (!items) throw createError({ statusCode: 502, statusMessage: 'The news feed did not answer' })

  // The same for every reader, so a browser may hold it for a couple of minutes.
  setHeader(event, 'cache-control', 'public, max-age=120')
  return { items, available: true, fetchedAt: now }
})
