// GET /api/source  Where the quotes come from, without asking for any: the page's frame says it
// (the status line, the footer) before a page has fetched its first quote.
import type { QuoteSource } from '#shared/utils/quotes'

export default defineEventHandler((event): QuoteSource => quoteDesk(useRuntimeConfig(event)).source)
