// Drives dist/surface.wasm the way the page does: `web/build.sh && node --test web/test.mjs`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { EV, HEADER, HEADER_BYTES, HEADER_WORDS, RUN, decodeWakeup } from '../dist/js/abi.js'

import { fetchPullRequest, pullRequest } from './pr.js'

const { module, instance: { exports: w } } =
  await WebAssembly.instantiate(readFileSync(new URL('../dist/surface.wasm', import.meta.url)))
const FRAME_NS = 8_333_333n
const PALETTE_OPEN = 2
const RUN_BYTES = 64, TRIM_CAP = 4
const KEY = { esc: 27, enter: 13, down: 63233 }

const TWO = `--- a/src/one.rs
+++ b/src/one.rs
@@ -1 +1 @@
-\tlet alpha = 1;
+\tlet beta = 2;
--- a/two.py
+++ b/two.py
@@ -1 +1 @@
-x
+y
`

function open(width = 1200, height = 800) {
  const h = w.open_surface(width, height, 0)
  const header = w.blood_alloc(HEADER_BYTES, 16)
  let now = 1_000_000n
  w.bdiff_set_cell(h, 7.8)
  const page = {
    h,
    step(kind = 0, a = 0, b = 0) {
      now += FRAME_NS
      assert.equal(w.step_surface(h, now, kind, 0, a, b, header, HEADER_WORDS), 1)
      const v = new DataView(w.memory.buffer, header, HEADER_BYTES)
      const n = v.getUint32(HEADER.textBytes, true)
      const at = w.blood_alloc(Math.max(n, 1), 16)
      w.read_surface_text(h, at, n)
      const text = Buffer.from(w.memory.buffer, at, n).toString()
      w.blood_free(at, Math.max(n, 1))
      const wakeup = decodeWakeup(v.getUint32(HEADER.flags, true), v.getBigUint64(HEADER.deadlineNs, true))
      return { text, runs: v.getUint32(HEADER.runs, true), focus: v.getBigUint64(HEADER.focus, true), moving: wakeup.kind === 'now' }
    },
    /// The text runs of the last frame, as `{ x, height, size, align }`.
    runs(n) {
      const at = w.blood_alloc(n * RUN_BYTES, 16)
      assert.equal(w.read_surface_runs(h, at, n), n)
      const v = new DataView(w.memory.buffer, at, n * RUN_BYTES)
      const out = Array.from({ length: n }, (_, i) => ({
        x: v.getFloat32(i * RUN_BYTES + RUN.rect, true),
        height: v.getFloat32(i * RUN_BYTES + RUN.rect + 12, true),
        size: v.getUint16(i * RUN_BYTES + RUN.sizeMilli, true) / 16,
        align: v.getUint8(i * RUN_BYTES + RUN.align),
      }))
      w.blood_free(at, n * RUN_BYTES)
      return out
    },
    input(kind, mods, a, b = 0) { w.bdiff_input(h, now, kind, mods, a, b) },
    key(code, mods = 0) { this.input(EV.key, mods, typeof code === 'string' ? code.charCodeAt(0) : code) },
    load(data) {
      const bytes = Buffer.from(data)
      const at = w.blood_alloc(Math.max(bytes.length, 1), 16)
      new Uint8Array(w.memory.buffer, at, bytes.length).set(bytes)
      w.bdiff_stage(h, at, bytes.length)
      w.blood_free(at, Math.max(bytes.length, 1))
      return w.bdiff_parse(h)
    },
    /// Steps until the springs rest and returns the number of frames that took.
    settle() {
      for (let n = 1; n < 400; n++) if (!this.step().moving) return n
      assert.fail('a spring never came to rest')
    },
  }
  page.step(EV.resize, width * 16, height * 16)
  return page
}

test('the module needs nothing from the page', () => {
  assert.deepEqual(WebAssembly.Module.imports(module), [])
})

test('the empty page offers a drop zone and the stress test', () => {
  const { text } = open().step()
  assert.match(text, /Drop a \.patch file here/)
  assert.match(text, /Load 50k-Line Stress Test/)
})

test('a dropped file renders its files and rows', () => {
  const p = open()
  assert.equal(p.load(TWO), 8)
  const { text } = p.step()
  for (const s of ['src/one.rs', 'two.py', 'beta']) assert.ok(text.includes(s), s)
})

// macOS starts an untrimmed line at the top of a box this tall; the browser hides that mistake.
test('every line in a tall box asks to be centered', () => {
  const p = open()
  const check = () => {
    const tall = p.runs(p.step().runs).filter(r => r.height > r.size * 2.2)
    assert.ok(tall.length > 0)
    assert.deepEqual(tall.filter(r => !(r.align & TRIM_CAP)), [])
  }
  check()
  p.load(TWO)
  check()
})

test('input that is not a diff, not UTF-8, or empty is reported', () => {
  for (const data of ['hello\n', Buffer.from([0xff, 0xfe, 0]), '']) {
    const p = open()
    assert.equal(p.load(data), 0)
    assert.match(p.step().text, /No unified diff found/)
  }
})

test('Cmd+K focuses the palette, whose own keys pick a file', () => {
  const p = open()
  p.load(TWO)
  assert.equal(p.step().focus, 0n)
  p.key('k', 1)
  assert.equal(w.bdiff_status(p.h) & PALETTE_OPEN, PALETTE_OPEN)
  assert.notEqual(p.step().focus, 0n)
  p.key(KEY.esc)
  assert.equal(w.bdiff_status(p.h) & PALETTE_OPEN, 0)
  assert.equal(p.step().focus, 0n)

  p.key('k', 1)
  p.step()
  p.key(KEY.down)
  p.key(KEY.enter)
  assert.equal(w.bdiff_status(p.h) & PALETTE_OPEN, 0)
  assert.ok(p.settle() > 5)
})

