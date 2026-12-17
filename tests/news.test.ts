import { describe, expect, it, vi } from 'vitest'
import { formatNewsTime } from '#shared/utils/news'
import type { NewsItem } from '#shared/utils/news'
import { CallBudget } from '~~/server/utils/finnhubFeed'
import { finnhubNews, fromFinnhubNews } from '~~/server/utils/finnhubNews'
import { cachedNews } from '~~/server/utils/newsCache'

const NOW = Date.UTC(2026, 11, 17, 19, 46) // 14:46 in New York

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const story = (over: Record<string, unknown> = {}) => ({
  category: 'top news',
  datetime: 1_797_533_100,
  headline: 'Stocks rise as yields fall',
  id: 7_412_345,
  image: 'https://example.com/a.jpg',
  related: '',
  source: 'Reuters',
  summary: 'A long paragraph that is not kept.',
  url: 'https://example.com/markets/stocks-rise',
  ...over
})

describe('fromFinnhubNews', () => {
  it('keeps the headline, source, link and time, and nothing else', () => {
    expect(fromFinnhubNews([story()], 10)).toEqual([{
      id: '7412345',
      headline: 'Stocks rise as yields fall',
      source: 'Reuters',
      url: 'https://example.com/markets/stocks-rise',
      at: 1_797_533_100_000,
      related: []
    }])
  })

  it('puts the newest first and stops at the limit', () => {
    const items = fromFinnhubNews([
      story({ id: 1, headline: 'old', datetime: 100 }),
      story({ id: 2, headline: 'new', datetime: 300 }),
      story({ id: 3, headline: 'middle', datetime: 200 })
    ], 2)
    expect(items.map(i => i.headline)).toEqual(['new', 'middle'])
  })

  it('refuses a link a reader should not be sent to', () => {
    const bad = ['javascript:alert(1)', 'data:text/html,<script>1</script>', 'file:///etc/passwd', '/relative', 'not a url', '', null, 42]
    expect(fromFinnhubNews(bad.map((url, id) => story({ id, url, headline: `story ${id}` })), 20)).toEqual([])
    expect(fromFinnhubNews([story({ url: 'http://example.com/a' })], 20)).toHaveLength(1)
  })

  it('drops what has no headline or no time, and anything that is not an item', () => {
    const body = [story({ headline: '   ' }), story({ headline: 7 }), story({ datetime: 0 }), story({ datetime: '1797533100' }), null, 'text', 3, []]
    expect(fromFinnhubNews(body, 20)).toEqual([])
    for (const notAList of [null, undefined, 'error', { error: 'API limit reached.' }]) expect(fromFinnhubNews(notAList, 20)).toEqual([])
  })

  it('shows a story once, however many ids it arrives under', () => {
    const items = fromFinnhubNews([story({ id: 1 }), story({ id: 2, headline: 'STOCKS RISE as yields fall' }), story({ id: 3, headline: 'Another' })], 20)
    expect(items.map(i => i.id)).toEqual(['1', '3'])
  })

  it('makes one short line of a headline and its source', () => {
    const [item] = fromFinnhubNews([story({ headline: `  Stocks\n rise \t${'x'.repeat(400)}`, source: 's'.repeat(80) })], 20)
    expect(item!.headline.startsWith('Stocks rise x')).toBe(true)
    expect(item!.headline).toHaveLength(240)
    expect(item!.headline.endsWith('…')).toBe(true)
    expect(item!.source).toHaveLength(40)
    // Markup is not interpreted anywhere: it stays the text it is.
    expect(fromFinnhubNews([story({ headline: '<img src=x onerror=alert(1)>' })], 20)[0]!.headline).toBe('<img src=x onerror=alert(1)>')
  })

  it('takes the publisher\'s name off the end of a headline, where the row already says it', () => {
    const headline = (text: string, source = 'Reuters') => fromFinnhubNews([story({ headline: text, source })], 20)[0]?.headline
    expect(headline('Oil prices up more than 3% - Reuters')).toBe('Oil prices up more than 3%')
    expect(headline('Oil prices up | REUTERS')).toBe('Oil prices up')
    // Only at the end, only the source's own name, and never the whole headline.
    expect(headline('Reuters - a history')).toBe('Reuters - a history')
    expect(headline('Oil prices up - Bloomberg')).toBe('Oil prices up - Bloomberg')
    expect(headline(' - Reuters')).toBe('- Reuters')
    // A site's own title is not a story.
    expect(headline('Reuters | Breaking International News & Views')).toBeUndefined()
    expect(headline('Oil prices up - Reuters', '')).toBe('Oil prices up - Reuters')
  })

  it('reads the related tickers, without junk or repeats, a few at most', () => {
    const related = (text: unknown) => fromFinnhubNews([story({ related: text })], 20)[0]!.related
    expect(related('AAPL')).toEqual(['AAPL'])
    expect(related('aapl, MSFT,AAPL,,<b>,A B')).toEqual(['AAPL', 'MSFT'])
    expect(related('A,B,C,D,E,F')).toEqual(['A', 'B', 'C', 'D'])
    expect(related(null)).toEqual([])
  })

  it('falls back to the link for an id', () => {
    expect(fromFinnhubNews([story({ id: undefined })], 20)[0]!.id).toBe('https://example.com/markets/stocks-rise')
  })
})

