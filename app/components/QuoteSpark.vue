<template>
  <!-- Stretched to whatever room the row leaves it (`preserveAspectRatio="none"`), the stroke
       kept at its own width. Decorative: the figures beside it say the same thing. -->
  <svg
    v-if="points"
    aria-hidden="true"
    viewBox="0 0 100 28"
    preserveAspectRatio="none"
    class="h-5.5 min-w-0 flex-1"
  >
    <!-- Where zero is, when the line has been on both sides of it. -->
    <line
      v-if="level !== null"
      x1="0"
      x2="100"
      :y1="level"
      :y2="level"
      stroke="currentColor"
      stroke-width="1"
      stroke-opacity="0.5"
      stroke-dasharray="2 3"
      vector-effect="non-scaling-stroke"
    />
    <polyline
      :points="points"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>

<script setup lang="ts">
// A tile's sparkline: the recent figures as one line, in the color of the text around it.
const props = defineProps<{
  series?: readonly number[]
  /** Mark zero with a dashed line, for a figure whose sign matters (a spread). */
  zero?: boolean
}>()

const points = computed(() => sparkPoints(props.series ?? []))
const level = computed(() => (props.zero ? sparkLevel(props.series ?? [], 0) : null))
</script>
