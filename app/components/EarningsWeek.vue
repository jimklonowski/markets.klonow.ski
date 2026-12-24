<template>
  <!-- Nothing until there is an answer: with no feed the board has no such section. -->
  <section
    v-if="data?.days.length"
    class="flex min-w-0 flex-col gap-2.5"
    aria-label="Earnings in the week ahead"
  >
    <TuiHeader
      as="h2"
      label="Earnings this week"
      fill
    >
      yours first
    </TuiHeader>
    <ul class="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2">
      <li
        v-for="day in data.days"
        :key="day.date"
        class="flex min-w-0 flex-col gap-2 border border-line bg-raised px-3 py-2.5"
      >
        <h3
          class="text-label tracking-[0.06em] uppercase"
          :class="day.date === today ? 'text-accent' : 'text-muted'"
        >
          <time :datetime="day.date">{{ formatDay(day.date, today) }}</time>
        </h3>
        <NuxtLink
          v-for="report in day.reports"
          :key="report.symbol"
          :to="`/chart/${encodeURIComponent(report.symbol)}`"
          class="group flex min-w-0 flex-col"
        >
          <span class="flex items-baseline justify-between gap-2">
            <b class="text-hi transition-colors group-hover:text-accent">{{ report.symbol }}<span
              v-if="watched.has(report.symbol)"
              class="text-accent"
            > ★<span class="sr-only"> in your watchlist</span></span></b>
            <span
              v-if="report.hour"
              class="shrink-0 text-label text-muted"
            >{{ EARNINGS_HOURS[report.hour] }}</span>
          </span>
          <span
            v-if="names[report.symbol]"
            class="truncate text-small text-dim"
          >{{ names[report.symbol] }}</span>
        </NuxtLink>
        <p class="mt-auto text-label text-muted">
          {{ rest(day) }}
        </p>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
// Who reports over the next five trading days: the reader's own tickers first, then the largest
// others. Fetched in the browser, since the watchlist is only there; the page shows it once the
// watchlist has loaded.
import type { EarningsDay } from '#shared/utils/earnings'

const props = defineProps<{
  /** The reader's tickers. */
  symbols: readonly string[]
}>()

const watched = computed(() => new Set(props.symbols))
const { data } = useLazyFetch('/api/earnings', {
  key: 'earnings',
  server: false,
  // Sorted, so the same list in another order is the same request.
  query: { symbols: computed(() => [...props.symbols].sort().join(',')) }
})

// The names are the feed's text, learned and kept the way the watchlist's are.
const names = useCompanyNames(() => (data.value?.days ?? []).flatMap(day => day.reports.map(report => report.symbol)))

const now = useSuiteNow()
const today = computed(() => newYorkDate(now.value))

function rest(day: EarningsDay): string {
  if (!day.more) return day.reports.length ? '' : 'none scheduled'
  return day.reports.length ? `+${day.more} more` : `${day.more} ${day.more === 1 ? 'report' : 'reports'}, no estimates`
}
</script>
