// node bench/local.mjs [ROUNDS] : from the command to the first changes on screen, for tools that show a page of their own:
// `diffglass --web`, difit and Visual Studio Code. ONLY=difit measures one tool, CASE=6.1.1 one input.
//
// Run bench/setup.sh and npm/build.sh first. Diffglass and difit get the patch through a pipe, and Chrome, which is
// already open, goes to the address they print. Visual Studio Code opens two files with `code --diff`, with settings and
// extensions of its own in an empty folder; its windows come and go while this runs. The first round only warms up.
// See chrome.mjs for how it measures.
import { spawn, spawnSync } from 'node:child_process'
import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { attach, chrome, measure, sleep, tables } from './chrome.mjs'

const ROUNDS = +(process.argv[2] ?? 5), LIMIT = 60000, CODE_PORT = 9447
const { ONLY = '', CASE = '' } = process.env
const here = p => fileURLToPath(new URL(p, import.meta.url)), data = n => here('.data/' + n)
const work = mkdtempSync(tmpdir() + '/bench-local-')
const browser = await chrome(9446)

/// A command that reads a patch from a pipe and prints the address of its page.
async function served(argv, patch, shot) {
  const t = await browser.tab(), start = Date.now(), input = openSync(patch)
  const p = spawn(argv[0], argv.slice(1), { stdio: [input, 'pipe', 'ignore'], cwd: work })
  closeSync(input)
  const gone = new Promise(done => p.on('exit', done))
  const go = async () => {
    let said = ''
    const url = await new Promise(done => {
      p.stdout.on('data', b => { said += b; const m = said.match(/http:\/\/\S+/); if (m) done(m[0]) })
      p.on('exit', () => done(null))
      setTimeout(() => done(null), LIMIT)
    })
    if (url) await t.cmd('Page.navigate', { url })
  }
  const got = await measure(browser, t, { start, go, limit: LIMIT, settle: 1500, shot })
  await t.close()
  p.kill()
  await Promise.race([gone, sleep(3000).then(() => p.kill('SIGKILL'))])
  return got
}

const profile = work + '/code'
async function code(a, b, shot) {
  const start = Date.now()
  spawn('code', ['--diff', a, b, '--new-window', '--wait', `--user-data-dir=${profile}`, `--extensions-dir=${profile}/ext`, `--remote-debugging-port=${CODE_PORT}`,
    '--disable-workspace-trust', '--disable-telemetry', '--disable-updates', '--skip-welcome', '--skip-release-notes'], { stdio: 'ignore' })
  let target
  while (!target && Date.now() < start + LIMIT) {
    try { target = (await (await fetch(`http://127.0.0.1:${CODE_PORT}/json`)).json()).find(x => x.type === 'page' && x.url.includes('workbench')) } catch {}
    if (!target) await sleep(20)
  }
  if (!target) return { first: null, mb: 0, late: null, longest: null }
  const t = await attach(target.webSocketDebuggerUrl)
  const got = await measure(browser, t, { start, limit: LIMIT, settle: 1500, shot })
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${CODE_PORT}/json/version`)).json()
  const whole = await attach(webSocketDebuggerUrl)
  whole.cmd('Browser.close')
  for (let i = 0; i < 50; i++) { await sleep(200); try { await fetch(`http://127.0.0.1:${CODE_PORT}/json/version`) } catch { break } }
  await sleep(500)
  return got
}

const page = f => ({
  'Diffglass --web': s => served(['node', here('../npm/cli.js'), '--web', '--no-open'], f, s),
  difit: s => served([data('tools/node_modules/.bin/difit'), '--no-open'], f, s),
})
const cases = {}
for (const [v, lines] of [['6.1.1', '1,127'], ['6.1.50', '619,179'], ['6.1', '1,466,983']]) cases[`Linux ${v}: a patch of ${lines} lines`] = page(data(`linux-${v}.patch`))
for (const [name, a, b, lines] of [['flags.rs', 'flags-old.rs', 'flags-new.rs', '11,698'], ['checker.ts', 'checker-old.ts', 'checker-new.ts', '52,220']]) {
  const f = `${work}/${name}.patch`
  writeFileSync(f, spawnSync('git', ['diff', '--no-index', a, b], { cwd: here('.data'), maxBuffer: 1 << 28 }).stdout)
  cases[`${name}: two versions of a file of ${lines} lines`] = { ...page(f), ...(spawnSync('which', ['code']).status === 0 && { 'Visual Studio Code': s => code(data(a), data(b), s) }) }
}

const rows = {}
for (const [name, all] of Object.entries(cases)) {
  const short = name.split(':')[0].split(' ').pop()
  if (CASE && CASE !== short) continue
  let tools = Object.keys(all).filter(t => t.includes(ONLY))
  rows[name] = Object.fromEntries(tools.map(t => [t, []]))
  for (let round = 0; round <= ROUNDS; round++) for (const tool of tools.map((_, i) => tools[(i + round) % tools.length])) {
    const got = await all[tool](`${tool.split(' ').pop()}-${short}-${round}`)
    if (round > 0) rows[name][tool].push(got)
    else if (got.first === null) { rows[name][tool].push(got); tools = tools.filter(t => t !== tool) } // Not waited for again.
  }
  console.log(tables({ [name]: rows[name] }, LIMIT, false))
}
if (!ONLY && !CASE) {
  writeFileSync(here('results/local.md'), tables(rows, LIMIT, false))
  writeFileSync(here('results/local.json'), JSON.stringify(rows, null, 1) + '\n')
}
await browser.close()
rmSync(work, { recursive: true, force: true, maxRetries: 5 })
process.exit(0)
