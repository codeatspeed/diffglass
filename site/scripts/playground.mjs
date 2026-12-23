// Puts the browser version of Diffglass (../dist, from web/build.sh) and the samples where Astro finds them.
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const at = p => fileURLToPath(new URL(p, import.meta.url)), app = at('../public/playground/app')
if (!existsSync(at('../../dist/surface.wasm'))) {
  console.error('Build the browser version first: web/build.sh')
  process.exit(1)
}
mkdirSync(app, { recursive: true })
cpSync(at('../../dist'), app, { recursive: true })
cpSync(at('../samples'), app + '/samples', { recursive: true, filter: f => !f.endsWith('.md') })
