// Checks every link, picture and script of the built website. Links to this repository are looked up in it, since they
// only work for others once it is public. `--web` also asks the other websites.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist/', import.meta.url)), BASE = '/diffglass/', REPO = 'https://github.com/codeatspeed/diffglass'
const files = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : [p] })
const tracked = execFileSync('git', ['ls-files', '--full-name', ':/'], { encoding: 'utf8' }).split('\n')
const slug = h => h.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-')
const headings = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').split('\n').filter(l => /^#+ /.test(l)).map(l => slug(l.replace(/^#+ /, '')))
const has = (html, id) => html.includes(`id="${id}"`)
const bad = [], outside = new Set()
let count = 0

for (const file of files(root).filter(f => f.endsWith('.html') && !f.includes('/app/'))) {
  const html = readFileSync(file, 'utf8'), page = `https://x${BASE}${relative(root, file).replace(/index\.html$/, '')}`
  for (const [, to] of html.matchAll(/\s(?:href|src|poster|data-app)="([^"]+)"/g)) {
    if (/^(data|about|mailto):/.test(to)) continue
    count++
    const url = new URL(to.replaceAll('&amp;', '&'), page), id = decodeURIComponent(url.hash.slice(1))
    const wrong = why => bad.push(`${relative(root, file)}: ${to} (${why})`)
    if (url.href.startsWith(REPO)) {
      const path = url.pathname.slice(new URL(REPO).pathname.length).replace(/^\/(blob|tree)\/main\//, '').replace(/\/$/, '')
      if (path && path !== '/issues' && !tracked.some(t => t === path || t.startsWith(path + '/'))) wrong('not in the repository')
      if (!path && id && id !== 'readme' && !headings.includes(id)) wrong('no such heading')
    } else if (url.origin !== 'https://x') {
      if (url.origin !== 'https://codeatspeed.github.io') outside.add(url.href)
    } else if (!url.pathname.startsWith(BASE)) wrong('outside the website')
    else {
      let at = join(root, decodeURIComponent(url.pathname.slice(BASE.length)))
      if (existsSync(at) && statSync(at).isDirectory()) at = join(at, 'index.html')
      if (!existsSync(at)) wrong('no such file')
      else if (id && !has(readFileSync(at, 'utf8'), id)) wrong('no such place')
    }
  }
}
if (process.argv.includes('--web')) {
  await Promise.all([...outside].map(async url => {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(e => ({ ok: false, status: e.message }))
    console.log(r.status, url)
    // npm turns away everything that is not a browser.
    if (!r.ok && !(r.status === 403 && url.startsWith('https://www.npmjs.com/'))) bad.push(`${url} (${r.status})`)
  }))
}
console.log(`${count} links checked, ${bad.length} broken`)
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
