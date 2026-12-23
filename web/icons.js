// File icons in the browser. The app says which icons go where; this draws them on a canvas of their
// own, because the host's canvases only hold boxes and text.

const MOST = 4096, SIZE = 16

export function showIcons(canvas, repaint) {
  const ink = canvas.getContext('2d'), art = []
  let at = 0, last = ''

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
    img.onload = () => { last = ''; repaint() }
    img.src = `data:image/svg+xml,${encodeURIComponent(text)}`
    return img
  }

  return {
    /// Runs after every frame of the app.
    step(wasm, h) {
      at ||= wasm.blood_alloc(MOST * 4, 16) >>> 0
      if (!at) return
      const n = wasm.diffglass_icons(h, at, MOST)
      const v = new Float32Array(wasm.memory.buffer, at, n).slice()
      const dpr = devicePixelRatio, now = `${v} ${dpr} ${innerWidth} ${innerHeight}`
      if (now === last) return
      last = now
      const w = Math.round(innerWidth * dpr), height = Math.round(innerHeight * dpr)
      if (canvas.width !== w || canvas.height !== height) { canvas.width = w; canvas.height = height }
      ink.setTransform(1, 0, 0, 1, 0, 0)
      ink.clearRect(0, 0, w, height)
      ink.setTransform(dpr, 0, 0, dpr, 0, 0)
      for (let area = 0, i = 8; i < n; area++) {
        ink.save()
        ink.beginPath()
        ink.rect(...v.subarray(area * 4, area * 4 + 4))
        ink.clip()
        const end = i + 1 + 3 * v[i++]
        for (; i < end; i += 3) {
          const img = image(wasm, h, v[i])
          // Whole device pixels keep the edges sharp while scrolling.
          if (img.complete && img.naturalWidth) ink.drawImage(img, Math.round(v[i + 1] * dpr) / dpr, Math.round(v[i + 2] * dpr) / dpr, SIZE, SIZE)
        }
        ink.restore()
      }
    },
  }
}
