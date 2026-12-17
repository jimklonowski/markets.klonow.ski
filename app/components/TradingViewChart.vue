<template>
  <!-- TradingView's script fills this box with its chart, in a frame of its own. -->
  <div
    ref="box"
    class="tradingview-widget-container size-full"
  />
</template>

<script setup lang="ts">
// TradingView's free Advanced Chart widget: the chart, its ranges, drawing tools and indicators
// are all theirs, drawn in a frame from their servers. Client only (the parent wraps it in
// <ClientOnly>): the widget is built by a script that reads its settings from its own text.
//
// The widget shows what TradingView's free feed has, which is delayed for most exchanges and has
// nothing to do with where this app's own quotes come from.
const props = defineProps<{
  /** TradingView's name for the instrument: `NVDA`, `OANDA:XAUUSD`. */
  symbol: string
}>()

const SCRIPT = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'

const { mode } = useSuiteTheme()
const box = useTemplateRef<HTMLDivElement>('box')

function mount() {
  const el = box.value
  if (!el) return

  const widget = document.createElement('div')
  widget.className = 'tradingview-widget-container__widget size-full'

  const script = document.createElement('script')
  script.src = SCRIPT
  script.async = true
  script.textContent = JSON.stringify({
    autosize: true,
    symbol: props.symbol,
    interval: 'D',
    timezone: 'Etc/UTC',
    theme: mode.value === 'paper' ? 'light' : 'dark',
    style: '1',
    locale: 'en',
    allow_symbol_change: false,
    hide_side_toolbar: false,
    calendar: false,
    support_host: 'https://www.tradingview.com'
  })

  el.replaceChildren(widget, script)
}

onMounted(mount)
// A new symbol or the other mode is a new widget: it takes its settings once, when it is built.
watch([() => props.symbol, mode], mount)
</script>
