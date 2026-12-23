// GitHub pull requests, commits and comparisons for the page. GitHub's API is the only source that lets
// another site read a diff. Private repositories need a token, which goes to that API and nowhere else.

const LINK = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_][\w.-]{0,99})\/([A-Za-z0-9_][\w.-]{0,99})\/(?:pull\/([1-9]\d{0,11})(?:(?:\/(?!commits\/)|[?#])\S*)?|(?:commit|pull\/\d+\/commits)\/([0-9a-f]{4,64})(?:[.?#/]\S*)?|compare\/((?:(?!\.\.)[\w./:-])+\.\.\.(?:(?!\.\.)[\w./:-])+)(?:[?#]\S*)?)$/

/// `{ name, api }` for a link to a pull request, a commit or a comparison, or `null` for any other text.
export function pullRequest(text) {
  const m = LINK.exec(String(text).trim())
  if (!m) return null
  const repo = `${m[1]}/${m[2]}`, spec = m[4] ?? m[5]
  const path = m[3] ? `pulls/${m[3]}` : m[4] ? `commits/${m[4]}` : `compare/${m[5]}`
  return { name: m[3] ? `${repo}#${m[3]}` : `${repo}@${spec}`, repo, number: +m[3] || 0, spec, api: `https://api.github.com/repos/${repo}/${path}` }
}

const API = 'https://api.github.com/'
const REASONS = {
  403: 'GitHub’s hourly limit for signed-out visitors is used up. Try again later, or use a token.',
  404: 'it does not exist, or it is private. A token opens private ones.',
  406: 'GitHub makes no diff this large for a web page. The Diffglass app can open the link, or save the diff with git and drop the file here.',
}
REASONS[422] = REASONS[406]
REASONS[429] = REASONS[403]
const WITH_TOKEN = {
  401: 'GitHub does not accept the token. It may have expired.',
  403: 'GitHub refuses the token. Its hourly limit may be used up, or the organization has to approve it.',
  404: 'it does not exist, or the token is not allowed to read it.',
}

function ask(get, url, token, accept) {
  const headers = accept ? { Accept: accept } : {}
  if (token && url.startsWith(API)) headers.Authorization = `Bearer ${token}`
  return get(url, { headers, credentials: 'omit', referrerPolicy: 'no-referrer' })
}

/// The diff's bytes as a stream, which starts before GitHub has sent all of it. Throws an `Error` a person can act on; `wantsToken` is set when a token, or
/// another one, may help.
export async function fetchPullRequest(pr, get = fetch, token = '') {
  let r
  try {
    r = await ask(get, pr.api, token, 'application/vnd.github.diff')
  } catch {
    throw Error(`Cannot open ${pr.name}: GitHub could not be reached.`)
  }
  if (!r.ok) {
    const why = (token && WITH_TOKEN[r.status]) || REASONS[r.status] || `GitHub answered ${r.status}.`
    throw Object.assign(Error(`Cannot open ${pr.name}: ${why}`), { wantsToken: [401, 403, 404, 429].includes(r.status) })
  }
  return r.body ?? new Blob().stream()
}

/// The comments on the lines of a pull request: `{ head, pages }`, its newest commit and the JSON of
/// every page.
export async function pullRequestComments(pr, get = fetch, token = '') {
  const pages = [], newest = ask(get, pr.api, token).catch(() => null)
  for (let page = 1; page <= 10; page++) {
    const r = await ask(get, `${pr.api}/comments?per_page=100&page=${page}`, token)
    if (!r.ok) throw Error(`GitHub answered ${r.status}`)
    const text = await r.text()
    pages.push(text)
    if (JSON.parse(text).length < 100) break
  }
  // A review says which commit it is about. Without it, GitHub takes the newest one.
  const pull = await newest
  return { head: pull?.ok ? (await pull.json().catch(() => null))?.head?.sha ?? '' : '', pages }
}

/// Posts JSON under the address of a pull request. Throws an `Error` that says why it did not work.
export async function postToPullRequest(pr, what, body, get = fetch, token = '') {
  if (!token) throw Object.assign(Error('Posting needs a GitHub token.'), { wantsToken: true })
  let r
  try {
    r = await get(`${pr.api}/${what}`, {
      method: 'POST', body, credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    })
  } catch {
    throw Error('GitHub could not be reached.')
  }
  if (r.ok) return
  const said = await r.json().catch(() => ({}))
  const more = (said.errors ?? []).map(e => typeof e === 'string' ? e : e.message).filter(Boolean).join(' ')
  const why = more || said.message || `GitHub answered ${r.status}.`
  throw Object.assign(Error(why), { wantsToken: r.status === 401 || r.status === 403 || r.status === 404 })
}

/// A function `(path, old) => bytes` for the files of `pr`: from its newest commit, or from the
/// commit its branch left the base at. Asks for that commit once, and only when it is needed.
export function pullRequestFiles(pr, get = fetch, token = '') {
  const load = async (url, accept) => {
    const r = await ask(get, url, token, accept)
    if (!r.ok) throw Error(`GitHub answered ${r.status}`)
    return r
  }
  let base = null
  const leftAt = async () => {
    if (!pr.number) {
      const it = await (await load(`${pr.api}?per_page=1`)).json()
      return it.merge_base_commit?.sha ?? it.parents[0].sha
    }
    const pull = await (await load(pr.api)).json()
    const both = await (await load(`${API}repos/${pr.repo}/compare/${pull.base.sha}...${pull.head.sha}?per_page=1`)).json()
    return both.merge_base_commit.sha
  }
  return async (path, old) => {
    const commit = old ? await (base ??= leftAt()) : pr.number ? `refs/pull/${pr.number}/head` : pr.spec.split('...').at(-1)
    const safe = path.split('/').map(encodeURIComponent).join('/')
    // The raw host has no hourly limit, but it takes no token from another site.
    const r = token
      ? await load(`${API}repos/${pr.repo}/contents/${safe}?ref=${encodeURIComponent(commit)}`, 'application/vnd.github.raw')
      : await load(`https://raw.githubusercontent.com/${pr.repo}/${commit}/${safe}`)
    return new Uint8Array(await r.arrayBuffer())
  }
}
