// Whether the New York Stock Exchange's regular session is on, and how long until that changes.
// Weekdays 09:30 to 16:00 New York time, less the exchange's holidays, and to 13:00 on its half
// days. The holidays are worked out from the exchange's own rules (below) rather than listed year
// by year, so there is no table to run out.
//
// Not known here: a closure nobody could have put in a calendar (a day of mourning, a storm). On
// such a day this says "open" when the floor is shut.

const OPEN = 9 * 60 + 30
const CLOSE = 16 * 60
const EARLY_CLOSE = 13 * 60
/** The hours before and after the bell, when the exchanges' books still take trades. */
const EXTENDED_OPEN = 4 * 60
const EXTENDED_CLOSE = 20 * 60
const DAY = 24 * 60

const NEW_YORK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

export interface Session {
  open: boolean
  /** Minutes until the session closes (when open) or next opens (when closed). */
  minutes: number
  /** The session that is on ends at 13:00, not 16:00. */
  early?: true
  /** The holiday the exchange is shut for today: `Christmas`. */
  holiday?: string
}

// A calendar day is held as the UTC midnight that carries its date, and only ever read back in
// UTC: arithmetic on it is then plain day counting, whatever New York's clocks do.
const SUN = 0, MON = 1, THU = 4, SAT = 6
const day = (year: number, month: number, date: number) => new Date(Date.UTC(year, month - 1, date))
const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY * 60_000)
const key = (d: Date) => d.toISOString().slice(0, 10)

/** The `n`th of a weekday in a month: the third Monday of January. */
function nth(year: number, month: number, weekday: number, n: number): Date {
  const first = day(year, month, 1)
  return plus(first, ((weekday - first.getUTCDay() + 7) % 7) + (n - 1) * 7)
}

/** The last of a weekday in a month: the last Monday of May. */
function last(year: number, month: number, weekday: number): Date {
  const end = day(year, month + 1, 0)
  return plus(end, -((end.getUTCDay() - weekday + 7) % 7))
}

/** A holiday with a date of its own, on the day the exchange keeps it: the Friday before when it
 *  falls on a Saturday, the Monday after when on a Sunday. */
function kept(year: number, month: number, date: number): Date {
  const d = day(year, month, date)
  return d.getUTCDay() === SAT ? plus(d, -1) : d.getUTCDay() === SUN ? plus(d, 1) : d
}

/** Easter Sunday in the Gregorian calendar (the "anonymous" algorithm). */
function easter(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return day(year, Math.floor(n / 31), (n % 31) + 1)
}

const HOLIDAYS = new Map<number, Map<string, string>>()

/** The days of a year the exchange is shut, by date (`2026-12-25`), each with its name. */
function holidays(year: number): Map<string, string> {
  let known = HOLIDAYS.get(year)
  if (!known) {
    const thanksgiving = nth(year, 11, THU, 4)
    known = new Map([
      [key(nth(year, 1, MON, 3)), 'MLK Day'],
      [key(nth(year, 2, MON, 3)), 'Presidents\' Day'],
      [key(plus(easter(year), -2)), 'Good Friday'],
      [key(last(year, 5, MON)), 'Memorial Day'],
      [key(kept(year, 6, 19)), 'Juneteenth'],
      [key(kept(year, 7, 4)), 'Independence Day'],
      [key(nth(year, 9, MON, 1)), 'Labor Day'],
      [key(thanksgiving), 'Thanksgiving'],
      [key(kept(year, 12, 25)), 'Christmas']
    ])
    // New Year's Day on a Saturday is not kept at all: the Friday before ends the year's books,
    // and the exchange stays open for it.
    const newYear = day(year, 1, 1)
    if (newYear.getUTCDay() !== SAT) known.set(key(kept(year, 1, 1)), 'New Year\'s Day')
    HOLIDAYS.set(year, known)
  }
  return known
}

/** When a calendar day's session ends, in minutes after midnight; null for a day with none. */
function closeOf(d: Date): number | null {
  const weekday = d.getUTCDay()
  const year = d.getUTCFullYear()
  if (weekday === SUN || weekday === SAT || holidays(year).has(key(d))) return null
  // The half days: the day after Thanksgiving, and the day before Independence Day and before
  // Christmas when that day is a Monday to Thursday (on a Friday it is the holiday itself, kept
  // early, or the holiday is the Monday after and nothing is cut short).
  const eve = weekday >= MON && weekday <= THU && (key(d) === key(day(year, 7, 3)) || key(d) === key(day(year, 12, 24)))
  if (eve || key(d) === key(plus(nth(year, 11, THU, 4), 1))) return EARLY_CLOSE
  return CLOSE
}

/** New York's calendar day and the minutes since its midnight. */
function newYork(now: Date | number): { today: Date, minute: number } {
  const parts = Object.fromEntries(NEW_YORK.formatToParts(now).map(p => [p.type, p.value]))
  return {
    today: day(Number(parts.year), Number(parts.month), Number(parts.day)),
    minute: Number(parts.hour) * 60 + Number(parts.minute)
  }
}

/** Whether anything is trading in New York, the hours before and after the bell included: 04:00
 *  to 20:00 on a day with a session. Outside them (overnight, a weekend, a holiday) a stock's
 *  quote stands still, and asking for it again tells nothing new. */
export function nyseTrading(now: Date | number): boolean {
  const { today, minute } = newYork(now)
  return closeOf(today) !== null && minute >= EXTENDED_OPEN && minute < EXTENDED_CLOSE
}

/** The calendar day it is in New York: `2026-12-24`. */
export function newYorkDate(now: Date | number): string {
  return key(newYork(now).today)
}

/** The next `count` days with a session, today's first when it has one (over or not):
 *  `2026-12-24`, `2026-12-28`, … */
export function sessionDays(now: Date | number, count: number): string[] {
  const days: string[] = []
  // Four closed days in a row is the most there is; the limit only keeps the loop honest.
  for (let d = newYork(now).today, i = 0; days.length < count && i < count * 5; d = plus(d, 1), i++) {
    if (closeOf(d) !== null) days.push(key(d))
  }
  return days
}

export function nyseSession(now: Date | number): Session {
  const { today, minute } = newYork(now)
  const close = closeOf(today)

  if (close !== null && minute >= OPEN && minute < close) {
    return { open: true, minutes: close - minute, ...(close === EARLY_CLOSE ? { early: true as const } : {}) }
  }
  if (close !== null && minute < OPEN) return { open: false, minutes: OPEN - minute }

  // After the close, a weekend or a holiday: the open of the next day that has a session. A
  // holiday beside a weekend is four days at most; the limit only keeps the loop honest.
  let ahead = 1
  while (ahead < 10 && closeOf(plus(today, ahead)) === null) ahead++
  const holiday = holidays(today.getUTCFullYear()).get(key(today))
  return { open: false, minutes: DAY - minute + (ahead - 1) * DAY + OPEN, ...(holiday ? { holiday } : {}) }
}
