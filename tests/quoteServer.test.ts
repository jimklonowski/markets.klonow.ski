import { describe, expect, it, vi } from 'vitest'
import { BOARD_SYMBOLS, instrumentFor } from '#shared/utils/instruments'
import type { Quote } from '#shared/utils/quotes'
import { QuoteCache, cachedQuotes } from '~~/server/utils/quoteCache'
import { deskQuotes, quoteDesk } from '~~/server/utils/quoteProvider'
import type { QuoteDesk, QuoteFeed } from '~~/server/utils/quoteProvider'
import { sampleFeed, sampleQuote } from '~~/server/utils/sampleProvider'

const NOW = Date.UTC(2026, 11, 17, 18, 46)

describe('the sample feed', () => {
  it('gives the same figure for the same symbol and moment', () => {
    expect(sampleQuote('NVDA', NOW)).toEqual(sampleQuote('NVDA', NOW))
    expect(sampleQuote('NVDA', NOW).last).not.toBe(sampleQuote('AAPL', NOW).last)
  })

  it('moves with the clock', () => {
    const series = Array.from({ length: 12 }, (_, i) => sampleQuote('NVDA', NOW + i * 600_000).last)
    expect(new Set(series).size).toBeGreaterThan(6)
  })

  it('makes a whole quote for every figure on the board and for any ticker', () => {
    for (const symbol of [...BOARD_SYMBOLS, 'NVDA', 'ZZZZ']) {
      const quote = sampleQuote(symbol, NOW)
      const { kind } = instrumentFor(symbol)
      expect(quote.symbol).toBe(symbol)
      expect(quote.last).toBeGreaterThan(0)
      expect(quote.spark).toHaveLength(32)
      expect(quote.spark!.at(-1)).toBe(quote.last)
      expect(quote.change).toBeCloseTo(quote.last - quote.previousClose!, 2)
      // Only a price has a percentage and a day's range.
      expect(quote.changePct === undefined).toBe(kind !== 'price')
      if (kind === 'price') {
        expect(quote.high!).toBeGreaterThanOrEqual(quote.last)
        expect(quote.low!).toBeLessThanOrEqual(quote.last)
      }
    }
  })
})

describe('quoteDesk', () => {
  it('is the sample feed, and says so, with no Finnhub key', () => {
    for (const config of [{}, { finnhubApiKey: '' }, { fredApiKey: 'fred-key' }]) {
      const desk = quoteDesk(config)
      expect(desk.source).toEqual({ id: 'sample', label: 'sample data', sample: true })
      expect(desk.feedFor('NVDA')).toBe(sampleFeed)
      expect(desk.feedFor('US10Y')).toBe(sampleFeed)
    }
  })

  it('sends tickers to Finnhub and the Federal Reserve\'s series to FRED', () => {
    const desk = quoteDesk({ finnhubApiKey: 'finnhub-key', fredApiKey: 'fred-key' })
    expect(desk.source).toMatchObject({ id: 'live', label: 'Finnhub, FRED', sample: false })
    expect(desk.source.notice).toContain('not endorsed or certified by the Federal Reserve Bank of St. Louis')
    for (const symbol of ['NVDA', 'SPY', 'GLD', 'BRK.B']) expect(desk.feedFor(symbol).id, symbol).toBe('finnhub')
    for (const symbol of ['US2Y', 'US10Y', 'US30Y', 'T10Y2Y', 'CPI', 'FEDFUNDS']) expect(desk.feedFor(symbol).id, symbol).toBe('fred')
  })

  it('never fills a missing FRED key with made-up rates', async () => {
    const desk = quoteDesk({ finnhubApiKey: 'finnhub-key' })
    expect(desk.source).toEqual({ id: 'live', label: 'Finnhub', sample: false })
    expect(desk.feedFor('NVDA').id).toBe('finnhub')
    expect(await desk.feedFor('US10Y').quotes(['US10Y'], NOW)).toEqual([])
  })

  it('never puts a key in what the page is told', () => {
    const desk = quoteDesk({ finnhubApiKey: 'finnhub-key', fredApiKey: 'fred-key' })
    expect(JSON.stringify(desk.source)).not.toMatch(/finnhub-key|fred-key/)
  })
})

const quote = (symbol: string, last = 1): Quote => ({ symbol, last, change: 0, asOf: NOW })

describe('QuoteCache', () => {
  it('remembers a quote until its time is up', () => {
    const cache = new QuoteCache(1000)
    cache.set(quote('NVDA'), NOW)
    expect(cache.get('NVDA', NOW + 999)?.symbol).toBe('NVDA')
    expect(cache.get('NVDA', NOW + 1000)).toBeUndefined()
  })

  it('still has it for a feed that fails, until it is too old to show', () => {
    const cache = new QuoteCache(1000, 500, 10_000)
    cache.set(quote('NVDA'), NOW)
    expect(cache.stale('NVDA', NOW + 9_999)?.symbol).toBe('NVDA')
    expect(cache.stale('NVDA', NOW + 10_000)).toBeUndefined()
    expect(cache.size).toBe(0)
  })

  it('forgets the oldest when it is full', () => {
    const cache = new QuoteCache(1000, 2)
    cache.set(quote('A'), NOW)
    cache.set(quote('B'), NOW)
    cache.set(quote('A', 2), NOW) // A is now the newest
    cache.set(quote('C'), NOW)
    expect(cache.get('B', NOW)).toBeUndefined()
    expect(cache.get('A', NOW)?.last).toBe(2)
    expect(cache.get('C', NOW)).toBeDefined()
  })
})

