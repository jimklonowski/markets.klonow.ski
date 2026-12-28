// GET /api/names?symbols=NVDA,AAPL,…  What the tickers are called, for the watchlist's tiles:
// `{ "NVDA": "Nvidia Corp" }`. A ticker with no known name has an empty one. A ticker the feed
// could not be asked about this time is left out, and `complete` is false: ask again for those.
//
// With no Finnhub key there is no feed for them (`available: false`): no made-up names.
import type { NamesResponse } from '#shared/utils/company'
import { MAX_WATCHLIST, instrumentFor, isTicker, parseSymbols } from '#shared/utils/instruments'

export default defineEventHandler(async (event): Promise<NamesResponse> => {
  const symbols = parseSymbols(getQuery(event).symbols, MAX_WATCHLIST)
  if (!symbols.length) {
    throw createError({ statusCode: 400, statusMessage: 'symbols: a comma-separated list of tickers' })
  }

  const { finnhubApiKey } = useRuntimeConfig(event)
  if (!finnhubApiKey) return { names: {}, complete: true, available: false }

  // The board's own instruments have names already, and a Treasury yield is not a company.
  const tickers = symbols.filter(symbol => !instrumentFor(symbol).name && isTicker(instrumentFor(symbol)))
  const names = await cachedNames(tickers, Date.now(), finnhubCompany(finnhubApiKey))
  const complete = tickers.every(symbol => symbol in names)

  // The same for every reader and slow to change; an answer with gaps is not one to keep.
  setHeader(event, 'cache-control', complete ? 'public, max-age=86400' : 'no-store')
  return { names, complete, available: true }
})
