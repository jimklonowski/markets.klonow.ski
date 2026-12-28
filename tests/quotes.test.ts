import { describe, expect, it } from 'vitest'
import { direction, formatAsOf, formatFigure, formatMove, formatReadingDate, sparkLevel, sparkPoints } from '#shared/utils/quotes'

describe('formatFigure', () => {
  it('writes a price with thousands and cents', () => {
    expect(formatFigure(6104.218, 'price')).toBe('6,104.22')
    expect(formatFigure(4.1, 'price')).toBe('4.10')
  })

  it('drops the cents from six figures up', () => {
    expect(formatFigure(104_220.4, 'price')).toBe('104,220')
  })

  it('writes a yield to two places and a rate to one', () => {
    expect(formatFigure(4.39, 'yield')).toBe('4.39%')
    expect(formatFigure(2.7, 'percent')).toBe('2.7%')
  })

  it('uses a real minus sign', () => {
    expect(formatFigure(-0.15, 'yield')).toBe('−0.15%')
  })
})

describe('a fine price', () => {
  it('is written to four decimals, the figure and its move', () => {
    expect(formatFigure(0.047172, 'fine')).toBe('0.0472')
    expect(formatFigure(0.99895, 'fine')).toBe('0.9990')
    expect(formatMove({ change: -0.00108, changePct: -0.11 }, 'fine')).toEqual({ direction: 'down', arrow: '▼', change: '−0.0011', pct: '−0.11%' })
    expect(formatMove({ change: 0.0008261, changePct: 1.72 }, 'fine')).toMatchObject({ direction: 'up', change: '+0.0008', pct: '+1.72%' })
  })

  it('calls a coin within its last decimal of the peg on it', () => {
    expect(formatMove({ change: -0.00004, changePct: 0 }, 'fine')).toMatchObject({ direction: 'flat', arrow: '■', change: '0.0000', pct: '0.00%' })
  })
})

describe('sparkLevel', () => {
  it('finds where a figure falls in the sparkline\'s box', () => {
    // Halfway between the lowest and the highest: the middle of the box.
    expect(sparkLevel([-1, 0.5, 1], 0)).toBe(14)
    expect(sparkLevel([0, 2], 0)).toBe(26)
    expect(sparkLevel([-2, 0], 0)).toBe(2)
  })

  it('has no place for a figure the series never reaches, or nothing to scale by', () => {
    expect(sparkLevel([0.2, 0.9], 0)).toBeNull()
    expect(sparkLevel([-0.9, -0.2], 0)).toBeNull()
    expect(sparkLevel([0, 0, 0], 0)).toBeNull()
    expect(sparkLevel([1], 1)).toBeNull()
  })
})

describe('formatMove', () => {
  it('writes a rise with a plus, an arrow and a percentage', () => {
    expect(formatMove({ change: 18.4, changePct: 0.3 }, 'price')).toEqual({
      direction: 'up', arrow: '▲', change: '+18.40', pct: '+0.30%'
    })
  })

  it('writes a fall with a minus sign', () => {
    expect(formatMove({ change: -1310, changePct: -1.27 }, 'price')).toEqual({
      direction: 'down', arrow: '▼', change: '−1,310.00', pct: '−1.27%'
    })
  })

  it('writes a yield in basis points and a rate in points, with no percentage', () => {
    expect(formatMove({ change: -0.02 }, 'yield')).toMatchObject({ change: '−2.0 bp', pct: '' })
    expect(formatMove({ change: 0.1 }, 'percent')).toMatchObject({ change: '+0.1 pt', pct: '' })
  })

  it('calls a move too small to show no move', () => {
    expect(formatMove({ change: 0.0153 }, 'percent')).toEqual({ direction: 'flat', arrow: '■', change: '0.0 pt', pct: '' })
    expect(formatMove({ change: -0.04 }, 'percent')).toMatchObject({ direction: 'flat', change: '0.0 pt' })
    expect(formatMove({ change: -0.0004 }, 'yield')).toMatchObject({ direction: 'flat', change: '0.0 bp' })
    expect(formatMove({ change: 0.001 }, 'yield')).toMatchObject({ direction: 'up', change: '+0.1 bp' })
  })

  it('gives no sign to a figure that did not move', () => {
    expect(formatMove({ change: 0, changePct: 0 }, 'price')).toEqual({
      direction: 'flat', arrow: '■', change: '0.00', pct: '0.00%'
    })
    expect(direction(0)).toBe('flat')
  })
})

describe('sparkPoints', () => {
  it('spans the box, the highest figure at the top', () => {
    expect(sparkPoints([1, 3, 2], 100, 28, 2)).toBe('2.0,26.0 50.0,2.0 98.0,14.0')
  })

  it('draws a flat series through the middle', () => {
    expect(sparkPoints([5, 5], 100, 28, 2)).toBe('2.0,14.0 98.0,14.0')
  })

  it('draws nothing from fewer than two figures', () => {
    expect(sparkPoints([])).toBe('')
    expect(sparkPoints([7])).toBe('')
  })
})

describe('formatAsOf', () => {
  const NOW = Date.UTC(2026, 11, 17, 19, 46) // 14:46 in New York

  it('gives the time alone for a quote from today', () => {
    expect(formatAsOf(Date.UTC(2026, 11, 17, 19, 32), NOW, 'America/New_York')).toBe('14:32')
    expect(formatAsOf(Date.UTC(2026, 11, 17, 14, 30), NOW, 'America/New_York')).toBe('09:30')
  })

  it('names the day for an older one', () => {
    expect(formatAsOf(Date.UTC(2026, 11, 16, 21, 0), NOW, 'America/New_York')).toBe('Dec 16 16:00')
  })

  it('goes by the reader\'s day, not the server\'s', () => {
    // 21:00 UTC on the 16th is already the 17th in Tokyo.
    expect(formatAsOf(Date.UTC(2026, 11, 16, 21, 0), NOW, 'Asia/Tokyo')).toBe('Dec 17 06:00')
    expect(formatAsOf(Date.UTC(2026, 11, 17, 19, 32), NOW, 'Asia/Tokyo')).toBe('04:32')
  })
})

describe('formatReadingDate', () => {
  it('reads a dated reading back as its date', () => {
    expect(formatReadingDate(Date.parse('2026-12-16T00:00:00Z'))).toBe('2026-12-16')
  })
})
