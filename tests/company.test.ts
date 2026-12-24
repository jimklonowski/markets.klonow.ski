import { describe, expect, it, vi } from 'vitest'
import { formatEarningsDate, formatMarketCap, hasFigures, normalizeNames, rangePosition } from '#shared/utils/company'
import type { CompanyFacts } from '#shared/utils/company'
import { cachedCompany } from '~~/server/utils/companyCache'
import { cachedNames, rememberName } from '~~/server/utils/companyNames'
import type { CompanyAnswer } from '~~/server/utils/finnhubCompany'
import { finnhubCompany, fromFinnhubEarnings, fromFinnhubMetric, fromFinnhubProfile } from '~~/server/utils/finnhubCompany'
import { CallBudget } from '~~/server/utils/finnhubFeed'

const NOW = Date.UTC(2026, 11, 24, 15, 0) // 10:00 in New York
const HOUR = 60 * 60_000

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const PROFILE = { country: 'US', currency: 'USD', exchange: 'NASDAQ NMS - GLOBAL MARKET', finnhubIndustry: 'Semiconductors', marketCapitalization: 3_480_123.4, name: 'NVIDIA Corp', ticker: 'NVDA', weburl: 'https://www.nvidia.com/' }
const METRIC = {
  metric: {
    '52WeekHigh': 153.13,
    '52WeekLow': 86.62,
    'beta': 1.72,
    'peTTM': 54.21,
    'dividendYieldIndicatedAnnual': 0.03,
    'marketCapitalization': 3_400_000,
    '5DayPriceReturnDaily': 1.2,
    '13WeekPriceReturnDaily': -8.1,
    '26WeekPriceReturnDaily': 12.5,
    'yearToDatePriceReturnDaily': 0,
    '52WeekPriceReturnDaily': 31.4
  },
  metricType: 'all',
  symbol: 'NVDA'
}
const EARNINGS = {
  earningsCalendar: [
    { date: '2027-05-26', epsEstimate: 0.95, hour: 'amc', quarter: 1, symbol: 'NVDA', year: 2028 },
    { date: '2027-02-24', epsActual: null, epsEstimate: 0.89, hour: 'amc', quarter: 4, symbol: 'NVDA', year: 2027 }
  ]
}

describe('fromFinnhubProfile', () => {
  it('keeps the name, the industry and the market value in units', () => {
    expect(fromFinnhubProfile(PROFILE)).toEqual({ name: 'NVIDIA Corp', industry: 'Semiconductors', marketCap: 3_480_123_400_000 })
  })

  it('has nothing for a symbol the feed does not know, or for what is not a profile', () => {
    for (const body of [{}, null, undefined, [], 'error', 7]) expect(fromFinnhubProfile(body)).toEqual({})
  })

  it('makes one short line of a name, and drops what is not text or says nothing', () => {
    expect(fromFinnhubProfile({ name: '  Some\n  Company\tInc ' }).name).toBe('Some Company Inc')
    expect(fromFinnhubProfile({ name: 'x'.repeat(200) }).name).toHaveLength(80)
    expect(fromFinnhubProfile({ name: 42, finnhubIndustry: 'N/A', marketCapitalization: 0 })).toEqual({})
    expect(fromFinnhubProfile({ name: '   ', marketCapitalization: '12' })).toEqual({})
  })
})

