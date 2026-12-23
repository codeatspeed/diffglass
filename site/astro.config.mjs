import { defineConfig } from 'astro/config'
import { offline } from './scripts/offline.mjs'

export default defineConfig({
  site: 'https://codeatspeed.github.io',
  base: '/diffglass',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  integrations: [offline()],
})
