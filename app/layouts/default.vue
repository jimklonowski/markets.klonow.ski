<template>
  <div class="flex min-h-dvh flex-col">
    <!-- To #main, below (base layer). -->
    <SuiteSkipLink />

    <!-- The suite's bars (base layer). The field in the middle opens a symbol's chart. -->
    <SuiteHeader name="markets">
      <SymbolField />
    </SuiteHeader>

    <SuiteStatusLine>
      <!-- The reader's date: the server does not know their time zone, so it waits for the
           browser. -->
      <ClientOnly>
        <time>{{ today }}</time>
        <template #fallback>
          <span aria-hidden="true">··· ····-··-··</span>
        </template>
      </ClientOnly>
      <!-- The exchange's clock is New York's wherever the reader is, and counted from the suite's
           clock, which the browser takes over from the server: both write the same thing. -->
      <span>NYSE <b
        class="font-medium"
        :class="session.open ? 'text-up' : 'text-body'"
      >{{ session.open ? '● open' : 'closed' }}</b><template v-if="session.holiday"> · {{ session.holiday }}</template></span>
      <span>{{ session.open ? (session.early ? 'closes early' : 'closes') : 'opens' }} in <b class="font-medium text-body">{{ formatMinutes(session.minutes) }}</b></span>
      <!-- Only ever known in the browser: the page's quotes arrive after this frame's server
           render, their time is told in the reader's zone, and a refresh can only fail there. -->
      <ClientOnly>
        <span v-if="asOf">quotes as of <b class="font-medium text-accent">{{ asOf }}</b></span>
        <span v-if="failed">quotes <b class="font-medium text-warn">not updating</b></span>
      </ClientOnly>
      <span
        v-if="source?.sample"
        class="ml-auto font-medium text-warn"
      >sample data, not the market</span>
    </SuiteStatusLine>

    <main
      id="main"
      class="flex flex-1 flex-col"
    >
      <slot />
    </main>

    <SuiteFooter>
      <div class="flex flex-wrap gap-x-6 gap-y-1">
        <span v-if="source">quotes: {{ source.label }}</span>
        <span>charts by TradingView</span>
        <span>not investment advice</span>
        <span class="sm:ml-auto">no ads · no tracking</span>
      </div>
      <!-- Wording a feed's terms ask for wherever its data is shown. -->
      <p
        v-if="source?.notice"
        class="mt-1"
      >
        {{ source.notice }}
      </p>
    </SuiteFooter>
  </div>
</template>

<script setup lang="ts">
// Every page's frame: header, status line, footer. The pages fill <main>.
import type { Quote } from '#shared/utils/quotes'

const failed = useState('quote-failed', () => false)

// Asked for here, once, on the server: this frame is rendered before the page inside it has
// fetched anything, so a source that only arrived with the page's quotes was missing from the
// server's HTML and present in the browser's.
const source = useQuoteSource()
await callOnce('quote-source', async () => {
  try {
    source.value = await $fetch('/api/source')
  }
  catch {
    // The frame simply does not say where quotes come from until a page's own request does.
  }
})

// The suite's clock (base layer): stamped by the server, kept through hydration, then the
// browser's, ticking every half minute. That is as fine as "closes in 2h 14m" needs.
const now = useSuiteNow()
const session = computed(() => nyseSession(now.value))

// How fresh the page's prices are: the time of the newest trade among them. It is what the feed
// says, not a promise ("real time"), and it stands still when the market is shut. The Federal
// Reserve's daily and monthly readings are left out, and so are the coins, which trade all night
// and would say "now" over a board of Friday's closes; sample figures have no time worth telling.
const book = useState<Record<string, Quote>>('quote-book', () => ({}))
const asOf = computed(() => {
  if (!source.value || source.value.sample) return ''
  const times = Object.values(book.value).filter(q => isTicker(instrumentFor(q.symbol))).map(q => q.asOf)
  return times.length ? formatAsOf(Math.max(...times), now.value) : ''
})

/** `Thu 2026-12-17`, in the reader's time zone. */
const today = computed(() => {
  const d = new Date(now.value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
})
</script>
