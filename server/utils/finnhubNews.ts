// Headlines from Finnhub: /news?category=general for the market, /company-news for one ticker.
// Both answer with a list of
//
//   { "category": "top news", "datetime": 1797533100, "headline": "…", "id": 7412345, "image": "…",
//     "related": "AAPL", "source": "Reuters", "summary": "…", "url": "https://…" }
//
// Only the headline, its source, time and link are kept: the page lists headlines and sends the
// reader to the publisher. Everything in an item is someone else's text, so it is checked before
// it is passed on: a link must be http(s), a headline must be there, and both are kept short.
import { normalizeSymbol } from '#shared/utils/instruments'
import type { NewsItem } from '#shared/utils/news'
import { finnhubBudget } from './finnhubFeed'
import type { CallBudget } from './finnhubFeed'

const ENDPOINT = 'https://finnhub.io/api/v1'
const TIMEOUT_MS = 6_000
const DAY_MS = 24 * 60 * 60_000
/** How far back a ticker's own news goes. */
const COMPANY_DAYS = 7
const MAX_HEADLINE = 240
const MAX_SOURCE = 40
const MAX_RELATED = 4

interface FinnhubNews {
  datetime?: unknown
  headline?: unknown
  id?: unknown
  related?: unknown
  source?: unknown
  url?: unknown
}

/** One line of plain text, no longer than `max`. */
function line(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** The headline without the publisher's name tacked on its end ("… - Reuters"): the row already
 *  names the source beside the time. */
function withoutSource(headline: string, source: string): string {
  if (!source) return headline
  for (const dash of [' - ', ' | ', ' – ', ' — ']) {
    const tail = dash + source
    if (headline.length > tail.length && headline.toLowerCase().endsWith(tail.toLowerCase())) {
      return headline.slice(0, -tail.length).trimEnd()
    }
  }
  return headline
}

/** The address, if it is one a reader can safely be sent to. */
function link(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  }
  catch {
    return null
  }
}

/** Finnhub's list as news items: newest first, at most `limit`, each story once (the same
 *  headline often arrives under several ids). Anything that is not a usable item is dropped. */
export function fromFinnhubNews(body: unknown, limit: number): NewsItem[] {
  if (!Array.isArray(body)) return []
  const seen = new Set<string>()
  const items: NewsItem[] = []
  for (const raw of body as FinnhubNews[]) {
    if (!raw || typeof raw !== 'object') continue
    const source = line(raw.source, MAX_SOURCE)
    const headline = withoutSource(line(raw.headline, MAX_HEADLINE), source)
    const url = link(raw.url)
    const at = typeof raw.datetime === 'number' && raw.datetime > 0 ? raw.datetime * 1000 : 0
    if (!headline || !url || !at) continue
    // "Reuters | Breaking International News & Views": a site's own title, not a story.
    if (source && headline.toLowerCase().startsWith(`${source.toLowerCase()} | `)) continue
    const key = headline.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const related = typeof raw.related === 'string'
      ? [...new Set(raw.related.split(',').flatMap(s => normalizeSymbol(s) ?? []))].slice(0, MAX_RELATED)
      : []
    items.push({
      id: typeof raw.id === 'number' || typeof raw.id === 'string' ? String(raw.id) : url,
      headline,
      source,
      url,
      at,
      related
    })
  }
  return items.sort((a, b) => b.at - a.at).slice(0, limit)
}

/** `2026-12-17`, the form Finnhub takes a date in. */
const isoDate = (at: number) => new Date(at).toISOString().slice(0, 10)

export interface NewsFeed {
  /** The market's headlines, or null when the feed could not be asked or did not answer. */
  general(now: number, limit: number): Promise<NewsItem[] | null>
  /** One ticker's headlines from the last week, or null likewise. */
  company(symbol: string, now: number, limit: number): Promise<NewsItem[] | null>
}

export function finnhubNews(apiKey: string, fetcher: typeof fetch = fetch, budget: CallBudget = finnhubBudget): NewsFeed {
  async function ask(path: string, now: number, limit: number): Promise<NewsItem[] | null> {
    // The same per-minute allowance as the quotes: one key, one limit.
    if (!budget.take(1, now)) return null
    try {
      const response = await fetcher(`${ENDPOINT}${path}`, {
        headers: { 'X-Finnhub-Token': apiKey },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      if (!response.ok) return null
      const body: unknown = await response.json()
      // An error comes as an object ({ error: … }), not a list: that is no answer, not "no news".
      return Array.isArray(body) ? fromFinnhubNews(body, limit) : null
    }
    catch {
      return null
    }
  }

  return {
    general: (now, limit) => ask('/news?category=general', now, limit),
    company: (symbol, now, limit) => ask(
      `/company-news?symbol=${encodeURIComponent(symbol)}&from=${isoDate(now - COMPANY_DAYS * DAY_MS)}&to=${isoDate(now)}`,
      now,
      limit
    )
  }
}
