import { describe, expect, it, vi } from 'vitest'
import { CallBudget, finnhubFeed, fromFinnhub } from '~~/server/utils/finnhubFeed'
import { fredFeed, fromFred } from '~~/server/utils/fredFeed'
import { closesFromKraken, fromKraken, krakenFeed } from '~~/server/utils/krakenFeed'
import type { KrakenSparks } from '~~/server/utils/krakenFeed'

const NOW = Date.UTC(2026, 11, 17, 18, 46)

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A stand-in for fetch that answers from the address and remembers what it was asked. */
function fakeFetch(answer: (url: URL) => Response | Promise<Response>) {
  return vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => answer(new URL(String(input))))
}

const APPLE = { c: 261.74, d: 2.29, dp: 0.8826, h: 263.31, l: 260.68, o: 261.07, pc: 259.45, t: 1_797_533_100 }

describe('fromFinnhub', () => {
  it('reads the letters as a quote, with the time in milliseconds', () => {
    expect(fromFinnhub('AAPL', APPLE)).toEqual({
      symbol: 'AAPL',
      last: 261.74,
      change: 2.29,
      changePct: 0.8826,
      open: 261.07,
      high: 263.31,
      low: 260.68,
      previousClose: 259.45,
      asOf: 1_797_533_100_000
    })
  })

  it('has no quote for a symbol Finnhub answers with zeros, or with nothing', () => {
    expect(fromFinnhub('NOPE', { c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 })).toBeNull()
    expect(fromFinnhub('NOPE', {})).toBeNull()
    expect(fromFinnhub('NOPE', null)).toBeNull()
  })

  it('works the move out from the previous close when it is not given', () => {
    const quote = fromFinnhub('X', { c: 10, pc: 8, t: 1 })!
    expect(quote.change).toBe(2)
    expect(quote.changePct).toBeUndefined()
    expect(quote.open).toBeUndefined()
  })
})

describe('CallBudget', () => {
  it('grants no more than a minute allows, and gives it back as the minute passes', () => {
    const budget = new CallBudget(5, 4)
    expect(budget.take(3, NOW)).toBe(3)
    expect(budget.take(3, NOW + 1_000)).toBe(2)
    expect(budget.take(3, NOW + 2_000)).toBe(0)
    // The first three are a minute old; the two from a second later are not yet.
    expect(budget.take(9, NOW + 60_000)).toBe(3)
    expect(budget.take(9, NOW + 61_000)).toBe(2)
  })

  it('grants no more than one burst allows', () => {
    expect(new CallBudget(100, 4).take(9, NOW)).toBe(4)
  })
})

describe('finnhubFeed', () => {
  it('asks only for as many symbols as its budget allows, from the front', async () => {
    const fetcher = fakeFetch(() => json(APPLE))
    const feed = finnhubFeed('k', fetcher, new CallBudget(3, 25))
    expect((await feed.quotes(['A', 'B', 'C', 'D'], NOW)).map(q => q.symbol)).toEqual(['A', 'B', 'C'])
    expect(await feed.quotes(['D'], NOW + 1_000)).toEqual([])
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect((await feed.quotes(['D'], NOW + 60_000)).map(q => q.symbol)).toEqual(['D'])
  })

  it('asks once per symbol, with the key in a header and not the address', async () => {
    const fetcher = fakeFetch(() => json(APPLE))
    const quotes = await finnhubFeed('secret-key', fetcher, new CallBudget()).quotes(['AAPL', 'BRK.B'], NOW)

    expect(quotes.map(q => q.symbol)).toEqual(['AAPL', 'BRK.B'])
    expect(fetcher).toHaveBeenCalledTimes(2)
    for (const [input, init] of fetcher.mock.calls) {
      expect(String(input)).toMatch(/^https:\/\/finnhub\.io\/api\/v1\/quote\?symbol=/)
      expect(String(input)).not.toContain('secret-key')
      expect(new Headers(init?.headers).get('X-Finnhub-Token')).toBe('secret-key')
    }
    expect(new URL(String(fetcher.mock.calls[1]![0])).searchParams.get('symbol')).toBe('BRK.B')
  })

  it('leaves out a symbol that was refused or failed, and keeps the rest', async () => {
    const fetcher = fakeFetch((url) => {
      const symbol = url.searchParams.get('symbol')
      if (symbol === 'LIMIT') return json({ error: 'API limit reached.' }, 429)
      if (symbol === 'DOWN') throw new Error('network')
      if (symbol === 'HTML') return new Response('<html>', { status: 200 })
      return json(APPLE)
    })
    const quotes = await finnhubFeed('k', fetcher, new CallBudget()).quotes(['LIMIT', 'AAPL', 'DOWN', 'HTML'], NOW)
    expect(quotes.map(q => q.symbol)).toEqual(['AAPL'])
  })
})

