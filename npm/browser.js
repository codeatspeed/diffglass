// What the command line asked for, as a stream, and a server for the page that shows it.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, extname, join } from 'node:path'

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904', MOST_NEW = 200
// The reader's own git settings must not change the format.
const git = (...more) => ['-c', 'core.quotePath=true', ...more, '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/']
const isFile = path => { try { return statSync(path).isFile() } catch { return false } }

/// Runs git, and hands its output on as it comes. Two files that differ make git answer 1.
function run(args, out, differs = false) {
  return new Promise((done, failed) => {
    const p = spawn('git', args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let said = '', sent = 0
    p.stderr.on('data', b => { if (said.length < 4000) said += b })
    p.stdout.on('data', b => { sent += b.length; if (!out(b)) p.stdout.pause() })
    out.drain?.(() => p.stdout.resume())
    out.stop?.(() => p.kill())
    p.on('error', () => failed(Error('git is not installed')))
    p.on('close', code => code === 0 || (differs && code === 1) ? done(sent) : failed(Error(said.split('\n')[0] || 'git did not answer')))
  })
}

async function read(args) {
  const parts = []
  await run(args, b => parts.push(b))
  return Buffer.concat(parts).toString()
}

/// `{ name, link }` for a link to GitHub, which the page reads itself, or `{ name, write }`: `write(out)`
/// sends the diff to `out`, each time it is called. Throws an `Error` that says what is wrong.
export async function diffOf(args, stdin = process.stdin) {
  if (args.length === 1 && /^(https?:\/\/)?(www\.)?github\.com\//.test(args[0])) return { name: args[0], link: args[0] }
  if (args.length === 0 && !stdin.isTTY) {
    const iter = stdin[Symbol.asyncIterator]()
    let first
    do { first = await iter.next() } while (!first.done && !first.value?.length)
    if (!first.done) {
      const parts = [first.value], waiters = []
      let done = false, err = null
      const wake = () => { while (waiters.length) waiters.shift()() }
      ;(async () => {
        try {
          for (;;) {
            const next = await iter.next()
            if (next.done) break
            if (next.value?.length) { parts.push(next.value); wake() }
          }
        } catch (e) { err = e }
        done = true
        wake()
      })()
      return {
        name: 'Piped diff',
        write: async out => {
          let stopped = false, drained = null
          out.stop?.(() => { stopped = true; drained?.(); wake() })
          out.drain?.(() => { const d = drained; drained = null; d?.() })
          for (let i = 0; !stopped;) {
            while (i < parts.length && !stopped) {
              if (!out(parts[i++]) && out.drain) await new Promise(r => { drained = r })
            }
            if (stopped) break
            if (done) { if (err) throw err; break }
            await new Promise(r => waiters.push(r))
          }
        },
      }
    }
  }
  if (args.length === 1 && isFile(args[0])) {
    return { name: basename(args[0]), write: async out => { for await (const b of createReadStream(args[0])) out(b) } }
  }
  if (args.length === 0) {
    await read(['rev-parse', '--show-toplevel'])
    return { name: 'Changes since the last commit', write: working }
  }
  if (args.length === 1 && (args[0] === '--staged' || args[0] === '--cached')) return { name: 'Staged changes', write: out => run(git('diff', '--cached'), out) }
  if (args.length > 2 || args.some(a => a === '' || a.startsWith('-'))) throw Error(`cannot tell what ${args.join(' ')} is. See diffglass --help.`)
  const files = args.length === 2 && args.every(isFile)
  const plan = args.length === 2 ? files ? [...git('diff', '--no-index'), '--', ...args] : [...git('diff'), ...args, '--']
    : [...git(...(args[0].includes('..') ? ['diff'] : ['show', '--format=', '-m', '--first-parent'])), args[0], '--']
  if (!files) for (const a of args) await read(['rev-parse', '--verify', '--quiet', ...a.split(/\.{2,3}/).filter(Boolean).slice(0, 1).map(r => `${r}^{commit}`)])
    .catch(() => { throw Error(`${a} is not a file, a commit or a range here`) })
  return { name: args.join(' and '), write: out => run(plan, out, files) }
}

/// The changes since the last commit, and the files git does not know yet.
async function working(out) {
  const head = await read(['rev-parse', '--verify', '--quiet', 'HEAD']).then(() => 'HEAD', () => EMPTY_TREE)
  await run(git('diff', head), out)
  const root = (await read(['rev-parse', '--show-toplevel'])).trimEnd()
  const fresh = (await read(['-C', root, 'ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean)
  for (const f of fresh.slice(0, MOST_NEW)) await run([...git('-C', root, 'diff', '--no-index'), '--', '/dev/null', f], out, true)
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.txt': 'text/plain' }

/// Serves the page in `web` and the diff, to this computer only. The address has a key that other
/// pages and other people on this computer do not know.
export async function serve(source, web, port = 4820) {
  const key = randomBytes(12).toString('hex'), files = new Map()
  const asset = path => {
    let p = files.get(path)
    if (!p) files.set(path, p = readFile(join(web, path)))
    return p
  }
  const server = createServer(async (q, r) => {
    const at = new URL(q.url, 'http://x').pathname
    // A page elsewhere could give its own name this address; it cannot forge the name it asks for.
    if (q.headers.host !== `127.0.0.1:${server.address().port}` || !at.startsWith(`/${key}/`)) return r.writeHead(404).end()
    const path = at.slice(key.length + 2) || 'index.html'
    const headers = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }
    if (path === 'changes.diff' && source.write) {
      r.writeHead(200, { ...headers, 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' })
      r.setMaxListeners(0)
      const out = b => r.destroyed || r.write(b)
      out.drain = go => r.on('drain', go)
      out.stop = go => r.on('close', go)
      // A connection cut short tells the page that something is missing.
      return source.write(out).then(() => r.end(), err => {
        if (!r.destroyed) console.error(`diffglass: ${err.message}`)
        r.destroy()
      })
    }
    if (!/^(js\/)?[\w-]+\.\w+$/.test(path)) return r.writeHead(404).end()
    try {
      const body = await asset(path)
      r.writeHead(200, { ...headers, 'cache-control': 'private, max-age=60', 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
    } catch { files.delete(path); r.writeHead(404).end() }
  })
  const listen = p => new Promise((done, failed) => server.once('error', failed).listen(p, '127.0.0.1', () => { server.off('error', failed); done() }))
  // The same port each time, so that the browser finds its notes and settings again.
  await listen(port).catch(() => listen(0))
  const asked = new URLSearchParams(source.link ? { pr: source.link } : { diff: source.name })
  return { server, address: `http://127.0.0.1:${server.address().port}/${key}/?${asked}` }
}
