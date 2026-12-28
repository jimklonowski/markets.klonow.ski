<template>
  <!-- The box is as tall as the table TradingView will draw in it, from the start: the widget
       arrives after the page, and nothing under it has to move when it does. Its rows are
       TradingView's own pixels, which do not follow the reader's text size, so this one height
       is in pixels too. `bg-raised` shows until the widget has loaded, behind it once it has
       (the widget is asked to be transparent), and if it never does. `scheme-normal`: the dark
       page declares itself dark and TradingView's frame does not, and a browser paints a frame
       whose scheme differs from its page's on an opaque white sheet. -->
  <figure class="flex min-w-0 flex-col gap-1.5">
    <div
      ref="box"
      class="tradingview-widget-container overflow-hidden border border-line bg-raised scheme-normal"
      :style="{ height: `${height}px` }"
    />
    <figcaption class="text-meta text-muted">
      <slot />
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
// TradingView's free Market Data widget: a table of prices this app has no feed for, drawn by
// TradingView in a frame from its servers, like the chart (TradingViewChart.vue). Client only:
// the widget is built by a script that reads its settings from its own text.
import type { WidgetQuote } from '#shared/utils/instruments'

const props = defineProps<{
  quotes: readonly WidgetQuote[]
}>()

const SCRIPT = 'https://s3.tradingview.com/external-embedding/embed-widget-market-quotes.js'
/** The widget's own measures: its head, each of its rows, and the room its mark takes under
 *  them (it sits in the corner, over the last row if there is none). */
const HEAD_PX = 50
const ROW_PX = 36
const FOOT_PX = 36

const height = computed(() => HEAD_PX + props.quotes.length * ROW_PX + FOOT_PX)

const { mode } = useSuiteTheme()
const box = useTemplateRef<HTMLDivElement>('box')

function mount() {
  const el = box.value
  if (!el) return

  const widget = document.createElement('div')
  widget.className = 'tradingview-widget-container__widget'

  const script = document.createElement('script')
  script.src = SCRIPT
  script.async = true
  script.textContent = JSON.stringify({
    width: '100%',
    height: height.value,
    symbolsGroups: [{ name: 'Quotes', symbols: props.quotes.map(quote => ({ name: quote.tv, displayName: quote.name })) }],
    showSymbolLogo: false,
    // The tile's own color shows through, in either mode.
    isTransparent: true,
    colorTheme: mode.value === 'paper' ? 'light' : 'dark',
    locale: 'en'
  })

  el.replaceChildren(widget, script)
}

onMounted(mount)
// The other mode is a new widget: it takes its settings once, when it is built.
watch([() => props.quotes, mode], mount)
</script>