const TEN_YEAR = [
  { date: '2026-12-16', value: '4.39' },
  { date: '2026-12-15', value: '.' },
  { date: '2026-12-14', value: '4.38' },
  { date: '2026-12-11', value: '4.41' }
]

describe('how long a Finnhub quote is held', () => {
  it('is half a minute while New York trades and five minutes when nothing does', () => {
    const feed = finnhubFeed('k', fakeFetch(() => json(APPLE)), new CallBudget())
    expect(feed.ttlAt?.(Date.UTC(2026, 11, 17, 18, 46))).toBe(30_000) // Thu 13:46
    expect(feed.ttlAt?.(Date.UTC(2026, 11, 17, 23, 30))).toBe(30_000) // Thu 18:30, after the bell
    expect(feed.ttlAt?.(Date.UTC(2026, 11, 18, 6, 0))).toBe(300_000) // Fri 01:00
    expect(feed.ttlAt?.(Date.UTC(2026, 11, 19, 17, 0))).toBe(300_000) // Sat noon
    expect(feed.ttlAt?.(Date.UTC(2026, 11, 25, 17, 0))).toBe(300_000) // Christmas
  })
})

describe('fromFred', () => {
  it('takes the latest reading, the move from the one before, and the run as a sparkline', () => {
    expect(fromFred('US10Y', TEN_YEAR)).toEqual({
      symbol: 'US10Y',
      last: 4.39,
      // Not 0.009999999999999787.
      change: 0.01,
      previousClose: 4.38,
      spark: [4.41, 4.38, 4.39],
      asOf: Date.UTC(2026, 11, 16)
    })
  })

  it('gives a price its move in percent as well, and a rate none', () => {
    const oil = [{ date: '2026-12-16', value: '70.70' }, { date: '2026-12-15', value: '70.00' }]
    expect(fromFred('USOIL', oil, undefined, true)).toMatchObject({ last: 70.7, change: 0.7, changePct: 1 })
    expect(fromFred('US10Y', TEN_YEAR)).not.toHaveProperty('changePct')
    // One reading is no move, in any unit.
    expect(fromFred('USOIL', oil.slice(0, 1), undefined, true)).not.toHaveProperty('changePct')
  })

  it('skips the days with no reading, wherever they fall', () => {
    const quote = fromFred('US10Y', [{ date: '2026-12-17', value: '.' }, ...TEN_YEAR])!
    expect(quote.last).toBe(4.39)
    expect(quote.asOf).toBe(Date.UTC(2026, 11, 16))
  })

  it('has no move for a single reading and no quote for none', () => {
    expect(fromFred('US10Y', [{ date: '2026-12-16', value: '4.39' }])).toMatchObject({ change: 0, spark: [4.39] })
    expect(fromFred('US10Y', [{ date: '2026-12-16', value: '.' }])).toBeNull()
    expect(fromFred('US10Y', [])).toBeNull()
    expect(fromFred('US10Y', undefined)).toBeNull()
  })

  it('measures a worked-out figure\'s move between the figures as shown', () => {
    const inflation = [{ date: '2026-11-01', value: '3.7325' }, { date: '2026-10-01', value: '3.7172' }, { date: '2026-09-01', value: '3.353' }]
    expect(fromFred('CPI', inflation, 1)).toMatchObject({ last: 3.7, change: 0, previousClose: 3.7, spark: [3.353, 3.7172, 3.7325] })
    expect(fromFred('CPI', inflation.slice(1), 1)).toMatchObject({ last: 3.7, change: 0.3, previousClose: 3.4 })
  })

  it('keeps a sparkline to thirty readings, oldest first', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ date: `2026-${String(12 - Math.floor(i / 28)).padStart(2, '0')}-${String(28 - (i % 28)).padStart(2, '0')}`, value: String(40 - i) }))
    const quote = fromFred('US10Y', many)!
    expect(quote.spark).toHaveLength(30)
    expect(quote.spark!.at(-1)).toBe(40)
    expect(quote.spark![0]).toBe(11)
  })
})

