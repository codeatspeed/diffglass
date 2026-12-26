// The opening: a wall of changed code behind a headline, and a lens that shows both as Diffglass sees them.
// Two pictures of the same scene are drawn once with a 2D canvas; a shader puts them together, one through the lens.

type Cell = { n: string, kind: '' | 'add' | 'del' | 'none', parts: { text: string, mark: boolean }[] }

const VERTEX = `#version 300 es
in vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size, lens; uniform float radius, drift, tile, dim, wide;
uniform sampler2D codeOut, codeIn, headOut, headIn;
out vec4 color;

vec3 scene(vec2 p, bool through) {
  vec2 at = vec2(p.x / size.x, (p.y + drift) / tile);
  vec3 code = through ? texture(codeIn, at).rgb : texture(codeOut, at).rgb;
  // The code steps back behind the header, the words, and the text at the bottom.
  float top = 1. - smoothstep(0., size.y * .18, p.y);
  float low = smoothstep(size.y * .62, size.y * .97, p.y);
  code = mix(code, vec3(.071, .075, .071), through ? .12 + low * .5 + top * .32 : dim + low * .34 + top * .36);
  vec4 head = through ? texture(headIn, p / size) : texture(headOut, p / size);
  return code * (1. - head.a) + head.rgb;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 d = p - lens;
  float q = length(d) / radius;
  vec3 base = scene(p, false);
  // The shadow falls down and to the right, with a little light gathered in it.
  vec2 s = d - radius * vec2(.10, .16);
  float fall = length(s) / radius;
  base *= 1. - .62 * (1. - smoothstep(.72, 1.32, fall));
  base += vec3(.09, .17, .12) * exp(-pow((fall - .78) * 6., 2.)) * step(1., q);
  if (q > 1.02) { color = vec4(base, 1.); return; }

  float t = min(q, 1.), z = sqrt(max(0., 1. - t * t));
  vec3 n = vec3(d / radius, z);
  // The middle enlarges; towards the rim the light bends ever more.
  float bend = mix(.86 + .12 * t * t, 1., clamp(wide, 0., 1.)) - .80 * pow(t, 14.);
  float split = .002 + .035 * pow(t, 8.);
  vec3 glass = vec3(scene(lens + d * (bend - split), true).r, scene(lens + d * bend, true).g, scene(lens + d * (bend + split), true).b);
  float rim = pow(1. - z, 3.);
  glass = glass * (1. - .34 * rim) + vec3(.80, .92, .86) * rim * .20;
  // A window up on the left, and its echo at the opposite side.
  vec3 light = normalize(vec3(-.52, -.66, .54));
  float shine = pow(max(dot(n, light), 0.), 90.) * .55 + smoothstep(.965, .985, dot(n, normalize(vec3(-.62, -.62, .48)))) * .10;
  float echo = pow(max(dot(n, normalize(vec3(.60, .70, .39))), 0.), 26.) * .22;
  glass += shine + vec3(.55, .9, .7) * echo;
  // A thin bright edge.
  glass += smoothstep(.972, .992, t) * (.34 + .5 * max(0., dot(normalize(d + 1e-4), normalize(vec2(-.6, -.8)))));
  float edge = 1.5 / radius;
  color = vec4(mix(glass, base, smoothstep(1. - edge, 1., q)), 1.);
}`

const COLOR = { bg: '#121312', add: '#1d5a39', del: '#6d2a2a', addIn: '#14251b', delIn: '#2a1a1a', text: '#e2e4dc', textIn: '#a4a89f', no: '#7f857b' }

