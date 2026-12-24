# markets.klonow.ski

Markets at a glance, at [markets.klonow.ski](https://markets.klonow.ski). A Nuxt app on
Cloudflare Workers, built on the suite's shared layer,
[`@klonowski/base`](https://github.com/jimklonowski/base.klonow.ski).

Two pages so far:

- **The board** (`/`): tiles for the indices and metals (as the funds that track them), rates
  and inflation, the reader's own watchlist, and the market's headlines. The watchlist is kept in
  the browser's localStorage, so each reader has their own and there are no accounts.
- **A chart** (`/chart/NVDA`): the symbol's figure and move, TradingView's free Advanced Chart
  widget, which can go full screen, and the symbol's own headlines from the last week.

## Quotes and news

| Figures | From | Key |
| --- | --- | --- |
| Stocks and funds (the watchlist, the index and metal funds) | [Finnhub](https://finnhub.io) `/quote`, held 30 seconds while New York trades (04:00 to 20:00 on a session day) and 5 minutes when nothing does | `NUXT_FINNHUB_API_KEY` |
| Headlines: the market's, held 5 minutes; one ticker's, held 15 | Finnhub `/news` and `/company-news` | `NUXT_FINNHUB_API_KEY` |
| A company's or fund's facts on its chart page (name, market value, the year's range, price returns, the next earnings date), held 6 hours | Finnhub `/stock/profile2`, `/stock/metric` and `/calendar/earnings`: three requests a symbol | `NUXT_FINNHUB_API_KEY` |
| What the watchlist's tickers are called, held a week (and in the reader's browser for a month) | Finnhub `/stock/profile2`, one request a ticker, a few at a time | `NUXT_FINNHUB_API_KEY` |
| Treasury yields, the 10Y less 2Y spread, the real yield and breakeven, CPI, fed funds, unemployment, GDP growth; oil, natural gas, gasoline and the dollar index | [FRED](https://fred.stlouisfed.org), held an hour | `NUXT_FRED_API_KEY` |
| Who reports earnings over the next five trading days, held 6 hours | Finnhub `/calendar/earnings`, one request a day listed | `NUXT_FINNHUB_API_KEY` |
| The economic calendar: the big releases and the Fed's decisions | Kept in `shared/utils/calendar.ts`, from the budget office's and the Fed's published schedules. **Add a year each autumn**: it has 2027 | none |
| The Treasury yield curve: eleven terms, on the latest day and a month and a year before | FRED, eleven requests, held an hour | `NUXT_FRED_API_KEY` |

**With no Finnhub key the figures are made up** (`server/utils/sampleProvider.ts`) and the page
says "sample data, not the market". With a Finnhub key and no FRED key, the rates tiles say "no
quote". There is no sample news: without a Finnhub key the list says no news feed is set up, and
a chart page has no fundamentals. A headline links out to its publisher; no article text is
kept. The TradingView chart is always real, from TradingView's own feed.

Where the keys go (never in a committed file):

| Running | Reads |
| --- | --- |
| `pnpm dev` | `.env` |
| `pnpm preview` | `.dev.vars` |
| Deployed | Worker secrets: `pnpm exec wrangler secret put NUXT_FINNHUB_API_KEY`, and the same for `NUXT_FRED_API_KEY` |

Finnhub's free plan is for personal use and allows 60 requests a minute; each symbol is one
request. The indices and metals are funds (SPY, GLD, …) because index levels, the VIX and spot
metals are not in a free feed. FRED does carry the S&P 500, the Dow, the Nasdaq and the VIX, but
they stay their owners', who license them: only a government's own figures are read from FRED
here (the Treasury's, the Federal Reserve's, the statistics bureaus', the Energy Information
Administration's).

## Requirements

- Node 24 (`.nvmrc`; 22.22+ also works)
- pnpm through corepack: `corepack enable`, and the version in `package.json` is used automatically

## Commands

| Command | Does |
| --- | --- |
| `pnpm install` | Installs dependencies, the base layer included, then runs `nuxt prepare` |
| `pnpm dev` | Dev server on http://localhost:3000 |
| `pnpm check` | Lint, typecheck and tests |
| `pnpm build` | Builds for Cloudflare Workers |
| `pnpm preview` | Builds, then runs the Worker locally with wrangler |
| `pnpm deploy` | Checks, builds and deploys |

To serve the dev server under another hostname or over https, copy `.env.example` to `.env`.

## The base layer

The theme, fonts, Nuxt UI setup, Workers preset, lint rules and the shared components
(`SuiteApp`, `SuiteHeader`, `SuiteStatusLine`, `SuiteFooter` and the `Tui*` pieces) come from
`@klonowski/base`, installed from GitHub at the tag in `package.json`. Its README describes what
it provides.

To take a new release of it, change the tag in `package.json` and run `pnpm install`.

To work on the layer and see it here, clone it beside this folder, add one line under
`overrides` in `pnpm-workspace.yaml`, and run `pnpm install`:

```yaml
  '@klonowski/base': link:../base.klonow.ski
```

Do not commit that line: delete it and run `pnpm install` to go back to the released package.

## Deploying

```sh
pnpm deploy
```

The Worker is `markets-klonow-ski` (`wrangler.jsonc`), with the custom domain
`markets.klonow.ski` attached in the Cloudflare dashboard. It has no bindings yet.
`compatibilityDate` in `nuxt.config.ts` and `compatibility_date` in `wrangler.jsonc` must be
equal; a test checks it.

## Branches

Git flow. Features branch from `develop` (`git flow feature start <name>`) and merge back; a
release (`git flow release start <yyyy.mm.dd>`) merges into `master` and `develop`, is tagged,
and is what gets deployed.
