// The Treasury yield curve: what the government pays to borrow for a month, a year, thirty
// years, drawn as one line, with the same line from a month and a year before it for how it has
// moved. The yields are the Treasury's own daily figures, read from FRED.
//
// Then what the line says: the gaps between its terms that are read for something (10Y less 3M,
// 10Y less 2Y), its shape, and how it has moved, each with the sentence that is the usual
// reading of it. The sentences are how such a curve is conventionally read, not a forecast.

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

/** A gap between two terms that is read for something. */
export interface CurveSpreadDef {
  id: string
  /** The two terms, as CURVE_TERMS writes them: the gap is the long one's yield less the short
   *  one's. */
  long: string
  short: string
  /** What the gap is read for, in a couple of words. */
  reads: string
}

export const CURVE_SPREADS = [
  // The one the New York Fed's recession model uses.
  { id: '10y3m', long: '10Y', short: '3M', reads: 'recession gauge' },
  // The one the news quotes (and the T10Y2Y tile).
  { id: '10y2y', long: '10Y', short: '2Y', reads: 'headline gap' },
  // A 2Y pays about what the Fed's rate is expected to average over two years.
  { id: '2y3m', long: '2Y', short: '3M', reads: 'Fed ahead' },
  { id: '30y10y', long: '30Y', short: '10Y', reads: 'long end' }
] as const satisfies readonly CurveSpreadDef[]

export type CurveSpreadId = typeof CURVE_SPREADS[number]['id']

export interface CurveSpread extends CurveSpreadDef {
  id: CurveSpreadId
  /** The gap on each line, in percentage points; a spread whose terms have no latest reading is
   *  not there at all. */
  latest: number
  month?: number
  year?: number
  /** The gap day by day over the year read, oldest first, thinned to a sparkline's worth. */
  history: number[]
  /** How many of the year's days it was read on, and on how many of those it was below zero. */
  days: number
  daysBelow: number
  /** The first day of its present run above or below zero, when it crossed within the year
   *  read. Without one it has been on the side it is on all year. */
  since?: string
}

export interface YieldCurve {
  /** In the order of CURVE_TERMS; a term with no reading at all is not there. */
  points: CurvePoint[]
  /** The day each line is for (`2026-12-23`): the latest reading, and the readings nearest a
   *  month and a year before it. A line nothing was read for has no date. */
  dates: Partial<Record<CurveLine, string>>
  /** In the order of CURVE_SPREADS. */
  spreads: CurveSpread[]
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
  if (!points.length) return null

  const spreads = CURVE_SPREADS.flatMap(def => spreadFrom(def, points, readings, asked.year) ?? [])
  return { points, dates, spreads }
}

/** Differences of yields, without the binary dust (5.02 - 4.85 = 0.16999…). */
const gap = (long: number, short: number) => Number((long - short).toFixed(2))

/** The most points a spread's history is sent as: a sparkline is a hundred units wide. */
const HISTORY_POINTS = 60

const seriesOf = (term: string) => CURVE_TERMS.find(t => t.term === term)?.series

/** One spread: its gap on each line, and day by day since `from` for its history. Nothing when
 *  either of its terms is missing from the latest line. */
function spreadFrom(def: typeof CURVE_SPREADS[number], points: readonly CurvePoint[], readings: ReadonlyMap<string, readonly Reading[]>, from: string): CurveSpread | undefined {
  const long = points.find(point => point.term === def.long)
  const short = points.find(point => point.term === def.short)
  if (long?.latest === undefined || short?.latest === undefined) return undefined

  // Newest first, the days both terms were read on.
  const shortOn = new Map((readings.get(seriesOf(def.short) ?? '') ?? []).map(reading => [reading.date, reading.value]))
  const daily = (readings.get(seriesOf(def.long) ?? '') ?? []).flatMap((reading) => {
    const other = shortOn.get(reading.date)
    return other === undefined || reading.date < from ? [] : { date: reading.date, value: gap(reading.value, other) }
  })

  // Zero is not inverted: the run is of days below it, or of days at or above it.
  const below = (day: { value: number }) => day.value < 0
  const crossed = daily.findIndex(day => below(day) !== below(daily[0]!))
  const since = crossed > 0 ? daily[crossed - 1]!.date : undefined

  // Every nth day, counted back from the newest so that the line ends on it.
  const step = Math.ceil(daily.length / HISTORY_POINTS)
  const history = daily.filter((_, i) => i % step === 0).map(day => day.value).reverse()

  return {
    ...def,
    latest: gap(long.latest, short.latest),
    ...(long.month !== undefined && short.month !== undefined ? { month: gap(long.month, short.month) } : {}),
    ...(long.year !== undefined && short.year !== undefined ? { year: gap(long.year, short.year) } : {}),
    history,
    days: daily.length,
    daysBelow: daily.filter(below).length,
    ...(since ? { since } : {})
  }
}

