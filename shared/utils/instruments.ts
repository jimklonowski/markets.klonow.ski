// What the board shows: the fixed groups every reader sees, and the rules for a symbol a reader
// adds themselves. Plain TypeScript with no imports, so the server, the page and the tests all
// load the same file.

/** How a figure reads: a price, a yield (changes in basis points) or a rate in percent (changes
 *  in points). */
export type FigureKind = 'price' | 'yield' | 'percent'

export interface Instrument {
  /** What the tile shows and what the address carries: /chart/NVDA. */
  symbol: string
  name: string
  kind: FigureKind
  /** TradingView's name for it, where the bare symbol would not find the chart. */
  tv?: string
  /** The Federal Reserve (FRED) series the figure is read from. An instrument without one is a
   *  ticker, quoted by the stock feed. `units: 'pc1'` asks FRED for the change from a year
   *  earlier, in percent, instead of the series' own level. */
  fred?: { series: string, units?: 'pc1' }
}

export interface BoardGroup {
  id: string
  label: string
  /** Said at the right of the group's header: where the figures come from, how fresh they are. */
  note?: string
  instruments: readonly Instrument[]
}

// Indices and metals are exchange-traded funds that track them, and say so. The indices
// themselves, the VIX and spot metals are licensed data with no free real-time feed; a fund is an
// ordinary ticker the stock feed already quotes. Its price is the fund's, not the index's level.
// When a feed for the real things is paid for, these are the names TradingView's widget draws
// them under (each checked in the widget, which refuses the index providers' own series):
// FOREXCOM:SPXUSD, FOREXCOM:NSXUSD, FOREXCOM:DJI, CAPITALCOM:RTY, CAPITALCOM:VIX, OANDA:XAUUSD,
// OANDA:XAGUSD, OANDA:XPTUSD, CAPITALCOM:COPPER.
//
// The rates are the Federal Reserve's own series, for the figure and for the chart: the widget
// refuses TradingView's yield symbols (TVC:US10Y) but draws FRED's.
//
// Everything read from FRED here is a government's own figure (the Treasury's, the Federal
// Reserve's, the statistics bureaus', the Energy Information Administration's), free to show.
// FRED also carries the S&P 500, the Dow, the Nasdaq, the VIX and the bond indexes' spreads, but
// those stay their owners' (S&P Dow Jones, Nasdaq, Cboe, ICE), who ask for a licence to
// republish: they are not for this board. A FRED symbol is spelled so that it is no exchange's
// ticker (USOIL, not WTI, which is one), since it takes that address away from the ticker.
export const BOARD_GROUPS: readonly BoardGroup[] = [
  {
    id: 'indices',
    label: 'Indices',
    note: 'funds that track them',
    instruments: [
      { symbol: 'SPY', name: 'S&P 500 fund', kind: 'price' },
      { symbol: 'QQQ', name: 'Nasdaq 100 fund', kind: 'price' },
      { symbol: 'DIA', name: 'Dow fund', kind: 'price' },
      { symbol: 'IWM', name: 'Russell 2000 fund', kind: 'price' },
      { symbol: 'VIXY', name: 'VIX futures fund', kind: 'price' }
    ]
  },
  {
    id: 'metals',
    label: 'Metals',
    note: 'funds that hold them',
    instruments: [
      { symbol: 'GLD', name: 'Gold fund', kind: 'price' },
      { symbol: 'SLV', name: 'Silver fund', kind: 'price' },
      { symbol: 'PPLT', name: 'Platinum fund', kind: 'price' },
      { symbol: 'CPER', name: 'Copper fund', kind: 'price' }
    ]
  },
  {
    // Spot prices as the Energy Information Administration publishes them, and the Federal
    // Reserve's dollar index: daily figures (gasoline weekly) that reach FRED some days late.
    id: 'energy',
    label: 'Energy and the dollar',
    note: 'via FRED, days behind',
    instruments: [
      { symbol: 'USOIL', name: 'WTI crude', kind: 'price', tv: 'FRED:DCOILWTICO', fred: { series: 'DCOILWTICO' } },
      { symbol: 'UKOIL', name: 'Brent crude', kind: 'price', tv: 'FRED:DCOILBRENTEU', fred: { series: 'DCOILBRENTEU' } },
      { symbol: 'NATGAS', name: 'Henry Hub', kind: 'price', tv: 'FRED:DHHNGSP', fred: { series: 'DHHNGSP' } },
      { symbol: 'GASOLINE', name: 'US regular', kind: 'price', tv: 'FRED:GASREGW', fred: { series: 'GASREGW' } },
      { symbol: 'USDIDX', name: 'Broad dollar', kind: 'price', tv: 'FRED:DTWEXBGS', fred: { series: 'DTWEXBGS' } }
    ]
  },
  {
    id: 'rates',
    label: 'Rates and the economy',
    note: 'via FRED',
    instruments: [
      { symbol: 'US2Y', name: 'Treasury', kind: 'yield', tv: 'FRED:DGS2', fred: { series: 'DGS2' } },
      { symbol: 'US10Y', name: 'Treasury', kind: 'yield', tv: 'FRED:DGS10', fred: { series: 'DGS10' } },
      { symbol: 'US30Y', name: 'Treasury', kind: 'yield', tv: 'FRED:DGS30', fred: { series: 'DGS30' } },
      { symbol: 'T10Y2Y', name: '10Y less 2Y', kind: 'yield', tv: 'FRED:T10Y2Y', fred: { series: 'T10Y2Y' } },
      { symbol: 'REAL10Y', name: '10Y after inflation', kind: 'yield', tv: 'FRED:DFII10', fred: { series: 'DFII10' } },
      { symbol: 'BE10Y', name: '10Y breakeven', kind: 'yield', tv: 'FRED:T10YIE', fred: { series: 'T10YIE' } },
      { symbol: 'FEDFUNDS', name: 'Fed funds', kind: 'yield', tv: 'FRED:FEDFUNDS', fred: { series: 'FEDFUNDS' } },
      { symbol: 'CPI', name: 'Year on year', kind: 'percent', tv: 'ECONOMICS:USIRYY', fred: { series: 'CPIAUCSL', units: 'pc1' } },
      { symbol: 'UNRATE', name: 'Unemployment', kind: 'percent', tv: 'FRED:UNRATE', fred: { series: 'UNRATE' } },
      { symbol: 'GDP', name: 'Real growth', kind: 'percent', tv: 'FRED:A191RL1Q225SBEA', fred: { series: 'A191RL1Q225SBEA' } }
    ]
  }
]

