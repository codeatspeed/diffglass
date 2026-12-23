// Writes the playground's service worker after a build. It keeps the playground, so that it works without a connection. The large Linux patch stays out.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const files = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : [p] })

const worker = (name, urls) => `const NAME = '${name}'
const FILES = ${JSON.stringify(urls)}
addEventListener('install', e => e.waitUntil(
  caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())))
addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(all => Promise.all(all.filter(n => n.startsWith('diffglass-') && n !== NAME).map(n => caches.delete(n))))
  .then(() => clients.claim())))
addEventListener('fetch', e => {
  // Requests to GitHub, for a link that someone pastes, pass by.
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)))
})
`

export const offline = () => ({
  name: 'offline-playground',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const root = fileURLToPath(dir), play = join(root, 'playground')
      const keep = [...files(play), ...files(join(root, '_astro')), join(root, 'icon.svg')].filter(f => !f.endsWith('sw.js') && !f.endsWith('.gzip')).sort()
      const hash = createHash('sha256')
      for (const f of keep) hash.update(relative(root, f)).update(readFileSync(f))
      const urls = keep.map(f => relative(play, f)).map(f => f === 'index.html' ? './' : f)
      writeFileSync(join(play, 'sw.js'), worker(`diffglass-${hash.digest('hex').slice(0, 12)}`, urls))
      console.log(`playground/sw.js keeps ${keep.length} files`)
    },
  },
})