describe('finnhubNews', () => {
  const fetcherFor = (answer: () => Response | Promise<Response>) => vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => answer())

  it('asks for the market\'s news with the key in a header', async () => {
    const fetcher = fetcherFor(() => json([story()]))
    const items = await finnhubNews('secret-key', fetcher, new CallBudget()).general(NOW, 5)
    expect(items).toHaveLength(1)
    const [input, init] = fetcher.mock.calls[0]!
    expect(String(input)).toBe('https://finnhub.io/api/v1/news?category=general')
    expect(new Headers(init?.headers).get('X-Finnhub-Token')).toBe('secret-key')
  })

  it('asks for a ticker\'s news from the last week', async () => {
    const fetcher = fetcherFor(() => json([story({ related: 'BRK.B' })]))
    await finnhubNews('k', fetcher, new CallBudget()).company('BRK.B', NOW, 5)
    const url = new URL(String(fetcher.mock.calls[0]![0]))
    expect(url.pathname).toBe('/api/v1/company-news')
    expect(Object.fromEntries(url.searchParams)).toEqual({ symbol: 'BRK.B', from: '2026-12-10', to: '2026-12-17' })
  })

  it('tells no answer (null) from no news (an empty list)', async () => {
    const feed = (answer: () => Response | Promise<Response>) => finnhubNews('k', fetcherFor(answer), new CallBudget())
    expect(await feed(() => json([])).general(NOW, 5)).toEqual([])
    expect(await feed(() => json({ error: 'API limit reached.' }, 429)).general(NOW, 5)).toBeNull()
    expect(await feed(() => json({ error: 'You don\'t have access to this resource.' })).general(NOW, 5)).toBeNull()
    expect(await feed(() => new Response('<html>')).general(NOW, 5)).toBeNull()
    expect(await feed(() => {
      throw new Error('network')
    }).general(NOW, 5)).toBeNull()
  })

  it('does not ask at all when the minute\'s requests are spent', async () => {
    const fetcher = fetcherFor(() => json([story()]))
    const budget = new CallBudget(1, 25)
    budget.take(1, NOW)
    expect(await finnhubNews('k', fetcher, budget).general(NOW, 5)).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
  })
})

describe('cachedNews', () => {
  const item = (headline: string): NewsItem => ({ id: headline, headline, source: 's', url: 'https://example.com/', at: NOW, related: [] })

  it('asks once while a list is fresh, and again when it is not', async () => {
    const load = vi.fn(async () => [item('a')])
    await cachedNews('fresh', 1000, NOW, load)
    await cachedNews('fresh', 1000, NOW + 999, load)
    expect(load).toHaveBeenCalledTimes(1)
    await cachedNews('fresh', 1000, NOW + 1000, load)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('keeps lists apart by key', async () => {
    await cachedNews('one', 1000, NOW, async () => [item('one')])
    expect(await cachedNews('two', 1000, NOW, async () => [item('two')])).toEqual([item('two')])
  })

  it('keeps the last list up when the feed has no answer, for some hours', async () => {
    await cachedNews('stale', 1000, NOW, async () => [item('a')])
    expect(await cachedNews('stale', 1000, NOW + 60_000, async () => null)).toEqual([item('a')])
    expect(await cachedNews('stale', 1000, NOW + 7 * 60 * 60_000, async () => null)).toBeNull()
  })

  it('has nothing for a list the feed never answered for', async () => {
    expect(await cachedNews('never', 1000, NOW, async () => null)).toBeNull()
  })

  it('remembers an empty list as an answer', async () => {
    const load = vi.fn(async () => [])
    expect(await cachedNews('empty', 1000, NOW, load)).toEqual([])
    await cachedNews('empty', 1000, NOW + 500, load)
    expect(load).toHaveBeenCalledTimes(1)
  })
})

describe('formatNewsTime', () => {
  it('gives the time for a story from today and the date for an older one', () => {
    expect(formatNewsTime(Date.UTC(2026, 11, 17, 18, 42), NOW, 'America/New_York')).toBe('13:42')
    expect(formatNewsTime(Date.UTC(2026, 11, 16, 23, 30), NOW, 'America/New_York')).toBe('Dec 16')
    // 02:00 UTC on the 17th is still the evening of the 16th in New York.
    expect(formatNewsTime(Date.UTC(2026, 11, 17, 2, 0), NOW, 'America/New_York')).toBe('Dec 16')
  })
})
