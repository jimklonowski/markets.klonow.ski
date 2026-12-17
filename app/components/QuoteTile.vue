<template>
  <!-- The whole tile is the link to its chart. -->
  <NuxtLink
    :to="`/chart/${encodeURIComponent(instrument.symbol)}`"
    class="flex min-w-0 flex-col gap-1 border border-line bg-raised px-3 py-2.5 transition-colors hover:border-line-accent"
  >
    <span class="flex items-baseline gap-2">
      <b class="text-hi">{{ instrument.symbol }}</b>
      <span class="min-w-0 flex-1 truncate text-right text-label tracking-[0.06em] text-muted uppercase">{{ instrument.name }}</span>
    </span>
    <span class="num-display text-figure leading-tight">{{ quote ? formatFigure(quote.last, instrument.kind) : '—' }}</span>
    <span
      v-if="quote && move"
      class="flex items-center gap-2 text-small whitespace-nowrap"
      :class="TONE[move.direction]"
    >
      <span>{{ move.arrow }} {{ move.change }}</span>
      <span v-if="move.pct">{{ move.pct }}</span>
      <QuoteSpark :series="quote.spark" />
    </span>
    <span
      v-else
      class="text-small text-muted"
    >{{ pending ? 'loading…' : 'no quote' }}</span>
  </NuxtLink>
</template>

<script setup lang="ts">
// One figure on the board: the symbol and its name, the figure in the display face, then the move
// since the previous close with an arrow, a sign and a sparkline.
import type { Instrument } from '#shared/utils/instruments'
import type { Direction, Quote } from '#shared/utils/quotes'

const props = defineProps<{
  instrument: Instrument
  quote?: Quote
  /** The first quotes are still on their way: say so instead of "no quote". */
  pending?: boolean
}>()

// Up and down are this app's own two colors (main.css): the theme's status colors are flags.
const TONE: Record<Direction, string> = { up: 'text-up', down: 'text-down', flat: 'text-muted' }

const move = computed(() => props.quote && formatMove(props.quote, props.instrument.kind))
</script>
