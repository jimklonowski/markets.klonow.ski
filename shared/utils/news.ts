// What the news list shows. A row is a headline that links out to where it was published: this
// app carries no article text.

export interface NewsItem {
  id: string
  headline: string
  /** Who published it: `Reuters`. */
  source: string
  /** The article, on the publisher's site; always http(s). */
  url: string
  /** When it was published, in epoch milliseconds. */
  at: number
  /** Tickers the feed ties the story to; often none. */
  related: string[]
}

export interface NewsResponse {
  items: NewsItem[]
  /** False when there is no news feed to ask (no key set): the list says so instead of "no news". */
  available: boolean
  fetchedAt: number
}

/** When a story ran: `13:42` for one from today, `Dec 16` for an older one. In the reader's time
 *  zone unless one is named. */
export function formatNewsTime(at: number, now: number, timeZone?: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  if (day.format(at) === day.format(now)) {
    return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
  }
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(at)
}
