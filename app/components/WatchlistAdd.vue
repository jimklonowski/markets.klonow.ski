<template>
  <!-- The last tile of the watchlist: a dashed box that is itself the field. -->
  <form
    class="flex min-h-24 min-w-0 flex-col justify-center gap-1 border border-dashed border-line-field px-3 py-2.5 focus-within:border-accent"
    @submit.prevent="submit"
  >
    <label
      :for="id"
      class="text-label tracking-[0.06em] text-muted uppercase"
    >Add a symbol</label>
    <input
      :id="id"
      v-model="text"
      type="text"
      class="tap w-full min-w-0 bg-transparent font-display text-figure leading-tight text-hi uppercase outline-none placeholder:text-ghost"
      placeholder="+"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      enterkeyhint="done"
      maxlength="12"
      :aria-describedby="`${id}-note`"
      @input="result = null"
    >
    <span
      :id="`${id}-note`"
      role="status"
      class="text-small"
      :class="result && result !== 'added' ? 'text-warn' : 'text-muted'"
    >{{ note }}</span>
  </form>
</template>

<script setup lang="ts">
// Adds a ticker to the reader's watchlist. Says what happened in the tile itself, where the
// reader is looking.
import type { AddResult } from '~/composables/useWatchlist'

const { add } = useWatchlist()
const id = useId()
const text = ref('')
const result = ref<AddResult | null>(null)
const last = ref('')

const NOTES: Record<AddResult, (symbol: string) => string> = {
  added: s => `${s} added`,
  exists: s => `${s} is already here`,
  board: s => `${s} is on the board above`,
  invalid: () => 'not a ticker',
  full: () => `the list is full (${MAX_WATCHLIST})`
}

const note = computed(() => (result.value ? NOTES[result.value](last.value) : 'this device only'))

function submit() {
  if (!text.value.trim()) return
  last.value = text.value.trim().toUpperCase()
  result.value = add(text.value)
  if (result.value === 'added') text.value = ''
}
</script>