describe('fromFinnhubMetric', () => {
  it('reads the range, the multiples and the returns, shortest span first', () => {
    expect(fromFinnhubMetric(METRIC)).toEqual({
      marketCap: 3_400_000_000_000,
      pe: 54.21,
      beta: 1.72,
      dividendYield: 0.03,
      low52: 86.62,
      high52: 153.13,
      returns: [
        { span: '5D', pct: 1.2 },
        { span: '13W', pct: -8.1 },
        { span: '26W', pct: 12.5 },
        { span: 'YTD', pct: 0 },
        { span: '52W', pct: 31.4 }
      ]
    })
  })

  it('leaves out what the feed did not give, and anything that is not a figure', () => {
    expect(fromFinnhubMetric({ metric: { 'beta': null, '52WeekHigh': '153', '5DayPriceReturnDaily': Number.NaN } })).toEqual({ returns: [] })
    for (const body of [{}, { metric: null }, { metric: [] }, null, 'error']) expect(fromFinnhubMetric(body)).toEqual({ returns: [] })
  })

  it('keeps no multiple of a loss, no yield of nothing, and no half of a range', () => {
    const facts = fromFinnhubMetric({ metric: { 'peTTM': -12.4, 'dividendYieldIndicatedAnnual': 0, '52WeekHigh': 20, 'beta': -0.4 } })
    expect(facts).toEqual({ beta: -0.4, returns: [] })
    expect(fromFinnhubMetric({ metric: { '52WeekHigh': 10, '52WeekLow': 20 } })).toEqual({ returns: [] })
  })

  it('reads a figure under the other name the feed gives it', () => {
    expect(fromFinnhubMetric({ metric: { peBasicExclExtraTTM: 30.5, currentDividendYieldTTM: 1.4 } })).toEqual({ pe: 30.5, dividendYield: 1.4, returns: [] })
  })
})

describe('fromFinnhubEarnings', () => {
  it('takes the next report on or after today', () => {
    expect(fromFinnhubEarnings(EARNINGS, 'NVDA', '2027-02-10')).toEqual({ date: '2027-02-24', hour: 'after', epsEstimate: 0.89 })
    // Further off than a fortnight the hour is the feed's guess, and is not passed on.
    expect(fromFinnhubEarnings(EARNINGS, 'NVDA', '2027-02-09')).toEqual({ date: '2027-02-24', epsEstimate: 0.89 })
    expect(fromFinnhubEarnings(EARNINGS, 'NVDA', '2027-02-24')?.date).toBe('2027-02-24')
    expect(fromFinnhubEarnings(EARNINGS, 'NVDA', '2027-02-25')?.date).toBe('2027-05-26')
    expect(fromFinnhubEarnings(EARNINGS, 'NVDA', '2027-06-01')).toBeUndefined()
  })

  it('reads the hour it knows and leaves out the one it does not', () => {
    const on = (hour: unknown) => fromFinnhubEarnings({ earningsCalendar: [{ date: '2027-01-05', symbol: 'X', hour }] }, 'X', '2026-12-24')
    expect(on('bmo')).toEqual({ date: '2027-01-05', hour: 'before' })
    expect(on('dmh')).toEqual({ date: '2027-01-05', hour: 'during' })
    expect(on('')).toEqual({ date: '2027-01-05' })
    expect(on(7)).toEqual({ date: '2027-01-05' })
  })

  it('takes only the symbol\'s own rows, and only real dates', () => {
    const body = { earningsCalendar: [{ date: '2027-01-05', symbol: 'AMD' }, { date: 'soon', symbol: 'NVDA' }, { date: 20270105, symbol: 'NVDA' }, null, 'text'] }
    expect(fromFinnhubEarnings(body, 'NVDA', '2026-12-24')).toBeUndefined()
    for (const notACalendar of [null, undefined, {}, { earningsCalendar: {} }, []]) expect(fromFinnhubEarnings(notACalendar, 'NVDA', '2026-12-24')).toBeUndefined()
  })
})

