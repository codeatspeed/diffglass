// Boots `pkg/ui`'s browser host and adds what it leaves to the app: files dropped on the page, pull
// request links pasted into it or given as `?pr=`, the shortcuts it does not forward (Cmd+K, arrows), and the clock around a parse.

import { EV } from './js/abi.js'
import { showIcons } from './icons.js'
import { showPictures } from './pictures.js'
import { openStore } from './store.js'
import { openToken } from './token.js'
import { wholeLines } from './lines.js'
import { fetchPullRequest, postToPullRequest, pullRequest, pullRequestComments, pullRequestFiles } from './pr.js'

const CMD = 1, SHIFT = 2, CTRL = 8
const WANTS_STRESS = 1, PALETTE_OPEN = 2, FIND_OPEN = 4, HAS_PICTURES = 8, MOVING = 16, LIGHT = 32, FILTERING = 64, TO_SAVE = 128, TO_COPY = 256, RELOAD = 512, ASKING = 1024, DIALOG_OPEN = 2048, REMARKS = 4096, TO_POST = 8192, DRAWER_OPEN = 16384
// The key codes AppKit sends, which `pkg/ui` uses on every host.
const CODES = {
  Enter: 13, Escape: 27, ' ': 32,
  ArrowUp: 63232, ArrowDown: 63233, Home: 63273, End: 63275, PageUp: 63276, PageDown: 63277,
}
const HAS_DOC_KEYS = new Set(['f', 'a'])
const PALETTE_KEYS = new Set(['Enter', 'Escape', 'ArrowUp', 'ArrowDown'])
const FIND_KEYS = new Set([...PALETTE_KEYS, 'PageUp', 'PageDown'])
const REVIEW_KEYS = new Set(['j', 'k', 'g', 'G', 's', 'w', 'i', 'x', 'v', 'c', 'C', 'd', 'e', 't', 'f', 'm', 'y', 'r', 'n', 'p', 'o', '/', '?', '.', ',', ' ', 'Escape', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

const surface = document.getElementById('surface')
const errorBox = document.getElementById('error')
const pictures = showPictures(document.getElementById('pictures'), () => repaint())
const icons = showIcons(document.getElementById('icons'), () => repaint())
// `?forget` is for the website's tour: it keeps nothing, and starts with the settings a new visitor has.
const store = new URLSearchParams(location.search).has('forget') ? openStore(() => null) : openStore()
const token = openToken()
let wasm = null, handle = 0n, pointer = { x: -1, y: -1 }, loading = false

// Settles after the app's first frame. A pull request can arrive before the module has started.
let started
const running = new Promise(done => { started = done })

const params = new URLSearchParams(location.search)
// Start compiling WebAssembly, fetching the shader, and (for local diffs) reading the first chunk
// immediately so everything overlaps with WebGPU init and frame 1 already shows the diff.
const nativeFetch = globalThis.fetch.bind(globalThis)
const wasmCompiled = typeof WebAssembly.compileStreaming === 'function'
  ? WebAssembly.compileStreaming(nativeFetch('surface.wasm')).catch(() => null)
  : null
const wgslResponse = nativeFetch('js/ui.wgsl').catch(() => null)
let usedWasmShim = false, usedWgslShim = false
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input?.url ?? ''
  if (!usedWasmShim && wasmCompiled && /(^|\/)surface\.wasm$/.test(url)) {
    usedWasmShim = true
    return Promise.resolve(new Response(new ArrayBuffer(0)))
  }
  if (!usedWgslShim && wgslResponse && /(^|\/)js\/ui\.wgsl$/.test(url)) {
    usedWgslShim = true
    return wgslResponse.then(r => r ?? nativeFetch(input, init))
  }
  return nativeFetch(input, init)
}

const localName = params.get('diff')
let earlyLocal = null
const earlyLocalPromise = localName ? (async () => {
  const r = await nativeFetch('changes.diff', { cache: 'no-store' }).catch(() => null)
  if (!r?.ok || !r.body) return null
  const reader = r.body.getReader()
  const gen = wholeLines(reader, 1 << 18, 1 << 14)
  const first = await gen.next()
  earlyLocal = { reader, gen, first: first.done ? null : first.value, done: first.done, fed: false }
  return earlyLocal
})() : null

// The host keeps its instance to itself, so take the exports as they pass and watch each step.
const instantiate = WebAssembly.instantiate
WebAssembly.instantiate = async (bytes, imports) => {
  const pre = wasmCompiled && bytes instanceof ArrayBuffer && bytes.byteLength === 0 ? await wasmCompiled : null
  const { module, instance } = pre
    ? { module: pre, instance: await instantiate(pre, imports) }
    : await instantiate(bytes, imports)
  wasm = instance.exports
  const exports = {
    ...wasm,
    open_surface(w, h, reduced) {
      handle = wasm.open_surface(w, h, reduced)
      wasm.diffglass_set_cell(handle, cellWidth())
      measureLetters()
      wasm.diffglass_system_light(handle, lightPages.matches ? 1 : 0)
      send('diffglass_recall', store.read('settings'))
      if (earlyLocal && !earlyLocal.fed) {
        earlyLocal.fed = true
        title(localName)
        belongs(null, null)
        wasm.diffglass_begin(handle)
        if (earlyLocal.first) give('diffglass_more', earlyLocal.first)
        if (earlyLocal.done) send('diffglass_finish', '')
        const asked = take(wasm.diffglass_asked(handle))
        if (asked) send('diffglass_recall', store.read(asked))
      } else if (!localName && !params.get('pr') && !params.get('sample') && !params.has('stress')) {
        idle(warm)
      }
      return handle
    },
    step_surface(...args) {
      const ok = wasm.step_surface(...args)
      started()
      const status = wasm.diffglass_status(handle)
      document.documentElement.classList.toggle('light', !!(status & LIGHT))
      document.documentElement.classList.toggle('dialog', !!(status & (PALETTE_OPEN | DIALOG_OPEN)))
      document.documentElement.classList.toggle('drawer', !!(status & DRAWER_OPEN))
      if (status & TO_SAVE) store.save(take(wasm.diffglass_saves(handle)))
      if (status & RELOAD) {
        wasm.diffglass_reloadable(handle, 1)
        again?.()
      }
      if (status & REMARKS) readComments()
      if (status & TO_POST) post(take(wasm.diffglass_parcel(handle)))
      if (status & ASKING) {
        for (let asked; (asked = wasm.diffglass_ask(handle));) answer(asked, take(wasm.diffglass_blob_len(handle)))
      }
      if (status & TO_COPY) {
        navigator.clipboard?.writeText(take(wasm.diffglass_clip(handle))).catch(() => fail(Error('The browser did not allow copying.')))
      }
      icons.step(wasm, handle)
      pictures.step(wasm, handle, !!(status & HAS_PICTURES))
      if (!loading && status & WANTS_STRESS) {
        loading = true
        setTimeout(loadStress)
      }
      return ok
    },
  }
  return { module, instance: { exports } }
}

const lightPages = matchMedia('(prefers-color-scheme: light)')
lightPages.addEventListener('change', () => {
  if (!wasm) return
  wasm.diffglass_system_light(handle, lightPages.matches ? 1 : 0)
  repaint()
})

const idle = window.requestIdleCallback ?? (run => setTimeout(run, 200))
function warm() {
  try { wasm.diffglass_warm() } catch (err) { fail(err) }
}

// The advance of one code cell in the font `render.js` draws with.
function cellWidth() {
  const ink = document.createElement('canvas').getContext('2d')
  ink.font = '400 13px ui-monospace,SFMono-Regular,Menlo,monospace'
  return ink.measureText('0'.repeat(100)).width / 100
}

// The width of every letter of a file's folder, whose end the name follows.
function measureLetters() {
  const ink = document.createElement('canvas').getContext('2d'), at = wasm.blood_alloc(95 * 4, 16) >>> 0
  if (!at) return
  ink.font = '400 13px system-ui,sans-serif'
  new Float32Array(wasm.memory.buffer, at, 95).set(Array.from({ length: 95 }, (_, i) => ink.measureText(String.fromCharCode(32 + i).repeat(20)).width / 20))
  wasm.diffglass_set_letters(handle, at, 95)
  wasm.blood_free(at, 95 * 4)
}

// Hands the app bytes. Returns what `call` does, or false when there is no memory for them.
function give(call, bytes) {
  const size = Math.max(bytes.length, 1), at = wasm.blood_alloc(size, 16) >>> 0
  if (!at) return false
  new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes)
  const result = wasm[call](handle, at, bytes.length)
  wasm.blood_free(at, size)
  return result ?? true
}

