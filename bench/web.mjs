// node bench/web.mjs [RUNS] [PAGE]: the same public pull requests in Diffglass, GitHub and DiffsHub, in a fresh Chrome.
//
// Without PAGE, dist/ is served from here with 40 ms of delay and 50 Mbit/s a file, since a local
// file would arrive sooner than any website. PAGE is the address of a hosted copy instead.
//
// "First changes" is read from the screen, the same way for every site: the first frame in which 2%
// of the pixels are tinted like added or removed lines. CHROME is the path of the browser.
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { gzipSync } from 'node:zlib'

const RUNS = +(process.argv[2] ?? 3), PORT = 8124, CDP = 9445, DELAY = 40, MBIT = 50
const PAGE = process.argv[3] ?? `http://127.0.0.1:${PORT}/`
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PULLS = ['vitejs/vite/pull/3588', 'denoland/deno/pull/12369']
const SITES = {
  Diffglass: p => `${PAGE}?pr=https://github.com/${p}`,
  GitHub: p => `https://github.com/${p}/files`,
  DiffsHub: p => `https://diffshub.com/${p}`,
}
const sleep = ms => new Promise(done => setTimeout(done, ms))

const TYPES = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm' }, packed = {}
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html'
  try {
    const body = packed[p] ??= gzipSync(readFileSync(new URL('../dist/' + p, import.meta.url)), { level: 9 })
    await sleep(DELAY + body.length * 8 / (MBIT * 1000))
    r.writeHead(200, { 'content-type': TYPES[p.split('.').pop()] ?? 'text/plain', 'content-encoding': 'gzip' }).end(body)
  } catch { r.writeHead(404).end() }
}).listen(PORT, '127.0.0.1')

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${mkdtempSync(tmpdir() + '/bench-')}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1300,900', 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) { await sleep(150); try { await fetch(`http://127.0.0.1:${CDP}/json/version`); break } catch {} }

async function tab() {
  const t = await (await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`, { method: 'PUT' })).json()
  const ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(), on = {}
  await new Promise(done => { ws.onopen = done })
  let id = 0
  const cmd = (method, params = {}) => new Promise(done => { wait.set(++id, done); ws.send(JSON.stringify({ id, method, params })) })
  ws.onmessage = m => {
    const d = JSON.parse(m.data)
    if (d.id) { wait.get(d.id)?.(d.result); wait.delete(d.id) } else on[d.method]?.(d.params)
  }
  const run = async expression => (await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
  return { cmd, on, run, close: () => { ws.close(); return fetch(`http://127.0.0.1:${CDP}/json/close/${t.id}`) } }
}

// The share of tinted pixels in a picture, counted in a tab of its own.
const eye = await tab()
const tinted = jpeg => eye.run(`(async () => {
  const i = new Image(); i.src = 'data:image/jpeg;base64,${jpeg}'; await i.decode()
  const c = Object.assign(document.createElement('canvas'), { width: 180, height: 115 }).getContext('2d')
  c.drawImage(i, 0, 0, 180, 115)
  const d = c.getImageData(0, 0, 180, 115).data; let n = 0
  for (let k = 0; k < d.length; k += 4) { const [r, g, b] = [d[k], d[k + 1], d[k + 2]]; if (g - Math.max(r, b) >= 8 || (r - g >= 12 && r - b >= 8)) n++ }
  return n / (180 * 115)
})()`)

const FRAMES = `(async () => { const iv = []; let last = 0; const stop = performance.now() + 2000
  await new Promise(done => { const f = t => { if (last) iv.push(t - last); last = t; performance.now() < stop ? requestAnimationFrame(f) : done() }; requestAnimationFrame(f) }); return iv })()`
const rows = {}
for (let run = 0; run < RUNS; run++) for (const pull of PULLS) for (const [site, url] of Object.entries(SITES)) {
  const t = await tab(), frames = []
  let bytes = 0
  t.on['Network.loadingFinished'] = p => { bytes += p.encodedDataLength }
  t.on['Page.screencastFrame'] = p => { t.cmd('Page.screencastFrameAck', { sessionId: p.sessionId }); frames.push([p.metadata.timestamp * 1000, p.data]) }
  for (const c of ['Page', 'Network', 'Runtime']) await t.cmd(c + '.enable')
  await t.cmd('Network.clearBrowserCache')
  await t.cmd('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 720, maxHeight: 460 })
  const start = Date.now()
  await t.cmd('Page.navigate', { url: url(pull) })
  await sleep(5000)
  await t.cmd('Page.stopScreencast')
  const loaded = bytes
  let first = null
  for (const [at, jpeg] of frames) if (at >= start && await tinted(jpeg) >= 0.02) { first = Math.round(at - start); break }
  // Two seconds of a fast wheel.
  const watched = t.run(FRAMES), stop = Date.now() + 1900
  while (Date.now() < stop) { await t.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 500, deltaX: 0, deltaY: 120 }); await sleep(8) }
  const iv = await watched ?? []
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${site}-${pull.split('/')[1]}-${run}.png`, Buffer.from((await t.cmd('Page.captureScreenshot')).data, 'base64'))
  ;(rows[`${pull} | ${site}`] ??= []).push({ first, mb: loaded / 1e6, worst: Math.max(...iv), late: iv.filter(x => x > 25).length })
  await t.close()
}
const median = a => a.includes(null) ? null : a.toSorted((x, y) => x - y)[a.length >> 1]
console.log('| Pull request | Site | First changes | Downloaded | Late frames in 2 s | Longest frame |\n|---|---|---|---|---|---|')
for (const [name, v] of Object.entries(rows).sort()) {
  const of = k => median(v.map(x => x[k])), firsts = v.map(x => x.first)
  const seen = of('first') === null ? 'not seen in 5 s' : `${of('first')} ms (${Math.min(...firsts)}–${Math.max(...firsts)})`
  console.log(`| ${name} | ${seen} | ${of('mb').toFixed(2)} MB | ${of('late')} | ${of('worst').toFixed(0)} ms |`)
}
chrome.kill()
server.close()
process.exit(0)
