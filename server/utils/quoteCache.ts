// A short memory of recent quotes, so that a board full of readers asks a feed for each symbol
// once per interval and not once per reader, and so that a feed that fails for a moment (a rate
// limit, a timeout) leaves the last figure on the page instead of a hole.
//
// It lives in the Worker instance that answered: each instance keeps its own, and an idle one
// forgets. That is enough to stay inside a feed's per-minute limit on a small site; a feed with a
// daily quota, or a busy site, wants a shared store (Workers KV) instead.
import type { Quote } from '#shared/utils/quotes'
import type { QuoteFeed } from './quoteProvider'

interface Entry {
  quote: Quote
  storedAt: number
}

/** How long a quote the feed can no longer refresh is still better than none. */
const STALE_MS = 15 * 60_000

export class QuoteCache {
  private entries = new Map<string, Entry>()

  constructor(private ttlMs: number, private max = 500, private staleMs = STALE_MS) {}

  /** The quote, while it is fresh: for `ttlMs`, when the feed's hours make that longer or
   *  shorter than usual. */
  get(symbol: string, now: number, ttlMs = this.ttlMs): Quote | undefined {
    const entry = this.entries.get(symbol)
    return entry && now - entry.storedAt < ttlMs ? entry.quote : undefined
  }

  /** The quote past its time, for when the feed has nothing newer; gone after `staleMs`. */
  stale(symbol: string, now: number, ttlMs = this.ttlMs): Quote | undefined {
    const entry = this.entries.get(symbol)
    if (!entry) return undefined
    if (now - entry.storedAt >= Math.max(ttlMs, this.staleMs)) {
      this.entries.delete(symbol)
      return undefined
    }
    return entry.quote
  }

  /** When the symbol's quote was stored; 0 for one never seen, which sorts it first. */
  storedAt(symbol: string): number {
    return this.entries.get(symbol)?.storedAt ?? 0
  }

  set(quote: Quote, now: number): void {
    // Re-inserting moves the symbol to the end, so the first key is always the oldest.
    this.entries.delete(quote.symbol)
    this.entries.set(quote.symbol, { quote, storedAt: now })
    if (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!)
  }

  get size(): number {
    return this.entries.size
  }
}

const caches = new Map<string, QuoteCache>()

/** The feed's quotes for the symbols: fresh ones from memory, the rest from the feed in one call,
 *  and for a symbol the feed did not answer this time, the last one it did. */
export async function cachedQuotes(feed: QuoteFeed, symbols: readonly string[], now: number): Promise<Quote[]> {
  let cache = caches.get(feed.id)
  if (!cache) caches.set(feed.id, cache = new QuoteCache(feed.ttlMs))

  const ttlMs = feed.ttlAt?.(now) ?? feed.ttlMs
  const found = new Map<string, Quote>()
  const wanted: string[] = []
  for (const symbol of symbols) {
    const quote = cache.get(symbol, now, ttlMs)
    if (quote) found.set(symbol, quote)
    else wanted.push(symbol)
  }

  if (wanted.length) {
    // Never seen first, then the oldest: a feed with a limit answers as many as it may from the
    // front of the list, and this way it gets round to every symbol instead of starving the last.
    const age = new Map(wanted.map(s => [s, cache!.storedAt(s)]))
    wanted.sort((a, b) => age.get(a)! - age.get(b)!)
    for (const quote of await feed.quotes(wanted, now)) {
      cache.set(quote, now)
      found.set(quote.symbol, quote)
    }
    for (const symbol of wanted) {
      const old = found.has(symbol) ? undefined : cache.stale(symbol, now, ttlMs)
      if (old) found.set(symbol, old)
    }
  }

  return symbols.flatMap(s => found.get(s) ?? [])
}
