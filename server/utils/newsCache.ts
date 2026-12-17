// A short memory of headlines, per list (the market's, or one ticker's), so a page full of
// readers asks the feed once per interval, and a feed that fails leaves the last list up.
// Per Worker instance, like the quote cache.
import type { NewsItem } from '#shared/utils/news'

interface Entry {
  items: NewsItem[]
  storedAt: number
}

/** How long a list the feed can no longer refresh is still better than none. */
const STALE_MS = 6 * 60 * 60_000
const MAX_LISTS = 200

const lists = new Map<string, Entry>()

/** The list under `key`: from memory while it is fresh, else from `load`; and when `load` has no
 *  answer (null), the last one it gave, if that is not too old. Null: nothing to show. */
export async function cachedNews(key: string, ttlMs: number, now: number, load: () => Promise<NewsItem[] | null>): Promise<NewsItem[] | null> {
  const entry = lists.get(key)
  if (entry && now - entry.storedAt < ttlMs) return entry.items

  const items = await load()
  if (items) {
    lists.delete(key)
    lists.set(key, { items, storedAt: now })
    if (lists.size > MAX_LISTS) lists.delete(lists.keys().next().value!)
    return items
  }
  if (entry && now - entry.storedAt < STALE_MS) return entry.items
  lists.delete(key)
  return null
}
