// markets.klonow.ski. Everything shared with the rest of the suite (Nuxt UI, ESLint and VueUse,
// the terminal theme, fonts, the Cloudflare preset, the dev server's host and TLS, lint style)
// comes from the base layer, the @klonowski/base package (github.com/jimklonowski/base.klonow.ski);
// this file holds only what is the markets app's own.
export default defineNuxtConfig({
  extends: ['@klonowski/base'],

  devtools: { enabled: true },

  app: {
    head: {
      // The candles, three ways: the .ico for whatever asks for /favicon.ico, the SVG for browsers
      // that take one, the PNG for a phone's home screen.
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }
      ]
    }
  },

  // Tailwind, Nuxt UI, then the layer's theme (see the file).
  css: ['~/assets/css/main.css'],

  // Server-only: never sent to the browser. Set with NUXT_* environment variables
  // (NUXT_FINNHUB_API_KEY, NUXT_FRED_API_KEY), never here.
  runtimeConfig: {
    /** Finnhub (finnhub.io): stock and fund quotes. Empty: the board shows made-up figures,
     *  marked as such (server/utils/quoteProvider.ts). */
    finnhubApiKey: '',
    /** FRED (fred.stlouisfed.org): Treasury yields, CPI, fed funds. Empty with a Finnhub key
     *  set: those tiles say "no quote". */
    fredApiKey: ''
  },

  // Kept equal to wrangler.jsonc compatibility_date.
  compatibilityDate: '2026-10-01'
})
