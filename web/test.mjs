// Drives dist/surface.wasm the way the page does: `web/build.sh && node --test web/test.mjs`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { EV, HEADER, HEADER_BYTES, HEADER_WORDS, RUN, decodeWakeup } from '../dist/js/abi.js'

import { typeOf } from './pictures.js'
import { wholeLines } from './lines.js'
import { openStore } from './store.js'
import { openToken } from './token.js'
import { fetchPullRequest, postToPullRequest, pullRequest, pullRequestComments, pullRequestFiles } from './pr.js'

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
  w.diffglass_set_cell(h, 7.8)
  const page = {
    h,
    step(kind = 0, a = 0, b = 0) {
      now += FRAME_NS
      assert.equal(w.step_surface(h, now, kind, 0, a, b, header, HEADER_WORDS), 1)
      const v = new DataView(w.memory.buffer, header, HEADER_BYTES)
      const n = v.getUint32(HEADER.textBytes, true)
      // Taken before the next allocation, which may move the memory.
      const runs = v.getUint32(HEADER.runs, true), focus = v.getBigUint64(HEADER.focus, true)
      const wakeup = decodeWakeup(v.getUint32(HEADER.flags, true), v.getBigUint64(HEADER.deadlineNs, true))
      const at = w.blood_alloc(Math.max(n, 1), 16)
      w.read_surface_text(h, at, n)
      const text = Buffer.from(w.memory.buffer, at, n).toString()
      w.blood_free(at, Math.max(n, 1))
      return { text, runs, focus, moving: wakeup.kind === 'now' }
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
    input(kind, mods, a, b = 0) { w.diffglass_input(h, now, kind, mods, a, b) },
    key(code, mods = 0) { this.input(EV.key, mods, typeof code === 'string' ? code.charCodeAt(0) : code) },
    load(data) {
      const bytes = Buffer.from(data)
      const at = w.blood_alloc(Math.max(bytes.length, 1), 16)
      new Uint8Array(w.memory.buffer, at, bytes.length).set(bytes)
      w.diffglass_stage(h, at, bytes.length)
      w.blood_free(at, Math.max(bytes.length, 1))
      return w.diffglass_parse(h)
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

test('a diff shows while it arrives, and ends up the same as one read whole', () => {
  const whole = open(), p = open(), lines = TWO.match(/.*\n/g)
  whole.load(TWO)
  const send = (call, text) => {
    const bytes = Buffer.from(text), at = w.blood_alloc(Math.max(bytes.length, 1), 16)
    new Uint8Array(w.memory.buffer, at, bytes.length).set(bytes)
    const said = w[call](p.h, at, bytes.length)
    w.blood_free(at, Math.max(bytes.length, 1))
    return said
  }
  w.diffglass_begin(p.h)
  assert.match(p.step().text, /Loading/)
  for (const l of lines.slice(0, 5)) assert.equal(send('diffglass_more', l), 1)
  const half = p.step().text
  assert.ok(half.includes('src/one.rs') && half.includes('Loading') && !half.includes('two.py'))
  for (const l of lines.slice(5)) send('diffglass_more', l)
  send('diffglass_finish', '')
  assert.equal(p.step().text, whole.step().text)
})

test('a diff that stops half way keeps what came and says why', () => {
  const p = open(), bytes = Buffer.from('the connection was lost')
  w.diffglass_begin(p.h)
  for (const [call, data] of [['diffglass_more', Buffer.from(TWO)], ['diffglass_finish', bytes]]) {
    const at = w.blood_alloc(data.length, 16)
    new Uint8Array(w.memory.buffer, at, data.length).set(data)
    w[call](p.h, at, data.length)
    w.blood_free(at, data.length)
  }
  const { text } = p.step()
  assert.ok(text.includes('src/one.rs') && text.includes('the connection was lost'))
})

test('a stream is cut where lines end, however it arrives', async () => {
  const text = 'a\n\nlång rad\n' + 'x'.repeat(50) + '\nend', bytes = Buffer.from(text)
  for (const step of [1, 2, 3, 7, 200]) for (const size of [1, 4, 64]) {
    const pieces = Array.from({ length: Math.ceil(bytes.length / step) }, (_, i) => new Uint8Array(bytes.subarray(i * step, (i + 1) * step)))
    const parts = []
    for await (const p of wholeLines(new Blob(pieces).stream().getReader(), size)) parts.push(Buffer.from(p).toString())
    assert.equal(parts.join(''), text)
    for (const p of parts.slice(0, -1)) assert.ok(p.endsWith('\n'))
    const slow = new ReadableStream({ start(c) { for (const p of pieces) c.enqueue(p); c.close() } }), again = []
    for await (const p of wholeLines(slow.getReader(), size)) again.push(Buffer.from(p).toString())
    assert.equal(again.join(''), text)
    for (const p of again.slice(0, -1)) assert.ok(p.endsWith('\n'))
  }
  for await (const _ of wholeLines(new Blob().stream().getReader())) assert.fail('nothing came')
})

test('Cmd+K focuses the palette, whose own keys pick a file', () => {
  const p = open()
  p.load(TWO)
  assert.equal(p.step().focus, 0n)
  p.key('k', 1)
  assert.equal(w.diffglass_status(p.h) & PALETTE_OPEN, PALETTE_OPEN)
  assert.notEqual(p.step().focus, 0n)
  p.key(KEY.esc)
  assert.equal(w.diffglass_status(p.h) & PALETTE_OPEN, 0)
  assert.equal(p.step().focus, 0n)

  p.key('k', 1)
  p.step()
  p.key(KEY.down)
  p.key(KEY.enter)
  assert.equal(w.diffglass_status(p.h) & PALETTE_OPEN, 0)
  assert.ok(p.settle() > 5)
})

test('50,000 rows: j springs to the next file, and a frame holds only what is on screen', () => {
  const p = open()
  w.diffglass_stage_stress(p.h)
  assert.equal(w.diffglass_parse(p.h), 50_000)
  const first = p.step()
  assert.match(first.text, /Lines50,000/)
  assert.ok(first.runs < 1000, `${first.runs} runs`)
  p.key('j')
  const frames = p.settle()
  assert.ok(frames > 5 && frames < 200, `${frames} frames`)
  assert.ok(p.step().runs < 1000)
})

test('the two sides start next to each other, and s makes them one column', () => {
  const p = open()
  p.load(TWO)
  const split = p.step()
  for (const s of ['alpha', 'beta', 'Show one column']) assert.ok(split.text.includes(s), s)
  const right = p.runs(split.runs).filter(r => r.x > 288 + (1200 - 288) / 2)
  assert.ok(right.length > 4, `${right.length} runs on the right`)
  p.key('s')
  const one = p.step().text
  assert.ok(one.includes('Show side by side') && one !== split.text)
  p.key('s')
  assert.equal(p.step().text, split.text)
})

test('the wheel scrolls down and stops at the end', () => {
  const p = open()
  w.diffglass_stage_stress(p.h)
  w.diffglass_parse(p.h)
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
  const want = { name: 'some-org/a.repo_1#42', repo: 'some-org/a.repo_1', number: 42, spec: undefined, api: 'https://api.github.com/repos/some-org/a.repo_1/pulls/42' }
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
  assert.equal(await new Response(await fetchPullRequest(pr, answer(200))).text(), 'diff --git')
  await assert.rejects(fetchPullRequest(pr, answer(404)), /private/)
  await assert.rejects(fetchPullRequest(pr, answer(403)), /limit/)
  for (const status of [406, 422]) await assert.rejects(fetchPullRequest(pr, answer(status)), /large/)
  await assert.rejects(fetchPullRequest(pr, answer(500)), /500/)
  await assert.rejects(fetchPullRequest(pr, async () => { throw TypeError('offline') }), /could not be reached/)
})

test('Cmd+F finds text, Enter steps through it, and Esc gives the keys back', () => {
  const p = open()
  p.load(TWO)
  p.key('f', 1)
  assert.equal(w.diffglass_status(p.h) & 4, 4)
  assert.notEqual(p.step().focus, 0n)
  assert.match(p.step().text, /Find in diff/)
  p.key(KEY.esc)
  assert.equal(w.diffglass_status(p.h) & 4, 0)
  assert.equal(p.step().focus, 0n)
})

test('dragging over code selects it, and the page can copy it', () => {
  const p = open()
  p.load(TWO)
  p.key('s')
  p.step()
  const copy = () => {
    const n = w.diffglass_copy(p.h)
    if (!n) return ''
    const at = w.blood_alloc(n, 16)
    assert.equal(w.diffglass_copied(p.h, at, n), n)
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
  assert.equal(w.diffglass_parse(p.h), 0)
  assert.equal(w.diffglass_status(0n), 0)
})

const DOT = `diff --git a/x.png b/x.png
index 1111111..2222222 100644
GIT binary patch
literal 11
Scmc~u&B@7UD9<m-NdW*EO9VXt

literal 4
LcmYdHN@f5619Sl=

`

function boxes(h) {
  const at = w.blood_alloc(400, 16)
  const n = w.diffglass_boxes(h, at, 100)
  const all = Array.from(new Float32Array(w.memory.buffer, at, 4 + 9 * n))
  w.blood_free(at, 400)
  return { area: all.slice(0, 4), images: Array.from({ length: n }, (_, i) => all.slice(4 + 9 * i, 13 + 9 * i)) }
}

test('a changed image is asked for once, unpacked from the patch, and placed', () => {
  const p = open()
  p.load(DOT)
  p.step()
  assert.equal(w.diffglass_status(p.h) & 8, 8)
  assert.deepEqual([w.diffglass_want(p.h), w.diffglass_want(p.h), w.diffglass_want(p.h)], [2, 1, 0])
  const at = w.blood_alloc(16, 16)
  assert.equal(w.diffglass_contents(p.h, 0, 0), 11)
  assert.equal(w.diffglass_blob(p.h, at, 16), 11)
  assert.equal(Buffer.from(w.memory.buffer, at, 11).toString(), 'hello\0world')
  assert.equal(w.diffglass_contents(p.h, 0, 1), 4)
  w.blood_free(at, 16)
  assert.match(p.step().text, /Loading/)
  assert.equal(boxes(p.h).images.length, 0)
  w.diffglass_picture(p.h, 0, 1, 7, 100, 50, 4)
  w.diffglass_picture(p.h, 0, 0, 8, 200, 50, 11)
  assert.match(p.step().text, /200 × 50/)
  const { area, images } = boxes(p.h)
  assert.deepEqual(images.map(b => [b[0], b[3], b[4]]), [[7, 100, 50], [8, 200, 50]])
  for (const [, x, y, bw, bh] of images) assert.ok(x >= 0 && y >= 0 && x + bw <= area[2] && y + bh <= area[3])
  // The Swipe button, then another diff frees both.
  const h = 320 - 38 + 20
  p.step(EV.move, (area[0] + area[2] / 2) * 16, (area[1] + h) * 16)
  p.step(EV.down, (area[0] + area[2] / 2) * 16, (area[1] + h) * 16)
  p.step(EV.up, (area[0] + area[2] / 2) * 16, (area[1] + h) * 16)
  const swipe = boxes(p.h).images
  assert.deepEqual(swipe.map(b => [b[0], b[8]]), [[8, 0], [7, 1]])
  p.load(TWO)
  assert.deepEqual([w.diffglass_released(p.h), w.diffglass_released(p.h), w.diffglass_released(p.h)].sort(), [0, 7, 8])
  assert.equal(w.diffglass_status(p.h) & 8, 0)
})

test('an image that cannot be loaded says so', () => {
  const p = open()
  p.load(DOT)
  p.step()
  while (w.diffglass_want(p.h));
  w.diffglass_picture(p.h, 0, 1, 0, 0, 0, 0)
  assert.match(p.step().text, /cannot be shown/)
})

test('files of a pull request come from its head and from where it left the base', async () => {
  const asked = []
  const answers = { 'pulls/1': { base: { sha: 'aaaa' }, head: { sha: 'bbbb' } }, 'aaaa...bbbb?per_page=1': { merge_base_commit: { sha: 'cccc' } } }
  const files = pullRequestFiles(pullRequest('github.com/a/b/pull/1'), async (url, init) => {
    assert.equal(init.credentials, 'omit')
    asked.push(url)
    const known = Object.keys(answers).find(k => url.endsWith(k))
    return known ? Response.json(answers[known]) : new Response(url.includes('gone') ? '' : 'bytes', { status: url.includes('gone') ? 404 : 200 })
  })
  assert.equal(Buffer.from(await files('a b/#1.png', false)).toString(), 'bytes')
  await Promise.all([files('x.png', true), files('y.png', true)])
  assert.deepEqual(asked.filter(u => u.includes('raw')), [
    'https://raw.githubusercontent.com/a/b/refs/pull/1/head/a%20b/%231.png',
    'https://raw.githubusercontent.com/a/b/cccc/x.png', 'https://raw.githubusercontent.com/a/b/cccc/y.png',
  ])
  assert.equal(asked.length, 5)
  await assert.rejects(files('gone.png', false), /404/)
  assert.equal(typeOf('a/B.PNG'), 'image/png')
})

test('a gathered wheel moves what is under the pointer', () => {
  const p = open()
  p.load(Array.from({ length: 60 }, (_, i) => TWO.replaceAll('one.rs', `one${i}.rs`)).join(''))
  const top = p.step().text
  w.diffglass_wheel(p.h, 800, 400, 0, 400, 1)
  const down = p.step()
  assert.notEqual(down.text, top)
  p.settle()
  // A notch is not there yet after one frame.
  w.diffglass_wheel(p.h, 800, 400, 0, -400, 0)
  assert.equal(w.diffglass_status(p.h) & 16, 16)
  assert.ok(p.settle() > 5)
  assert.equal(p.step().text, top)
  w.diffglass_wheel(p.h, 100, 400, 0, 300, 1)
  assert.notEqual(p.step().text, top)
  p.key('k', 1)
  const palette = p.step().text
  w.diffglass_wheel(p.h, 800, 400, 0, 400, 1)
  assert.equal(p.step().text, palette)
})

test('icons say what they are and where they go', () => {
  const p = open()
  p.load(TWO)
  p.step()
  const at = w.blood_alloc(400, 16)
  const n = w.diffglass_icons(p.h, at, 100)
  const v = [...new Float32Array(w.memory.buffer, at, n)]
  const areas = []
  for (let i = 12; i < n; i += 1 + 3 * v[i]) areas.push(Array.from({ length: v[i] }, (_, k) => v.slice(i + 1 + 3 * k, i + 4 + 3 * k)))
  const [tree, heads, bar] = areas
  // A folder and two files in the tree; an arrow and a file icon over each of the two in the diff.
  assert.equal(tree.length, 3)
  assert.equal(heads.length, 4)
  assert.ok(bar.length > 5)
  assert.ok(tree.every(([, x]) => x < 288) && heads.every(([, x]) => x > 288))
  assert.ok(tree.some(([icon]) => icon === heads[1][0]))
  // An open menu leaves out the icons it covers.
  const count = () => { w.diffglass_icons(p.h, at, 100); return new Float32Array(w.memory.buffer, at, n)[12 + 1 + 9] }
  p.key('k', 1)
  p.step()
  assert.ok(count() < 4)
  w.blood_free(at, 400)
  const len = w.diffglass_icon(p.h, v[13])
  assert.ok(len > 100)
  assert.equal(w.diffglass_icon(p.h, 9999), 0)
})

test('the store keeps entries under its own prefix and survives a browser without storage', () => {
  const map = new Map([['other', 'x']])
  const disk = {
    get length() { return map.size }, key: i => [...map.keys()][i],
    getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k),
  }
  const store = openStore(() => disk)
  store.save('settings\x1fwrap=true\n\x1eab\x1fviewed\n\x1e')
  assert.equal(store.names(), 'settings\nab')
  assert.equal(store.read('ab\n'), 'ab\x1fviewed\n\x1e')
  store.save('ab\x1f\x1e')
  assert.equal(store.names(), 'settings')
  const none = openStore(() => { throw Error('blocked') })
  none.save('a\x1fb\x1e')
  assert.equal(none.names() + none.read('a'), 'a\x1f\x1e')
})

test('links to commits and comparisons are read, and nothing that leads elsewhere', () => {
  const one = pullRequest('https://github.com/a/b/commit/0123abcd?w=1')
  assert.equal(one.api, 'https://api.github.com/repos/a/b/commits/0123abcd')
  assert.equal(pullRequest('github.com/a/b/pull/7/commits/0123abcd').api, one.api)
  assert.equal(pullRequest('github.com/a/b/pull/7/files').number, 7)
  const both = pullRequest('https://github.com/a/b/compare/v1.0...me:fix/it')
  assert.equal(both.api, 'https://api.github.com/repos/a/b/compare/v1.0...me:fix/it')
  assert.equal(both.name, 'a/b@v1.0...me:fix/it')
  for (const t of ['github.com/a/b/commit/main', 'github.com/a/b/compare/a..b', 'github.com/a/b/compare/a...b...c', 'github.com/a/b/compare/a/../../x...b', 'github.com/a/b/compare/a...']) {
    assert.equal(pullRequest(t), null, t)
  }
})

test('files of a commit come from it and from its parent', async () => {
  const asked = []
  const files = pullRequestFiles(pullRequest('github.com/a/b/commit/0123abcd'), async url => {
    asked.push(url)
    return url.includes('api') ? Response.json({ parents: [{ sha: 'feed' }] }) : new Response('x')
  })
  await files('p.png', false)
  await files('p.png', true)
  assert.deepEqual(asked.filter(u => u.includes('raw')), ['https://raw.githubusercontent.com/a/b/0123abcd/p.png', 'https://raw.githubusercontent.com/a/b/feed/p.png'])
})

test('a press on the hunk header asks for the file and opens its lines', () => {
  const p = open()
  const send = (call, text, ...args) => {
    const bytes = Buffer.from(text), at = w.blood_alloc(Math.max(bytes.length, 1), 16)
    new Uint8Array(w.memory.buffer, at, bytes.length).set(bytes)
    w[call](p.h, ...args, at, bytes.length)
    w.blood_free(at, Math.max(bytes.length, 1))
  }
  w.diffglass_fetchable(p.h, 1)
  p.load('diff --git a/was.txt b/now.txt\nrename from was.txt\nrename to now.txt\n--- a/was.txt\n+++ b/now.txt\n@@ -4 +4 @@ in here\n-d\n+D\n')
  assert.match(p.step().text, /3 unmodified lines {3}in here/)
  assert.equal(w.diffglass_ask(p.h), 0)
  // The bar under the file's header.
  p.step(EV.down, 500 * 16, 104 * 16)
  p.step(EV.up, 500 * 16, 104 * 16)
  assert.ok(w.diffglass_status(p.h) & 1024)
  const path = () => {
    const n = w.diffglass_blob_len(p.h), at = w.blood_alloc(n, 16)
    w.diffglass_blob(p.h, at, n)
    const text = Buffer.from(w.memory.buffer, at, n).toString()
    w.blood_free(at, n)
    return text
  }
  assert.equal(w.diffglass_ask(p.h), 1)
  assert.equal(path(), 'now.txt')
  assert.match(p.step().text, /loading/)
  send('diffglass_answer', '', 1, 0)
  assert.equal(w.diffglass_ask(p.h), 2)
  assert.equal(path(), 'was.txt')
  send('diffglass_answer', 'alpha\nbravo\ncharlie\nd\nlast\n', 2, 1)
  const { text } = p.step()
  for (const s of ['alpha', 'bravo', 'charlie', '1 unmodified line']) assert.ok(text.includes(s), s)
  assert.ok(!text.includes('3 unmodified'))
})

test('a token goes to GitHub’s API and nowhere else', async () => {
  const pr = pullRequest('github.com/a/b/pull/1'), seen = []
  const get = async (url, init) => {
    seen.push([url, init.headers.Authorization])
    if (url.includes('compare')) return Response.json({ merge_base_commit: { sha: 'cccc' } })
    return url.endsWith('pulls/1') && !init.headers.Accept ? Response.json({ base: { sha: 'aaaa' }, head: { sha: 'bbbb' } }) : new Response('x')
  }
  await fetchPullRequest(pr, get, 'secret')
  const files = pullRequestFiles(pr, get, 'secret')
  await files('a b.png', false)
  await files('x.png', true)
  assert.equal(seen.length, 5)
  for (const [url, sent] of seen) assert.ok(url.startsWith('https://api.github.com/repos/a/b/') && sent === 'Bearer secret', url)
  assert.equal(seen[1][0], 'https://api.github.com/repos/a/b/contents/a%20b.png?ref=refs%2Fpull%2F1%2Fhead')
  seen.length = 0
  await fetchPullRequest(pr, get)
  await pullRequestFiles(pr, get)('x.png', false)
  assert.ok(seen.every(([, sent]) => sent === undefined))
})

test('a refusal says whether a token could help', async () => {
  const pr = pullRequest('github.com/a/b/pull/1')
  const failure = (status, token) => fetchPullRequest(pr, async () => new Response('', { status }), token).catch(err => err)
  for (const status of [403, 404, 429]) assert.equal((await failure(status)).wantsToken, true)
  for (const status of [406, 500]) assert.equal((await failure(status)).wantsToken, false)
  assert.match((await failure(401, 'old')).message, /does not accept the token/)
  assert.match((await failure(404, 'old')).message, /not allowed to read it/)
})

test('a token stays in the tab unless it is to be remembered', () => {
  const disk = () => { const m = new Map(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) } }
  const tab = disk(), browser = disk()
  const token = openToken(() => tab, () => browser)
  assert.equal(token.get(), '')
  token.set('one')
  assert.deepEqual([tab.m.size, browser.m.size, openToken(() => tab, () => browser).get()], [1, 0, 'one'])
  token.set('two', true)
  assert.deepEqual([tab.m.size, browser.m.size, openToken(() => disk(), () => browser).get()], [0, 1, 'two'])
  token.set('')
  assert.deepEqual([tab.m.size, browser.m.size, token.get()], [0, 0, ''])
  const none = openToken(() => { throw Error('no storage') }, () => { throw Error('no storage') })
  none.set('three')
  assert.equal(none.get(), 'three')
})

test('comments are read page by page, and a review says its commit', async () => {
  const pr = pullRequest('github.com/a/b/pull/1'), seen = []
  const get = async url => {
    seen.push(url)
    if (url.endsWith('page=1')) return Response.json(Array(100).fill({ id: 1 }))
    return url.endsWith('page=2') ? Response.json([]) : Response.json({ head: { sha: 'aaaa' } })
  }
  const { head, pages } = await pullRequestComments(pr, get)
  assert.deepEqual([head, pages.length, seen.length], ['aaaa', 2, 3])
  // The commit is not worth failing for; the comments are.
  assert.equal((await pullRequestComments(pr, async url => { if (url.endsWith('/1')) throw TypeError(); return Response.json([]) })).head, '')
  await assert.rejects(pullRequestComments(pr, async () => new Response('', { status: 403 })), /403/)
})

test('a post needs a token, and passes on why it was refused', async () => {
  const pr = pullRequest('github.com/a/b/pull/1')
  const never = () => { throw Error('sent') }
  assert.equal((await postToPullRequest(pr, 'reviews', '{}', never).catch(e => e)).wantsToken, true)
  let sent
  await postToPullRequest(pr, 'reviews', '{}', async (...a) => { sent = a; return new Response('{}', { status: 200 }) }, 'key')
  assert.equal(sent[0], 'https://api.github.com/repos/a/b/pulls/1/reviews')
  assert.deepEqual([sent[1].method, sent[1].body, sent[1].headers.Authorization], ['POST', '{}', 'Bearer key'])
  const no = (status, body) => postToPullRequest(pr, 'reviews', '{}', async () => Response.json(body, { status }), 'key').catch(e => e)
  const own = await no(422, { message: 'Unprocessable', errors: ['your own'] })
  assert.deepEqual([own.message, own.wantsToken], ['your own', false])
  assert.equal((await no(422, { message: 'Failed', errors: [{ message: 'line' }] })).message, 'line')
  assert.equal((await no(403, { message: 'Not allowed' })).wantsToken, true)
})

test('comments of a pull request show, and a reply comes out as a parcel', () => {
  const p = open()
  const send = (call, text) => {
    const bytes = Buffer.from(text), at = w.blood_alloc(Math.max(bytes.length, 1), 16)
    new Uint8Array(w.memory.buffer, at, bytes.length).set(bytes)
    w[call](p.h, at, bytes.length)
    w.blood_free(at, Math.max(bytes.length, 1))
  }
  const has = bit => !!(w.diffglass_status(p.h) & bit)
  p.load(TWO)
  assert.ok(!has(4096))
  w.diffglass_on_github(p.h, 1)
  p.load(TWO)
  assert.ok(has(4096))
  w.diffglass_fetching_remarks(p.h)
  assert.ok(!has(4096))
  send('diffglass_remarks', ['aaaa', JSON.stringify([{ id: 7, path: 'src/one.rs', line: 1, side: 'RIGHT', user: { login: 'ada' }, body: 'Is **this** so?' }]), '[]'].join('\x1e'))
  assert.match(p.step().text, /ada.*Is .*this.* so\?.*Reply/s)
  p.step(EV.down, 830 * 16, 174 * 16)
  p.step(EV.up, 830 * 16, 174 * 16)
  assert.match(p.step().text, /Reply on GitHub/)
  for (const c of 'yes') p.key(c)
  p.step()
  p.key(KEY.enter)
  p.step()
  assert.ok(has(8192))
  const n = w.diffglass_parcel(p.h), at = w.blood_alloc(n, 16)
  w.diffglass_blob(p.h, at, n)
  assert.equal(Buffer.from(w.memory.buffer, at, n).toString(), 'comments/7/replies\x1f{"body":"yes"}')
  w.blood_free(at, n)
  assert.ok(!has(8192))
  send('diffglass_posted', 'no luck')
  assert.match(p.step().text, /no luck/)
  send('diffglass_posted', '')
})

test('the page can tell where the diff is scrolled to', () => {
  const p = open(), at = w.blood_alloc(20, 16)
  const place = () => w.diffglass_place(p.h, at, 5) && [...new Uint32Array(w.memory.buffer, at, 5)]
  assert.equal(place(), 0)
  w.diffglass_stage_stress(p.h)
  w.diffglass_parse(p.h)
  p.step()
  const [file, files, line, lines, edge] = place()
  assert.deepEqual([file, files, line, edge], [1, 200, 1, 1])
  w.diffglass_wheel(p.h, 700, 400, 0, 1e9, 1)
  p.step()
  const end = place()
  assert.deepEqual([end[0], end[3], end[4]], [200, lines, 2])
  assert.ok(end[2] > lines - 100)
  w.blood_free(at, 20)
})

test('the page asks for every module at once', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
  const early = new Set([...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1])), needed = new Set(['boot.js'])
  for (const file of needed) {
    const code = readFileSync(new URL(`../dist/${file}`, import.meta.url), 'utf8')
    for (const m of code.matchAll(/(?:\bfrom\s+|\bimport\(|^import\s+)'(\.[^']+)'/gm)) needed.add(new URL(m[1], `http://x/${file}`).pathname.slice(1))
  }
  assert.ok(needed.size > 10)
  assert.deepEqual([...early].sort(), [...needed].sort())
  // The diff is asked for before the app is awaited.
  const boot = readFileSync(new URL('../dist/boot.js', import.meta.url), 'utf8')
  assert.ok(boot.indexOf('loadPullRequest(pr)\n  else') < boot.indexOf("await import('./js/host.js')"))
})

test('a narrow viewport hides the sidebar into a drawer and starts in one column', () => {
  const p = open(390, 844)
  p.load(Array.from({ length: 60 }, (_, i) => TWO.replaceAll('one.rs', `one${i}.rs`)).join(''))
  const readIcons = () => {
    const at = w.blood_alloc(4096 * 4, 16)
    const n = w.diffglass_icons(p.h, at, 4096)
    const v = [...new Float32Array(w.memory.buffer, at, n)]
    w.blood_free(at, 4096 * 4)
    const areas = []
    for (let i = 12; i < n; i += 1 + 3 * v[i]) areas.push(Array.from({ length: v[i] }, (_, k) => v.slice(i + 1 + 3 * k, i + 4 + 3 * k)))
    return areas
  }
  const initial = p.step()
  assert.equal(w.diffglass_status(p.h) & 16384, 0)
  const [tree0, heads0] = readIcons()
  assert.equal(tree0.length, 0)
  assert.ok(heads0.length > 0 && heads0.every(([, x]) => x < 60))
  assert.ok(initial.text.includes('alpha') && initial.text.includes('beta'))
  assert.ok(p.runs(initial.runs).some(r => r.x > 120))
  // Tap the top-left sidebar toggle.
  p.step(EV.move, 24 * 16, 22 * 16)
  p.step(EV.down, 24 * 16, 22 * 16)
  p.step(EV.up, 24 * 16, 22 * 16)
  const opened = p.step()
  assert.equal(w.diffglass_status(p.h) & 16384, 16384)
  const [tree1, heads1] = readIcons()
  assert.ok(tree1.length >= 3)
  assert.equal(heads1.length, 0)
  // Scrolling inside the open drawer must not scroll the diff behind it.
  const placeAt = w.blood_alloc(20, 16)
  w.diffglass_place(p.h, placeAt, 5)
  const before = [...new Uint32Array(w.memory.buffer, placeAt, 5)]
  w.diffglass_wheel(p.h, 100, 400, 0, 2000, 1)
  p.step()
  w.diffglass_place(p.h, placeAt, 5)
  const after = [...new Uint32Array(w.memory.buffer, placeAt, 5)]
  w.blood_free(placeAt, 20)
  assert.deepEqual(after, before)
  assert.ok(opened.text.includes('one0.rs'))
  // Tap the scrim to close the drawer.
  p.step(EV.move, 340 * 16, 200 * 16)
  p.step(EV.down, 340 * 16, 200 * 16)
  p.step(EV.up, 340 * 16, 200 * 16)
  p.step()
  assert.equal(w.diffglass_status(p.h) & 16384, 0)
  const [tree2, heads2] = readIcons()
  assert.equal(tree2.length, 0)
  assert.ok(heads2.length > 0)
})

test('a wide viewport can toggle the docked sidebar open and closed', () => {
  const p = open(1280, 800)
  p.load(Array.from({ length: 60 }, (_, i) => TWO.replaceAll('one.rs', `one${i}.rs`)).join(''))
  const readIcons = () => {
    const at = w.blood_alloc(4096 * 4, 16)
    const n = w.diffglass_icons(p.h, at, 4096)
    const v = [...new Float32Array(w.memory.buffer, at, n)]
    w.blood_free(at, 4096 * 4)
    const areas = []
    for (let i = 12; i < n; i += 1 + 3 * v[i]) areas.push(Array.from({ length: v[i] }, (_, k) => v.slice(i + 1 + 3 * k, i + 4 + 3 * k)))
    return areas
  }
  const readLine = () => {
    const at = w.blood_alloc(20, 16)
    w.diffglass_place(p.h, at, 5)
    const v = [...new Uint32Array(w.memory.buffer, at, 5)]
    w.blood_free(at, 20)
    return v[2]
  }
  p.step()
  const [tree0, heads0] = readIcons()
  assert.ok(tree0.length > 0)
  assert.ok(heads0.length > 0 && heads0.every(([, x]) => x > 288))
  assert.equal(w.diffglass_status(p.h) & 16384, 0)
  // Click the top-left sidebar toggle to hide the docked sidebar.
  p.step(EV.move, 24 * 16, 22 * 16)
  p.step(EV.down, 24 * 16, 22 * 16)
  p.step(EV.up, 24 * 16, 22 * 16)
  p.step()
  const [tree1, heads1] = readIcons()
  assert.equal(tree1.length, 0)
  assert.ok(heads1.length > 0 && heads1.every(([, x]) => x < 60))
  assert.equal(w.diffglass_status(p.h) & 16384, 0)
  const beforeLine = readLine()
  w.diffglass_wheel(p.h, 100, 400, 0, 600, 1)
  p.step()
  assert.ok(readLine() > beforeLine)
  // Click the toggle again to restore the docked sidebar.
  p.step(EV.move, 24 * 16, 22 * 16)
  p.step(EV.down, 24 * 16, 22 * 16)
  p.step(EV.up, 24 * 16, 22 * 16)
  p.step()
  const [tree2, heads2] = readIcons()
  assert.ok(tree2.length > 0)
  assert.ok(heads2.length > 0 && heads2.every(([, x]) => x > 288))
})


