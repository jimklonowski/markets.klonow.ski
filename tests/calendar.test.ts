import { describe, expect, it } from 'vitest'
import { ECONOMIC_EVENTS, FED_DECISIONS, RELEASES, eventsFrom, formatDay } from '#shared/utils/calendar'
import { onBoard } from '#shared/utils/instruments'
import { newYorkDate, sessionDays } from '#shared/utils/marketClock'

describe('the economic calendar', () => {
  it('has twelve dates a year for each release, all real days the government works', () => {
    for (const { name, days } of RELEASES) {
      for (const [year, months] of Object.entries(days)) {
        expect(months, `${name} ${year}`).toHaveLength(12)
        months.forEach((day, month) => {
          const date = new Date(Date.UTC(Number(year), month, day))
          expect(date.getUTCMonth(), `${name} ${year}-${month + 1}-${day}`).toBe(month)
          expect([1, 2, 3, 4, 5], `${name} ${year}-${month + 1}-${day}`).toContain(date.getUTCDay())
        })
      }
    }
  })

  it('has the Fed decide on a Wednesday, in order', () => {
    const dates = FED_DECISIONS.map(d => d.date)
    expect(dates).toEqual([...dates].sort())
    for (const date of dates) expect(new Date(`${date}T00:00:00Z`).getUTCDay(), date).toBe(3)
  })

  it('links only to charts the board has', () => {
    for (const { symbol, name } of ECONOMIC_EVENTS) if (symbol) expect(onBoard(symbol), name).toBe(true)
  })

  it('gives the next few from a day on, that day included, by the hour within a day', () => {
    expect(eventsFrom('2026-12-24', 6).map(e => `${e.date} ${e.time} ${e.name}`)).toEqual([
      '2027-01-08 08:30 Jobs report',
      '2027-01-13 08:30 CPI inflation',
      '2027-01-14 08:30 Producer prices',
      '2027-01-15 08:30 Retail sales',
      '2027-01-27 14:00 Fed decision',
      '2027-01-28 08:30 GDP and PCE prices'
    ])
    expect(eventsFrom('2027-01-08', 1)[0]?.name).toBe('Jobs report')
    expect(eventsFrom('2027-01-09', 1)[0]?.date).toBe('2027-01-13')
    // June 10 is the CPI's, the day after a Fed decision with projections.
    expect(eventsFrom('2027-06-09', 2).map(e => e.name)).toEqual(['Fed decision, projections', 'CPI inflation'])
  })

  it('has nothing to say past its last date', () => {
    expect(eventsFrom('2099-01-01', 6)).toEqual([])
  })
})

describe('formatDay', () => {
  it('names today and tomorrow, and writes the date of any other day', () => {
    expect(formatDay('2026-12-31', '2026-12-31')).toBe('Today')
    expect(formatDay('2027-01-01', '2026-12-31')).toBe('Tomorrow')
    expect(formatDay('2027-01-08', '2026-12-31')).toBe('Fri, Jan 8')
  })
})

describe('New York\'s days', () => {
  it('is New York\'s date, whatever the hour elsewhere', () => {
    expect(newYorkDate(new Date('2026-12-25T04:59:00Z'))).toBe('2026-12-24') // 23:59
    expect(newYorkDate(new Date('2026-12-25T05:00:00Z'))).toBe('2026-12-25')
  })

  it('lists the days ahead with a session, today first, over weekends and holidays', () => {
    expect(sessionDays(new Date('2026-12-24T22:00:00Z'), 5)).toEqual(['2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'])
    expect(sessionDays(new Date('2026-12-26T17:00:00Z'), 5)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-04'])
  })
})
