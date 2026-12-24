<template>
  <div class="flex flex-col gap-5">
    <section
      v-if="rows.length || range"
      class="flex flex-col gap-0.5"
    >
      <TuiHeader
        as="h2"
        label="Fundamentals"
        fill
      >
        via Finnhub
      </TuiHeader>
      <dl class="flex flex-col">
        <!-- The year's range, and under it where today's price sits in it: a mark on a line, said
             in words for a reader who cannot see it. -->
        <div
          v-if="range"
          class="flex flex-wrap justify-between gap-x-4 gap-y-1.5 border-b border-line-soft py-1.5"
        >
          <dt class="text-muted">
            52-week range
          </dt>
          <dd class="text-hi">
            {{ range.low }} – {{ range.high }}
            <span
              v-if="range.at !== undefined"
              class="sr-only"
            >, now {{ Math.round(range.at * 100) }}% of the way up</span>
          </dd>
          <dd
            v-if="range.at !== undefined"
            aria-hidden="true"
            class="relative h-2.5 basis-full"
          >
            <span class="absolute inset-x-0 top-1/2 h-px bg-line-field" />
            <span
              class="absolute top-0 h-full w-0.5 -translate-x-1/2 bg-accent"
              :style="{ left: `${(range.at * 100).toFixed(1)}%` }"
            />
          </dd>
        </div>
        <div
          v-for="row in rows"
          :key="row.label"
          class="flex justify-between gap-4 border-b border-line-soft py-1.5"
        >
          <dt class="shrink-0 text-muted">
            {{ row.label }}
          </dt>
          <dd class="text-right text-hi">
            {{ row.value }}
          </dd>
        </div>
      </dl>
    </section>

    <section
      v-if="returns.length"
      class="flex flex-col gap-0.5"
    >
      <TuiHeader
        as="h2"
        label="Performance"
        fill
      >
        price return
      </TuiHeader>
      <dl class="flex flex-col">
        <div
          v-for="item in returns"
          :key="item.label"
          class="flex justify-between gap-4 border-b border-line-soft py-1.5"
        >
          <dt class="text-muted">
            {{ item.label }}
          </dt>
          <!-- An arrow and a sign as well as the color: the direction is never told by color
               alone. -->
          <dd :class="TONE[item.move.direction]">
            {{ item.move.arrow }} {{ item.move.pct }}
          </dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<script setup lang="ts">
// A company's or a fund's slow facts, beside its chart: the year's range with today's price
// marked in it, its size and multiples, when it next reports, and how the price has done over
// five spans. Every row is there only when the feed gave its figure.
import type { CompanyFacts } from '#shared/utils/company'
import type { Direction } from '#shared/utils/quotes'

const props = defineProps<{
  facts: CompanyFacts
  /** The last price, to mark in the year's range. */
  last?: number
}>()

const TONE: Record<Direction, string> = { up: 'text-up', down: 'text-down', flat: 'text-muted' }

const range = computed(() => {
  const { low52, high52 } = props.facts
  if (low52 === undefined || high52 === undefined) return null
  return {
    low: formatFigure(low52, 'price'),
    high: formatFigure(high52, 'price'),
    at: rangePosition(props.last, low52, high52)
  }
})

const rows = computed(() => {
  const { marketCap, pe, beta, dividendYield, earnings } = props.facts
  const when = earnings && formatEarningsDate(earnings.date)
  const list: [string, string | undefined | false][] = [
    ['Market cap', marketCap !== undefined && formatMarketCap(marketCap)],
    ['P/E, trailing', pe?.toFixed(1)],
    ['Beta', beta?.toFixed(2)],
    ['Dividend yield', dividendYield !== undefined && `${dividendYield.toFixed(2)}%`],
    ['Next earnings', earnings && when && (earnings.hour ? `${when} · ${EARNINGS_HOURS[earnings.hour]}` : when)],
    ['EPS estimate', earnings?.epsEstimate !== undefined && when && formatFigure(earnings.epsEstimate, 'price')]
  ]
  return list.flatMap(([label, value]) => (value ? { label, value } : []))
})

const returns = computed(() => props.facts.returns.map(item => ({
  label: RETURN_LABELS[item.span],
  // A return is a move in percent and nothing else: written the way a quote's is.
  move: formatMove({ change: item.pct, changePct: item.pct }, 'price')
})))
</script>
