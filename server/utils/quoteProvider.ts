// Where quotes come from. A feed answers for symbols; the desk decides which feed a symbol goes
// to and says, for the page, where the figures came from. The API routes know only the desk, so
// adding or changing a feed touches this file and the feed's own.
//
// With a Finnhub key set (NUXT_FINNHUB_API_KEY) the desk is live: tickers from Finnhub, the
// Federal Reserve's series from FRED (NUXT_FRED_API_KEY), coins from Kraken, which asks for no
// key. Without one it is the sample feed, whose made-up figures the page marks as such: the
// coins too, since a real price among made-up ones would not say which it was.
import { instrumentFor } from '#shared/utils/instruments'
import type { Quote, QuoteSource } from '#shared/utils/quotes'
import { finnhubFeed } from './finnhubFeed'
import { fredFeed } from './fredFeed'
import { krakenFeed } from './krakenFeed'
import { cachedQuotes } from './quoteCache'
import { sampleFeed } from './sampleProvider'

export interface QuoteFeed {
  /** Names the feed's cache: two feeds must not share one. */
  id: string
  /** How long one quote may be served again before the feed is asked for a new one. */
  ttlMs: number
  /** The same, for a feed whose figures move at some hours and stand still at others: when it
   *  is there, it is asked at each request and `ttlMs` is only its usual answer. */
  ttlAt?(now: number): number
  /** Quotes for the symbols it has. One it has nothing on, or could not fetch this time, is left
   *  out: never an error for the whole request. */
  quotes(symbols: readonly string[], now: number): Promise<Quote[]>
}

export interface QuoteDesk {
  source: QuoteSource
  feedFor(symbol: string): QuoteFeed
}

/** A feed with nothing to say: where FRED's symbols go when there is no FRED key. */
const NO_FEED: QuoteFeed = { id: 'none', ttlMs: 60_000, quotes: async () => [] }

export interface DeskConfig {
  finnhubApiKey?: string
  fredApiKey?: string
}

export function quoteDesk(config: DeskConfig): QuoteDesk {
  if (!config.finnhubApiKey) {
    return {
      source: { id: 'sample', label: 'sample data', sample: true },
      feedFor: () => sampleFeed
    }
  }

  const stocks = finnhubFeed(config.finnhubApiKey)
  const rates = config.fredApiKey ? fredFeed(config.fredApiKey) : NO_FEED
  const coins = krakenFeed()
  return {
    source: {
      id: 'live',
      label: config.fredApiKey ? 'Finnhub, FRED, Kraken' : 'Finnhub, Kraken',
      sample: false,
      // FRED's terms of use ask for this wording wherever its data is shown.
      ...(config.fredApiKey
        ? { notice: 'This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.' }
        : {})
    },
    feedFor: (symbol) => {
      const instrument = instrumentFor(symbol)
      return instrument.fred ? rates : instrument.kraken ? coins : stocks
    }
  }
}

/** Quotes for the symbols, in the order asked, each from its own feed (through that feed's
 *  cache). `missing` is what no feed had anything on. */
export async function deskQuotes(desk: QuoteDesk, symbols: readonly string[], now: number): Promise<{ quotes: Quote[], missing: string[] }> {
  const byFeed = new Map<QuoteFeed, string[]>()
  for (const symbol of symbols) {
    const feed = desk.feedFor(symbol)
    byFeed.set(feed, [...(byFeed.get(feed) ?? []), symbol])
  }

  const found = new Map<string, Quote>()
  await Promise.all([...byFeed].map(async ([feed, wanted]) => {
    for (const quote of await cachedQuotes(feed, wanted, now)) found.set(quote.symbol, quote)
  }))

  return {
    quotes: symbols.flatMap(s => found.get(s) ?? []),
    missing: symbols.filter(s => !found.has(s))
  }
}