/** The shape of the latest line, by where the 10Y stands against the 3M bill and the 2Y. */
export type CurveShape = 'steep' | 'normal' | 'flat' | 'front' | 'middle' | 'inverted'

/** A 10Y less than this much over the 3M is a flat curve, in points. */
const FLAT_UNDER = 0.25
/** And one this much over it is a steep one: the gap has averaged about a point and a half. */
const STEEP_FROM = 2.5

export function curveShape(curve: Pick<YieldCurve, 'spreads'>): CurveShape | null {
  const bills = curve.spreads.find(spread => spread.id === '10y3m')?.latest
  const twos = curve.spreads.find(spread => spread.id === '10y2y')?.latest
  // One of the two is enough to say which way it slopes; neither is no reading.
  const front = bills ?? twos
  const middle = twos ?? bills
  if (front === undefined || middle === undefined) return null
  if (front < 0 && middle < 0) return 'inverted'
  if (front < 0) return 'front'
  if (middle < 0) return 'middle'
  if (front < FLAT_UNDER) return 'flat'
  return front >= STEEP_FROM ? 'steep' : 'normal'
}

/** What each shape is called, and the usual reading of it. */
export const CURVE_SHAPES: Record<CurveShape, { title: string, meaning: string }> = {
  normal: {
    title: 'Upward',
    meaning: 'Lending for longer pays more, which is the usual shape: lenders are paid for the wait and for what inflation might do meanwhile. Nothing in it says rates are about to fall.'
  },
  steep: {
    title: 'Steep',
    meaning: 'Long yields stand well above short ones. A curve looks like this when the Fed is holding short rates low, as early in a recovery, or when lenders ask a lot more to lend long: for inflation, or for how much the government will borrow.'
  },
  flat: {
    title: 'Flat',
    meaning: 'Lending for ten years pays barely more than lending for three months. A curve goes flat late in a run of rate rises, as short rates climb to meet long ones. From here it either steepens again or inverts.'
  },
  front: {
    title: 'Inverted at the short end',
    meaning: 'Bills pay more than the 10-year, though the 10-year is above the 2-year. Short rates are held high while the market expects them lower: where a curve stands on its way into a full inversion, or out of one.'
  },
  middle: {
    title: 'Inverted in the middle',
    meaning: 'The 2-year pays more than the 10-year while bills pay less than either. The market expects short rates to go up from here and to come down again after.'
  },
  inverted: {
    title: 'Inverted',
    meaning: 'Short money pays more than long. Lenders take less for ten years than for three months only when they expect rates to fall, and rates mostly fall because the economy has weakened. This is the shape that has come before recessions.'
  }
}

/** Which way the market leans on the Fed: the 2Y against the 3M bill. */
export type FedLean = 'cuts' | 'hold' | 'rises'

/** Within this much of each other, in points, the two say the same. */
const LEAN_OVER = 0.1

export function fedLean(curve: Pick<YieldCurve, 'spreads'>): FedLean | null {
  const ahead = curve.spreads.find(spread => spread.id === '2y3m')?.latest
  if (ahead === undefined) return null
  return ahead < -LEAN_OVER ? 'cuts' : ahead > LEAN_OVER ? 'rises' : 'hold'
}

export const FED_LEANS: Record<FedLean, { title: string, meaning: string }> = {
  cuts: {
    title: 'Cuts expected',
    meaning: 'The 2-year pays less than the 3-month bill. A 2-year pays about what the Fed\'s rate is expected to average over two years, so the market expects that rate to come down.'
  },
  hold: {
    title: 'No move expected',
    meaning: 'The 2-year and the 3-month bill pay about the same. A 2-year pays about what the Fed\'s rate is expected to average over two years, so the market expects that rate to stay near where it is.'
  },
  rises: {
    title: 'No cuts expected',
    meaning: 'The 2-year pays more than the 3-month bill. A 2-year pays about what the Fed\'s rate is expected to average over two years, so the market expects that rate to stay where it is or go higher, not lower.'
  }
}