// Hands the app a text, and reads the one it left for the page.
const send = (call, text) => give(call, new TextEncoder().encode(text))
function take(n) {
  const at = n && wasm.blood_alloc(n, 16) >>> 0
  if (!at) return ''
  wasm.diffglass_blob(handle, at, n)
  const text = new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, at, n))
  wasm.blood_free(at, n)
  return text
}

// Fetches a whole file, for the lines the diff leaves out.
async function answer(asked, path) {
  const from = reach
  const bytes = await Promise.resolve(from?.(path, asked % 2 === 0)).catch(() => null)
  if (from !== reach) return
  const n = bytes?.length ?? 0, size = Math.max(n, 1), at = wasm.blood_alloc(size, 16) >>> 0
  if (!at) return
  if (n) new Uint8Array(wasm.memory.buffer, at, n).set(bytes)
  wasm.diffglass_answer(handle, asked, bytes ? 1 : 0, at, n)
  wasm.blood_free(at, size)
  repaint()
}

// The comments of the open pull request come after its diff, which does not wait for them.
async function readComments() {
  const pr = open
  wasm.diffglass_fetching_remarks(handle)
  const found = pr && await pullRequestComments(pr, fetch, token.get()).catch(() => null)
  if (pr !== open) return
  send('diffglass_remarks', found ? [found.head, ...found.pages].join('\x1e') : '')
  repaint()
}