describe('fredFeed', () => {
  it('asks for each instrument\'s series, newest first', async () => {
    const fetcher = fakeFetch(() => json({ observations: TEN_YEAR }))
    const quotes = await fredFeed('fred-key', fetcher).quotes(['US10Y', 'CPI'], NOW)

    expect(quotes.map(q => q.symbol)).toEqual(['US10Y', 'CPI'])
    const [tenYear, cpi] = fetcher.mock.calls.map(([input]) => new URL(String(input)))
    expect(tenYear!.origin + tenYear!.pathname).toBe('https://api.stlouisfed.org/fred/series/observations')
    expect(Object.fromEntries(tenYear!.searchParams)).toEqual({
      series_id: 'DGS10', api_key: 'fred-key', file_type: 'json', sort_order: 'desc', limit: '40'
    })
    // Inflation is the index's change from a year earlier, which FRED works out when asked.
    expect(cpi!.searchParams.get('series_id')).toBe('CPIAUCSL')
    expect(cpi!.searchParams.get('units')).toBe('pc1')
  })

  it('asks nothing for a symbol that is not one of its series', async () => {
    const fetcher = fakeFetch(() => json({ observations: TEN_YEAR }))
    expect(await fredFeed('k', fetcher).quotes(['NVDA'], NOW)).toEqual([])
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('leaves out a series that failed, and keeps the rest', async () => {
    const fetcher = fakeFetch((url) => {
      const series = url.searchParams.get('series_id')
      if (series === 'DGS2') return json({ error_code: 429, error_message: 'Too Many Requests.' }, 429)
      if (series === 'DGS30') throw new Error('network')
      if (series === 'FEDFUNDS') return json({})
      return json({ observations: TEN_YEAR })
    })
    const quotes = await fredFeed('k', fetcher).quotes(['US2Y', 'US10Y', 'US30Y', 'FEDFUNDS'], NOW)
    expect(quotes.map(q => q.symbol)).toEqual(['US10Y'])
  })
})

const BITCOIN = { a: ['48539.10000', '1', '1.000'], c: ['48539.00000', '0.00232101'], o: '49244.10000', h: ['49425.50000', '50275.50000'], l: ['47647.30000', '47647.30000'] }
const TETHER = { c: ['0.99895000', '9.60993845'], o: '0.99926000', h: ['0.99940000', '0.99940000'], l: ['0.99879000', '0.99879000'] }
/** Daily candles, oldest first, the last of them the day still running. */
const candles = (closes: number[]) => closes.map((close, i) => [1_798_000_000 + i * 86_400, '1', '2', '0.5', String(close), '1', '10', 5])

describe('fromKraken', () => {
  it('reads the strings as a quote, its move counted from the day\'s open', () => {
    expect(fromKraken('BTC-USD', BITCOIN, NOW)).toEqual({
      symbol: 'BTC-USD',
      last: 48539,
      // Not -705.0999999999985.
      change: -705.1,
      changePct: -1.43,
      open: 49244.1,
      high: 49425.5,
      low: 47647.3,
      asOf: NOW
    })
  })

  it('counts a pegged coin\'s move from its peg, not from the open', () => {
    expect(fromKraken('USDT-USD', TETHER, NOW, 1)).toMatchObject({ last: 0.99895, change: -0.00105, changePct: -0.1, open: 0.99926 })
    // Stuck five cents under: nothing moved today, and it is five cents off all the same.
    expect(fromKraken('USDT-USD', { c: ['0.95', '1'], o: '0.95' }, NOW, 1)).toMatchObject({ change: -0.05, changePct: -5 })
  })

  it('has no quote without a last trade, and no move without an open', () => {
    expect(fromKraken('X', null, NOW)).toBeNull()
    expect(fromKraken('X', {}, NOW)).toBeNull()
    expect(fromKraken('X', { c: ['0', '1'] }, NOW)).toBeNull()
    expect(fromKraken('X', { c: 'soon' }, NOW)).toBeNull()
    expect(fromKraken('X', { c: [48_539, '1'] }, NOW)).toBeNull()
    const bare = fromKraken('X', { c: ['2.5', '1'], o: '' }, NOW)!
    expect(bare).toEqual({ symbol: 'X', last: 2.5, change: 0, asOf: NOW })
  })
})

describe('closesFromKraken', () => {
  it('takes the closes of the days before today, oldest first', () => {
    expect(closesFromKraken(candles([10, 11, 12, 13]))).toEqual([10, 11, 12])
  })

  it('keeps a month of them, and has none from what is not candles', () => {
    expect(closesFromKraken(candles(Array.from({ length: 50 }, (_, i) => i + 1)))).toHaveLength(29)
    expect(closesFromKraken(candles(Array.from({ length: 50 }, (_, i) => i + 1)))!.at(-1)).toBe(49)
    expect(closesFromKraken(candles([10]))).toBeNull()
    expect(closesFromKraken(undefined)).toBeNull()
    expect(closesFromKraken({ last: 1 })).toBeNull()
    expect(closesFromKraken([['x'], null, [1, 2, 3, 4, 'soon'], [1, 2, 3, 4, '7'], []])).toEqual([7])
  })
})

describe('krakenFeed', () => {
  const kraken = (answers: { ticker?: () => Response, ohlc?: (pair: string) => Response } = {}) => fakeFetch((url) => {
    const pairs = url.searchParams.get('pair')!
    if (url.pathname.endsWith('/Ticker')) {
      return answers.ticker?.() ?? json({ error: [], result: Object.fromEntries(pairs.split(',').map(pair => [pair, pair.startsWith('USD') ? TETHER : BITCOIN])) })
    }
    return answers.ohlc?.(pairs) ?? json({ error: [], result: { [pairs]: candles([47_000, 48_000, 49_000]), last: 1 } })
  })
  const fresh = (): KrakenSparks => new Map()

  it('asks once for every coin\'s price, and for a month of closes for each that has no peg', async () => {
    const fetcher = kraken()
    const quotes = await krakenFeed(fetcher, fresh()).quotes(['BTC-USD', 'USDT-USD', 'DOGE-USD'], NOW)

    expect(quotes.map(q => q.symbol)).toEqual(['BTC-USD', 'USDT-USD', 'DOGE-USD'])
    const asked = fetcher.mock.calls.map(([input]) => new URL(String(input)))
    const tickers = asked.filter(url => url.pathname === '/0/public/Ticker')
    expect(tickers).toHaveLength(1)
    expect(tickers[0]!.origin).toBe('https://api.kraken.com')
    expect(tickers[0]!.searchParams.get('pair')).toBe('XXBTZUSD,USDTZUSD,XDGUSD')
    const lines = asked.filter(url => url.pathname === '/0/public/OHLC')
    expect(lines.map(url => url.searchParams.get('pair'))).toEqual(['XXBTZUSD', 'XDGUSD'])
    expect(lines[0]!.searchParams.get('interval')).toBe('1440')
    expect(Number(lines[0]!.searchParams.get('since'))).toBe(Math.floor((NOW - 31 * 86_400_000) / 1000))

    // The line ends on the price just read; a pegged coin has none, and its move is from the peg.
    expect(quotes[0]!.spark).toEqual([47_000, 48_000, 48_539])
    expect(quotes[1]).not.toHaveProperty('spark')
    expect(quotes[1]!.change).toBe(-0.00105)
  })

  it('asks nothing for a symbol that is not one of its coins', async () => {
    const fetcher = kraken()
    expect(await krakenFeed(fetcher, fresh()).quotes(['NVDA', 'LTC-USD', 'US10Y'], NOW)).toEqual([])
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('keeps the closes for hours, and asks again soon after a failure', async () => {
    const sparks = fresh()
    const fetcher = kraken()
    const lines = () => fetcher.mock.calls.filter(([input]) => String(input).includes('/OHLC')).length
    await krakenFeed(fetcher, sparks).quotes(['BTC-USD'], NOW)
    await krakenFeed(fetcher, sparks).quotes(['BTC-USD'], NOW + 60_000)
    expect(lines()).toBe(1)
    await krakenFeed(fetcher, sparks).quotes(['BTC-USD'], NOW + 6 * 3_600_000)
    expect(lines()).toBe(2)

    // The closes fail: the price is still a quote, with the line it had.
    const failing = kraken({ ohlc: () => json({ error: ['EGeneral:Too many requests'] }) })
    const [kept] = await krakenFeed(failing, sparks).quotes(['BTC-USD'], NOW + 13 * 3_600_000)
    expect(kept!.spark).toEqual([47_000, 48_000, 48_539])
    await krakenFeed(failing, sparks).quotes(['BTC-USD'], NOW + 13 * 3_600_000 + 60_000)
    expect(failing).toHaveBeenCalledTimes(3)
    await krakenFeed(failing, sparks).quotes(['BTC-USD'], NOW + 13 * 3_600_000 + 5 * 60_000)
    expect(failing).toHaveBeenCalledTimes(5)

    // And with no line at all, a quote without one.
    const [bare] = await krakenFeed(failing, fresh()).quotes(['BTC-USD'], NOW)
    expect(bare).toMatchObject({ symbol: 'BTC-USD', last: 48_539 })
    expect(bare).not.toHaveProperty('spark')
  })

  it('has no quotes when Kraken refuses, says an error in a 200, or is not there', async () => {
    const refused = [
      () => json({ error: ['EQuery:Unknown asset pair'] }),
      () => json({ error: 'API limit' }, 429),
      () => new Response('<html>', { status: 200 }),
      () => { throw new Error('network') }
    ]
    for (const ticker of refused) {
      expect(await krakenFeed(kraken({ ticker }), fresh()).quotes(['BTC-USD', 'USDT-USD'], NOW)).toEqual([])
    }
  })

  it('leaves out a coin the answer has nothing on, and keeps the rest', async () => {
    const ticker = () => json({ error: [], result: { XXBTZUSD: BITCOIN, XDGUSD: { c: [] } } })
    const quotes = await krakenFeed(kraken({ ticker }), fresh()).quotes(['BTC-USD', 'DOGE-USD', 'USDC-USD'], NOW)
    expect(quotes.map(q => q.symbol)).toEqual(['BTC-USD'])
  })
})
