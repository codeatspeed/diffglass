// Boots `pkg/ui`'s browser host and adds what it leaves to the app: files dropped on the page, pull
// request links pasted into it or given as `?pr=`, the shortcuts it does not forward (Cmd+K, arrows), and the clock around a parse.

import { EV } from './js/abi.js'
import { showPictures } from './pictures.js'
import { fetchPullRequest, pullRequest, pullRequestFiles } from './pr.js'

const CMD = 1, SHIFT = 2, CTRL = 8
// Marks a scroll that came in fine steps, for `pkg/ui`.
const PRECISE = 1 << 22
const WANTS_STRESS = 1, PALETTE_OPEN = 2, FIND_OPEN = 4, HAS_PICTURES = 8
// The key codes AppKit sends, which `pkg/ui` uses on every host.
const CODES = {
  Enter: 13, Escape: 27, ' ': 32,
  ArrowUp: 63232, ArrowDown: 63233, Home: 63273, End: 63275, PageUp: 63276, PageDown: 63277,
}
const HAS_DOC_KEYS = new Set(['f', 'a'])
const PALETTE_KEYS = new Set(['Enter', 'Escape', 'ArrowUp', 'ArrowDown'])
const FIND_KEYS = new Set([...PALETTE_KEYS, 'PageUp', 'PageDown'])
const REVIEW_KEYS = new Set(['j', 'k', 'g', 'G', 's', 'n', 'p', '/', ' ', 'Escape', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

const surface = document.getElementById('surface')
const errorBox = document.getElementById('error')
const pictures = showPictures(document.getElementById('pictures'), () => repaint())
let wasm = null, handle = 0n, pointer = { x: -1, y: -1 }, loading = false

// Settles after the app's first frame. A pull request can arrive before the module has started.
let started
const running = new Promise(done => { started = done })

// The host keeps its instance to itself, so take the exports as they pass and watch each step.
const instantiate = WebAssembly.instantiate
WebAssembly.instantiate = async (bytes, imports) => {
  const { module, instance } = await instantiate(bytes, imports)
  wasm = instance.exports
  const exports = {
    ...wasm,
    open_surface(w, h, reduced) {
      handle = wasm.open_surface(w, h, reduced)
      wasm.bdiff_set_cell(handle, cellWidth())
      idle(warm)
      return handle
    },
    step_surface(...args) {
      const ok = wasm.step_surface(...args)
      started()
      const status = wasm.bdiff_status(handle)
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

const idle = window.requestIdleCallback ?? (run => setTimeout(run, 200))
function warm() {
  try { wasm.bdiff_warm() } catch (err) { fail(err) }
}

// The advance of one code cell in the font `render.js` draws with.
function cellWidth() {
  const ink = document.createElement('canvas').getContext('2d')
  ink.font = '400 13px ui-monospace,SFMono-Regular,Menlo,monospace'
  return ink.measureText('0'.repeat(100)).width / 100
}

const clamp = v => Math.max(-0x7fffffff, Math.min(0x7fffffff, Math.round(v)))
function input(kind, mods = 0, a = 0, b = 0) {
  wasm.bdiff_input(handle, BigInt(Math.round(performance.now() * 1e6)), kind, mods, clamp(a), clamp(b))
}

// The host paints after each event it handles; a still pointer is one that changes nothing.
function repaint() {
  surface.dispatchEvent(new PointerEvent('pointermove', {
    isPrimary: true, pointerId: 1, clientX: pointer.x, clientY: pointer.y,
  }))
}

// `files` fetches what the diff leaves out, when there is somewhere to fetch it from.
function parse(files = null) {
  wasm.bdiff_fetchable(handle, files ? 1 : 0)
  pictures.reset(files)
  const t0 = performance.now()
  wasm.bdiff_parse(handle)
  wasm.bdiff_set_parse_us(handle, Math.max(1, Math.round((performance.now() - t0) * 1000)))
  surface.focus({ preventScroll: true })
  repaint()
}

// Whatever was asked for last wins; a slow download must not replace a newer file.
let request = 0
function loadStress() {
  request++
  errorBox.hidden = true
  try {
    wasm.bdiff_stage_stress(handle)
    parse()
  } catch (err) {
    fail(err)
  } finally {
    loading = false
  }
}

async function load(name, read, files = null) {
  const mine = ++request
  errorBox.hidden = true
  try {
    const bytes = await read()
    await running
    if (mine !== request) return
    const size = Math.max(bytes.length, 1)
    const at = wasm.blood_alloc(size, 16) >>> 0
    if (!at) throw Error(`${name} does not fit in this tab's memory`)
    new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes)
    wasm.bdiff_stage(handle, at, bytes.length)
    wasm.blood_free(at, size)
    errorBox.hidden = true
    parse(files)
  } catch (err) {
    if (mine === request) fail(err)
  }
}

const loadFile = file => load(file.name, async () => new Uint8Array(await file.arrayBuffer()))
function loadPullRequest(pr) {
  load(pr.name, () => {
    say(`Loading ${pr.name}…`)
    return fetchPullRequest(pr)
  }, pullRequestFiles(pr))
}

function say(text) {
  errorBox.hidden = false
  errorBox.dataset.kind = 'note'
  errorBox.textContent = text
}

function fail(err) {
  errorBox.hidden = false
  delete errorBox.dataset.kind
  errorBox.textContent = err?.message ?? String(err)
}

addEventListener('pointermove', e => { if (e.isTrusted) pointer = { x: e.clientX, y: e.clientY } }, true)

// The host paints twice for every wheel event. Gathering them paints once per display frame.
let wheelX = 0, wheelY = 0, wheelFrame = 0, precise = PRECISE
// A notched wheel counts in steps of 120. On a Mac a trackpad's count is three times its distance,
// which now and then lands on 120 as well.
const notched = e => e.deltaMode === 1 || (Math.abs(e.wheelDeltaY) >= 120 && e.wheelDeltaY % 120 === 0 && Math.abs(e.wheelDeltaY) !== 3 * Math.abs(e.deltaY))
surface.addEventListener('wheel', e => {
  if (!wasm || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? innerHeight : 1
  // Shift turns a plain mouse wheel sideways; browsers that already do so send no deltaY.
  const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY]
  if (notched(e)) precise = 0
  wheelX += dx * unit
  wheelY += dy * unit
  pointer = { x: e.clientX, y: e.clientY }
  wheelFrame ||= requestAnimationFrame(() => {
    // Positions and deltas travel in sixteenths of a point; content moves against the wheel.
    input(EV.move, 0, pointer.x * 16, pointer.y * 16)
    input(EV.scroll, precise, -wheelX * 16, -wheelY * 16)
    wheelX = wheelY = wheelFrame = 0
    precise = PRECISE
    repaint()
  })
}, { capture: true, passive: false })

addEventListener('keydown', e => {
  if (!wasm || e.isComposing || e.altKey) return
  const status = wasm.bdiff_status(handle), open = !!(status & PALETTE_OPEN)
  const keys = open ? PALETTE_KEYS : status & FIND_OPEN ? FIND_KEYS : REVIEW_KEYS
  let code = CODES[e.key] ?? 0, mods = e.shiftKey ? SHIFT : 0
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
    if (e.repeat) return e.preventDefault()
    code = 107
    mods = CMD
  } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !open && HAS_DOC_KEYS.has(e.key.toLowerCase())) {
    // The page's own find and select all see one canvas; these work on the diff.
    if (e.key.toLowerCase() === 'a' && document.activeElement?.tagName === 'INPUT') return
    if (e.repeat) return e.preventDefault()
    code = e.key.toLowerCase().charCodeAt(0)
    mods = CMD
  } else if (open && e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'p')) {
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
  const n = wasm.bdiff_copy(handle)
  if (!n) return
  const at = wasm.blood_alloc(n, 16) >>> 0
  if (!at) return
  wasm.bdiff_copied(handle, at, n)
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
const drag = on => { if (wasm) { wasm.bdiff_drag(handle, on ? 1 : 0); repaint() } }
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

await import('./js/host.js')
surface.focus({ preventScroll: true })

const asked = new URLSearchParams(location.search).get('pr')
if (asked) {
  const pr = pullRequest(asked)
  if (pr) loadPullRequest(pr)
  else fail(Error('That is not a link to a GitHub pull request.'))
}
