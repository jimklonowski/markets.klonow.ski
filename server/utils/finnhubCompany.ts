// A company's slow facts from Finnhub, three requests for one symbol:
//
//   /stock/profile2?symbol=NVDA        { "name": "NVIDIA Corp", "finnhubIndustry": "Semiconductors",
//                                        "marketCapitalization": 3480123.4, … }   (millions)
//   /stock/metric?symbol=NVDA&metric=all   { "metric": { "52WeekHigh": 153.13, "52WeekLow": 86.62,
//                                        "beta": 1.72, "peTTM": 54.2, "13WeekPriceReturnDaily": 8.1, … } }
//   /calendar/earnings?symbol=NVDA&from=…&to=…   { "earningsCalendar": [ { "date": "2027-02-24",
//                                        "hour": "amc", "epsEstimate": 0.89, … } ] }
//
// Any of the three may fail: the facts are then what the others gave, marked incomplete so they
// are asked for again soon. One the plan does not include (a 403) is simply not there, and that
// is not asked again until the rest is. A name and an
// industry are someone else's text, so each is cut to one short line before it is passed on.
import { RETURN_SPANS } from '#shared/utils/company'
import type { CompanyFacts, EarningsHour, NextEarnings, PriceReturn, ReturnSpan } from '#shared/utils/company'
import { newYorkDate } from '#shared/utils/marketClock'
import { finnhubBudget } from './finnhubFeed'
import type { CallBudget } from './finnhubFeed'

const ENDPOINT = 'https://finnhub.io/api/v1'
const TIMEOUT_MS = 6_000
const DAY_MS = 24 * 60 * 60_000
/** How far ahead a report is looked for: a quarter and some. */
const EARNINGS_DAYS = 120
const MAX_NAME = 80
/** The most names asked for at once: they go out beside a board's worth of quotes, and the two
 *  together must stay under the feed's limit for one second. */
const NAMES_AT_ONCE = 10
const MAX_INDUSTRY = 48

type Fields = Record<string, unknown>

const fields = (value: unknown): Fields | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : null)
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
const positive = (value: unknown) => {
  const n = number(value)
  return n !== undefined && n > 0 ? n : undefined
}

/** The first of the names that holds a figure `read` accepts: the feed has renamed its metrics
 *  before, and says the same thing under more than one. */
function first(from: Fields, names: readonly string[], read: (value: unknown) => number | undefined): number | undefined {
  for (const name of names) {
    const found = read(from[name])
    if (found !== undefined) return found
  }
  return undefined
}

