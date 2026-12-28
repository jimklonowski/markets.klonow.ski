<template>
  <UContainer class="flex flex-1 flex-col gap-4 py-4 sm:py-5.5">
    <div class="flex flex-wrap items-end gap-x-8 gap-y-3">
      <div class="flex min-w-0 flex-col gap-1">
        <NuxtLink
          to="/"
          class="tap self-start text-label tracking-[0.06em] text-accent uppercase transition-colors hover:text-accent-hover"
        >
          ← board
        </NuxtLink>
        <h1 class="num-display text-big leading-none">
          {{ symbol }}
        </h1>
        <!-- The board's own name for it, or the company's from the feed (its text, shown as text).
             A ticker's line is kept while its name is on the way, so the heading does not jump. -->
        <span
          v-if="instrument.name || ticker"
          class="min-h-lh text-label tracking-[0.06em] text-muted uppercase"
        >{{ instrument.name || subtitle }}</span>
      </div>

      <div
        v-if="quote && move"
        class="flex flex-col gap-1"
      >
        <span class="num-display text-big leading-none">{{ formatFigure(quote.last, instrument.kind) }}</span>
        <span :class="TONE[move.direction]">{{ move.arrow }} {{ move.change }}<template v-if="move.pct"> · {{ move.pct }}</template> <span class="text-muted">{{ measuredFrom }}</span></span>
        <!-- A daily or monthly series: say which day's or month's reading this is. -->
        <span
          v-if="instrument.fred"
          class="text-meta text-muted"
        >reading dated {{ formatReadingDate(quote.asOf) }} · FRED {{ instrument.fred.series }}</span>
      </div>
      <p
        v-else
        class="text-small text-muted"
        role="status"
      >
        {{ waiting(symbol) ? 'loading…' : 'no quote for this symbol' }}
      </p>

      <div class="ml-auto flex flex-wrap gap-2">
        <!-- The watchlist is in the reader's browser: nothing to show until the page is there. -->
        <ClientOnly v-if="!onBoard(symbol)">
          <button
            type="button"
            class="tui-btn h-10"
            :aria-pressed="has(symbol)"
            @click="toggleWatch"
          >
            {{ has(symbol) ? '★ in watchlist' : '☆ add to watchlist' }}
          </button>
        </ClientOnly>
        <button
          type="button"
          class="tui-btn tui-btn-accent h-10"
          @click="toggle"
        >
          ⤢ full screen
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-start gap-x-7 gap-y-5">
      <section
        class="flex min-w-0 flex-[999_1_35rem] flex-col gap-2"
        aria-label="Chart"
      >
        <!-- The box TradingView draws in, and the one that goes full screen. `bg-raised` shows
             until the widget has loaded, and behind it if it never does. -->
        <div
          ref="frame"
          class="h-[68dvh] min-h-75 border border-line bg-raised"
        >
          <ClientOnly>
            <TradingViewChart :symbol="instrument.tv ?? symbol" />
            <template #fallback>
              <p class="p-3 text-small text-muted">
                loading the chart…
              </p>
            </template>
          </ClientOnly>
        </div>
        <p class="text-meta text-muted">
          Chart by TradingView, from its own feed: delayed for most exchanges, and not the source of the figures on this page.
        </p>
      </section>

      <aside class="flex min-w-0 flex-[1_1_18.75rem] flex-col gap-5">
        <section
          v-if="figures.length"
          class="flex flex-col gap-0.5"
        >
          <TuiHeader
            as="h2"
            label="Key figures"
            fill
          />
          <dl class="flex flex-col">
            <div
              v-for="figure in figures"
              :key="figure.label"
              class="flex justify-between gap-4 border-b border-line-soft py-1.5"
            >
              <dt class="text-muted">
                {{ figure.label }}
              </dt>
              <dd class="text-hi">
                {{ figure.value }}
              </dd>
            </div>
          </dl>
        </section>

        <!-- Fetched in the browser, like the news: the page does not wait on it. -->
        <CompanyFacts
          v-if="facts && hasFigures(facts)"
          :facts="facts"
          :last="quote?.last"
        />

        <!-- A ticker's own news; a Treasury yield, CPI or a coin has none here, so its page gets
             the market's. -->
        <NewsList
          :label="ticker ? `News for ${symbol}` : 'Market news'"
          :symbol="ticker ? symbol : undefined"
          :limit="8"
        />
      </aside>
    </div>
  </UContainer>
</template>

<script setup lang="ts">
// One symbol: its figure and move from this app's quotes, and TradingView's chart of it.
import type { Direction } from '#shared/utils/quotes'

/** The address's symbol, or the 404 page for an address that does not hold one. */
function symbolOrNotFound(param: unknown): string {
  const found = normalizeSymbol(param)
  if (!found) throw createError({ statusCode: 404, statusMessage: 'Not a symbol', fatal: true })
  return found
}

const symbol = symbolOrNotFound(useRoute().params.symbol)

const instrument = instrumentFor(symbol)
/** A listed stock or fund: it has a company behind it, news of its own and a close. */
const ticker = isTicker(instrument)
useSeoMeta({ title: symbol })

/** What the move beside the figure is counted from. */
const measuredFrom = instrument.fred
  ? 'from the reading before'
  : instrument.peg !== undefined
    ? `from the $${instrument.peg} it promises`
    : instrument.kraken ? 'since 00:00 UTC, on Kraken' : 'since the close'

const TONE: Record<Direction, string> = { up: 'text-up', down: 'text-down', flat: 'text-muted' }

const { book, waiting, ready } = useQuotes([symbol])
await ready
const quote = computed(() => book.value[symbol])
const move = computed(() => quote.value && formatMove(quote.value, instrument.kind))

/** The day's figures the feed gave, in reading order; a feed that has none of them shows none. */
const figures = computed(() => {
  const q = quote.value
  if (!q) return []
  const rows: [string, number | undefined][] = [
    ['Open', q.open],
    ['High', q.high],
    ['Low', q.low],
    [instrument.fred ? 'Previous reading' : 'Previous close', q.previousClose]
  ]
  return rows.flatMap(([label, value]) => (value === undefined ? [] : { label, value: formatFigure(value, instrument.kind) }))
})

// The company's slow facts (its name, its size, the year's range, its next report), for a ticker
// only: a Treasury yield and a coin have none. Asked for in the browser once the page is up, and
// not again: they change by the day.
const { data: company } = useLazyFetch('/api/company', {
  key: `company:${symbol}`,
  server: false,
  immediate: ticker,
  query: { symbol }
})
const facts = computed(() => company.value?.facts ?? null)
/** `NVIDIA Corp · Semiconductors` */
const subtitle = computed(() => [facts.value?.name, facts.value?.industry].filter(Boolean).join(' · '))

const { has, add, remove } = useWatchlist()
function toggleWatch() {
  if (has(symbol)) remove(symbol)
  else add(symbol)
}

const frame = useTemplateRef<HTMLDivElement>('frame')
const { toggle } = useFullscreen(frame)
</script>
