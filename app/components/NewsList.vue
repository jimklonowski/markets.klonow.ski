<template>
  <section
    class="flex min-w-0 flex-col gap-0.5"
    :aria-label="label"
  >
    <TuiHeader
      as="h2"
      :label="label"
      fill
    >
      via Finnhub
    </TuiHeader>

    <ol
      v-if="items.length"
      class="flex flex-col"
    >
      <li
        v-for="item in items"
        :key="item.id"
        class="flex flex-col gap-1 border-b border-line-soft py-2.5"
      >
        <span class="text-label tracking-[0.06em] text-muted uppercase">
          <time :datetime="new Date(item.at).toISOString()">{{ formatNewsTime(item.at, now.getTime()) }}</time><template v-if="item.source"> · {{ item.source }}</template>
        </span>
        <!-- Out to the publisher, in a new tab: the board stays where it was. The headline is the
             feed's text, shown as text. -->
        <a
          :href="item.url"
          target="_blank"
          rel="noopener noreferrer"
          class="line-clamp-3 text-hi transition-colors hover:text-accent"
        >{{ item.headline }}</a>
        <span
          v-if="tags(item).length"
          class="flex flex-wrap gap-1.5"
        >
          <NuxtLink
            v-for="tag in tags(item)"
            :key="tag"
            :to="`/chart/${encodeURIComponent(tag)}`"
            class="tap border border-line px-1.5 text-micro text-dim transition-colors hover:border-line-accent hover:text-accent"
          >{{ tag }}</NuxtLink>
        </span>
      </li>
    </ol>
    <p
      v-else
      class="py-2.5 text-small text-muted"
      role="status"
    >
      {{ message }}
    </p>
  </section>
</template>

<script setup lang="ts">
// Headlines: the market's, or one ticker's when `symbol` is given. Each links out to where it was
// published.
//
// Fetched in the browser, after the page is up: the board should not wait on a news feed to
// render, and the times are the reader's own clock's. Refreshed while the tab is in view.
import type { NewsItem } from '#shared/utils/news'

const REFRESH_MS = 5 * 60_000

const props = defineProps<{
  label: string
  /** A ticker, for its own news; without one, the market's. */
  symbol?: string
  /** Show at most this many. */
  limit?: number
}>()

const { data, status, error, refresh } = useLazyFetch('/api/news', {
  key: `news:${props.symbol ?? ''}`,
  server: false,
  query: props.symbol ? { symbol: props.symbol } : undefined
})

const items = computed(() => (data.value?.items ?? []).slice(0, props.limit))

/** The tickers a story is tied to, other than the one whose page this is. */
const tags = (item: NewsItem) => item.related.filter(tag => tag !== props.symbol)

const message = computed(() => {
  if (error.value) return 'news is not loading'
  if (!data.value || status.value === 'idle') return 'loading news…'
  if (!data.value.available) return 'no news feed is set up'
  return props.symbol ? `no news for ${props.symbol} this week` : 'no news right now'
})

// "13:42" becomes "Dec 17" when the day turns over.
const now = useNow({ scheduler: tick => useIntervalFn(tick, 60_000) })

const visibility = useDocumentVisibility()
useIntervalFn(() => {
  if (visibility.value === 'visible') refresh()
}, REFRESH_MS)
</script>