/** One line of plain text, no longer than `max`. */
function line(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.replace(/\s+/g, ' ').trim()
  if (!text) return undefined
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** Left out of an object when it has no value, so a missing fact is a missing key. */
const some = <K extends string, V>(key: K, value: V | undefined) => (value === undefined ? {} : { [key]: value } as Record<K, V>)

/** Millions, as the feed counts a market value, in units. */
const millions = (value: unknown) => {
  const n = positive(value)
  return n === undefined ? undefined : n * 1e6
}

export function fromFinnhubProfile(body: unknown): Pick<CompanyFacts, 'name' | 'industry' | 'marketCap'> {
  const profile = fields(body)
  if (!profile) return {}
  return {
    ...some('name', line(profile.name, MAX_NAME)),
    // "N/A" is the feed's own blank.
    ...some('industry', [line(profile.finnhubIndustry, MAX_INDUSTRY)].find(text => text && text.toUpperCase() !== 'N/A')),
    ...some('marketCap', millions(profile.marketCapitalization))
  }
}

const RETURN_FIELDS: Record<ReturnSpan, string> = {
  '5D': '5DayPriceReturnDaily',
  '13W': '13WeekPriceReturnDaily',
  '26W': '26WeekPriceReturnDaily',
  'YTD': 'yearToDatePriceReturnDaily',
  '52W': '52WeekPriceReturnDaily'
}

export function fromFinnhubMetric(body: unknown): Omit<CompanyFacts, 'symbol' | 'name' | 'industry' | 'earnings'> {
  const metric = fields(fields(body)?.metric)
  if (!metric) return { returns: [] }
  const low52 = positive(metric['52WeekLow'])
  const high52 = positive(metric['52WeekHigh'])
  const returns: PriceReturn[] = RETURN_SPANS.flatMap((span) => {
    const pct = number(metric[RETURN_FIELDS[span]])
    return pct === undefined ? [] : { span, pct }
  })
  return {
    ...some('marketCap', millions(metric.marketCapitalization)),
    // A price over a loss is not a multiple anyone reads: only a positive one is kept.
    ...some('pe', first(metric, ['peTTM', 'peBasicExclExtraTTM', 'peExclExtraTTM', 'peNormalizedAnnual'], positive)),
    ...some('beta', number(metric.beta)),
    ...some('dividendYield', first(metric, ['dividendYieldIndicatedAnnual', 'currentDividendYieldTTM'], positive)),
    // Half a range is no range.
    ...(low52 !== undefined && high52 !== undefined && high52 >= low52 ? { low52, high52 } : {}),
    returns
  }
}

const HOURS: Record<string, EarningsHour> = { bmo: 'before', amc: 'after', dmh: 'during' }

/** The feed's code for when in the day a report comes; undefined for one it does not say. */
export const earningsHour = (code: unknown): EarningsHour | undefined => (typeof code === 'string' && Object.hasOwn(HOURS, code) ? HOURS[code] : undefined)

/** The hour of a report further off than this is not passed on: until a company confirms, the
 *  feed fills in "after the close", for ones that always report before the open as well. */
const HOUR_KNOWN_DAYS = 14

/** The symbol's next report on or after `today` (`2026-12-24`), from the calendar's list. */
export function fromFinnhubEarnings(body: unknown, symbol: string, today: string): NextEarnings | undefined {
  const list = fields(body)?.earningsCalendar
  if (!Array.isArray(list)) return undefined
  const due: { date: string, row: Fields }[] = []
  for (const raw of list) {
    const row = fields(raw)
    const date = row?.date
    if (row && row.symbol === symbol && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today) due.push({ date, row })
  }
  const next = due.sort((a, b) => a.date.localeCompare(b.date))[0]
  if (!next) return undefined
  return {
    date: next.date,
    ...some('hour', Date.parse(next.date) - Date.parse(today) <= HOUR_KNOWN_DAYS * DAY_MS ? earningsHour(next.row.hour) : undefined),
    ...some('epsEstimate', number(next.row.epsEstimate))
  }
}

/** `2026-12-17`, the form Finnhub takes a date in. */
const isoDate = (at: number) => new Date(at).toISOString().slice(0, 10)

export interface CompanyAnswer {
  facts: CompanyFacts
  /** Every part of it was answered. An incomplete one is worth asking for again soon. */
  complete: boolean
}

export interface CompanyFeed {
  /** What the feed has on the symbol, or null when it could not be asked or gave no answer at
   *  all. A symbol it knows nothing about is an answer: facts with nothing in them. */
  facts(symbol: string, now: number): Promise<CompanyAnswer | null>
  /** The names of as many of the symbols as could be asked for and were answered, from the
   *  front of the list: one request each. A symbol the feed has no name for is there with an
   *  empty one; a symbol not asked or not answered is left out, to be asked again. */
  names(symbols: readonly string[], now: number): Promise<Map<string, string>>
}

export function finnhubCompany(apiKey: string, fetcher: typeof fetch = fetch, budget: CallBudget = finnhubBudget): CompanyFeed {
  /** The answer's body; null for "not on this plan" (a 403), which is an answer and will be the
   *  same one next time; undefined for no answer (a rate limit, a timeout, their error). */
  async function ask(path: string): Promise<Fields | null | undefined> {
    try {
      // The key goes in a header, not the address: addresses end up in logs.
      const response = await fetcher(`${ENDPOINT}${path}`, {
        headers: { 'X-Finnhub-Token': apiKey },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      if (response.status === 403) return null
      if (!response.ok) return undefined
      return fields(await response.json()) ?? undefined
    }
    catch {
      return undefined
    }
  }

  return {
    async names(symbols, now) {
      const affordable = symbols.slice(0, budget.take(Math.min(symbols.length, NAMES_AT_ONCE), now))
      const found = new Map<string, string>()
      await Promise.all(affordable.map(async (symbol) => {
        const profile = await ask(`/stock/profile2?symbol=${encodeURIComponent(symbol)}`)
        if (profile !== undefined) found.set(symbol, fromFinnhubProfile(profile).name ?? '')
      }))
      return found
    },

    async facts(symbol, now) {
      const s = encodeURIComponent(symbol)
      // The most telling first: when the minute's requests are nearly spent, what can still be
      // afforded is asked, and the rest is left for the next time.
      const paths = [
        `/stock/metric?symbol=${s}&metric=all`,
        `/stock/profile2?symbol=${s}`,
        `/calendar/earnings?symbol=${s}&from=${isoDate(now)}&to=${isoDate(now + EARNINGS_DAYS * DAY_MS)}`
      ]
      const granted = budget.take(paths.length, now)
      const [metric, profile, earnings] = await Promise.all(paths.map((path, i) => (i < granted ? ask(path) : undefined)))
      const answered = [metric, profile, earnings].filter(part => part !== undefined)
      if (!answered.length) return null

      const next = fromFinnhubEarnings(earnings, symbol, newYorkDate(now))
      return {
        facts: {
          symbol,
          // The profile's market value is the fresher of the two.
          ...fromFinnhubMetric(metric),
          ...fromFinnhubProfile(profile),
          ...some('earnings', next)
        },
        complete: answered.length === paths.length
      }
    }
  }
}
