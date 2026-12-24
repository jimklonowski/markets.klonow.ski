<template>
  <section
    v-if="events.length"
    class="flex min-w-0 flex-col gap-0.5"
    aria-label="Economic calendar"
  >
    <TuiHeader
      as="h2"
      label="Calendar"
      fill
    >
      New York time
    </TuiHeader>
    <ol class="flex flex-col">
      <li
        v-for="event in events"
        :key="`${event.date} ${event.name}`"
        class="flex items-baseline justify-between gap-4 border-b border-line-soft py-1.5"
      >
        <!-- To the chart of the figure it will move, where the board has one. -->
        <NuxtLink
          v-if="event.symbol"
          :to="`/chart/${event.symbol}`"
          class="tap min-w-0 text-hi transition-colors hover:text-accent"
        >{{ event.name }}</NuxtLink>
        <span
          v-else
          class="min-w-0 text-hi"
        >{{ event.name }}</span>
        <time
          :datetime="event.date"
          class="shrink-0 text-label tracking-[0.06em] uppercase"
          :class="event.date === today ? 'text-accent' : 'text-muted'"
        >{{ formatDay(event.date, today) }} · {{ event.time }}</time>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
// The next few economic releases and Fed decisions (shared/utils/calendar.ts). It asks for
// nothing, and counts from the suite's clock in New York's days: the server and the browser
// write the same list.
const SHOWN = 6

const now = useSuiteNow()
const today = computed(() => newYorkDate(now.value))
const events = computed(() => eventsFrom(today.value, SHOWN))
</script>