function wall(cells: Cell[], width: number, dpr: number, through: boolean) {
  const split = width >= 760, size = split ? Math.max(14, Math.min(22, width / 86)) : 15, high = Math.round(size * 1.85)
  // In one column: the new side, and of the old one what was removed.
  const rows: Cell[][] = []
  for (let i = 0; i < cells.length; i += 2) {
    if (split) rows.push([cells[i], cells[i + 1]])
    else {
      if (cells[i].kind === 'del') rows.push([cells[i]])
      if (cells[i + 1].kind !== 'none') rows.push([cells[i + 1]])
    }
  }
  const c = document.createElement('canvas')
  c.width = Math.round(width * dpr); c.height = Math.round(rows.length * high * dpr)
  const x = c.getContext('2d')!
  x.scale(dpr, dpr)
  x.fillStyle = COLOR.bg; x.fillRect(0, 0, width, rows.length * high)
  x.font = `${size}px "Commit Mono", monospace`; x.textBaseline = 'middle'
  const letter = x.measureText('0').width
  rows.forEach((row, r) => row.forEach((cell, side) => {
    const wide = width / row.length, left = side * wide, top = r * high, mid = top + high / 2
    x.save(); x.beginPath(); x.rect(left, top, wide, high); x.clip()
    if (cell.kind === 'add') x.fillStyle = through ? COLOR.addIn : COLOR.add
    else if (cell.kind === 'del') x.fillStyle = through ? COLOR.delIn : COLOR.del
    else x.fillStyle = cell.kind === 'none' ? '#161816' : COLOR.bg
    x.fillRect(left, top, wide, high)
    x.fillStyle = COLOR.no; x.textAlign = 'right'; x.fillText(cell.n, left + letter * 4.5, mid)
    x.textAlign = 'left'
    let at = left + letter * 6.5
    for (const p of cell.parts) {
      const w = p.text.length * letter
      if (through && p.mark) {
        x.fillStyle = cell.kind === 'del' ? '#cf4c48' : '#36a567'
        x.beginPath(); x.roundRect(at - 3, top + high * .1, w + 6, high * .8, 5); x.fill()
      }
      x.fillStyle = through ? p.mark ? '#fff' : COLOR.textIn : COLOR.text
      x.fillText(p.text, at, mid)
      at += w
    }
    x.restore()
  }))
  return { canvas: c, high: rows.length * high }
}

function words(lines: string[], ink: string[], width: number, height: number, dpr: number, box: DOMRect) {
  const c = document.createElement('canvas')
  c.width = Math.round(width * dpr); c.height = Math.round(height * dpr)
  const x = c.getContext('2d')!
  x.scale(dpr, dpr)
  const size = box.height / lines.length / .88
  x.font = `650 ${size}px "Funnel Display Variable", sans-serif`
  x.letterSpacing = `${-.045 * size}px`
  x.textBaseline = 'alphabetic'
  lines.forEach((l, i) => { x.fillStyle = ink[i]; x.fillText(l, box.left - size * .045, box.top + size * (.77 + .88 * i)) })
  return c
}

