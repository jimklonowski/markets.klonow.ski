<template>
  <!-- Nothing until there is a curve to draw: with no FRED key, or beside sample quotes, the
       board simply has no such section. -->
  <section
    v-if="curve"
    class="flex min-w-0 flex-col gap-2.5"
    aria-label="Treasury yield curve"
  >
    <TuiHeader
      as="h2"
      label="Yield curve"
      fill
    >
      Treasuries, via FRED
    </TuiHeader>
    <div class="border border-line bg-raised px-3 pt-3 pb-2">
      <!-- The layer gives the chart its look (axes, grid, the tooltip's bare container); the
           lines name their own tokens, since here a color means which day. -->
      <UChart
        :data="curve.points"
        index="term"
        :categories="lines"
        :format="percent"
        :height="230"
        points
        :aria-label="described"
        :ui="{ root: 'chart-touch' }"
      >
        <template #tooltip="{ title, rows }">
          <div class="min-w-36 border border-line-accent bg-raised px-2.5 py-1.5 text-meta text-body shadow-(--panel-shadow)">
            <p class="mb-1 text-muted">
              {{ title }} Treasury
            </p>
            <p
              v-for="row in rows"
              :key="row.label"
              class="flex items-center justify-between gap-4"
            >
              <span class="flex items-center gap-1.5">
                <span
                  class="size-2 shrink-0"
                  :style="{ background: row.color }"
                />
                {{ row.label }}
              </span>
              <span class="text-hi">{{ row.value }}</span>
            </p>
          </div>
        </template>
      </UChart>
    </div>
  </section>
</template>

<script setup lang="ts">
// The Treasury yield curve under the rates tiles: today's line, and the same line a month and a
// year before, so a reader sees which way it has moved (and whether short money pays more than
// long). Fetched in the browser, like the news: the board does not wait on it, and it is new
// only once a day.
import type { CurveLine } from '#shared/utils/curve'

const { data } = useLazyFetch('/api/curve', { key: 'curve', server: false })
const curve = computed(() => data.value?.curve ?? null)

// Which day a line is: the accent for the latest, then two grays, fainter the further back.
const COLORS: Record<CurveLine, string> = {
  latest: 'var(--color-accent)',
  month: 'var(--color-dim)',
  year: 'var(--color-mark)'
}

const lines = computed(() => CURVE_LINES.flatMap((key) => {
  const date = curve.value?.dates[key]
  if (!date) return []
  const label = key === 'latest' ? formatCurveDate(date) : `${formatCurveDate(date, key === 'year')}, a ${key} before`
  return { key, label, color: COLORS[key] }
}))

const percent = (value: number) => `${value.toFixed(2)}%`

/** For a reader who cannot see it: the two ends of today's line, and which is higher. */
const described = computed(() => {
  const points = (curve.value?.points ?? []).filter(point => point.latest !== undefined)
  const short = points[0]
  const long = points.at(-1)
  if (!short || !long || short === long) return 'Treasury yield curve'
  const shape = long.latest! > short.latest! ? 'rising' : long.latest! < short.latest! ? 'inverted' : 'flat'
  return `Treasury yield curve, ${shape}: ${short.term} at ${percent(short.latest!)}, ${long.term} at ${percent(long.latest!)}`
})
</script>
