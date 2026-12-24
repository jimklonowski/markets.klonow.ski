// What is coming up that moves markets: the government's big economic releases and the Federal
// Reserve's rate decisions. Dates and names only; the figures are the board's own tiles.
//
// A year's dates are published whole, months ahead, so they are kept here and not fetched. (FRED
// has release dates too, but the next year's are missing until late: in the last week of 2026 it
// had none for 2027.) Once a year, when the new schedules are out, add the year to each list:
//
//   Releases  the budget office's "Schedule of Release Dates for Principal Federal Economic
//             Indicators", each autumn: whitehouse.gov/omb, US Principal Federal Economic
//             Indicators. The dates for GDP are also at bea.gov/news/schedule.
//   The Fed   federalreserve.gov/monetarypolicy/fomccalendars.htm
//
// Past the last date a list has, the calendar simply says nothing. An agency can move a release
// (a government shutdown has): then the day here is wrong until it is changed.

export interface Release {
  name: string
  /** When in the day it comes out, New York time. */
  time: string
  /** The board's tile for its figure, when there is one: the row links to that chart. */
  symbol?: string
  /** By year, the day of the month it comes out in each month, January first. */
  days: Readonly<Record<number, readonly number[]>>
}

export const RELEASES: readonly Release[] = [
  { name: 'Jobs report', time: '08:30', symbol: 'UNRATE', days: { 2027: [8, 5, 5, 2, 7, 4, 2, 6, 3, 8, 5, 3] } },
  { name: 'CPI inflation', time: '08:30', symbol: 'CPI', days: { 2027: [13, 11, 10, 13, 12, 10, 14, 11, 14, 14, 10, 10] } },
  { name: 'Producer prices', time: '08:30', days: { 2027: [14, 12, 12, 14, 13, 11, 15, 10, 10, 15, 12, 15] } },
  { name: 'Retail sales', time: '08:30', days: { 2027: [15, 17, 16, 16, 14, 16, 16, 16, 16, 15, 16, 15] } },
  // Two releases, on the same mornings all year.
  { name: 'GDP and PCE prices', time: '08:30', symbol: 'GDP', days: { 2027: [28, 25, 31, 29, 27, 25, 29, 25, 30, 28, 24, 22] } }
]

/** The day each rate decision is announced: the second of the meeting. The Fed calls a date
 *  tentative until the meeting before it. `projections`: with the members' forecasts. */
export const FED_DECISIONS: readonly { date: string, projections?: true }[] = [
  { date: '2027-01-27' },
  { date: '2027-03-17', projections: true },
  { date: '2027-04-28' },
  { date: '2027-06-09', projections: true },
  { date: '2027-07-28' },
  { date: '2027-09-15', projections: true },
  { date: '2027-10-27' },
  { date: '2027-11-17', projections: true },
  { date: '2028-01-26' }
]

export interface EconomicEvent {
  /** The New York calendar day: `2027-01-08`. */
  date: string
  /** New York time: `08:30`. */
  time: string
  name: string
  /** A board symbol whose chart this is about. */
  symbol?: string
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Every event the lists hold, soonest first. */
export const ECONOMIC_EVENTS: readonly EconomicEvent[] = [
  ...RELEASES.flatMap(({ name, time, symbol, days }) => Object.entries(days).flatMap(([year, months]) =>
    months.map((day, month) => ({ date: `${year}-${pad(month + 1)}-${pad(day)}`, time, name, ...(symbol ? { symbol } : {}) })))),
  ...FED_DECISIONS.map(({ date, projections }) =>
    ({ date, time: '14:00', name: projections ? 'Fed decision, projections' : 'Fed decision', symbol: 'FEDFUNDS' }))
].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))

/** The next `count` events, from `today` (a New York day) on. */
export function eventsFrom(today: string, count: number): EconomicEvent[] {
  return ECONOMIC_EVENTS.filter(event => event.date >= today).slice(0, count)
}

const DAY_MS = 24 * 60 * 60_000
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })

/** A calendar day beside today's: `Today`, `Tomorrow`, else `Fri, Jan 8`. Both are New York days,
 *  so it is the same for every reader. */
export function formatDay(date: string, today: string): string {
  const at = Date.parse(`${date}T00:00:00Z`)
  const ahead = (at - Date.parse(`${today}T00:00:00Z`)) / DAY_MS
  return ahead === 0 ? 'Today' : ahead === 1 ? 'Tomorrow' : DAY.format(at)
}
