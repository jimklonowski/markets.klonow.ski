<script setup lang="ts">
// The viewport, theme-color and status-bar tags are SuiteApp's: they follow the reader's mode.
useHead({
  titleTemplate: title => title ? `${title} · markets.klonow.ski` : 'markets.klonow.ski'
})

useSeoMeta({
  description: 'Markets at a glance.',
  ogSiteName: 'markets.klonow.ski',
  twitterCard: 'summary'
})
</script>

<template>
  <!-- SuiteApp (base layer) is Nuxt UI's <UApp> plus the theme on <html> and the loading bar. -->
  <SuiteApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </SuiteApp>
</template>
