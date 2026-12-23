#!/usr/bin/env node
// The `diffglass` command: the native window on a Mac with Apple silicon, the browser page everywhere else.
// The page and the diff are served to this computer only, and nothing is uploaded.
import { spawn } from 'node:child_process'
import { accessSync, constants, readFileSync } from 'node:fs'
import { release } from 'node:os'
import { fileURLToPath } from 'node:url'

const here = path => fileURLToPath(new URL(path, import.meta.url))
const args = process.argv.slice(2), web = args.includes('--web'), rest = args.filter(a => a !== '--web')
const native = here('./bin/diffglass')
const runs = path => { try { accessSync(path, constants.X_OK); return true } catch { return false } }

if (rest[0] === '--version' || rest[0] === '-v') {
  console.log(JSON.parse(readFileSync(here('./package.json'), 'utf8')).version)
} else if (!web && process.platform === 'darwin' && process.arch === 'arm64' && +release().split('.')[0] >= 24 && runs(native)) {
  // Newer versions of Node.js can make way for the program, and give their memory back. It does not return.
  if (process.execve) process.execve(native, [native, ...rest], process.env)
  const app = spawn(native, rest, { stdio: 'inherit' })
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => app.kill(s))
  app.on('error', err => { console.error(`diffglass: ${err.message}`); process.exitCode = 1 })
  app.on('exit', (code, signal) => { process.exitCode = signal ? 1 : code })
} else if (rest[0] === '-h' || rest[0] === '--help') {
  console.log(`diffglass                     the changes since the last commit
diffglass --staged            staged changes
diffglass HEAD~1              one commit
diffglass main...HEAD         a range
diffglass old.txt new.txt     two files, or two commits
diffglass change.patch        a patch
diffglass https://github.com/OWNER/REPO/pull/N
git diff | diffglass          anything that prints a unified diff

--web                         in the browser, also where there is a native window
--no-open                     print the address and do not open a browser`)
} else {
  const open = !rest.includes('--no-open'), what = rest.filter(a => a !== '--no-open')
  try {
    const { diffOf, serve } = await import('./browser.js')
    const source = await diffOf(what)
    const { address } = await serve(source, here('./web/'))
    console.log(`Diffglass is at ${address}\nPress Ctrl+C to stop.`)
    if (open) {
      const [cmd, ...before] = process.platform === 'darwin' ? ['open'] : process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler'] : ['xdg-open']
      spawn(cmd, [...before, address], { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
    }
  } catch (err) {
    console.error(`diffglass: ${err.message}`)
    process.exitCode = 1
  }
}