/** How the curve has moved since an earlier line, by what the 2Y and the 10Y did. */
export type CurveShift
  = | 'bull-steepening' | 'bear-steepening' | 'steepening-twist'
    | 'bull-flattening' | 'bear-flattening' | 'flattening-twist'
    | 'up' | 'down' | 'still'

export interface CurveChange {
  shift: CurveShift
  /** How far the 2Y and the 10Y have moved since the line, in percentage points. */
  short: number
  long: number
}

/** A move smaller than this, in points, is no move: five basis points. */
const MOVED_OVER = 0.05

/** How the latest line differs from the one a month or a year before. Null when either line
 *  lacks the 2Y or the 10Y. */
export function curveChange(curve: Pick<YieldCurve, 'points'>, since: Exclude<CurveLine, 'latest'>): CurveChange | null {
  const two = curve.points.find(point => point.term === '2Y')
  const ten = curve.points.find(point => point.term === '10Y')
  const twoThen = two?.[since]
  const tenThen = ten?.[since]
  if (two?.latest === undefined || ten?.latest === undefined || twoThen === undefined || tenThen === undefined) return null
  const short = gap(two.latest, twoThen)
  const long = gap(ten.latest, tenThen)
  const widened = gap(long, short)
  const level = (short + long) / 2

  let shift: CurveShift
  if (Math.abs(widened) < MOVED_OVER) shift = Math.abs(level) < MOVED_OVER ? 'still' : level > 0 ? 'up' : 'down'
  else if (widened > 0) shift = short < 0 && long > 0 ? 'steepening-twist' : level > 0 ? 'bear-steepening' : 'bull-steepening'
  else shift = short > 0 && long < 0 ? 'flattening-twist' : level > 0 ? 'bear-flattening' : 'bull-flattening'
  return { shift, short, long }
}

/** What each move is called, and the usual reading of it. */
export const CURVE_SHIFTS: Record<CurveShift, { title: string, meaning: string }> = {
  'bull-steepening': { title: 'Bull steepening', meaning: 'Yields fell, short ones most: the market has moved toward Fed cuts.' },
  'bear-steepening': { title: 'Bear steepening', meaning: 'Yields rose, long ones most: lenders are asking more to lend long, for inflation, for the government\'s borrowing or for stronger growth.' },
  'steepening-twist': { title: 'Steepening twist', meaning: 'Short yields fell while long ones rose: cuts expected sooner, and more asked for lending long.' },
  'bull-flattening': { title: 'Bull flattening', meaning: 'Yields fell, long ones most: the market has marked down growth and inflation further out, or has run to safety.' },
  'bear-flattening': { title: 'Bear flattening', meaning: 'Yields rose, short ones most: the market has moved toward a tighter Fed, or toward cuts coming later.' },
  'flattening-twist': { title: 'Flattening twist', meaning: 'Short yields rose while long ones fell: a tighter Fed now, and less growth or inflation expected after it.' },
  'up': { title: 'Higher all along', meaning: 'Short and long yields rose by about the same: borrowing costs more at every term, and the slope is what it was.' },
  'down': { title: 'Lower all along', meaning: 'Short and long yields fell by about the same: borrowing costs less at every term, and the slope is what it was.' },
  'still': { title: 'Little changed', meaning: 'The 2-year and the 10-year are within a few basis points of where they were.' }
}

/** A difference of yields in basis points, signed: `+12 bp`, `−3 bp`, `0 bp`. */
export function formatBp(points: number): string {
  const bp = Math.round(points * 100)
  // A real minus sign, as the tiles write it.
  return `${bp > 0 ? '+' : bp < 0 ? '−' : ''}${Math.abs(bp)} bp`
}

const SHORT_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const LONG_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })

/** `2026-12-23` → `Dec 23`, or with `year`, `Dec 23, 2026`. A calendar date, read back in UTC:
 *  the same day for every reader. */
export function formatCurveDate(date: string, year = false): string {
  const at = dayOf(date)
  return Number.isNaN(at) ? '' : (year ? LONG_DAY : SHORT_DAY).format(at)
}
