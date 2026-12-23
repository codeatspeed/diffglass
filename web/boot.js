// Boots `pkg/ui`'s browser host and adds what it leaves to the app: files dropped on the page, the
// shortcuts it does not forward (Cmd+K, arrows), and the clock around a parse.

import { EV } from './js/abi.js'

const CMD = 1, SHIFT = 2, CTRL = 8
const WANTS_STRESS = 1, PALETTE_OPEN = 2
// The key codes AppKit sends, which `pkg/ui` uses on every host.
const CODES = {
  Enter: 13, Escape: 27, ' ': 32,
  ArrowUp: 63232, ArrowDown: 63233, Home: 63273, End: 63275, PageUp: 63276, PageDown: 63277,
}
const PALETTE_KEYS = new Set(['Enter', 'Escape', 'ArrowUp', 'ArrowDown'])
const REVIEW_KEYS = new Set(['j', 'k', 'g', 'G', 's', ' ', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

const surface = document.getElementById('surface')
const errorBox = document.getElementById('error')
let wasm = null, handle = 0n, pointer = { x: -1, y: -1 }, loading = false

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
      if (!loading && wasm.bdiff_status(handle) & WANTS_STRESS) {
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

function parse() {
  const t0 = performance.now()
  wasm.bdiff_parse(handle)
  wasm.bdiff_set_parse_us(handle, Math.max(1, Math.round((performance.now() - t0) * 1000)))
  surface.focus({ preventScroll: true })
  repaint()
}

function loadStress() {
  try {
    wasm.bdiff_stage_stress(handle)
    parse()
  } catch (err) {
    fail(err)
  } finally {
    loading = false
  }
}

async function loadFile(file) {
  errorBox.hidden = true
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const size = Math.max(bytes.length, 1)
    const at = wasm.blood_alloc(size, 16) >>> 0
    if (!at) throw Error(`${file.name} does not fit in this tab's memory`)
    new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes)
    wasm.bdiff_stage(handle, at, bytes.length)
    wasm.blood_free(at, size)
    parse()
  } catch (err) {
    fail(err)
  }
}

function fail(err) {
  errorBox.hidden = false
  errorBox.textContent = err?.message ?? String(err)
}

addEventListener('pointermove', e => { if (e.isTrusted) pointer = { x: e.clientX, y: e.clientY } }, true)

// The host paints twice for every wheel event. Gathering them paints once per display frame.
let wheelX = 0, wheelY = 0, wheelFrame = 0
surface.addEventListener('wheel', e => {
  if (!wasm || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? innerHeight : 1
  // Shift turns a plain mouse wheel sideways; browsers that already do so send no deltaY.
  const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY]
  wheelX += dx * unit
  wheelY += dy * unit
  pointer = { x: e.clientX, y: e.clientY }
  wheelFrame ||= requestAnimationFrame(() => {
    // Positions and deltas travel in sixteenths of a point; content moves against the wheel.
    input(EV.move, 0, pointer.x * 16, pointer.y * 16)
    input(EV.scroll, 0, -wheelX * 16, -wheelY * 16)
    wheelX = wheelY = wheelFrame = 0
    repaint()
  })
}, { capture: true, passive: false })

addEventListener('keydown', e => {
  if (!wasm || e.isComposing || e.altKey) return
  const open = !!(wasm.bdiff_status(handle) & PALETTE_OPEN)
  let code = CODES[e.key] ?? 0, mods = e.shiftKey ? SHIFT : 0
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
    if (e.repeat) return e.preventDefault()
    code = 107
    mods = CMD
  } else if (open && e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'p')) {
    code = e.key.charCodeAt(0)
    mods = CTRL
  } else if (e.metaKey || e.ctrlKey || !(open ? PALETTE_KEYS : REVIEW_KEYS).has(e.key)) {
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
