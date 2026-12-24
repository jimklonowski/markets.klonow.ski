import { describe, expect, it, vi } from 'vitest'
import { pickReports } from '#shared/utils/earnings'
import type { EarningsReport } from '#shared/utils/earnings'
import { finnhubReports, cachedReports, reportsFromFinnhub } from '~~/server/utils/finnhubEarnings'
import { CallBudget } from '~~/server/utils/finnhubFeed'

const NOW = Date.UTC(2026, 11, 24, 15, 0)
const HOUR = 60 * 60_000
const DAY = '2027-01-28'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('pickReports', () => {
  const report = (symbol: string, revenueEstimate?: number): EarningsReport => ({ symbol, ...(revenueEstimate ? { revenueEstimate } : {}) })
  const all = [report('TINY', 1), report('XOM', 120), report('NONE'), report('CVX', 67), report('VZ', 38), report('MINE', 2)]

  it('puts the reader\'s own first, then the largest by expected sales, and counts the rest', () => {
    const day = pickReports(DAY, all, new Set(['MINE', 'NVDA']), 3)
    expect(day.reports.map(r => r.symbol)).toEqual(['MINE', 'XOM', 'CVX'])
    expect(day.more).toBe(3)
  })

  it('never cuts the reader\'s own, estimate or not', () => {
    const day = pickReports(DAY, all, new Set(['MINE', 'NONE', 'TINY']), 2)
    expect(day.reports.map(r => r.symbol)).toEqual(['MINE', 'TINY', 'NONE'])
    expect(day.more).toBe(3)
  })

  it('only counts a company nobody has an estimate for', () => {
    expect(pickReports(DAY, [report('A'), report('B')], new Set())).toEqual({ date: DAY, reports: [], more: 2 })
    expect(pickReports(DAY, [], new Set())).toEqual({ date: DAY, reports: [], more: 0 })
  })
})

describe('reportsFromFinnhub', () => {
  it('reads the day\'s rows, each symbol once, with what each gives', () => {
    const body = { earningsCalendar: [
      { date: DAY, symbol: 'CVX', hour: 'bmo', epsEstimate: 2.5, revenueEstimate: 67e9 },
      { date: DAY, symbol: 'CVX', hour: 'amc' },
      { date: DAY, symbol: 'XOM', hour: '', epsEstimate: null, revenueEstimate: 0 },
      { date: '2027-01-29', symbol: 'LATE' },
      { date: DAY, symbol: '<b>' }, { date: DAY }, null, 'text'
    ] }
    expect(reportsFromFinnhub(body, DAY)).toEqual([
      { symbol: 'CVX', hour: 'before', epsEstimate: 2.5, revenueEstimate: 67e9 },
      { symbol: 'XOM' }
    ])
    for (const none of [null, {}, [], 'error', { earningsCalendar: {} }]) expect(reportsFromFinnhub(none, DAY)).toEqual([])
  })
})

describe('finnhubReports', () => {
  it('asks for the one day, with the key in a header and not the address', async () => {
    const fetcher = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => json({ earningsCalendar: [{ date: DAY, symbol: 'CVX' }] }))
    expect(await finnhubReports('secret', DAY, NOW, fetcher as typeof fetch, new CallBudget())).toEqual([{ symbol: 'CVX' }])
    expect(fetcher.mock.calls[0]![0]).toBe(`https://finnhub.io/api/v1/calendar/earnings?from=${DAY}&to=${DAY}`)
    expect(fetcher.mock.calls[0]![1]?.headers).toEqual({ 'X-Finnhub-Token': 'secret' })
  })

  it('tells no answer (null) from nobody reporting (an empty list)', async () => {
    const ask = (answer: () => Response | Promise<Response>, budget = new CallBudget()) => finnhubReports('k', DAY, NOW, (async () => answer()) as typeof fetch, budget)
    expect(await ask(() => json({ earningsCalendar: [] }))).toEqual([])
    expect(await ask(() => json({ error: 'limit' }, 429))).toBeNull()
    expect(await ask(() => json({ error: 'limit' }))).toBeNull()
    expect(await ask(() => Promise.reject(new Error('timeout')))).toBeNull()
    expect(await ask(() => json({ earningsCalendar: [] }), new CallBudget(0))).toBeNull()
  })
})

describe('cachedReports', () => {
  it('asks once in six hours, and keeps the last list for two days when the feed has none', async () => {
    const load = vi.fn(async (): Promise<EarningsReport[] | null> => [{ symbol: 'CVX' }])
    await cachedReports('d1', NOW, load)
    await cachedReports('d1', NOW + 5 * HOUR, load)
    expect(load).toHaveBeenCalledTimes(1)
    load.mockResolvedValue(null)
    expect(await cachedReports('d1', NOW + 7 * HOUR, load)).toEqual([{ symbol: 'CVX' }])
    expect(load).toHaveBeenCalledTimes(2)
    expect(await cachedReports('d1', NOW + 49 * HOUR, load)).toBeNull()
  })
})
