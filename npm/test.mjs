// node --test npm/test.mjs : what `npx diffglass --web` reads and who it answers. Needs git.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { diffOf, serve } from './browser.js'

const dir = mkdtempSync(join(tmpdir(), 'diffglass-test-')), was = process.cwd()
const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: dir, stdio: 'pipe' })
git('init', '-q')
writeFileSync(join(dir, 'a.txt'), 'one\n')
git('add', '.')
git('commit', '-qm', 'first')
writeFileSync(join(dir, 'a.txt'), 'two\n')
git('commit', '-qam', 'second')
writeFileSync(join(dir, 'a.txt'), 'three\n')
writeFileSync(join(dir, 'new.txt'), 'fresh\n')
process.chdir(dir)
after(() => process.chdir(was))

const terminal = { isTTY: true }
const text = async (args, stdin = terminal) => {
  const parts = []
  await (await diffOf(args, stdin)).write(b => parts.push(b))
  return Buffer.concat(parts.map(Buffer.from)).toString()
}

test('without arguments it shows what is not committed, new files included', async () => {
  const t = await text([])
  assert.match(t, /-two\n\+three/)
  assert.match(t, /\+\+\+ b\/new\.txt\n@@ -0,0 \+1 @@\n\+fresh/)
})

test('commits, ranges, files and pipes', async () => {
  assert.match(await text(['HEAD']), /-one\n\+two/)
  assert.match(await text(['HEAD~1...HEAD']), /-one\n\+two/)
  assert.match(await text(['HEAD~1', 'HEAD']), /-one\n\+two/)
  assert.match(await text(['a.txt', 'new.txt']), /-three\n\+fresh/)
  writeFileSync('x.patch', '--- a\n+++ b\n')
  assert.equal(await text(['x.patch']), '--- a\n+++ b\n')
  assert.equal(await text([], (async function* () { yield Buffer.from('--- p\n') })()), '--- p\n')
})

test('what is none of these says so, and is no option of git', async () => {
  await assert.rejects(diffOf(['nothing-here'], terminal), /not a file, a commit or a range/)
  await assert.rejects(diffOf(['--output=x'], terminal), /cannot tell/)
})

test('only the address that was given is answered, and only under its own name', async () => {
  mkdirSync('web/js', { recursive: true })
  writeFileSync('web/index.html', '<p>page')
  writeFileSync('secret.txt', 'no')
  const { server, address } = await serve(await diffOf([], terminal), join(dir, 'web/'), 0)
  const root = address.split('?')[0]
  assert.match(address, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{24}\/\?diff=Changes/)
  assert.equal(await (await fetch(address)).text(), '<p>page')
  assert.match(await (await fetch(root + 'changes.diff')).text(), /\+three/)
  for (const path of ['../secret.txt', '..%2fsecret.txt', 'js/../../secret.txt']) assert.equal((await fetch(root + path)).status, 404, path)
  assert.equal((await fetch(new URL('/', root))).status, 404)
  const { port, pathname } = new URL(root)
  const foreign = await new Promise(done => request({ host: '127.0.0.1', port, path: pathname, headers: { host: 'evil.test' } }, done).end())
  assert.equal(foreign.statusCode, 404)
  server.close()
  server.closeAllConnections()
})

test('a diff that breaks off does not look complete', async () => {
  const { server, address } = await serve({ name: 'x', write: async out => { out('--- a\n'); throw Error('gone') } }, dir, 0)
  await assert.rejects(async () => (await fetch(address.split('?')[0] + 'changes.diff')).text())
  server.close()
  server.closeAllConnections()
})

const native = process.platform === 'darwin' && process.arch === 'arm64' && existsSync(new URL('./bin/diffglass', import.meta.url))
test('the window gets its arguments and gives its exit status', { skip: !native }, () => {
  const cli = fileURLToPath(new URL('./cli.js', import.meta.url))
  // With and without the way in which Node.js makes room for it.
  for (const before of [[], ['--import', 'data:text/javascript,process.execve = undefined']]) {
    const r = spawnSync(process.execPath, [...before, cli, 'not here.patch'], { encoding: 'utf8' })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /cannot read not here\.patch/)
    assert.doesNotMatch(r.stderr, /Warning/)
  }
})
