import { describe, expect, it } from 'vitest'
import {
  BOARD_GROUPS, BOARD_SYMBOLS, DEFAULT_WATCHLIST, MAX_SYMBOLS, MAX_WATCHLIST,
  instrumentFor, normalizeSymbol, normalizeWatchlist, onBoard, parseSymbols
} from '#shared/utils/instruments'

describe('the board', () => {
  it('names every symbol once, and each is one a request can carry', () => {
    const all = BOARD_GROUPS.flatMap(g => g.instruments.map(i => i.symbol))
    expect(new Set(all).size).toBe(all.length)
    expect(BOARD_SYMBOLS).toEqual(all)
    for (const symbol of all) expect(normalizeSymbol(symbol)).toBe(symbol)
  })

  it('starts a reader with tickers that are not already on the board', () => {
    expect(DEFAULT_WATCHLIST.length).toBeGreaterThan(0)
    for (const symbol of DEFAULT_WATCHLIST) {
      expect(normalizeSymbol(symbol)).toBe(symbol)
      expect(onBoard(symbol)).toBe(false)
    }
  })

  it('knows its own instruments and treats any other ticker as a price', () => {
    expect(instrumentFor('US10Y')).toMatchObject({ kind: 'yield', tv: 'FRED:DGS10' })
    expect(instrumentFor('NVDA')).toEqual({ symbol: 'NVDA', name: '', kind: 'price' })
  })

  it('reads rates and energy from FRED and everything else as a ticker', () => {
    const rates = BOARD_GROUPS.find(g => g.id === 'rates')!
    const fromFred = [rates, BOARD_GROUPS.find(g => g.id === 'energy')!]
    for (const group of BOARD_GROUPS) {
      for (const instrument of group.instruments) {
        expect(Boolean(instrument.fred), instrument.symbol).toBe(fromFred.includes(group))
        // A fund or a barrel is a price: its figure is dollars, with a percentage move.
        if (group !== rates) expect(instrument.kind).toBe('price')
        // A FRED figure's chart is FRED's own series, or one named for it.
        if (instrument.fred) expect(instrument.tv, instrument.symbol).toBeTruthy()
      }
    }
    expect(instrumentFor('CPI').fred).toEqual({ series: 'CPIAUCSL', units: 'pc1' })
  })

  it('reads none of the series FRED carries for owners who license them', () => {
    const licensed = /^(SP500|DJIA|DJCA|DJTA|DJUA|NASDAQ|NIKKEI|VIX|VXN|GVZ|OVX|BAML|WILL)/
    for (const symbol of BOARD_SYMBOLS) {
      const series = instrumentFor(symbol).fred?.series
      if (series) expect(series, symbol).not.toMatch(licensed)
    }
  })
})

describe('normalizeSymbol', () => {
  it('trims and upper-cases a ticker', () => {
    expect(normalizeSymbol(' nvda ')).toBe('NVDA')
    expect(normalizeSymbol('brk.b')).toBe('BRK.B')
    expect(normalizeSymbol('btc-usd')).toBe('BTC-USD')
  })

  it('refuses what is not one', () => {
    for (const bad of ['', '   ', '.A', '-A', 'A B', 'AAPL<script>', '../etc', 'A'.repeat(13), 42, null, undefined, ['NVDA']]) {
      expect(normalizeSymbol(bad), String(bad)).toBeNull()
    }
  })
})

describe('parseSymbols', () => {
  it('reads a comma-separated list, each symbol once, in order', () => {
    expect(parseSymbols('spy, NVDA,spy,,aapl')).toEqual(['SPY', 'NVDA', 'AAPL'])
  })

  it('drops what is not a symbol and stops at the limit', () => {
    expect(parseSymbols('NVDA,<b>,AAPL')).toEqual(['NVDA', 'AAPL'])
    expect(parseSymbols('A,B,C,D', 2)).toEqual(['A', 'B'])
    const many = Array.from({ length: 200 }, (_, i) => `S${i}`).join(',')
    expect(parseSymbols(many)).toHaveLength(MAX_SYMBOLS)
  })

  it('is empty for anything that is not a list', () => {
    expect(parseSymbols(undefined)).toEqual([])
    expect(parseSymbols(7)).toEqual([])
    expect(parseSymbols({ symbols: 'NVDA' })).toEqual([])
  })
})

describe('normalizeWatchlist', () => {
  it('keeps a stored list, cleaned', () => {
    expect(normalizeWatchlist(['nvda', 'NVDA', 'bad symbol', 3, 'AAPL'])).toEqual(['NVDA', 'AAPL'])
  })

  it('keeps an emptied list empty: the reader removed everything on purpose', () => {
    expect(normalizeWatchlist([])).toEqual([])
  })

  it('leaves out what the board already shows', () => {
    expect(normalizeWatchlist(['SPY', 'NVDA', 'GLD'])).toEqual(['NVDA'])
  })

  it('holds no more than the limit', () => {
    const many = Array.from({ length: 80 }, (_, i) => `T${i}`)
    expect(normalizeWatchlist(many)).toHaveLength(MAX_WATCHLIST)
  })

  it('falls back to the default for anything that is not a list', () => {
    for (const bad of [null, undefined, 'NVDA', { 0: 'NVDA' }, 5]) {
      expect(normalizeWatchlist(bad)).toEqual([...DEFAULT_WATCHLIST])
    }
  })
})
