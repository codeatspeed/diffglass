// Puts the browser version of Diffglass (../dist, from web/build.sh) and the samples where Astro finds them.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const at = p => fileURLToPath(new URL(p, import.meta.url)), app = at('../public/playground/app')
if (!existsSync(at('../../dist/surface.wasm'))) {
  console.error('Build the browser version first: web/build.sh')
  process.exit(1)
}
mkdirSync(app, { recursive: true })
cpSync(at('../../dist'), app, { recursive: true })
cpSync(at('../samples'), app + '/samples', { recursive: true, filter: f => !f.endsWith('.md') })

// The patch from Linux 6.0 to 6.1, 53 MB, is too large for the repository. Browsers can unpack gzip but not xz.
const linux = app + '/samples/linux.gzip', SHA = '7f3f6b9a6a7c27a37dc0f7e3d9ed140e61687d604b54ab2915611a9d8ccfdf44'
if (!existsSync(linux)) {
  const kept = at('../../bench/.data/linux-6.1.xz')
  const xz = existsSync(kept) ? readFileSync(kept) : Buffer.from(await (await fetch('https://cdn.kernel.org/pub/linux/kernel/v6.x/patch-6.1.xz')).arrayBuffer())
  if (createHash('sha256').update(xz).digest('hex') !== SHA) throw Error('patch-6.1.xz is not the file it should be')
  const patch = execFileSync('xz', ['-dc'], { input: xz, maxBuffer: 1 << 28 })
  writeFileSync(linux, gzipSync(patch, { level: 9 }))
}
