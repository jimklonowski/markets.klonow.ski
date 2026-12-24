// The Treasury yield curve from FRED: one request per term for a little over a year of its daily
// yield, which holds the latest reading and the ones a month and a year before it. Eleven
// requests, held for an hour (the yields are published once a day), per Worker instance.
import { CURVE_TERMS, curveFrom } from '#shared/utils/curve'
import type { Reading, YieldCurve } from '#shared/utils/curve'
import { fredObservations } from './fredFeed'
import type { FredObservation } from './fredFeed'

const DAY_MS = 24 * 60 * 60_000
/** A year, and room for the reading before a year ago to be a week old. */
const SPAN_DAYS = 380
/** More than the days in the span: a day with no reading is a row too. */
const LIMIT = 400
const TTL_MS = 60 * 60_000
/** How long a curve FRED can no longer refresh is still better than none. */
const STALE_MS = 24 * 60 * 60_000
/** Fewer terms than this is not a curve. */
const MIN_TERMS = 6

/** FRED's observations as readings: a day with none (a holiday, a ".") is skipped. */
export function readingsFromFred(observations: readonly FredObservation[] | null | undefined): Reading[] {
  return (observations ?? []).flatMap((observation) => {
    const value = Number(observation?.value)
    return typeof observation?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(observation.date) && observation.value !== '' && Number.isFinite(value)
      ? { date: observation.date, value }
      : []
  }).sort((a, b) => b.date.localeCompare(a.date))
}

/** The curve as of now, or null when FRED answered for too few terms to draw one. */
export async function fredCurve(apiKey: string, now: number, fetcher: typeof fetch = fetch): Promise<YieldCurve | null> {
  const from = new Date(now - SPAN_DAYS * DAY_MS).toISOString().slice(0, 10)
  const answers = await Promise.all(CURVE_TERMS.map(async ({ series }) => {
    const observations = await fredObservations(apiKey, series, { limit: String(LIMIT), observation_start: from }, fetcher)
    return [series, readingsFromFred(observations)] as const
  }))
  const curve = curveFrom(new Map(answers))
  return curve && curve.points.filter(point => point.latest !== undefined).length >= MIN_TERMS ? curve : null
}

let kept: { curve: YieldCurve, storedAt: number } | undefined

/** The curve: from memory while it is fresh, else from `load`; and when `load` has none, the
 *  last one it gave, if that is not too old. */
export async function cachedCurve(now: number, load: () => Promise<YieldCurve | null>): Promise<YieldCurve | null> {
  if (kept && now - kept.storedAt < TTL_MS) return kept.curve
  const curve = await load()
  if (curve) {
    kept = { curve, storedAt: now }
    return curve
  }
  if (kept && now - kept.storedAt < STALE_MS) return kept.curve
  kept = undefined
  return null
}
