import { describe, expect, it } from 'vitest'
import { nyseSession, nyseTrading } from '#shared/utils/marketClock'

// New York is UTC-5 in December and UTC-4 in July.
const at = (iso: string) => nyseSession(new Date(iso))

describe('nyseSession', () => {
  it('is open on a weekday between 09:30 and 16:00 New York time', () => {
    expect(at('2026-12-17T18:46:00Z')).toEqual({ open: true, minutes: 134 }) // Thu 13:46
    expect(at('2026-12-17T14:30:00Z')).toEqual({ open: true, minutes: 390 }) // the open itself
  })

  it('is closed before the open, and says how long until it', () => {
    expect(at('2026-12-17T14:00:00Z')).toEqual({ open: false, minutes: 30 }) // Thu 09:00
  })

  it('is closed at 16:00, until the next morning', () => {
    expect(at('2026-12-17T21:00:00Z')).toEqual({ open: false, minutes: 17 * 60 + 30 }) // Thu 16:00
  })

  it('skips the weekend', () => {
    expect(at('2026-12-18T21:00:00Z')).toEqual({ open: false, minutes: 65 * 60 + 30 }) // Fri 16:00
    expect(at('2026-12-19T17:00:00Z')).toEqual({ open: false, minutes: 45 * 60 + 30 }) // Sat 12:00
    expect(at('2026-12-20T17:00:00Z')).toEqual({ open: false, minutes: 21 * 60 + 30 }) // Sun 12:00
  })

  it('follows New York through daylight time', () => {
    expect(at('2026-07-15T13:30:00Z')).toEqual({ open: true, minutes: 390 }) // Wed 09:30 EDT
    expect(at('2026-07-15T13:29:00Z')).toEqual({ open: false, minutes: 1 })
  })

  it('takes a number for the time as well as a date', () => {
    expect(nyseSession(Date.parse('2026-12-17T18:46:00Z'))).toEqual({ open: true, minutes: 134 })
  })
})

describe('the exchange\'s holidays', () => {
  /** The holiday a day is shut for, asked at noon New York time (17:00 UTC is noon or 13:00). */
  const holiday = (date: string) => at(`${date}T17:00:00Z`).holiday

  it('is shut on each holiday of 2026, by name', () => {
    expect(holiday('2026-01-01')).toBe('New Year\'s Day')
    expect(holiday('2026-01-19')).toBe('MLK Day')
    expect(holiday('2026-02-16')).toBe('Presidents\' Day')
    expect(holiday('2026-04-03')).toBe('Good Friday')
    expect(holiday('2026-05-25')).toBe('Memorial Day')
    expect(holiday('2026-06-19')).toBe('Juneteenth')
    expect(holiday('2026-07-03')).toBe('Independence Day') // the 4th is a Saturday
    expect(holiday('2026-09-07')).toBe('Labor Day')
    expect(holiday('2026-11-26')).toBe('Thanksgiving')
    expect(holiday('2026-12-25')).toBe('Christmas')
  })

  it('is shut on each holiday of 2027, by name', () => {
    expect(holiday('2027-01-01')).toBe('New Year\'s Day')
    expect(holiday('2027-01-18')).toBe('MLK Day')
    expect(holiday('2027-02-15')).toBe('Presidents\' Day')
    expect(holiday('2027-03-26')).toBe('Good Friday')
    expect(holiday('2027-05-31')).toBe('Memorial Day')
    expect(holiday('2027-06-18')).toBe('Juneteenth') // the 19th is a Saturday
    expect(holiday('2027-07-05')).toBe('Independence Day') // the 4th is a Sunday
    expect(holiday('2027-09-06')).toBe('Labor Day')
    expect(holiday('2027-11-25')).toBe('Thanksgiving')
    expect(holiday('2027-12-24')).toBe('Christmas') // the 25th is a Saturday
  })

  it('names no holiday on an ordinary day, open or shut', () => {
    expect(holiday('2026-12-17')).toBeUndefined()
    expect(holiday('2026-12-19')).toBeUndefined() // a Saturday
  })

  it('counts past a holiday to the next open', () => {
    // Christmas 2026 is a Friday: from noon, the rest of the day, the weekend, then 09:30.
    expect(at('2026-12-25T17:00:00Z')).toEqual({ open: false, minutes: 12 * 60 + 2 * 1440 + 570, holiday: 'Christmas' })
    // The evening before Thanksgiving: Thursday is skipped, Friday opens.
    expect(at('2026-11-25T21:00:00Z')).toEqual({ open: false, minutes: 8 * 60 + 1440 + 570 })
    // Good Friday, in daylight time: 16:00 UTC is noon.
    expect(at('2026-04-03T16:00:00Z')).toEqual({ open: false, minutes: 12 * 60 + 2 * 1440 + 570, holiday: 'Good Friday' })
  })

  it('keeps a New Year\'s Day on a Sunday the Monday after, and one on a Saturday not at all', () => {
    expect(holiday('2023-01-02')).toBe('New Year\'s Day')
    // 2028 starts on a Saturday: the Friday before is an ordinary session.
    expect(at('2027-12-31T20:00:00Z')).toEqual({ open: true, minutes: 60 })
    expect(holiday('2027-12-31')).toBeUndefined()
  })
})