export async function glass(section: HTMLElement, canvas: HTMLCanvasElement, title: HTMLElement, cells: Cell[]) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' })
  if (!gl) return
  await Promise.all([document.fonts.load('650 100px "Funnel Display Variable"'), document.fonts.load('16px "Commit Mono"')])
  const program = gl.createProgram()!
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, text); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return }
    gl.attachShader(program, s)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'at')
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const u = Object.fromEntries(['size', 'lens', 'radius', 'drift', 'tile', 'dim', 'wide', 'codeOut', 'codeIn', 'headOut', 'headIn'].map(n => [n, gl.getUniformLocation(program, n)]))
  const textures = ['codeOut', 'codeIn', 'headOut', 'headIn'].map((n, i) => {
    const t = gl.createTexture()
    gl.uniform1i(u[n], i); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, i < 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    return t
  })
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let w = 0, h = 0, dpr = 1, box = new DOMRect(), radius = 0
  const build = () => {
    w = section.clientWidth; h = section.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
    const s = section.getBoundingClientRect(), r = title.getBoundingClientRect()
    box = new DOMRect(r.left - s.left, r.top - s.top, r.width, r.height)
    radius = Math.max(96, Math.min(w, h) * (w < 760 ? .30 : .31))
    const out = wall(cells, w, dpr, false), inside = wall(cells, w, dpr, true)
    const lines = (which: string) => title.dataset[which]!.split('|')
    const pictures = [out.canvas, inside.canvas,
      words(lines('out'), ['#f4f4ee', '#f4f4ee'], w, h, dpr, box), words(lines('in'), ['#7df0ab', '#7df0ab'], w, h, dpr, box)]
    pictures.forEach((p, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, textures[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p) })
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(u.size, canvas.width, canvas.height)
    gl.uniform1f(u.tile, out.high * dpr)
    gl.uniform1f(u.dim, .46)
  }

  // Where the lens goes by itself: slowly over both lines of the headline.
  const stroll = (t: number) => ({ x: box.left + box.width * (.46 + .44 * Math.cos(t * .42)), y: box.top + box.height * (.5 + .27 * Math.sin(t * .84 - 1.4)) })
  // Now and then, and when it is pressed, it swells over the whole headline, so that the other words can be read.
  const middle = () => ({ x: box.left + box.width * .45, y: box.top + box.height * .52 })
  const full = () => Math.hypot(box.width, box.height) * .66
  const swelling = (t: number) => { const at = t % 14; return at > 1.7 && at < 5 }
  let wide = 0, widening = 0, pressed = false
  let pos = { x: 0, y: 0 }, speed = { x: 0, y: 0 }, want = pos, held = false, freed = 0, seen = true, frame = 0, last = 0, clock = 0, drift = 0
  const paint = () => {
    // It arrives small and grows.
    const grown = still.matches ? 1 : 1 - Math.pow(1 - Math.min(clock / 1.1, 1), 4)
    gl.uniform2f(u.lens, pos.x * dpr, pos.y * dpr)
    gl.uniform1f(u.radius, Math.max(1, (radius + (full() - radius) * wide) * grown * dpr))
    gl.uniform1f(u.drift, drift * dpr)
    gl.uniform1f(u.wide, wide)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const step = (now: number) => {
    frame = 0
    const dt = Math.min((now - last) / 1000, .04)
    last = now
    if (!still.matches) { clock += dt; drift += dt * 14 }
    const swell = pressed || (!held && !still.matches && now > freed && swelling(clock))
    if (!held && !still.matches && now > freed) want = stroll(clock)
    const goal = swell ? middle() : want
    // A heavy lens on a spring: quick under the hand, slow by itself.
    const k = swell || wide > .3 ? 46 : held ? 210 : 16, c = 2 * Math.sqrt(k) * .86
    for (let i = 0; i < 4; i++) for (const a of ['x', 'y'] as const) {
      speed[a] += ((goal[a] - pos[a]) * k - speed[a] * c) * dt / 4
      pos[a] += speed[a] * dt / 4
    }
    for (let i = 0; i < 4; i++) {
      widening += (((swell ? 1 : 0) - wide) * 60 - widening * 13) * dt / 4
      wide += widening * dt / 4
    }
    paint()
    if (seen && (!still.matches || Math.hypot(goal.x - pos.x, goal.y - pos.y, speed.x, speed.y) > .2 || Math.abs(widening) > .001)) wake()
  }
  const wake = () => { if (!frame && !document.hidden) { if (performance.now() - last > 100) last = performance.now(); frame = requestAnimationFrame(step) } }

  build()
  pos = want = still.matches ? { x: box.left + box.width * .3, y: box.top + box.height * .5 } : stroll(0)
  pos = { ...pos }
  section.classList.add('drawn')
  wake()
  new ResizeObserver(() => { if (section.clientWidth !== w || section.clientHeight !== h) { build(); if (!held) want = still.matches ? { x: box.left + box.width * .3, y: box.top + box.height * .5 } : stroll(clock); wake() } }).observe(section)
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake() }).observe(section)
  document.addEventListener('visibilitychange', wake)
  section.addEventListener('pointermove', e => {
    const s = section.getBoundingClientRect()
    held = true
    want = { x: e.clientX - s.left, y: e.clientY - s.top }
    wake()
  })
  section.addEventListener('pointerdown', e => { if (!(e.target as Element).closest('a, button')) { pressed = true; wake() } })
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { if (pressed) { pressed = false; wake() } })
  const release = () => { held = false; freed = performance.now() + 700; wake() }
  section.addEventListener('pointerleave', release)
  section.addEventListener('pointercancel', release)
}