async function post(parcel) {
  const pr = open, at = parcel.indexOf('\x1f')
  let why = ''
  try {
    await postToPullRequest(pr, parcel.slice(0, at), parcel.slice(at + 1), fetch, token.get())
    errorBox.hidden = true
  } catch (err) {
    why = err.message
    if (err.wantsToken) fail(Object.assign(Error('To post, GitHub wants a token that can write to pull requests. Add one, then send again.'), { again: () => { errorBox.hidden = true } }))
  }
  if (pr !== open) return
  send('diffglass_posted', why)
  repaint()
}

const clamp = v => Math.max(-0x7fffffff, Math.min(0x7fffffff, Math.round(v)))
function input(kind, mods = 0, a = 0, b = 0) {
  wasm.diffglass_input(handle, BigInt(Math.round(performance.now() * 1e6)), kind, mods, clamp(a), clamp(b))
}

// The host paints after each event it handles; a still pointer is one that changes nothing.
function repaint() {
  surface.dispatchEvent(new PointerEvent('pointermove', {
    isPrimary: true, pointerId: 1, clientX: pointer.x, clientY: pointer.y,
  }))
}

// What the next diff belongs to. `files` fetches what it leaves out, when there is somewhere to
// fetch it from.
function belongs(files, pr) {
  open = pr?.number ? pr : null
  wasm.diffglass_on_github(handle, open ? 1 : 0)
  wasm.diffglass_fetchable(handle, files ? 1 : 0)
  reach = files
  pictures.reset(files)
  send('diffglass_known', store.names())
}

// Gives the files that are here the marks they had last time, and paints.
function show() {
  const asked = take(wasm.diffglass_asked(handle))
  if (asked) send('diffglass_recall', store.read(asked))
  repaint()
}

// A page in the background gets no frames, and nobody waits for one there.
const nextFrame = () => new Promise(done => {
  if (document.hidden) return setTimeout(done)
  requestAnimationFrame(done)
  setTimeout(done, 200)
})

