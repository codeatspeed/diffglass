// Image previews in the browser. The app says which images it wants and where they go; this loads
// them, lets the browser decode them, and keeps one `<img>` over the canvas for each one on screen.
// An SVG only ever loads through `<img>`, where its scripts and outside links are dead.

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' }
const AREA = 4, BOX = 9, MOST = 32

export function typeOf(path) {
  return TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'
}

/// `repaint` is called when an image arrives while the page is at rest.
export function showPictures(root, repaint) {
  // Every image the app holds, by the number it knows it by.
  const loaded = new Map()
  let last = 0, files = null, diff = 0, scratch = 0, drawn = false

  // Copies the bytes the app left for the page.
  function blob(wasm, h) {
    const n = wasm.diffglass_blob_len(h)
    if (!n) return new Uint8Array(0)
    const at = wasm.blood_alloc(n, 16) >>> 0
    if (!at) throw Error('out of memory')
    wasm.diffglass_blob(h, at, n)
    const out = new Uint8Array(wasm.memory.buffer, at, n).slice()
    wasm.blood_free(at, n)
    return out
  }

  async function load(wasm, h, at, old, path) {
    const mine = diff
    let url = ''
    try {
      const bytes = wasm.diffglass_contents(h, at, old) ? blob(wasm, h) : await files?.(path, !!old)
      if (!bytes?.length) throw Error('no contents')
      url = URL.createObjectURL(new Blob([bytes], { type: typeOf(path) }))
      const img = new Image()
      img.src = url
      await img.decode()
      if (mine !== diff) throw Error('another diff is open')
      const box = document.createElement('div')
      box.append(img)
      loaded.set(++last, { url, box, img })
      // An SVG without a size of its own has none to report; browsers draw it 300 by 150.
      wasm.diffglass_picture(h, at, old, last, img.naturalWidth || 300, img.naturalHeight || 150, bytes.length)
    } catch {
      if (url) URL.revokeObjectURL(url)
      if (mine !== diff) return
      wasm.diffglass_picture(h, at, old, 0, 0, 0, 0)
    }
    repaint()
  }

  function place(wasm, h) {
    scratch ||= wasm.blood_alloc((AREA + BOX * MOST) * 4, 16) >>> 0
    if (!scratch) return
    const n = wasm.diffglass_boxes(h, scratch, AREA + BOX * MOST)
    const v = new Float32Array(wasm.memory.buffer, scratch, AREA + BOX * n)
    Object.assign(root.style, { left: `${v[0]}px`, top: `${v[1]}px`, width: `${v[2]}px`, height: `${v[3]}px` })
    const seen = []
    for (let i = 0; i < n; i++) {
      const [image, x, y, w, height, seenW, seenH, alpha, cover] = v.subarray(AREA + BOX * i, AREA + BOX * (i + 1))
      const one = loaded.get(image)
      if (!one) continue
      Object.assign(one.box.style, {
        transform: `translate(${x}px, ${y}px)`, width: `${seenW}px`, height: `${seenH}px`,
        opacity: alpha, background: cover ? 'var(--panel)' : 'none',
      })
      Object.assign(one.img.style, { width: `${w}px`, height: `${height}px` })
      one.box.className = alpha === 1 ? 'solid' : ''
      seen.push(one.box)
    }
    // Leave the page alone while the same images only move.
    if (seen.length !== root.childElementCount || seen.some((box, i) => root.children[i] !== box)) root.replaceChildren(...seen)
    drawn = n > 0
  }

  return {
    /// Another diff is about to open; `from(path, old)` fetches its files, if anything can.
    reset(from) {
      diff++
      files = from
    },
    /// Runs after every frame of the app.
    step(wasm, h, any) {
      for (let id; (id = wasm.diffglass_released(h));) {
        const one = loaded.get(id)
        if (one) URL.revokeObjectURL(one.url)
        loaded.delete(id)
      }
      if (any) {
        for (let want; (want = wasm.diffglass_want(h));) {
          const path = new TextDecoder().decode(blob(wasm, h))
          load(wasm, h, (want - 1) >> 1, (want - 1) & 1, path)
        }
      }
      if (any || drawn) place(wasm, h)
    },
  }
}
