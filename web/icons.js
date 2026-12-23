// File icons in the browser. The app says which icons go where; this draws them on a canvas of their
// own, because the host's canvases only hold boxes and text.

const MOST = 4096, SIZE = 16

export function showIcons(canvas, repaint) {
  const ink = canvas.getContext('2d'), art = []
  let at = 0, last = new Float32Array(0), dpr = 0, drawn = []

  function image(wasm, h, icon) {
    if (art[icon]) return art[icon]
    const img = art[icon] = new Image()
    const n = wasm.diffglass_icon(h, icon)
    const from = n && wasm.blood_alloc(n, 16) >>> 0
    if (!from) return img
    wasm.diffglass_blob(h, from, n)
    // A size of its own, so the browser rasterizes it sharp; the set only gives a view box.
    const text = new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, from, n)).replace('<svg ', `<svg width='64' height='64' `)
    wasm.blood_free(from, n)
    img.onload = () => { last = new Float32Array(0); repaint() }
    img.src = `data:image/svg+xml,${encodeURIComponent(text)}`
    return img
  }

  return {
    /// Runs after every frame of the app.
    step(wasm, h) {
      at ||= wasm.blood_alloc(MOST * 4, 16) >>> 0
      if (!at) return
      const n = wasm.diffglass_icons(h, at, MOST)
      const seen = new Float32Array(wasm.memory.buffer, at, n)
      const w = Math.round(innerWidth * devicePixelRatio), height = Math.round(innerHeight * devicePixelRatio)
      const resized = canvas.width !== w || canvas.height !== height || dpr !== devicePixelRatio
      if (!resized && n === last.length && seen.every((x, i) => x === last[i])) return
      const v = last = seen.slice()
      dpr = devicePixelRatio
      if (resized) { canvas.width = w; canvas.height = height; drawn = [] }
      ink.setTransform(dpr, 0, 0, dpr, 0, 0)
      for (const [x, y] of drawn) ink.clearRect(x - 1, y - 1, SIZE + 2, SIZE + 2)
      drawn = []
      for (let area = 0, i = 12; i < n; area++) {
        ink.save()
        ink.beginPath()
        ink.rect(...v.subarray(area * 4, area * 4 + 4))
        ink.clip()
        const end = i + 1 + 3 * v[i++]
        for (; i < end; i += 3) {
          const img = image(wasm, h, v[i])
          // Whole device pixels keep the edges sharp while scrolling.
          const x = Math.round(v[i + 1] * dpr) / dpr, y = Math.round(v[i + 2] * dpr) / dpr
          if (!img.complete || !img.naturalWidth) continue
          ink.drawImage(img, x, y, SIZE, SIZE)
          drawn.push([x, y])
        }
        ink.restore()
      }
    },
  }
}
