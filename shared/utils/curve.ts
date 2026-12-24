// The Treasury yield curve: what the government pays to borrow for a month, a year, thirty
// years, drawn as one line, with the same line from a month and a year before it for how it has
// moved. The yields are the Treasury's own daily figures, read from FRED.

export interface CurveTerm {
  /** How the term is written on the axis: `3M`, `10Y`. */
  term: string
  /** The FRED series of its daily yield. */
  series: string
}

/** The terms the Treasury quotes, shortest first. */
export const CURVE_TERMS: readonly CurveTerm[] = [
  { term: '1M', series: 'DGS1MO' },
  { term: '3M', series: 'DGS3MO' },
  { term: '6M', series: 'DGS6MO' },
  { term: '1Y', series: 'DGS1' },
  { term: '2Y', series: 'DGS2' },
  { term: '3Y', series: 'DGS3' },
  { term: '5Y', series: 'DGS5' },
  { term: '7Y', series: 'DGS7' },
  { term: '10Y', series: 'DGS10' },
  { term: '20Y', series: 'DGS20' },
  { term: '30Y', series: 'DGS30' }
]

/** The three lines, newest first. */
export const CURVE_LINES = ['latest', 'month', 'year'] as const
export type CurveLine = typeof CURVE_LINES[number]

/** One term's yields, in percent; a line is left out where the term had no reading for it. */
export type CurvePoint = { term: string } & Partial<Record<CurveLine, number>>

export interface YieldCurve {
  /** In the order of CURVE_TERMS; a term with no reading at all is not there. */
  points: CurvePoint[]
  /** The day each line is for (`2026-12-23`): the latest reading, and the readings nearest a
   *  month and a year before it. A line nothing was read for has no date. */
  dates: Partial<Record<CurveLine, string>>
}

export interface CurveResponse {
  curve: YieldCurve | null
  /** False when there is no feed to ask (no key set): there is no made-up curve. */
  available: boolean
  fetchedAt: number
}

/** A reading of a daily series: its day (`2026-12-23`) and its figure. */
export interface Reading {
  date: string
  value: number
}

const DAY_MS = 24 * 60 * 60_000
/** A reading this many days before the day asked about still stands for it: a long weekend, a
 *  holiday week. Older than that, the term has no figure for the line. */
const NEAR_DAYS = 7

const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`)

/** The same day of the month, `months` earlier (`2026-12-23` → `2026-11-23`); a day the earlier
 *  month does not have is its last (`2026-03-31` → `2026-02-28`). */
export function monthsBefore(date: string, months: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1 - months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10)
}

/** The newest reading on or before `date`, if it is near enough to stand for it. `readings` are
 *  newest first. */
function readingAt(readings: readonly Reading[], date: string): Reading | undefined {
  const found = readings.find(reading => reading.date <= date)
  return found && dayOf(date) - dayOf(found.date) <= NEAR_DAYS * DAY_MS ? found : undefined
}

/** The curve from each term's readings (newest first), by series. The latest line is the day of
 *  the newest reading any term has; the others are counted back from it. Null when nothing was
 *  read at all. */
export function curveFrom(readings: ReadonlyMap<string, readonly Reading[]>): YieldCurve | null {
  const newest = [...readings.values()].flatMap(list => list[0]?.date ?? []).sort().at(-1)
  if (!newest) return null
  const asked: Record<CurveLine, string> = { latest: newest, month: monthsBefore(newest, 1), year: monthsBefore(newest, 12) }

  const dates: YieldCurve['dates'] = {}
  const points: CurvePoint[] = []
  for (const { term, series } of CURVE_TERMS) {
    const point: CurvePoint = { term }
    for (const line of CURVE_LINES) {
      const reading = readingAt(readings.get(series) ?? [], asked[line])
      if (!reading) continue
      point[line] = reading.value
      // The day the line is for is the newest any term was read on: they are all read together.
      if (!dates[line] || reading.date > dates[line]) dates[line] = reading.date
    }
    if (CURVE_LINES.some(line => point[line] !== undefined)) points.push(point)
  }
  return points.length ? { points, dates } : null
}

const SHORT_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const LONG_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })

/** `2026-12-23` → `Dec 23`, or with `year`, `Dec 23, 2026`. A calendar date, read back in UTC:
 *  the same day for every reader. */
export function formatCurveDate(date: string, year = false): string {
  const at = dayOf(date)
  return Number.isNaN(at) ? '' : (year ? LONG_DAY : SHORT_DAY).format(at)
}