// Reads a stream into the app. The first files show while the rest is on its way, and each frame
// spends only part of its time on reading. Another diff that begins puts an end to this one.
const BUDGET_MS = 6
let arrival = 0
async function arrive(stream, broken, pre = null) {
  const mine = ++arrival, reader = pre ? pre.reader : stream.getReader()
  const gen = pre ? pre.gen : wholeLines(reader, 1 << 18, 1 << 14)
  let frame = null, spent = 0, all = 0, why = ''
  const clocked = run => {
    const t0 = performance.now(), result = run(), took = performance.now() - t0
    spent += took
    all += took
    wasm.diffglass_set_parse_us(handle, Math.max(1, Math.round(all * 1000)))
    return result
  }
  if (!pre?.fed) wasm.diffglass_begin(handle)
  surface.focus({ preventScroll: true })
  let shown = !!pre?.fed
  try {
    if (pre && !pre.fed && pre.first) {
      if (!clocked(() => give('diffglass_more', pre.first))) why = 'the rest does not fit in this tab’s memory'
      else { shown = true; spent = 0; show() }
    }
    if (!why && !pre?.done) {
      for await (const part of gen) {
        if (mine !== arrival) return
        if (!clocked(() => give('diffglass_more', part))) {
          why = 'the rest does not fit in this tab’s memory'
          break
        }
        if (!shown) {
          shown = true
          spent = 0
          show()
          continue
        }
        frame ??= nextFrame().then(() => {
          frame = null
          spent = 0
          if (mine === arrival) show()
        })
        if (spent > BUDGET_MS) await frame
      }
    }
  } catch {
    why = broken
  } finally {
    reader.cancel().catch(() => {})
  }
  if (mine !== arrival) return
  if (!(pre?.fed && pre?.done)) {
    clocked(() => send('diffglass_finish', why))
    show()
  }
}

function title(name) {
  send('diffglass_title', name)
  document.title = `${name} – Diffglass`
}

// Whatever was asked for last wins; a slow download must not replace a newer file.
let request = 0, again = null, reach = null, open = null
function loadStress() {
  request++
  errorBox.hidden = true
  try {
    arrival++
    wasm.diffglass_stage_stress(handle)
    repeat(null)
    title('Stress test')
    belongs(null, null)
    const t0 = performance.now()
    wasm.diffglass_parse(handle)
    wasm.diffglass_set_parse_us(handle, Math.max(1, Math.round((performance.now() - t0) * 1000)))
    surface.focus({ preventScroll: true })
    show()
  } catch (err) {
    fail(err)
  } finally {
    loading = false
  }
}

// How `R` reads the open diff again, if it can.
function repeat(run) {
  again = run
  wasm.diffglass_reloadable(handle, run ? 1 : 0)
}

// `read` gives a stream, and `broken` says why it may stop half way.
async function load(name, read, broken, files = null, newer = false, pr = null) {
  const mine = ++request
  errorBox.hidden = true
  try {
    const stream = await read()
    // A newer version replaces the open one as a whole, so that nothing moves while it loads.
    const bytes = newer && new Uint8Array(await new Response(stream).arrayBuffer().catch(() => { throw Error(`Cannot read ${name} again: ${broken}.`) }))
    await running
    if (mine !== request) return stream.locked || stream.cancel()
    errorBox.hidden = true
    if (newer) {
      if (!give('diffglass_stage', bytes)) throw Error(`${name} does not fit in this tab’s memory.`)
      pictures.reset(files)
      wasm.diffglass_reload(handle)
      // The same diff may have new comments.
      if (open) readComments()
      repaint()
      return
    }
    repeat(() => load(name, read, broken, files, true, pr))
    title(name)
    belongs(files, pr)
    await arrive(stream, broken)
  } catch (err) {
    if (mine === request) fail(err)
  }
}

const loadFile = file => load(file.name, async () => file.stream(), 'the file could not be read. If it has changed since it was dropped, drop it again')
function loadPullRequest(pr) {
  const key = token.get()
  load(pr.name, async () => {
    say(`Loading ${pr.name}…`)
    try {
      return await fetchPullRequest(pr, fetch, token.get())
    } catch (err) {
      if (err.wantsToken) err.again = () => loadPullRequest(pr)
      throw err
    }
  }, 'the connection was lost', pullRequestFiles(pr, fetch, key), false, pr)
}

