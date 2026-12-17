<template>
  <!-- A form, so Enter and a phone keyboard's "go" both submit it. -->
  <form
    role="search"
    @submit.prevent="open"
  >
    <UInput
      ref="field"
      v-model="text"
      size="lg"
      class="w-full"
      :ui="{ base: 'h-10 uppercase placeholder:normal-case' }"
      :color="invalid ? 'error' : 'primary'"
      :highlight="invalid"
      placeholder="open a symbol…"
      aria-label="Open a symbol's chart"
      :aria-invalid="invalid"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      enterkeyhint="go"
      maxlength="12"
      @keydown.esc="text = ''"
    >
      <template #leading>
        <span
          aria-hidden="true"
          class="text-accent"
        >❯</span>
      </template>
      <template #trailing>
        <UKbd
          value="/"
          class="hidden sm:inline-flex"
        />
      </template>
    </UInput>
  </form>
</template>

<script setup lang="ts">
// The header's field: type a ticker, Enter opens its chart. `/` from anywhere on the page puts
// the caret here (not while typing in another field: defineShortcuts leaves those alone).
const text = ref('')
const submitted = ref(false)
// Only after a try: a half-typed ticker is not an error yet.
const invalid = computed(() => submitted.value && !!text.value.trim() && !normalizeSymbol(text.value))

watch(text, () => {
  if (!text.value.trim() || normalizeSymbol(text.value)) submitted.value = false
})

const field = useTemplateRef('field')
defineShortcuts({
  '/': () => field.value?.inputRef?.focus()
})

async function open() {
  const symbol = normalizeSymbol(text.value)
  if (!symbol) {
    submitted.value = true
    return
  }
  text.value = ''
  await navigateTo(`/chart/${encodeURIComponent(symbol)}`)
}
</script>
