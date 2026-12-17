// Rates and inflation from FRED, the Federal Reserve Bank of St. Louis's data service: one
// request per series to /series/observations, newest first.
//
//   { "observations": [ { "date": "2026-12-16", "value": "4.39" }, { "date": "2026-12-15", "value": "." }, … ] }
//
// A day with no reading (a holiday) is a "." and is skipped. The latest reading is the figure,
// the one before it what the move is measured from, and the run of them the sparkline. These are
// daily or monthly series, so a reading is held for an hour.
import { instrumentFor } from '#shared/utils/instruments'
import type { Quote } from '#shared/utils/quotes'
import type { QuoteFeed } from './quoteProvider'

const ENDPOINT = 'https://api.stlouisfed.org/fred/series/observations'
const TTL_MS = 60 * 60_000
const TIMEOUT_MS = 8_000
/** Enough readings for the sparkline, with room for the days that have none. */
const LIMIT = 40
const SPARK_POINTS = 30

interface FredObservation {
  date: string
  value: string
}

/** Sums and differences of decimals, without the binary dust (4.39 - 4.38 = 0.009999…). */
const tidy = (value: number, places = 4) => Number(value.toFixed(places))

/** The decimals a figure worked out by FRED is quoted to: inflation, a year's change in an index,
 *  comes as 3.7325 and is published, and shown here, as 3.7. */
const WORKED_OUT_PLACES = 1

/** FRED's observations (newest first) as a quote, or null when none of them is a reading. With
 *  `places`, the figure and the one before it are rounded to that many decimals first, so the
 *  move is the one between the figures as shown (3.7 to 3.7: none) and not between their tails. */
export function fromFred(symbol: string, observations: readonly FredObservation[] | null | undefined, places = 4): Quote | null {
  const readings = (observations ?? [])
    .map(o => ({ at: Date.parse(`${o.date}T00:00:00Z`), value: Number(o.value) }))
    // Number('.') is NaN: the day had no reading.
    .filter(r => Number.isFinite(r.value) && Number.isFinite(r.at))
  const latest = readings[0]
  if (!latest) return null
  const previous = readings[1]
  return {
    symbol,
    last: tidy(latest.value, places),
    change: previous ? tidy(tidy(latest.value, places) - tidy(previous.value, places)) : 0,
    ...(previous ? { previousClose: tidy(previous.value, places) } : {}),
    spark: readings.slice(0, SPARK_POINTS).map(r => tidy(r.value)).reverse(),
    asOf: latest.at
  }
}

export function fredFeed(apiKey: string, fetcher: typeof fetch = fetch): QuoteFeed {
  async function one(symbol: string): Promise<Quote | null> {
    const { fred } = instrumentFor(symbol)
    if (!fred) return null
    const query = new URLSearchParams({
      series_id: fred.series,
      api_key: apiKey,
      file_type: 'json',
      sort_order: 'desc',
      limit: String(LIMIT),
      ...(fred.units ? { units: fred.units } : {})
    })
    try {
      const response = await fetcher(`${ENDPOINT}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!response.ok) return null
      const body = await response.json() as { observations?: FredObservation[] }
      return fromFred(symbol, body.observations, fred.units ? WORKED_OUT_PLACES : undefined)
    }
    catch {
      return null
    }
  }

  return {
    id: 'fred',
    ttlMs: TTL_MS,
    async quotes(symbols) {
      return (await Promise.all(symbols.map(one))).filter(q => q !== null)
    }
  }
}
