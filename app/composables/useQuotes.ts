// Quotes for a set of symbols, kept fresh while the page is in view.
//
// Every page shares one book of quotes (useState), so a tile keeps its figure while a new list
// is on its way and a quote fetched on the board is already there when its chart page opens. The
// server renders the first set; the browser then asks again whenever the set changes and every
// POLL_MS after that, but only while the tab is the one being looked at.
import type { Quote, QuoteSource } from '#shared/utils/quotes'

const POLL_MS = 15_000

export function useQuotes(symbols: MaybeRefOrGetter<readonly string[]>) {
  const book = useState<Record<string, Quote>>('quote-book', () => ({}))
  const source = useQuoteSource()
  const failed = useState('quote-failed', () => false)
  // Symbols a request has come back for, with a quote or without: until then a tile is still
  // waiting, after it a tile with no figure has none.
  const answered = useState<string[]>('quote-answered', () => [])

  // Sorted, so the same set in another order is the same request.
  const wanted = computed(() => [...new Set(toValue(symbols))].sort().join(','))

  async function load() {
    const asked = wanted.value
    if (!asked) return
    try {
      const response = await $fetch('/api/quotes', { query: { symbols: asked } })
      book.value = { ...book.value, ...Object.fromEntries(response.quotes.map(q => [q.symbol, q])) }
      source.value = response.source
      failed.value = false
    }
    catch {
      // The tiles keep the figures they have; the page says the feed is not answering.
      failed.value = true
    }
    answered.value = [...new Set([...answered.value, ...asked.split(',')])]
  }

  // Runs once on the server and is not repeated on hydration: the book travels in the payload.
  const ready = useAsyncData(`quotes:${wanted.value}`, () => load().then(() => true))

  if (import.meta.client) {
    const visibility = useDocumentVisibility()
    watch(wanted, load)
    // A tab in the background asks for nothing, and catches up the moment it is looked at.
    useIntervalFn(() => {
      if (visibility.value === 'visible') load()
    }, POLL_MS)
    watch(visibility, (state) => {
      if (state === 'visible') load()
    })
  }

  return {
    book: readonly(book),
    failed: readonly(failed),
    /** Whether the symbol's first quote is still on its way. */
    waiting: (symbol: string) => !answered.value.includes(symbol),
    retry: load,
    /** Resolves when the first set has been fetched: `await` it to render with quotes. */
    ready
  }
}

/** Where the quotes on the page came from; null until the first set has arrived. */
export function useQuoteSource() {
  return useState<QuoteSource | null>('quote-source', () => null)
}