const message = document.getElementById('message'), form = document.getElementById('token')
function say(text) {
  errorBox.hidden = false
  errorBox.dataset.kind = 'note'
  message.textContent = text
  form.hidden = true
}

// An error that a GitHub token may solve offers to take one.
let retry = null
function fail(err) {
  errorBox.hidden = false
  delete errorBox.dataset.kind
  message.textContent = err?.message ?? String(err)
  retry = err?.again ?? null
  form.hidden = !retry
  form.forget.hidden = !token.get()
}
form.addEventListener('submit', e => {
  e.preventDefault()
  const text = form.token.value.trim()
  form.token.value = ''
  // Anything else cannot be sent as a header.
  if (!/^[\w.-]+$/.test(text)) return
  token.set(text, form.keep.checked)
  retry?.()
})
form.forget.addEventListener('click', () => {
  token.set('')
  retry?.()
})

addEventListener('pointermove', e => { if (e.isTrusted) pointer = { x: e.clientX, y: e.clientY } }, true)

// The host paints twice for every wheel event. Gathering them paints once per display frame.
let wheelX = 0, wheelY = 0, wheelFrame = 0, notches = false
// A notched wheel counts in steps of 120. On a Mac a trackpad's count is three times its distance,
// which now and then lands on 120 as well.
const notched = e => e.deltaMode === 1 || (Math.abs(e.wheelDeltaY) >= 120 && e.wheelDeltaY % 120 === 0 && Math.abs(e.wheelDeltaY) !== 3 * Math.abs(e.deltaY))
surface.addEventListener('wheel', e => {
  if (!wasm || e.ctrlKey || e.metaKey) return
  stopMomentum()
  e.preventDefault()
  e.stopImmediatePropagation()
  const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? innerHeight : 1
  // Shift turns a plain mouse wheel sideways; browsers that already do so send no deltaY.
  const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY]
  if (notched(e)) notches = true
  wheelX += dx * unit
  wheelY += dy * unit
  pointer = { x: e.clientX, y: e.clientY }
  wheelFrame ||= requestAnimationFrame(() => {
    // While something moves, the host paints this frame anyway.
    const paints = wasm.diffglass_status(handle) & MOVING
    wasm.diffglass_wheel(handle, pointer.x, pointer.y, wheelX, wheelY, notches ? 0 : 1)
    wheelX = wheelY = wheelFrame = 0
    notches = false
    if (!paints) repaint()
  })
}, { capture: true, passive: false })

