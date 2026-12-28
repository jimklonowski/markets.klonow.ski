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

    <!-- The gaps that are read for something, each with its year behind it. Wider than a quote's
         tile: the last line says how long the gap has been on its side of zero. -->
    <ul
      v-if="curve.spreads.length"
      class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2"
    >
      <li
        v-for="spread in spreads"
        :key="spread.id"
        class="flex min-w-0 flex-col gap-1 border border-line bg-raised px-3 py-2.5"
      >
        <span class="flex items-baseline gap-2">
          <b class="whitespace-nowrap text-hi">{{ spread.long }} − {{ spread.short }}</b>
          <span class="min-w-0 flex-1 truncate text-right text-label tracking-[0.06em] text-muted uppercase">{{ spread.reads }}</span>
        </span>
        <span class="num-display text-figure leading-tight">{{ formatFigure(spread.latest, 'yield') }}</span>
        <span
          class="flex items-center gap-2 text-small whitespace-nowrap"
          :class="spread.move ? TONE[spread.move.direction] : 'text-muted'"
        >
          <span v-if="spread.move">{{ spread.move.arrow }} {{ spread.move.change }} <span class="text-muted">in a month</span></span>
          <QuoteSpark
            :series="spread.history"
            zero
          />
        </span>
        <span class="text-label text-muted">{{ spread.standing }}</span>
      </li>
    </ul>

    <!-- What the line says, in words: its shape, what it expects of the Fed, how it has moved.
         Each is the usual reading of such a curve, worked out from the figures above. -->
    <dl class="flex flex-col border border-line bg-raised px-3">
      <div
        v-for="row in readings"
        :key="row.label"
        class="flex flex-col gap-x-4 gap-y-0.5 border-b border-line-soft py-2.5 last:border-b-0 sm:flex-row sm:items-baseline"
      >
        <dt class="shrink-0 text-label tracking-[0.06em] text-muted uppercase sm:w-28">
          {{ row.label }}
        </dt>
        <dd class="flex min-w-0 flex-col gap-0.5">
          <span class="flex flex-wrap items-baseline gap-x-3">
            <b class="num-display text-title text-accent">{{ row.title }}</b>
            <span class="text-small text-dim">{{ row.figures }}</span>
          </span>
          <span class="max-w-[80ch] text-small leading-[1.6] text-body">{{ row.meaning }}</span>
        </dd>
      </div>
    </dl>

    <details class="border border-line bg-raised px-3 py-2">
      <summary class="tap cursor-pointer text-label tracking-[0.06em] text-accent uppercase transition-colors marker:text-muted hover:text-accent-hover">
        How to read it
      </summary>
      <div class="flex max-w-[80ch] flex-col gap-2 pt-2 pb-1 text-small leading-[1.6] text-body">
        <p>
          Each point is what the Treasury pays a year to borrow for that long: a month at the left, thirty years at the right. The bright line is the latest day and the two fainter ones are a month and a year before it, so the space between them is how far rates have moved.
        </p>
        <p>
          The short end follows the Fed: a bill pays about what the Fed's rate will be over the few months it runs. The long end is the market's own guess at where short rates will average over ten or thirty years, plus something for the risk of holding that long: inflation, and how much the government will have to borrow.
        </p>
        <p>
          That makes the slope a forecast of a kind. Upward is the usual shape. Flat or inverted, the market expects rates to fall, which mostly happens when the economy weakens. The 10-year went below the 3-month bill before each US recession from 1970 to 2020, by anything from a few months to a year and a half. It has also inverted with no recession following, and it says nothing about when or how deep.
        </p>
        <p>
          A curve steepens when the gap between long and short yields widens and flattens when it narrows. "Bull" says yields fell (bonds went up in price) and "bear" that they rose. A basis point (bp) is a hundredth of a percentage point: from 4.00% to 4.25% is 25 bp.
        </p>
      </div>
    </details>

    <details class="border border-line bg-raised px-3 py-2">
      <summary class="tap cursor-pointer text-label tracking-[0.06em] text-accent uppercase transition-colors marker:text-muted hover:text-accent-hover">
        The figures
      </summary>
      <table class="mt-2 mb-1 w-full max-w-xl text-small">
        <thead>
          <tr class="border-b border-line text-label tracking-[0.06em] text-muted uppercase">
            <th
              scope="col"
              class="py-1 text-left font-normal"
            >
              Term
            </th>
            <th
              v-for="column in columns"
              :key="column"
              scope="col"
              class="py-1 text-right font-normal"
            >
              {{ column }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in table"
            :key="row.term"
            class="border-b border-line-soft last:border-b-0"
          >
            <th
              scope="row"
              class="py-1 text-left font-normal text-muted"
            >
              {{ row.term }}
            </th>
            <td class="py-1 text-right text-hi">
              {{ row.latest }}
            </td>
            <td
              v-for="(cell, i) in row.changes"
              :key="i"
              class="py-1 text-right"
              :class="cell ? TONE[cell.direction] : 'text-muted'"
            >
              {{ cell ? `${cell.arrow} ${cell.change}` : '—' }}
            </td>
          </tr>
        </tbody>
      </table>
    </details>
  </section>
</template>

<script setup lang="ts">
// The Treasury yield curve under the rates tiles: today's line, and the same line a month and a
// year before, so a reader sees which way it has moved (and whether short money pays more than
// long). Under it, what the line says: the gaps that are read for something, then its shape, the
// market's lean on the Fed and how it has moved, in words (shared/utils/curve.ts has the rules
// and the sentences). Fetched in the browser, like the news: the board does not wait on it, and
// it is new only once a day.
import type { CurveLine, CurvePoint } from '#shared/utils/curve'
import type { Direction, Move } from '#shared/utils/quotes'

const { data } = useLazyFetch('/api/curve', { key: 'curve', server: false })
const curve = computed(() => data.value?.curve ?? null)

// Up and down are this app's own two colors (main.css), as on a quote's tile.
const TONE: Record<Direction, string> = { up: 'text-up', down: 'text-down', flat: 'text-muted' }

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

/** A move between two yields, written as a tile writes one (▲ +14.0 bp); nothing when either
 *  is missing. */
function moved(now: number | undefined, then: number | undefined): Move | undefined {
  return now === undefined || then === undefined ? undefined : formatMove({ change: now - then }, 'yield')
}

const spreads = computed(() => (curve.value?.spreads ?? []).map((spread) => {
  const side = spread.latest < 0 ? 'below zero' : 'above zero'
  const run = spread.since ? `${side} since ${formatCurveDate(spread.since)}` : `${side} all year`
  // Only worth saying for a gap that has been on both sides.
  const mixed = spread.daysBelow > 0 && spread.daysBelow < spread.days
  return {
    ...spread,
    move: moved(spread.latest, spread.month),
    standing: mixed ? `${run} · below on ${spread.daysBelow} of ${spread.days} days` : run
  }
}))

const yieldOf = (term: string, line: CurveLine = 'latest') => curve.value?.points.find(point => point.term === term)?.[line]
const spreadOf = (id: string) => curve.value?.spreads.find(spread => spread.id === id)?.latest

/** `42 bp more than the 3-month bill`: a gap as a clause. */
function against(points: number | undefined, what: string): string {
  if (points === undefined) return ''
  const bp = Math.round(Math.abs(points) * 100)
  return bp === 0 ? `the same as ${what}` : `${bp} bp ${points > 0 ? 'more' : 'less'} than ${what}`
}

interface ReadingRow {
  label: string
  title: string
  figures: string
  meaning: string
}

/** The rows of the reading: what is there to say depends on which terms were read. */
const readings = computed<ReadingRow[]>(() => {
  const found = curve.value
  if (!found) return []
  const rows: ReadingRow[] = []

  const shape = curveShape(found)
  const ten = yieldOf('10Y')
  if (shape && ten !== undefined) {
    const gaps = [against(spreadOf('10y3m'), 'the 3-month bill'), against(spreadOf('10y2y'), 'the 2-year')].filter(Boolean)
    rows.push({ label: 'Shape', ...CURVE_SHAPES[shape], figures: `The 10-year pays ${percent(ten)}: ${gaps.join(', ')}.` })
  }

  const lean = fedLean(found)
  const two = yieldOf('2Y')
  const bill = yieldOf('3M')
  if (lean && two !== undefined && bill !== undefined) {
    rows.push({ label: 'The Fed ahead', ...FED_LEANS[lean], figures: `2-year ${percent(two)}, 3-month ${percent(bill)}.` })
  }

  for (const since of ['month', 'year'] as const) {
    const change = curveChange(found, since)
    if (change) {
      rows.push({ label: `Over a ${since}`, ...CURVE_SHIFTS[change.shift], figures: `2-year ${formatBp(change.short)}, 10-year ${formatBp(change.long)}.` })
    }
  }
  return rows
})

/** The table's columns after the term: the latest day, then the move since each earlier one. */
const columns = computed(() => {
  const dates = curve.value?.dates ?? {}
  return [
    dates.latest ? formatCurveDate(dates.latest) : 'latest',
    dates.month ? `since ${formatCurveDate(dates.month)}` : 'in a month',
    dates.year ? `since ${formatCurveDate(dates.year, true)}` : 'in a year'
  ]
})

const table = computed(() => (curve.value?.points ?? []).map((point: CurvePoint) => ({
  term: point.term,
  latest: point.latest === undefined ? '—' : percent(point.latest),
  changes: [moved(point.latest, point.month), moved(point.latest, point.year)]
})))

/** For a reader who cannot see it: the shape, and the two ends of today's line. */
const described = computed(() => {
  const points = (curve.value?.points ?? []).filter(point => point.latest !== undefined)
  const short = points[0]
  const long = points.at(-1)
  if (!short || !long || short === long) return 'Treasury yield curve'
  const shape = curve.value && curveShape(curve.value)
  const called = shape ? CURVE_SHAPES[shape].title.toLowerCase() : long.latest! > short.latest! ? 'rising' : long.latest! < short.latest! ? 'inverted' : 'flat'
  return `Treasury yield curve, ${called}: ${short.term} at ${percent(short.latest!)}, ${long.term} at ${percent(long.latest!)}`
})
</script>