function feed(id: string, known: string[]): QuoteFeed & { quotes: ReturnType<typeof vi.fn> } {
  return {
    id,
    ttlMs: 1000,
    quotes: vi.fn(async (symbols: readonly string[]) => symbols.filter(s => known.includes(s)).map(s => quote(s)))
  }
}

describe('cachedQuotes', () => {
  it('asks the feed once for what it does not remember, and keeps the order asked', async () => {
    const source = feed('once', ['A', 'B', 'C'])
    expect((await cachedQuotes(source, ['B', 'A'], NOW)).map(q => q.symbol)).toEqual(['B', 'A'])
    const second = await cachedQuotes(source, ['C', 'A', 'B'], NOW + 500)
    expect(second.map(q => q.symbol)).toEqual(['C', 'A', 'B'])
    expect(source.quotes).toHaveBeenCalledTimes(2)
    expect(source.quotes.mock.calls[1]![0]).toEqual(['C'])
  })

  it('asks again once a quote is past its time', async () => {
    const source = feed('again', ['A'])
    await cachedQuotes(source, ['A'], NOW)
    await cachedQuotes(source, ['A'], NOW + 1000)
    expect(source.quotes).toHaveBeenCalledTimes(2)
  })

  it('holds a quote for as long as the feed says at that hour', async () => {
    // A feed whose figures stand still at night: a second is its usual time, a minute its quiet one.
    const quiet = { value: false }
    const source = { ...feed('hours', ['A']), ttlAt: () => (quiet.value ? 60_000 : 1000) }
    await cachedQuotes(source, ['A'], NOW)
    quiet.value = true
    await cachedQuotes(source, ['A'], NOW + 30_000)
    expect(source.quotes).toHaveBeenCalledTimes(1)
    // The same quote is past its time the moment the hours are busy again.
    quiet.value = false
    await cachedQuotes(source, ['A'], NOW + 30_000)
    expect(source.quotes).toHaveBeenCalledTimes(2)
  })

  it('leaves out what the feed has nothing on', async () => {
    const source = feed('missing', ['A'])
    expect((await cachedQuotes(source, ['A', 'NOPE'], NOW)).map(q => q.symbol)).toEqual(['A'])
  })

  it('asks for what it has waited longest for first', async () => {
    const source = feed('order', ['A', 'B', 'C'])
    await cachedQuotes(source, ['B'], NOW)
    await cachedQuotes(source, ['A'], NOW + 500)
    // All three are wanted: C has never been fetched, B is older than A.
    await cachedQuotes(source, ['A', 'B', 'C'], NOW + 2_000)
    expect(source.quotes.mock.calls[2]![0]).toEqual(['C', 'B', 'A'])
  })

  it('keeps the last figure when the feed stops answering, for a while', async () => {
    const source = feed('failing', ['A'])
    await cachedQuotes(source, ['A'], NOW)
    // The rate limit, or a timeout: the feed answers with nothing.
    source.quotes.mockResolvedValue([])
    expect((await cachedQuotes(source, ['A'], NOW + 60_000)).map(q => q.symbol)).toEqual(['A'])
    // It was asked each time, not skipped: the old figure is a fallback, not a longer cache.
    expect(source.quotes).toHaveBeenCalledTimes(2)
    expect(await cachedQuotes(source, ['A'], NOW + 16 * 60_000)).toEqual([])
  })
})

describe('deskQuotes', () => {
  it('asks each feed for its own symbols and answers in the order asked', async () => {
    const stocks = feed('desk-stocks', ['NVDA', 'SPY'])
    const rates = feed('desk-rates', ['US10Y'])
    const desk: QuoteDesk = {
      source: { id: 'test', label: 'test', sample: false },
      feedFor: symbol => (instrumentFor(symbol).fred ? rates : stocks)
    }
    const { quotes, missing } = await deskQuotes(desk, ['US10Y', 'NVDA', 'NOPE', 'CPI', 'SPY'], NOW)
    expect(quotes.map(q => q.symbol)).toEqual(['US10Y', 'NVDA', 'SPY'])
    expect(missing).toEqual(['NOPE', 'CPI'])
    expect(stocks.quotes.mock.calls[0]![0]).toEqual(['NVDA', 'NOPE', 'SPY'])
    expect(rates.quotes.mock.calls[0]![0]).toEqual(['US10Y', 'CPI'])
  })
})