// Touch dragging scrolls the diff or open drawer with momentum; short taps dispatch mouse events for UI hit-testing.
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)')
let touch = null, touchFrame = 0, touchDX = 0, touchDY = 0, momentumFrame = 0
const stopMomentum = () => { if (momentumFrame) { cancelAnimationFrame(momentumFrame); momentumFrame = 0 } }
const flushTouch = () => {
  touchFrame = 0
  if (!wasm || !touch) return
  const dx = touchDX, dy = touchDY
  touchDX = touchDY = 0
  if (!dx && !dy) return
  const paints = wasm.diffglass_status(handle) & MOVING
  wasm.diffglass_wheel(handle, touch.startX, touch.startY, dx, dy, 1)
  if (!paints) repaint()
}
const startMomentum = (x, y, vx, vy) => {
  stopMomentum()
  let last = performance.now()
  const step = now => {
    const dt = Math.min(Math.max(now - last, 1), 50)
    last = now
    const decay = Math.exp(-dt / 320)
    vx *= decay
    vy *= decay
    if (!wasm || Math.hypot(vx, vy) < 0.05) { momentumFrame = 0; return }
    const paints = wasm.diffglass_status(handle) & MOVING
    wasm.diffglass_wheel(handle, x, y, vx * dt, vy * dt, 1)
    if (!paints) repaint()
    momentumFrame = requestAnimationFrame(step)
  }
  momentumFrame = requestAnimationFrame(step)
}
surface.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || !e.isPrimary || !wasm) return
  if (errorBox.contains(e.target) || e.target.closest?.('input, textarea')) return
  stopMomentum()
  e.stopImmediatePropagation()
  try { surface.setPointerCapture(e.pointerId) } catch {}
  touchDX = touchDY = 0
  touch = { id: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, lastT: performance.now(), moved: false, vx: 0, vy: 0 }
}, true)
surface.addEventListener('pointermove', e => {
  if (!touch || e.pointerId !== touch.id) return
  e.stopImmediatePropagation()
  const now = performance.now()
  if (!touch.moved && Math.hypot(e.clientX - touch.startX, e.clientY - touch.startY) > 6) touch.moved = true
  if (touch.moved) {
    const dx = touch.lastX - e.clientX, dy = touch.lastY - e.clientY
    const dt = Math.max(4, Math.min(50, now - touch.lastT))
    touch.vx = touch.vx * 0.4 + (dx / dt) * 0.6
    touch.vy = touch.vy * 0.4 + (dy / dt) * 0.6
    touchDX += dx
    touchDY += dy
    touchFrame ||= requestAnimationFrame(flushTouch)
  }
  touch.lastX = e.clientX
  touch.lastY = e.clientY
  touch.lastT = now
}, true)
const endTouch = e => {
  if (!touch || e.pointerId !== touch.id) return
  e.stopImmediatePropagation()
  if (touchFrame) { cancelAnimationFrame(touchFrame); flushTouch() }
  const cur = touch
  touch = null
  try { surface.releasePointerCapture(e.pointerId) } catch {}
  if (e.type === 'pointerup') {
    if (!cur.moved) {
      pointer = { x: e.clientX, y: e.clientY }
      for (const [type, button, buttons] of [['pointermove', -1, 0], ['pointerdown', 0, 1], ['pointerup', 0, 0]]) {
        surface.dispatchEvent(new PointerEvent(type, {
          pointerId: 1, pointerType: 'mouse', isPrimary: true, button, buttons,
          clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true,
        }))
      }
    } else if (performance.now() - cur.lastT < 80 && Math.hypot(cur.vx, cur.vy) > 0.15 && !stillMotion.matches) {
      startMomentum(cur.startX, cur.startY, cur.vx, cur.vy)
    }
  }
}
surface.addEventListener('pointerup', endTouch, true)
surface.addEventListener('pointercancel', endTouch, true)

addEventListener('keydown', e => {
  // Keys in the page's own fields are theirs.
  if (errorBox.contains(e.target)) return
  if (!wasm || e.isComposing || e.altKey) return
  const status = wasm.diffglass_status(handle), palette = !!(status & PALETTE_OPEN)
  const keys = palette ? PALETTE_KEYS : status & (FIND_OPEN | FILTERING) ? FIND_KEYS : REVIEW_KEYS
  let code = CODES[e.key] ?? 0, mods = e.shiftKey ? SHIFT : 0
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
    if (e.repeat) return e.preventDefault()
    code = 107
    mods = CMD
  } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !palette && HAS_DOC_KEYS.has(e.key.toLowerCase())) {
    // The page's own find and select all see one canvas; these work on the diff.
    if (e.key.toLowerCase() === 'a' && document.activeElement?.tagName === 'INPUT') return
    if (e.repeat) return e.preventDefault()
    code = e.key.toLowerCase().charCodeAt(0)
    mods = CMD
  } else if (palette && e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'p')) {
    code = e.key.charCodeAt(0)
    mods = CTRL
  } else if (e.metaKey || e.ctrlKey || !keys.has(e.key)) {
    return
  } else if (e.key === ' ' && document.activeElement?.tagName === 'BUTTON') {
    return
  }
  code ||= e.key.charCodeAt(0)
  e.preventDefault()
  e.stopImmediatePropagation()
  input(EV.key, mods, code)
  // The host moves DOM focus into the palette's field only when the page already has it.
  if (document.activeElement === document.body) surface.focus({ preventScroll: true })
  repaint()
}, true)

