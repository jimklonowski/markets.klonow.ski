<template>
  <UContainer class="flex flex-1 flex-col gap-6 py-4 sm:py-5.5">
    <h1 class="sr-only">
      Markets board
    </h1>

    <!-- The tiles, and beside them the news: a column of its own where there is room for one
         (about 54rem and up), under the tiles where there is not. -->
    <div class="flex flex-wrap items-start gap-x-7 gap-y-6">
      <div class="flex min-w-0 flex-[999_1_35rem] flex-col gap-6">
        <!-- Only when there is nothing to show at all; a later failed refresh leaves the tiles as
         they are and is said in the status line. -->
        <TuiDataState
          v-if="failed && !hasQuotes"
          :error="failed"
          @retry="retry"
        />

        <template v-else>
          <section
            v-for="group in before"
            :key="group.id"
            class="flex flex-col gap-2.5"
          >
            <TuiHeader
              as="h2"
              :label="group.label"
              fill
            >
              {{ group.note }}
            </TuiHeader>
            <ul :class="GRID">
              <li
                v-for="instrument in group.instruments"
                :key="instrument.symbol"
                class="flex min-w-0 flex-col"
              >
                <QuoteTile
                  :instrument="instrument"
                  :quote="book[instrument.symbol]"
                  class="flex-1"
                />
              </li>
            </ul>
          </section>

          <section class="flex flex-col gap-2.5">
            <TuiHeader
              as="h2"
              label="Watchlist"
              fill
            >
              <button
                v-if="loaded && watchlist.length"
                type="button"
                class="tap cursor-pointer text-muted transition-colors hover:text-accent"
                :aria-pressed="editing"
                @click="editing = !editing"
              >
                {{ editing ? 'done' : 'edit' }}
              </button>
            </TuiHeader>
            <!-- The list is the reader's own and lives in their browser, so the server renders this
             line in its place. -->
            <p
              v-if="!loaded"
              class="text-small text-muted"
              role="status"
            >
              loading your watchlist…
            </p>
            <ul
              v-else
              :class="GRID"
            >
              <li
                v-for="symbol in watchlist"
                :key="symbol"
                class="relative flex min-w-0 flex-col"
              >
                <QuoteTile
                  :instrument="named(symbol)"
                  :quote="book[symbol]"
                  :pending="waiting(symbol)"
                  class="flex-1"
                />
                <button
                  v-if="editing"
                  type="button"
                  class="tui-btn absolute top-1.5 right-1.5 px-2 py-1"
                  :aria-label="`Remove ${symbol} from the watchlist`"
                  @click="remove(symbol)"
                >
                  ✕
                </button>
              </li>
              <li class="flex min-w-0 flex-col">
                <WatchlistAdd class="flex-1" />
              </li>
            </ul>
          </section>

          <section
            v-for="group in after"
            :key="group.id"
            class="flex flex-col gap-2.5"
          >
            <TuiHeader
              as="h2"
              :label="group.label"
              fill
            >
              {{ group.note }}
            </TuiHeader>
            <ul :class="GRID">
              <li
                v-for="instrument in group.instruments"
                :key="instrument.symbol"
                class="flex min-w-0 flex-col"
              >
                <QuoteTile
                  :instrument="instrument"
                  :quote="book[instrument.symbol]"
                  class="flex-1"
                />
              </li>
            </ul>
            <!-- The metals themselves, under the funds that hold them: no feed of this app's has
                 them, so they are TradingView's, in its frame, and say so. -->
            <TradingViewQuotes
              v-if="group.id === 'metals'"
              :quotes="SPOT_METALS"
            >
              Spot prices by TradingView, from its own feed and in its own frame: not this board's quotes.
            </TradingViewQuotes>
          </section>

          <!-- Under the rates it is drawn from. It and the earnings arrive after the page
               (fetched in the browser), so they are last: no tile has to move for them. -->
          <YieldCurve />
          <!-- Asks about the reader's own tickers, so it waits for them. -->
          <EarningsWeek
            v-if="loaded"
            :symbols="watchlist"
          />
        </template>
      </div>

      <div class="flex min-w-0 flex-[1_1_18.75rem] flex-col gap-6">
        <EconomicCalendar />
        <NewsList label="News" />
      </div>
    </div>
  </UContainer>
</template>

<script setup lang="ts">
// The board: the fixed groups everyone sees (shared/utils/instruments.ts) and, after the first of
// them, the reader's own watchlist. Every tile's quote comes from one request.
useSeoMeta({ title: 'Board' })

// As many tiles to a row as fit at this width, each at least wide enough for a six-figure price.
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(10.25rem,1fr))] gap-2'

const [first, ...rest] = BOARD_GROUPS
const before = first ? [first] : []
const after = rest

const { symbols: watchlist, loaded, remove } = useWatchlist()
const editing = ref(false)
watch(() => watchlist.value.length, (count) => {
  if (!count) editing.value = false
})

const { book, failed, waiting, retry, ready } = useQuotes(() => [...BOARD_SYMBOLS, ...watchlist.value])

// What the reader's tickers are called, beside the symbol as a fund's name is: learned in the
// browser, a few at a time, and kept there.
const names = useCompanyNames(watchlist)
const named = (symbol: string) => ({ ...instrumentFor(symbol), name: names.value[symbol] ?? '' })

await ready

const hasQuotes = computed(() => Object.keys(book.value).length > 0)
</script>
