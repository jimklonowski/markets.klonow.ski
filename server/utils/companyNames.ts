// A long memory of what tickers are called, for the watchlist's tiles: a name does not change
// from one week to the next, and each costs a request of the allowance the quotes spend. Per
// Worker instance; the reader's browser keeps the names it has been given as well.
import type { CompanyFeed } from './finnhubCompany'

interface Entry {
  name: string
  storedAt: number
}

const DAY_MS = 24 * 60 * 60_000
const NAMED_TTL_MS = 7 * DAY_MS
/** A ticker the feed has no name for is asked about again sooner: a new listing gets one. */
const UNNAMED_TTL_MS = DAY_MS / 4
const MAX_NAMES = 2000

const known = new Map<string, Entry>()

/** Keeps a name learned on the way to something else (a chart page's facts). */
export function rememberName(symbol: string, name: string, now: number): void {
  known.delete(symbol)
  known.set(symbol, { name, storedAt: now })
  if (known.size > MAX_NAMES) known.delete(known.keys().next().value!)
}

/** The names of the symbols: from memory where they are fresh, the rest from the feed, as many
 *  as it could answer. A symbol with no known name has an empty one; a symbol the feed was not
 *  asked about, or did not answer for, is left out. */
export async function cachedNames(symbols: readonly string[], now: number, feed: Pick<CompanyFeed, 'names'>): Promise<Record<string, string>> {
  const names: Record<string, string> = {}
  const wanted: string[] = []
  for (const symbol of symbols) {
    const entry = known.get(symbol)
    if (entry && now - entry.storedAt < (entry.name ? NAMED_TTL_MS : UNNAMED_TTL_MS)) names[symbol] = entry.name
    else wanted.push(symbol)
  }

  if (wanted.length) {
    for (const [symbol, name] of await feed.names(wanted, now)) {
      rememberName(symbol, name, now)
      names[symbol] = name
    }
    // A name past its time is still the ticker's name when the feed has nothing newer.
    for (const symbol of wanted) {
      const old = known.get(symbol)
      if (!(symbol in names) && old?.name) names[symbol] = old.name
    }
  }
  return names
}