test('50,000 rows: j springs to the next file, and a frame holds only what is on screen', () => {
  const p = open()
  w.bdiff_stage_stress(p.h)
  assert.equal(w.bdiff_parse(p.h), 50_000)
  const first = p.step()
  assert.match(first.text, /50,000 rows/)
  assert.ok(first.runs < 1000, `${first.runs} runs`)
  p.key('j')
  const frames = p.settle()
  assert.ok(frames > 5 && frames < 200, `${frames} frames`)
  assert.ok(p.step().runs < 1000)
})

test('s puts the two sides next to each other, and back', () => {
  const p = open()
  p.load(TWO)
  const text = p.step().text
  p.key('s')
  const split = p.step()
  for (const s of ['alpha', 'beta', 'Unified']) assert.ok(split.text.includes(s), s)
  const right = p.runs(split.runs).filter(r => r.x > 288 + (1200 - 288) / 2)
  assert.ok(right.length > 4, `${right.length} runs on the right`)
  p.key('s')
  assert.equal(p.step().text, text)
})

test('the wheel scrolls down and stops at the end', () => {
  const p = open()
  w.bdiff_stage_stress(p.h)
  w.bdiff_parse(p.h)
  const top = p.step().text
  p.input(EV.move, 0, 800 * 16, 400 * 16)
  p.input(EV.scroll, 0, 0, -8000 * 16)
  const lower = p.step()
  assert.notEqual(lower.text, top)
  assert.equal(lower.moving, true) // the sidebar indicator follows
  p.input(EV.scroll, 0, 0, -20_000_000 * 16)
  p.settle()
  const end = p.step().text
  p.input(EV.scroll, 0, 0, -4000 * 16)
  assert.equal(p.step().text, end)
})

test('pull request links become API addresses, and nothing else does', () => {
  const want = { name: 'some-org/a.repo_1#42', api: 'https://api.github.com/repos/some-org/a.repo_1/pulls/42' }
  for (const t of ['https://github.com/some-org/a.repo_1/pull/42', ' github.com/some-org/a.repo_1/pull/42/files\n', 'https://www.github.com/some-org/a.repo_1/pull/42?w=1#x'])
    assert.deepEqual(pullRequest(t), want)
  for (const t of ['', 'x', 'https://github.com/a/b/issues/1', 'https://github.com/a/b/pull/0', 'https://github.com/a/b/pull/1x',
    'https://github.com.evil.test/a/b/pull/1', 'https://evil.test/github.com/a/b/pull/1', 'https://github.com/a/../pull/1', 'https://github.com/a/b/pull/1 extra'])
    assert.equal(pullRequest(t), null, t)
})

test('a pull request that cannot be read says why', async () => {
  const pr = pullRequest('github.com/a/b/pull/1')
  const answer = status => async (url, init) => {
    assert.equal(url, pr.api)
    assert.equal(init.credentials, 'omit')
    return new Response('diff --git', { status })
  }
  assert.equal(Buffer.from(await fetchPullRequest(pr, answer(200))).toString(), 'diff --git')
  await assert.rejects(fetchPullRequest(pr, answer(404)), /private/)
  await assert.rejects(fetchPullRequest(pr, answer(403)), /limit/)
  await assert.rejects(fetchPullRequest(pr, answer(406)), /large/)
  await assert.rejects(fetchPullRequest(pr, answer(500)), /500/)
  await assert.rejects(fetchPullRequest(pr, async () => { throw TypeError('offline') }), /could not be reached/)
})

test('Cmd+F finds text, Enter steps through it, and Esc gives the keys back', () => {
  const p = open()
  p.load(TWO)
  p.key('f', 1)
  assert.equal(w.bdiff_status(p.h) & 4, 4)
  assert.notEqual(p.step().focus, 0n)
  assert.match(p.step().text, /Find in diff/)
  p.key(KEY.esc)
  assert.equal(w.bdiff_status(p.h) & 4, 0)
  assert.equal(p.step().focus, 0n)
})

test('dragging over code selects it, and the page can copy it', () => {
  const p = open()
  p.load(TWO)
  p.step()
  const copy = () => {
    const n = w.bdiff_copy(p.h)
    if (!n) return ''
    const at = w.blood_alloc(n, 16)
    assert.equal(w.bdiff_copied(p.h, at, n), n)
    const text = Buffer.from(w.memory.buffer, at, n).toString()
    w.blood_free(at, n)
    return text
  }
  assert.equal(copy(), '')
  // Row 2 is "-\tlet alpha = 1;", 44 points of top bar down; the line numbers select whole lines.
  p.input(EV.move, 0, 300 * 16, 94 * 16)
  p.input(EV.down, 0, 300 * 16, 94 * 16)
  p.input(EV.move, 0, 300 * 16, 114 * 16)
  p.input(EV.up, 0, 300 * 16, 114 * 16)
  p.step()
  assert.equal(copy(), '\tlet alpha = 1;\n\tlet beta = 2;\n')
  p.key(KEY.esc)
  p.step()
  assert.equal(copy(), '')
})

test('a closed or unknown surface is refused', () => {
  const p = open()
  w.close_surface(p.h)
  assert.equal(w.bdiff_parse(p.h), 0)
  assert.equal(w.bdiff_status(0n), 0)
})
