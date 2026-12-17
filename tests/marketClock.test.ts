import { describe, expect, it } from 'vitest'
import { formatMinutes, nyseSession } from '#shared/utils/marketClock'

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
})

describe('formatMinutes', () => {
  it('writes minutes, then hours and minutes, then days and hours', () => {
    expect(formatMinutes(45)).toBe('45m')
    expect(formatMinutes(134)).toBe('2h 14m')
    expect(formatMinutes(120)).toBe('2h 0m')
    expect(formatMinutes(65 * 60 + 30)).toBe('2d 17h')
  })
})
