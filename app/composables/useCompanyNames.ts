// What the reader's tickers are called, for the watchlist's tiles.
//
// Like the watchlist, the names are kept in this browser's localStorage: a returning reader's
// tiles have them at once and the feed is asked only about a ticker that is new. The server
// renders none (the watchlist is not there either). A name is the feed's text: it is kept and
// shown as text, and what comes back out of storage is trusted no further than its shape.
const KEY = 'markets.names.v1'
/** A company can change its name: the lot is asked for afresh after this long. */
const KEEP_MS = 30 * 24 * 60 * 60_000
/** How soon to ask for the names the feed had no room for the first time. */
const MORE_MS = 2_000

export function useCompanyNames(symbols: MaybeRefOrGetter<readonly string[]>) {
  const names = useState<Record<string, string>>('company-names', () => ({}))

  if (import.meta.client) {
    let since = Date.now()
    let asking = false
    let alive = true
    onScopeDispose(() => {
      alive = false
    })

    function read() {
      try {
        const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
        const { at, names: kept } = (stored && typeof stored === 'object' ? stored : {}) as { at?: unknown, names?: unknown }
        if (typeof at !== 'number' || Date.now() - at > KEEP_MS) return
        since = at
        names.value = { ...normalizeNames(kept), ...names.value }
      }
      catch {
        // Storage switched off, or something else's text under our key: the feed is asked.
      }
    }

    function write() {
      try {
        localStorage.setItem(KEY, JSON.stringify({ at: since, names: names.value }))
      }
      catch {
        // A private window or a full disk: the names still show until the tab closes.
      }
    }

    async function load() {
      const missing = toValue(symbols).filter(symbol => !(symbol in names.value))
      if (asking || !alive || !missing.length) return
      asking = true
      try {
        const response = await $fetch('/api/names', { query: { symbols: missing.join(',') } })
        const learned = normalizeNames(response.names)
        names.value = { ...names.value, ...learned }
        write()
        asking = false
        // The feed answers a few at a time: come back for the rest, as long as it is getting
        // somewhere.
        if (!response.complete && Object.keys(learned).length) setTimeout(load, MORE_MS)
      }
      catch {
        // The tiles simply stay without names; the next visit asks again.
        asking = false
      }
    }

    onMounted(() => {
      read()
      load()
    })
    watch(() => toValue(symbols).join(','), load)
  }

  return readonly(names)
}
