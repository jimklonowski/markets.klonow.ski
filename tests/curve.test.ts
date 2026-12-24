import { describe, expect, it, vi } from 'vitest'
import { CURVE_TERMS, curveFrom, formatCurveDate, monthsBefore } from '#shared/utils/curve'
import type { Reading, YieldCurve } from '#shared/utils/curve'
import { cachedCurve, fredCurve, readingsFromFred } from '~~/server/utils/fredCurve'

const NOW = Date.UTC(2026, 11, 24, 15, 0)
const HOUR = 60 * 60_000

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A term's readings: the latest day, a month before, a year before, newest first. */
const term = (latest: number, month: number, year: number): Reading[] => [
  { date: '2026-12-23', value: latest },
  { date: '2026-12-22', value: latest - 0.01 },
  { date: '2026-11-23', value: month },
  { date: '2025-12-23', value: year }
]

describe('monthsBefore', () => {
  it('goes back to the same day of an earlier month', () => {
    expect(monthsBefore('2026-12-23', 1)).toBe('2026-11-23')
    expect(monthsBefore('2026-12-23', 12)).toBe('2025-12-23')
    expect(monthsBefore('2026-01-15', 1)).toBe('2025-12-15')
  })

  it('takes the last day of a month too short for it', () => {
    expect(monthsBefore('2026-03-31', 1)).toBe('2026-02-28')
    expect(monthsBefore('2028-03-31', 1)).toBe('2028-02-29')
    expect(monthsBefore('2028-02-29', 12)).toBe('2027-02-28')
  })
})

describe('curveFrom', () => {
  it('draws three lines through the terms, shortest first', () => {
    const curve = curveFrom(new Map([['DGS30', term(5.41, 5.3, 4.9)], ['DGS3MO', term(4.6, 4.7, 5.2)], ['DGS10', term(5.02, 4.95, 4.6)]]))
    expect(curve).toEqual({
      points: [
        { term: '3M', latest: 4.6, month: 4.7, year: 5.2 },
        { term: '10Y', latest: 5.02, month: 4.95, year: 4.6 },
        { term: '30Y', latest: 5.41, month: 5.3, year: 4.9 }
      ],
      dates: { latest: '2026-12-23', month: '2026-11-23', year: '2025-12-23' }
    })
  })

  it('takes the reading before a day that had none, if it is within the week', () => {
    // A month before falls on a Sunday; a year before, in a fortnight with no readings.
    const readings: Reading[] = [{ date: '2026-12-21', value: 5 }, { date: '2026-11-20', value: 4.9 }, { date: '2025-12-05', value: 4.5 }]
    expect(curveFrom(new Map([['DGS10', readings]]))).toEqual({
      points: [{ term: '10Y', latest: 5, month: 4.9 }],
      dates: { latest: '2026-12-21', month: '2026-11-20' }
    })
  })

  it('leaves a term that is behind the others off the latest line', () => {
    const behind: Reading[] = [{ date: '2026-12-01', value: 4.2 }, { date: '2026-11-23', value: 4.1 }]
    const curve = curveFrom(new Map([['DGS10', term(5.02, 4.95, 4.6)], ['DGS2', behind]]))
    expect(curve?.points).toEqual([{ term: '2Y', month: 4.1 }, { term: '10Y', latest: 5.02, month: 4.95, year: 4.6 }])
    expect(curve?.dates.latest).toBe('2026-12-23')
  })

  it('has no curve when nothing was read', () => {
    expect(curveFrom(new Map())).toBeNull()
    expect(curveFrom(new Map([['DGS10', []]]))).toBeNull()
    // A series that is not one of the curve's terms is not a point on it.
    expect(curveFrom(new Map([['UNRATE', term(4, 4.1, 4.2)]]))).toBeNull()
  })
})

describe('readingsFromFred', () => {
  it('skips a day with no reading and anything that is not one, newest first', () => {
    const observations = [{ date: '2026-12-22', value: '4.38' }, { date: '2026-12-23', value: '4.39' }, { date: '2026-12-24', value: '.' }, { date: 'soon', value: '4' }, { date: '2026-12-21', value: '' }]
    expect(readingsFromFred(observations)).toEqual([{ date: '2026-12-23', value: 4.39 }, { date: '2026-12-22', value: 4.38 }])
    expect(readingsFromFred(null)).toEqual([])
  })
})

describe('fredCurve', () => {
  const observations = (latest: number) => ({ observations: term(latest, latest, latest).map(r => ({ date: r.date, value: String(r.value) })) })

  it('asks for a little over a year of each term', async () => {
    const fetcher = vi.fn(async (_input: string | URL | Request) => json(observations(5)))
    const curve = await fredCurve('k', NOW, fetcher as typeof fetch)
    expect(curve?.points.map(point => point.term)).toEqual(CURVE_TERMS.map(t => t.term))
    const asked = fetcher.mock.calls.map(call => new URL(String(call[0])).searchParams)
    expect(asked.map(query => query.get('series_id'))).toEqual(CURVE_TERMS.map(t => t.series))
    expect(asked[0]!.get('observation_start')).toBe('2025-12-09')
    expect(asked[0]!.get('sort_order')).toBe('desc')
  })

  it('draws what it has when a few terms fail, and nothing when most do', async () => {
    const failing = (bad: string[]) => vi.fn(async (input: string | URL | Request) => {
      const series = new URL(String(input)).searchParams.get('series_id')!
      return bad.includes(series) ? json({ error_message: 'Too Many Requests' }, 429) : json(observations(5))
    })
    const some = await fredCurve('k', NOW, failing(['DGS1MO', 'DGS20']) as typeof fetch)
    expect(some?.points.map(point => point.term)).toEqual(['3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '30Y'])
    expect(await fredCurve('k', NOW, failing(CURVE_TERMS.slice(0, 6).map(t => t.series)) as typeof fetch)).toBeNull()
  })
})

describe('cachedCurve', () => {
  const curve = (value: number): YieldCurve => ({ points: [{ term: '10Y', latest: value }], dates: { latest: '2026-12-23' } })

  it('asks once an hour, and keeps the last curve for a day when FRED has none', async () => {
    const load = vi.fn(async (): Promise<YieldCurve | null> => curve(5))
    expect(await cachedCurve(NOW, load)).toEqual(curve(5))
    await cachedCurve(NOW + HOUR - 1, load)
    expect(load).toHaveBeenCalledTimes(1)
    load.mockResolvedValue(null)
    expect(await cachedCurve(NOW + 2 * HOUR, load)).toEqual(curve(5))
    expect(load).toHaveBeenCalledTimes(2)
    expect(await cachedCurve(NOW + 25 * HOUR, load)).toBeNull()
  })
})

describe('formatCurveDate', () => {
  it('writes a day the same for every reader, with the year when asked', () => {
    expect(formatCurveDate('2026-12-23')).toBe('Dec 23')
    expect(formatCurveDate('2025-12-23', true)).toBe('Dec 23, 2025')
    expect(formatCurveDate('soon')).toBe('')
  })
})