const CATALOG = new Map(BOARD_GROUPS.flatMap(g => g.instruments).map(i => [i.symbol, i]))

/** The symbols of the fixed groups, in board order. */
export const BOARD_SYMBOLS: readonly string[] = [...CATALOG.keys()]

/** What a first-time reader's watchlist holds. */
export const DEFAULT_WATCHLIST: readonly string[] = ['NVDA', 'AAPL', 'MSFT', 'AMZN', 'TSLA', 'GOOGL']

/** A watchlist is one request for quotes: this keeps it one a free data plan can answer. */
export const MAX_WATCHLIST = 30

/** The most symbols one request for quotes may name: the board's own plus a full watchlist. */
export const MAX_SYMBOLS = BOARD_SYMBOLS.length + MAX_WATCHLIST

// A ticker as exchanges write them: letters and digits, with a dot or a dash inside for a share
// class or a pair (BRK.B, BTC-USD). Twelve characters covers every US listing.
const SYMBOL = /^[A-Z0-9][A-Z0-9.-]{0,11}$/

/** `" brk.b "` → `"BRK.B"`; null for anything that is not a symbol. */
export function normalizeSymbol(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const symbol = input.trim().toUpperCase()
  return SYMBOL.test(symbol) ? symbol : null
}

/** A comma-separated list (the quotes request's `symbols`) as valid symbols, each once, in order.
 *  Anything invalid is dropped, and so is everything past `max`. */
export function parseSymbols(raw: unknown, max = MAX_SYMBOLS): string[] {
  const parts = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []
  const seen = new Set<string>()
  for (const part of parts) {
    const symbol = normalizeSymbol(part)
    if (symbol) seen.add(symbol)
    if (seen.size === max) break
  }
  return [...seen]
}

/** A stored watchlist, trusted no further than its shape: an array of symbols, each once, none
 *  of them already on the board, at most MAX_WATCHLIST. Anything else is dropped. */
export function normalizeWatchlist(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_WATCHLIST]
  return parseSymbols(value, Infinity).filter(s => !CATALOG.has(s)).slice(0, MAX_WATCHLIST)
}

/** The board's own entry for a symbol, or a plain one for a reader's ticker: a price, charted
 *  under its own name. */
export function instrumentFor(symbol: string): Instrument {
  return CATALOG.get(symbol) ?? { symbol, name: '', kind: 'price' }
}

/** Whether the symbol is one of the board's fixed tiles (and so cannot be in a watchlist). */
export function onBoard(symbol: string): boolean {
  return CATALOG.has(symbol)
}