// Copying stays the browser's gesture, so it needs no clipboard permission.
addEventListener('copy', e => {
  if (!wasm || document.activeElement?.tagName === 'INPUT') return
  const n = wasm.diffglass_copy(handle)
  if (!n) return
  const at = wasm.blood_alloc(n, 16) >>> 0
  if (!at) return
  wasm.diffglass_copied(handle, at, n)
  e.clipboardData.setData('text/plain', new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, at, n)))
  wasm.blood_free(at, n)
  e.preventDefault()
  e.stopImmediatePropagation()
}, true)

addEventListener('paste', e => {
  if (!wasm || document.activeElement?.tagName === 'INPUT') return
  const text = e.clipboardData.getData('text')
  const pr = pullRequest(text)
  if (!pr) return
  e.preventDefault()
  e.stopImmediatePropagation()
  loadPullRequest(pr)
}, true)

// `dragenter` fires for a child before `dragleave` fires for its parent, hence the count.
let depth = 0
const drag = on => { if (wasm) { wasm.diffglass_drag(handle, on ? 1 : 0); repaint() } }
addEventListener('dragenter', e => { e.preventDefault(); if (depth++ === 0) drag(true) })
addEventListener('dragover', e => e.preventDefault())
addEventListener('dragleave', () => { if (--depth === 0) drag(false) })
addEventListener('drop', e => {
  e.preventDefault()
  depth = 0
  drag(false)
  const file = e.dataTransfer.files[0]
  if (file && wasm) loadFile(file)
})

// The `diffglass` command serves the page with a diff next to it, and says in `?diff=` what to call it.
if (localName) {
  const reloadLocal = () => load(localName, async () => {
    const r = await nativeFetch('changes.diff', { cache: 'no-store' }).catch(() => null)
    if (!r?.ok) throw Error(`Cannot open ${localName}: diffglass no longer runs in the terminal.`)
    return r.body
  }, 'the terminal says why', null, true, null)
  ;(async () => {
    const mine = ++request
    errorBox.hidden = true
    try {
      const pre = await earlyLocalPromise
      if (!pre) throw Error(`Cannot open ${localName}: diffglass no longer runs in the terminal.`)
      await running
      if (mine !== request) return pre.reader.cancel().catch(() => {})
      errorBox.hidden = true
      repeat(reloadLocal)
      if (!pre.fed) { title(localName); belongs(null, null) }
      await arrive(null, 'the terminal says why', pre)
    } catch (err) {
      if (mine === request) fail(err)
    }
  })()
}

// The website keeps a few diffs next to the page: `?sample=moved` is `samples/moved.diff`. The large one is packed.
const sample = params.get('sample')
if (sample && /^[a-z-]+$/.test(sample)) {
  const packed = sample === 'linux'
  load(`${sample}.diff`, async () => {
    const r = await fetch(`samples/${sample}.${packed ? 'gzip' : 'diff'}`).catch(() => null)
    if (!r?.ok) throw Error(`Cannot load the sample ${sample}.`)
    return packed ? r.body.pipeThrough(new DecompressionStream('gzip')) : r.body
  }, 'the sample stopped half way')
}
if (params.has('stress')) running.then(loadStress)

// For the website's demo: the file and the line at the top, how many there are, and 1 at the start or 2 at the end.
globalThis.diffglassPlace = () => {
  const at = wasm?.blood_alloc(20, 16) >>> 0
  if (!at) return null
  const found = wasm.diffglass_place(handle, at, 5) && [...new Uint32Array(wasm.memory.buffer, at, 5)]
  wasm.blood_free(at, 20)
  return found || null
}

const asked = params.get('pr')
if (asked) {
  const pr = pullRequest(asked)
  if (pr) loadPullRequest(pr)
  else fail(Error('That is not a link to a pull request, a commit or a comparison on GitHub.'))
}

// Last, so that a diff is on its way while the app starts.
await import('./js/host.js')
surface.focus({ preventScroll: true })
