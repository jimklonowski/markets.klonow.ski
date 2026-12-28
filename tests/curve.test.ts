import { describe, expect, it, vi } from 'vitest'
import {
  CURVE_SHAPES, CURVE_SHIFTS, CURVE_SPREADS, CURVE_TERMS, FED_LEANS,
  curveChange, curveFrom, curveShape, fedLean, formatBp, formatCurveDate, monthsBefore
} from '#shared/utils/curve'
import type { CurvePoint, CurveSpread, Reading, YieldCurve } from '#shared/utils/curve'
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
      dates: { latest: '2026-12-23', month: '2026-11-23', year: '2025-12-23' },
      spreads: [{
        id: '10y3m', long: '10Y', short: '3M', reads: 'recession gauge',
        // Not 0.41999999999999993.
        latest: 0.42, month: 0.25, year: -0.6,
        // Oldest first: a year ago, a month ago, yesterday, the latest day.
        history: [-0.6, 0.25, 0.42, 0.42],
        days: 4,
        daysBelow: 1,
        since: '2026-11-23'
      }, {
        id: '30y10y', long: '30Y', short: '10Y', reads: 'long end',
        latest: 0.39, month: 0.35, year: 0.3,
        history: [0.3, 0.35, 0.39, 0.39],
        days: 4,
        daysBelow: 0
      }]
    })
  })

  it('takes the reading before a day that had none, if it is within the week', () => {
    // A month before falls on a Sunday; a year before, in a fortnight with no readings.
    const readings: Reading[] = [{ date: '2026-12-21', value: 5 }, { date: '2026-11-20', value: 4.9 }, { date: '2025-12-05', value: 4.5 }]
    expect(curveFrom(new Map([['DGS10', readings]]))).toEqual({
      points: [{ term: '10Y', latest: 5, month: 4.9 }],
      dates: { latest: '2026-12-21', month: '2026-11-20' },
      spreads: []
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

/** A year of week days up to 2026-12-23, newest first, each with the figure `at` gives its
 *  place in the run (0 the newest). */
function daily(at: (i: number) => number, days = 250): Reading[] {
  const out: Reading[] = []
  for (let day = Date.UTC(2026, 11, 23); out.length < days; day -= 86_400_000) {
    const weekday = new Date(day).getUTCDay()
    if (weekday !== 0 && weekday !== 6) out.push({ date: new Date(day).toISOString().slice(0, 10), value: at(out.length) })
  }
  return out
}

describe('a spread', () => {
  it('is the long term less the short one, on each line', () => {
    const curve = curveFrom(new Map([['DGS10', term(5.02, 4.95, 4.6)], ['DGS2', term(4.85, 4.9, 3.8)], ['DGS3MO', term(4.6, 4.7, 5.2)]]))!
    expect(curve.spreads.map(spread => [spread.id, spread.latest, spread.month, spread.year])).toEqual([
      ['10y3m', 0.42, 0.25, -0.6],
      ['10y2y', 0.17, 0.05, 0.8],
      ['2y3m', 0.25, 0.2, -1.4]
    ])
  })

  it('is left out when either of its terms has no latest reading', () => {
    const behind: Reading[] = [{ date: '2026-11-23', value: 4.1 }]
    const curve = curveFrom(new Map([['DGS10', term(5.02, 4.95, 4.6)], ['DGS2', behind], ['DGS30', term(5.41, 5.3, 4.9)]]))!
    expect(curve.spreads.map(spread => spread.id)).toEqual(['30y10y'])
  })

  it('says since when it has been on its side of zero, if it crossed within the year', () => {
    // Below zero until thirty trading days ago, above since.
    const crossed = curveFrom(new Map([['DGS10', daily(() => 5)], ['DGS3MO', daily(i => (i < 30 ? 4.5 : 5.2))]]))!.spreads[0]!
    expect(crossed.latest).toBe(0.5)
    expect(crossed.since).toBe(daily(() => 0)[29]!.date)
    expect(crossed.daysBelow).toBe(crossed.days - 30)

    const never = curveFrom(new Map([['DGS10', daily(() => 5)], ['DGS3MO', daily(() => 4.5)]]))!.spreads[0]!
    expect(never.since).toBeUndefined()
    expect(never.daysBelow).toBe(0)

    // Exactly zero is not inverted: it does not end a run above.
    const touched = curveFrom(new Map([['DGS10', daily(() => 5)], ['DGS3MO', daily(i => (i === 10 ? 5 : 4.5))]]))!.spreads[0]!
    expect(touched.since).toBeUndefined()
  })

  it('counts only the year behind the latest day, and only the days both terms were read', () => {
    const ten = daily(() => 5, 300)
    const bills = daily(() => 4.5, 300).filter((_, i) => i !== 3)
    const spread = curveFrom(new Map([['DGS10', ten], ['DGS3MO', bills]]))!.spreads[0]!
    const inYear = ten.filter(reading => reading.date >= '2025-12-23').length
    expect(inYear).toBeLessThan(300)
    expect(spread.days).toBe(inYear - 1)
  })

  it('thins its history to a sparkline\'s worth, ending on the latest day', () => {
    const spread = curveFrom(new Map([['DGS10', daily(i => 5 + i / 1000)], ['DGS3MO', daily(() => 4)]]))!.spreads[0]!
    expect(spread.days).toBeGreaterThan(200)
    expect(spread.history.length).toBeLessThanOrEqual(60)
    expect(spread.history.length).toBeGreaterThan(30)
    expect(spread.history.at(-1)).toBe(spread.latest)
    // Oldest first: the gap was widest a year ago.
    expect(spread.history[0]).toBeGreaterThan(spread.history.at(-1)!)
  })
})

const spreadsOf = (gaps: Partial<Record<CurveSpread['id'], number>>) => ({
  spreads: Object.entries(gaps).map(([id, latest]) => ({ ...CURVE_SPREADS.find(def => def.id === id)!, latest, history: [], days: 0, daysBelow: 0 }) as CurveSpread)
})

describe('curveShape', () => {
  it('goes by where the 10Y stands against the 3M bill and the 2Y', () => {
    expect(curveShape(spreadsOf({ '10y3m': 1.2, '10y2y': 0.6 }))).toBe('normal')
    expect(curveShape(spreadsOf({ '10y3m': 2.5, '10y2y': 1.4 }))).toBe('steep')
    expect(curveShape(spreadsOf({ '10y3m': 0.24, '10y2y': 0.1 }))).toBe('flat')
    expect(curveShape(spreadsOf({ '10y3m': 0, '10y2y': 0 }))).toBe('flat')
    expect(curveShape(spreadsOf({ '10y3m': -0.3, '10y2y': 0.2 }))).toBe('front')
    expect(curveShape(spreadsOf({ '10y3m': 0.3, '10y2y': -0.2 }))).toBe('middle')
    expect(curveShape(spreadsOf({ '10y3m': -1.1, '10y2y': -0.4 }))).toBe('inverted')
  })

  it('makes do with one of the two, and has no reading with neither', () => {
    expect(curveShape(spreadsOf({ '10y2y': -0.4 }))).toBe('inverted')
    expect(curveShape(spreadsOf({ '10y3m': 0.9 }))).toBe('normal')
    expect(curveShape(spreadsOf({ '30y10y': 0.4 }))).toBeNull()
    expect(curveShape({ spreads: [] })).toBeNull()
  })
})

describe('fedLean', () => {
  it('reads the 2Y against the 3M bill, and calls a tenth of a point either way a hold', () => {
    expect(fedLean(spreadsOf({ '2y3m': -0.4 }))).toBe('cuts')
    expect(fedLean(spreadsOf({ '2y3m': 0.25 }))).toBe('rises')
    expect(fedLean(spreadsOf({ '2y3m': 0.1 }))).toBe('hold')
    expect(fedLean(spreadsOf({ '2y3m': -0.1 }))).toBe('hold')
    expect(fedLean(spreadsOf({ '10y2y': 0.5 }))).toBeNull()
  })
})

describe('curveChange', () => {
  /** A curve whose 2Y and 10Y moved by this much, in points, over the month. */
  const movedBy = (short: number, long: number): { points: CurvePoint[] } => ({
    points: [{ term: '2Y', latest: 4 + short, month: 4 }, { term: '10Y', latest: 5 + long, month: 5 }]
  })

  it('names the move by which end did more, and which way yields went', () => {
    expect(curveChange(movedBy(-0.3, -0.1), 'month')).toEqual({ shift: 'bull-steepening', short: -0.3, long: -0.1 })
    expect(curveChange(movedBy(0.1, 0.3), 'month')?.shift).toBe('bear-steepening')
    expect(curveChange(movedBy(-0.1, -0.3), 'month')?.shift).toBe('bull-flattening')
    expect(curveChange(movedBy(0.3, 0.1), 'month')?.shift).toBe('bear-flattening')
    expect(curveChange(movedBy(-0.2, 0.2), 'month')?.shift).toBe('steepening-twist')
    expect(curveChange(movedBy(0.2, -0.2), 'month')?.shift).toBe('flattening-twist')
    // One end still, the other moving, is no twist.
    expect(curveChange(movedBy(0, 0.2), 'month')?.shift).toBe('bear-steepening')
    expect(curveChange(movedBy(0, -0.2), 'month')?.shift).toBe('bull-flattening')
  })

  it('calls both ends moving together a shift, and under five basis points no move', () => {
    expect(curveChange(movedBy(0.5, 0.52), 'month')?.shift).toBe('up')
    expect(curveChange(movedBy(-0.4, -0.38), 'month')?.shift).toBe('down')
    expect(curveChange(movedBy(0.02, -0.02), 'month')?.shift).toBe('still')
    expect(curveChange(movedBy(0, 0), 'month')?.shift).toBe('still')
  })

  it('has nothing to say without both terms on both lines', () => {
    expect(curveChange(movedBy(0.1, 0.1), 'year')).toBeNull()
    expect(curveChange({ points: [{ term: '10Y', latest: 5, month: 4.9 }] }, 'month')).toBeNull()
    expect(curveChange({ points: [] }, 'month')).toBeNull()
  })
})

describe('what the readings say', () => {
  it('has a name and a sentence for every shape, lean and move', () => {
    for (const texts of [CURVE_SHAPES, FED_LEANS, CURVE_SHIFTS]) {
      for (const [key, text] of Object.entries(texts)) {
        expect(text.title, key).toBeTruthy()
        expect(text.meaning, key).toMatch(/\.$/)
      }
    }
  })

  it('writes a difference of yields in whole basis points, signed', () => {
    expect(formatBp(0.12)).toBe('+12 bp')
    expect(formatBp(-1.46)).toBe('−146 bp')
    expect(formatBp(0.004)).toBe('0 bp')
    expect(formatBp(-0.004)).toBe('0 bp')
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
  const curve = (value: number): YieldCurve => ({ points: [{ term: '10Y', latest: value }], dates: { latest: '2026-12-23' }, spreads: [] })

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
