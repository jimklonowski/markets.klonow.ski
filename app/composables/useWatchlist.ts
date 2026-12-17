// The reader's own tickers, kept in this browser's localStorage: no account, and each reader has
// their own list. The server cannot see it, so it renders none (`loaded` is false there and until
// the page has mounted); rendering the default list instead would flash someone else's tickers
// at every returning reader.
const KEY = 'markets.watchlist.v1'

export type AddResult = 'added' | 'exists' | 'board' | 'invalid' | 'full'

export function useWatchlist() {
  const symbols = useState<string[]>('watchlist', () => [])
  const loaded = useState('watchlist-loaded', () => false)

  function read(): string[] {
    try {
      const raw = localStorage.getItem(KEY)
      return raw === null ? [...DEFAULT_WATCHLIST] : normalizeWatchlist(JSON.parse(raw))
    }
    catch {
      // Storage switched off, or something else's text under our key: start from the default.
      return [...DEFAULT_WATCHLIST]
    }
  }

  function write(next: string[]) {
    symbols.value = next
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    }
    catch {
      // A private window or a full disk: the list still works until the tab closes.
    }
  }

  onMounted(() => {
    if (!loaded.value) {
      symbols.value = read()
      loaded.value = true
    }
  })

  // The same list in another tab: keep up with it.
  if (import.meta.client) {
    useEventListener(window, 'storage', (event) => {
      if (event.key === KEY) symbols.value = read()
    })
  }

  function add(input: string): AddResult {
    const symbol = normalizeSymbol(input)
    if (!symbol) return 'invalid'
    if (onBoard(symbol)) return 'board'
    if (symbols.value.includes(symbol)) return 'exists'
    if (symbols.value.length >= MAX_WATCHLIST) return 'full'
    write([...symbols.value, symbol])
    return 'added'
  }

  function remove(symbol: string) {
    write(symbols.value.filter(s => s !== symbol))
  }

  function has(symbol: string): boolean {
    return symbols.value.includes(symbol)
  }

  return { symbols: readonly(symbols), loaded: readonly(loaded), add, remove, has }
}
