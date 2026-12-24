// A fresh Chrome, and how the pages in it are measured: the same way for every site and tool.
//
// "First changes" is read from the screen: the first frame in which 2% of the pixels are tinted like
// added or removed lines. Scrolling is a wheel of 120 pixels every 8 ms for 2 seconds; a frame is late
// when it took more than 25 ms, which on a 60 Hz display means one was skipped.
// CHROME is the path of the browser, SHOTS a folder for two pictures of
// each page: the frame that counted as its first changes, and what it shows after it was scrolled.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const sleep = ms => new Promise(done => setTimeout(done, ms))

/// The tab at the other end of a debugging address.
export async function attach(address) {
  const ws = new WebSocket(address), wait = new Map(), on = {}
  await new Promise((done, failed) => { ws.onopen = done; ws.onerror = () => failed(Error('no answer from the browser')) })
  let id = 0
  const cmd = (method, params = {}) => new Promise(done => { wait.set(++id, done); ws.send(JSON.stringify({ id, method, params })) })
  ws.onmessage = m => {
    const d = JSON.parse(m.data)
    if (d.id) { wait.get(d.id)?.(d.result); wait.delete(d.id) } else on[d.method]?.(d.params)
  }
  ws.onclose = () => { for (const done of wait.values()) done(undefined) }
  const run = async expression => (await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
  return { cmd, on, run, close: () => ws.close() }
}

export async function chrome(port) {
  const dir = mkdtempSync(tmpdir() + '/bench-chrome-')
  const p = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run',
    '--no-default-browser-check', '--window-size=1300,900', 'about:blank'], { stdio: 'ignore' })
  for (let i = 0; i < 80; i++) { await sleep(150); try { await fetch(`http://127.0.0.1:${port}/json/version`); break } catch {} }
  const tab = async () => {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
    const a = await attach(t.webSocketDebuggerUrl)
    return { ...a, close: () => { a.close(); return fetch(`http://127.0.0.1:${port}/json/close/${t.id}`) } }
  }
  // Pictures are looked at in a tab of their own.
  const eye = await tab()
  const tinted = jpeg => eye.run(`(async () => {
    const i = new Image(); i.src = 'data:image/jpeg;base64,${jpeg}'; await i.decode()
    const c = Object.assign(document.createElement('canvas'), { width: 180, height: 115 }).getContext('2d')
    c.drawImage(i, 0, 0, 180, 115)
    const d = c.getImageData(0, 0, 180, 115).data; let n = 0
    for (let k = 0; k < d.length; k += 4) { const [r, g, b] = [d[k], d[k + 1], d[k + 2]]; if (g - Math.max(r, b) >= 8 || (r - g >= 12 && r - b >= 8)) n++ }
    return n / (180 * 115)
  })()`)
  const close = async () => {
    const gone = new Promise(done => p.on('exit', done))
    p.kill()
    await Promise.race([gone, sleep(3000)])
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } catch {}
  }
  return { tab, tinted, close }
}

const FRAMES = `(async () => { const iv = []; let last = 0; const stop = performance.now() + 2000
  await new Promise(done => { const f = t => { if (last) iv.push(t - last); last = t; performance.now() < stop ? requestAnimationFrame(f) : done() }; requestAnimationFrame(f) }); return iv })()`

/// Watches tab `t` until changes are on its screen, for at most `limit` ms from `start`, then for `settle` ms more,
/// then scrolls it. `go` starts what is to be watched.
export async function measure(browser, t, { start, go, limit, settle, shot }) {
  let bytes = 0, first = null
  const frames = []
  t.on['Network.loadingFinished'] = p => { bytes += p.encodedDataLength }
  t.on['Page.screencastFrame'] = p => { t.cmd('Page.screencastFrameAck', { sessionId: p.sessionId }); frames.push([p.metadata.timestamp * 1000, p.data]) }
  for (const c of ['Page', 'Network', 'Runtime']) await t.cmd(c + '.enable')
  await t.cmd('Network.clearBrowserCache')
  await t.cmd('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 720, maxHeight: 460 })
  start ??= Date.now()
  await go?.()
  while (first === null && Date.now() < start + limit) {
    const f = frames.shift()
    if (!f) { await sleep(20); continue }
    if (f[0] < start || await browser.tinted(f[1]) < 0.02) continue
    first = Math.round(f[0] - start)
    if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${shot}-first.jpg`, Buffer.from(f[1], 'base64'))
  }
  await sleep(settle)
  await t.cmd('Page.stopScreencast')
  const loaded = bytes
  const watched = t.run(FRAMES), stop = Date.now() + 1900
  while (Date.now() < stop) { await t.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 500, deltaX: 0, deltaY: 120 }); await sleep(8) }
  const iv = await watched ?? []
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${shot}.png`, Buffer.from((await t.cmd('Page.captureScreenshot')).data, 'base64'))
  return { first, mb: +(loaded / 1e6).toFixed(2), late: iv.filter(x => x > 25).length, longest: iv.length ? Math.round(Math.max(...iv)) : null }
}

export const median = a => {
  if (a.length === 0 || a.includes(null)) return null
  const s = a.toSorted((x, y) => x - y), m = s.length >> 1
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) * 50) / 100
}

/// One table per case: `{ case: { tool: [sample] } }`.
export function tables(rows, limit, downloaded) {
  let out = ''
  for (const [name, tools] of Object.entries(rows)) {
    out += `\n**${name}**\n\n| | First changes: median | Fastest | Slowest |${downloaded ? ' Downloaded |' : ''} Late frames in 2 s | Longest frame |\n|---|---|---|---|---|---|${downloaded ? '---|' : ''}\n`
    for (const [tool, v] of Object.entries(tools)) {
      const ms = v.map(x => x.first).filter(x => x !== null), say = n => n.toLocaleString('en', { maximumFractionDigits: 0 }) + ' ms'
      const seen = ms.length === v.length ? `${say(median(ms))} | ${say(Math.min(...ms))} | ${say(Math.max(...ms))}` : `not seen within ${limit / 1000} s in ${v.length - ms.length} of ${v.length} | |`
      const all = k => median(v.map(x => x[k]))
      const label = tool.replace(/(--[\w-]+)/g, '`$1`')
      out += `| ${label} | ${seen} |${downloaded ? ` ${all('mb')} MB |` : ''} ${all('late')} | ${all('longest')} ms |\n`
    }
  }
  return out.trim() + '\n'
}
