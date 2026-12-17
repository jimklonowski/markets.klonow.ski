// Whether the New York Stock Exchange's regular session is on, and how long until that changes.
// Weekdays 09:30 to 16:00 New York time. Exchange holidays and early closes are not known here:
// on those days this says "open" when the floor is shut.

const OPEN = 9 * 60 + 30
const CLOSE = 16 * 60
const DAY = 24 * 60

const NEW_YORK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export interface Session {
  open: boolean
  /** Minutes until the session closes (when open) or next opens (when closed). */
  minutes: number
}

export function nyseSession(now: Date): Session {
  const parts = Object.fromEntries(NEW_YORK.formatToParts(now).map(p => [p.type, p.value]))
  const day = WEEKDAYS.indexOf(parts.weekday ?? '')
  const minute = Number(parts.hour) * 60 + Number(parts.minute)
  const weekday = day >= 1 && day <= 5

  if (weekday && minute >= OPEN && minute < CLOSE) return { open: true, minutes: CLOSE - minute }
  if (weekday && minute < OPEN) return { open: false, minutes: OPEN - minute }
  // After the close, or a weekend: the next weekday's open. Friday evening and Saturday skip to
  // Monday.
  const daysAhead = day === 5 ? 3 : day === 6 ? 2 : 1
  return { open: false, minutes: DAY - minute + (daysAhead - 1) * DAY + OPEN }
}

/** `134` → `2h 14m`; `45` → `45m`; two days and more as `2d 3h`. */
export function formatMinutes(minutes: number): string {
  const d = Math.floor(minutes / DAY)
  const h = Math.floor((minutes % DAY) / 60)
  const m = minutes % 60
  if (d >= 1) return `${d}d ${h}h`
  return h ? `${h}h ${m}m` : `${m}m`
}