describe('finnhubCompany', () => {
  /** A feed whose three answers are given by the part of the address they are asked at. */
  const answering = (answers: Record<string, () => Response | Promise<Response>>) => vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    const part = Object.keys(answers).find(name => url.includes(name))
    if (!part) throw new Error(`not expected: ${url}`)
    return answers[part]!()
  })
  const all = { '/stock/metric': () => json(METRIC), '/stock/profile2': () => json(PROFILE), '/calendar/earnings': () => json(EARNINGS) }
  /** A request that never gets an answer. */
  const lost = () => Promise.reject<Response>(new Error('timeout'))

  it('asks three things for a symbol, with the key in a header and not the address', async () => {
    const fetcher = answering(all)
    await finnhubCompany('secret', fetcher as typeof fetch, new CallBudget()).facts('BRK.B', NOW)
    const urls = fetcher.mock.calls.map(call => String(call[0]))
    expect(urls).toEqual([
      'https://finnhub.io/api/v1/stock/metric?symbol=BRK.B&metric=all',
      'https://finnhub.io/api/v1/stock/profile2?symbol=BRK.B',
      'https://finnhub.io/api/v1/calendar/earnings?symbol=BRK.B&from=2026-12-24&to=2027-04-23'
    ])
    for (const call of fetcher.mock.calls) {
      expect(String(call[0])).not.toContain('secret')
      expect((call as unknown as [string, RequestInit])[1].headers).toEqual({ 'X-Finnhub-Token': 'secret' })
    }
  })

  it('puts the three answers together, the profile\'s market value over the metric\'s', async () => {
    const answer = await finnhubCompany('k', answering(all) as typeof fetch, new CallBudget()).facts('NVDA', NOW)
    expect(answer?.complete).toBe(true)
    expect(answer?.facts).toMatchObject({
      symbol: 'NVDA',
      name: 'NVIDIA Corp',
      industry: 'Semiconductors',
      marketCap: 3_480_123_400_000,
      pe: 54.21,
      low52: 86.62,
      high52: 153.13,
      earnings: { date: '2027-02-24', epsEstimate: 0.89 }
    })
    expect(answer?.facts.returns).toHaveLength(5)
  })

  it('gives what it has when a part fails, and says it is not all there', async () => {
    const fetcher = answering({ ...all, '/calendar/earnings': () => json({ error: 'API limit reached.' }, 429), '/stock/profile2': lost })
    const answer = await finnhubCompany('k', fetcher as typeof fetch, new CallBudget()).facts('NVDA', NOW)
    expect(answer?.complete).toBe(false)
    expect(answer?.facts.pe).toBe(54.21)
    expect(answer?.facts.name).toBeUndefined()
    expect(answer?.facts.earnings).toBeUndefined()
  })

  it('takes "not on this plan" for an answer: there is nothing to ask again for', async () => {
    const fetcher = answering({ ...all, '/calendar/earnings': () => json({ error: 'You don\'t have access to this resource.' }, 403) })
    const answer = await finnhubCompany('k', fetcher as typeof fetch, new CallBudget()).facts('NVDA', NOW)
    expect(answer?.complete).toBe(true)
    expect(answer?.facts.earnings).toBeUndefined()
    expect(answer?.facts.name).toBe('NVIDIA Corp')
  })

  it('has an answer with nothing in it for a symbol the feed does not know', async () => {
    const fetcher = answering({ '/stock/metric': () => json({ metric: {}, symbol: 'ZZZZ' }), '/stock/profile2': () => json({}), '/calendar/earnings': () => json({ earningsCalendar: [] }) })
    expect(await finnhubCompany('k', fetcher as typeof fetch, new CallBudget()).facts('ZZZZ', NOW)).toEqual({ facts: { symbol: 'ZZZZ', returns: [] }, complete: true })
  })

  it('has no answer (null) when nothing answered', async () => {
    const down = answering({ '/stock/metric': () => json({}, 500), '/stock/profile2': () => json({}, 429), '/calendar/earnings': lost })
    expect(await finnhubCompany('k', down as typeof fetch, new CallBudget()).facts('NVDA', NOW)).toBeNull()
  })

  it('asks only what the minute\'s requests still allow, the metrics first', async () => {
    const fetcher = answering(all)
    const budget = new CallBudget(2)
    const answer = await finnhubCompany('k', fetcher as typeof fetch, budget).facts('NVDA', NOW)
    expect(fetcher.mock.calls.map(call => String(call[0]).split('?')[0]!.split('/v1')[1])).toEqual(['/stock/metric', '/stock/profile2'])
    expect(answer?.complete).toBe(false)
    // And nothing at all once they are spent.
    expect(await finnhubCompany('k', fetcher as typeof fetch, budget).facts('NVDA', NOW)).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

describe('a ticker\'s name', () => {
  const profiles = (names: Record<string, string | null>) => vi.fn(async (input: string | URL | Request) => {
    const symbol = new URL(String(input)).searchParams.get('symbol')!
    const name = names[symbol]
    if (name === undefined) return json({ error: 'API limit reached.' }, 429)
    return json(name === null ? {} : { name, ticker: symbol })
  })

  it('asks for one profile a symbol, and has an empty name for one the feed does not know', async () => {
    const fetcher = profiles({ NVDA: 'Nvidia Corp', ZZZZ: null })
    const names = await finnhubCompany('secret', fetcher as typeof fetch, new CallBudget()).names(['NVDA', 'ZZZZ', 'AAPL'], NOW)
    // AAPL was refused this time: it is left out, to be asked about again.
    expect([...names]).toEqual([['NVDA', 'Nvidia Corp'], ['ZZZZ', '']])
    expect(fetcher.mock.calls.map(call => String(call[0]))).toContain('https://finnhub.io/api/v1/stock/profile2?symbol=NVDA')
    for (const call of fetcher.mock.calls) expect(String(call[0])).not.toContain('secret')
  })

  it('asks for a few at a time, from the front, and for none the minute cannot afford', async () => {
    const symbols = Array.from({ length: 14 }, (_, i) => `T${i}`)
    const fetcher = profiles(Object.fromEntries(symbols.map(s => [s, `${s} Inc`])))
    const feed = finnhubCompany('k', fetcher as typeof fetch, new CallBudget(12))
    expect([...(await feed.names(symbols, NOW)).keys()]).toEqual(symbols.slice(0, 10))
    expect([...(await feed.names(symbols.slice(10), NOW)).keys()]).toEqual(['T10', 'T11'])
    expect((await feed.names(['T12'], NOW)).size).toBe(0)
  })

  it('is remembered for days, and one the feed did not have for hours', async () => {
    const names = vi.fn(async (symbols: readonly string[]) => new Map(symbols.map(s => [s, s === 'CN2' ? '' : `${s} Inc`])))
    expect(await cachedNames(['CN1', 'CN2'], NOW, { names })).toEqual({ CN1: 'CN1 Inc', CN2: '' })
    await cachedNames(['CN1', 'CN2'], NOW + 5 * HOUR, { names })
    expect(names).toHaveBeenCalledTimes(1)
    await cachedNames(['CN1', 'CN2'], NOW + 7 * HOUR, { names })
    expect(names.mock.calls[1]![0]).toEqual(['CN2'])
    await cachedNames(['CN1'], NOW + 8 * 24 * HOUR, { names })
    expect(names.mock.calls[2]![0]).toEqual(['CN1'])
  })

  it('leaves out a ticker the feed did not answer for, and keeps an old name over none', async () => {
    const silent = { names: async () => new Map<string, string>() }
    expect(await cachedNames(['CN3'], NOW, silent)).toEqual({})
    rememberName('CN4', 'Four Corp', NOW)
    expect(await cachedNames(['CN4'], NOW + 30 * 24 * HOUR, silent)).toEqual({ CN4: 'Four Corp' })
  })

  it('is kept and shown as one short line of text, under a ticker and nothing else', () => {
    expect(normalizeNames({ 'NVDA': 'Nvidia  Corp\n', 'BRK.B': 'Berkshire', 'X': '' })).toEqual({ 'NVDA': 'Nvidia Corp', 'BRK.B': 'Berkshire', 'X': '' })
    expect(normalizeNames({ 'nvda': 'lower', '<b>': 'tag', 'AAPL': 7, 'MSFT': null, 'LONG': 'x'.repeat(200) })).toEqual({ LONG: 'x'.repeat(80) })
    for (const notNames of [null, undefined, 'text', 7, ['NVDA']]) expect(normalizeNames(notNames)).toEqual({})
  })
})

describe('cachedCompany', () => {
  const facts = (symbol: string, over: Partial<CompanyFacts> = {}): CompanyFacts => ({ symbol, returns: [], ...over })
  const whole = (symbol: string, over?: Partial<CompanyFacts>): CompanyAnswer => ({ facts: facts(symbol, over), complete: true })
  const partial = (symbol: string, over?: Partial<CompanyFacts>): CompanyAnswer => ({ facts: facts(symbol, over), complete: false })

  it('asks once while the facts are fresh, and again hours later', async () => {
    const load = vi.fn(async () => whole('CC1', { pe: 10 }))
    expect(await cachedCompany('CC1', NOW, load)).toEqual(facts('CC1', { pe: 10 }))
    await cachedCompany('CC1', NOW + 5 * HOUR, load)
    expect(load).toHaveBeenCalledTimes(1)
    await cachedCompany('CC1', NOW + 6 * HOUR, load)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('asks again soon for facts with a part missing, but not on every view', async () => {
    const load = vi.fn(async () => partial('CC2'))
    await cachedCompany('CC2', NOW, load)
    await cachedCompany('CC2', NOW + 4 * 60_000, load)
    expect(load).toHaveBeenCalledTimes(1)
    await cachedCompany('CC2', NOW + 5 * 60_000, load)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('keeps whole facts up when the feed later has no answer, or only part of one', async () => {
    await cachedCompany('CC3', NOW, async () => whole('CC3', { pe: 10 }))
    expect(await cachedCompany('CC3', NOW + 7 * HOUR, async () => null)).toEqual(facts('CC3', { pe: 10 }))
    expect(await cachedCompany('CC3', NOW + 8 * HOUR, async () => partial('CC3'))).toEqual(facts('CC3', { pe: 10 }))
    // Two days on, part of an answer is better than figures that old.
    expect(await cachedCompany('CC3', NOW + 49 * HOUR, async () => partial('CC3', { beta: 1 }))).toEqual(facts('CC3', { beta: 1 }))
  })

  it('has nothing for a symbol the feed never answered for, or not for two days', async () => {
    expect(await cachedCompany('CC4', NOW, async () => null)).toBeNull()
    await cachedCompany('CC5', NOW, async () => whole('CC5'))
    expect(await cachedCompany('CC5', NOW + 49 * HOUR, async () => null)).toBeNull()
  })
})

describe('what the page writes', () => {
  it('writes a market value in three figures', () => {
    expect(formatMarketCap(3_480_123_400_000)).toBe('3.48T')
    expect(formatMarketCap(48_210_000_000)).toBe('48.2B')
    expect(formatMarketCap(482_100_000_000)).toBe('482B')
    expect(formatMarketCap(912_400_000)).toBe('912M')
    expect(formatMarketCap(5_250_000)).toBe('5.25M')
    expect(formatMarketCap(250_000)).toBe('250,000')
  })

  it('places a price in the year\'s range', () => {
    expect(rangePosition(100, 50, 150)).toBe(0.5)
    expect(rangePosition(50, 50, 150)).toBe(0)
    // A price past either end (the range is a day behind the quote) reads as that end.
    expect(rangePosition(160, 50, 150)).toBe(1)
    expect(rangePosition(40, 50, 150)).toBe(0)
    expect(rangePosition(undefined, 50, 150)).toBeUndefined()
    expect(rangePosition(100, 150, 150)).toBeUndefined()
    expect(rangePosition(100, undefined, 150)).toBeUndefined()
  })

  it('writes a report\'s date the same for every reader', () => {
    expect(formatEarningsDate('2027-02-24')).toBe('Feb 24')
    expect(formatEarningsDate('2027-01-01')).toBe('Jan 1')
    expect(formatEarningsDate('soon')).toBe('')
    expect(formatEarningsDate('2027-13-45')).toBe('')
  })

  it('knows facts with nothing to list from facts with something', () => {
    expect(hasFigures({ symbol: 'X', returns: [] })).toBe(false)
    expect(hasFigures({ symbol: 'X', name: 'X Corp', returns: [] })).toBe(false)
    expect(hasFigures({ symbol: 'X', beta: 0, returns: [] })).toBe(true)
    expect(hasFigures({ symbol: 'X', returns: [{ span: '5D', pct: 1 }] })).toBe(true)
    expect(hasFigures({ symbol: 'X', returns: [], earnings: { date: '2027-02-24' } })).toBe(true)
  })
})
