import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The rules every suite app's setup has to keep, which nothing else would catch before a deploy.

function file(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

describe('suite setup', () => {
  it('uses one compatibility date for Nuxt and for the Worker', () => {
    const nuxt = file('nuxt.config.ts').match(/compatibilityDate:\s*'(\d{4}-\d{2}-\d{2})'/)?.[1]
    const worker = file('wrangler.jsonc').match(/"compatibility_date":\s*"(\d{4}-\d{2}-\d{2})"/)?.[1]
    expect(nuxt).toBeDefined()
    expect(worker).toBe(nuxt)
  })

  it('starts the stylesheet with Tailwind, Nuxt UI, then the layer\'s theme', () => {
    const imports = [...file('app/assets/css/main.css').matchAll(/^@import\s+"([^"]+)";/gm)].map(m => m[1])
    expect(imports.slice(0, 3)).toEqual(['tailwindcss', '@nuxt/ui', '@klonowski/base/theme.css'])
  })

  it('serves the Worker on its custom domain only', () => {
    const worker = file('wrangler.jsonc')
    expect(worker).toMatch(/"workers_dev":\s*false/)
    expect(worker).toMatch(/"preview_urls":\s*false/)
  })

  it('installs the base layer at a release tag, not through a local link', () => {
    const pkg = JSON.parse(file('package.json')) as { dependencies: Record<string, string> }
    expect(pkg.dependencies['@klonowski/base']).toMatch(/^github:jimklonowski\/base\.klonow\.ski#\d{4}\.\d{2}\.\d{2}[a-z]?$/)
  })
})
