// GET /api/quotes?symbols=SPY,NVDA,…  The board's one request: every tile's quote, and where the
// quotes came from. Symbols that are not symbols are dropped; none left is a 400.
import { parseSymbols } from '#shared/utils/instruments'
import type { QuotesResponse } from '#shared/utils/quotes'

export default defineEventHandler(async (event): Promise<QuotesResponse> => {
  const symbols = parseSymbols(getQuery(event).symbols)
  if (!symbols.length) {
    throw createError({ statusCode: 400, statusMessage: 'symbols: a comma-separated list of tickers' })
  }

  const desk = quoteDesk(useRuntimeConfig(event))
  const now = Date.now()
  const { quotes, missing } = await deskQuotes(desk, symbols, now)

  // Each reader's list is their own, so this is theirs to hold and not a shared cache's.
  setHeader(event, 'cache-control', 'private, max-age=5')
  return { quotes, missing, source: desk.source, fetchedAt: now }
})