describe('the exchange\'s half days', () => {
  it('closes at 13:00 on Christmas Eve', () => {
    expect(at('2026-12-24T15:00:00Z')).toEqual({ open: true, minutes: 180, early: true }) // Thu 10:00
    // At 13:00 it is shut until Monday: Christmas, then the weekend.
    expect(at('2026-12-24T18:00:00Z')).toEqual({ open: false, minutes: 11 * 60 + 3 * 1440 + 570 })
  })

  it('closes at 13:00 the day after Thanksgiving', () => {
    expect(at('2026-11-27T17:00:00Z')).toEqual({ open: true, minutes: 60, early: true })
  })

  it('closes at 13:00 on July 3 when the 4th is a weekday after it', () => {
    expect(at('2025-07-03T16:00:00Z')).toEqual({ open: true, minutes: 60, early: true }) // Thu 12:00 EDT
  })

  it('cuts nothing short when the holiday is kept on another day', () => {
    // July 4 2026 is a Saturday, kept on Friday the 3rd: Thursday the 2nd is a full session.
    expect(at('2026-07-02T19:00:00Z')).toEqual({ open: true, minutes: 60 }) // 15:00 EDT
    // July 4 2027 is a Sunday, kept on Monday: Friday the 2nd is a full session.
    expect(at('2027-07-02T19:00:00Z')).toEqual({ open: true, minutes: 60 })
    // Christmas 2027 is kept on Friday the 24th: Thursday the 23rd is a full session.
    expect(at('2027-12-23T20:00:00Z')).toEqual({ open: true, minutes: 60 })
  })
})

describe('nyseTrading', () => {
  const trading = (iso: string) => nyseTrading(new Date(iso))

  it('is on from 04:00 to 20:00 New York time on a day with a session', () => {
    expect(trading('2026-12-17T08:59:00Z')).toBe(false) // Thu 03:59
    expect(trading('2026-12-17T09:00:00Z')).toBe(true) // 04:00, before the bell
    expect(trading('2026-12-17T18:46:00Z')).toBe(true) // the session
    expect(trading('2026-12-18T00:59:00Z')).toBe(true) // Thu 19:59, after the bell
    expect(trading('2026-12-18T01:00:00Z')).toBe(false) // Thu 20:00
  })

  it('is off for a weekend and a holiday, whatever the hour', () => {
    expect(trading('2026-12-19T17:00:00Z')).toBe(false) // Sat noon
    expect(trading('2026-12-25T17:00:00Z')).toBe(false) // Christmas, a Friday
    expect(trading('2026-12-24T22:00:00Z')).toBe(true) // Christmas Eve 17:00: shut early, still trading after
  })

  it('takes a number for the time as well as a date', () => {
    expect(nyseTrading(Date.parse('2026-12-17T18:46:00Z'))).toBe(true)
  })
})
