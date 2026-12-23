// node bench/web.mjs [ROUNDS] [PAGE] : the same public pull requests in Diffglass, GitHub and DiffsHub.
//
// From opening the address to the first changes on screen, in a fresh Chrome with an empty cache, signed in nowhere.
// Without PAGE, npm/web is served from this computer with 40 ms of delay and 50 Mbit/s for each file, since a local
// file would arrive sooner than any website. PAGE is the address of a hosted copy instead. The diff itself comes
// from GitHub each time. GitHub allows 60 requests an hour without a token, and each
// pull request takes three or more, with its comments: 5 rounds an hour and no more.
// See chrome.mjs for how it measures.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { chrome, measure, sleep, tables } from './chrome.mjs'

const ROUNDS = +(process.argv[2] ?? 5), PORT = 8124, DELAY = 40, MBIT = 50, LIMIT = 15000
const PAGE = process.argv[3] ?? `http://127.0.0.1:${PORT}/`
const PULLS = {
  'vitejs/vite/pull/15000': '10 files, +61 −3',
  'vitejs/vite/pull/3588': '33 files, +2,993 −2,114',
  'denoland/deno/pull/12369': '78 files, +2,972 −5,118',
}
const SITES = {
  Diffglass: p => `${PAGE}?pr=https://github.com/${p}`,
  GitHub: p => `https://github.com/${p}/files`,
  DiffsHub: p => `https://diffshub.com/${p}`,
}

const web = new URL('../npm/web/', import.meta.url)
if (!process.argv[3] && !existsSync(new URL('surface.wasm', web))) { console.error('run npm/build.sh first'); process.exit(1) }
const TYPES = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm' }, packed = {}
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html'
  try {
    const body = packed[p] ??= gzipSync(readFileSync(new URL(p, web)), { level: 9 })
    await sleep(DELAY + body.length * 8 / (MBIT * 1000))
    r.writeHead(200, { 'content-type': TYPES[p.split('.').pop()] ?? 'text/plain', 'content-encoding': 'gzip' }).end(body)
  } catch { r.writeHead(404).end() }
}).listen(PORT, '127.0.0.1')

const browser = await chrome(9445), rows = {}, sites = Object.keys(SITES)
for (let round = 0; round < ROUNDS; round++) for (const [pull, size] of Object.entries(PULLS)) for (let i = 0; i < sites.length; i++) {
  const site = sites[(i + round) % sites.length], t = await browser.tab()
  const got = await measure(browser, t, {
    go: () => t.cmd('Page.navigate', { url: SITES[site](pull) }), limit: LIMIT, settle: 2500, shot: `${site}-${pull.split('/').pop()}-${round}`,
  })
  const name = `[${pull.replace('/pull/', '#')}](https://github.com/${pull}): ${size}`
  rows[name] ??= Object.fromEntries(sites.map(s => [s, []]))
  rows[name][site].push(got)
  // An error is red too, and would count as the first changes.
  if (site === 'Diffglass' && !await t.run('globalThis.diffglassPlace?.()?.[3] > 1')) {
    console.error(`Diffglass did not open ${pull}. GitHub's hourly limit is probably used up: https://api.github.com/rate_limit`)
    await browser.close()
    process.exit(1)
  }
  await t.close()
}
const out = tables(rows, LIMIT, true)
console.log(out)
if (ROUNDS >= 5) {
  const name = process.argv[3] ? 'hosted' : 'web'
  writeFileSync(new URL(`results/${name}.md`, import.meta.url), out)
  writeFileSync(new URL(`results/${name}.json`, import.meta.url), JSON.stringify(rows, null, 1) + '\n')
}
await browser.close()
server.close()
process.exit(0)
