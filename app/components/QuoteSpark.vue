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
const props = defineProps<{ series?: readonly number[] }>()

const points = computed(() => sparkPoints(props.series ?? []))
</script>
