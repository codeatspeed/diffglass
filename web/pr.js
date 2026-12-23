// Public GitHub pull requests for the page. GitHub's API is the only source that lets another site
// read a diff; it is asked without credentials, so private repositories need the native app.

const LINK = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_][\w.-]{0,99})\/([A-Za-z0-9_][\w.-]{0,99})\/pull\/([1-9]\d{0,11})(?:[/?#]\S*)?$/

/// `{ name, api }` for a pull request link, or `null` for any other text.
export function pullRequest(text) {
  const m = LINK.exec(String(text).trim())
  return m && { name: `${m[1]}/${m[2]}#${m[3]}`, api: `https://api.github.com/repos/${m[1]}/${m[2]}/pulls/${m[3]}` }
}

const REASONS = {
  403: 'GitHub’s hourly limit for signed-out visitors is used up. Try again later, or use the native app.',
  404: 'it does not exist, or it is private. The native app opens private pull requests through gh.',
  406: 'GitHub does not serve a diff this large. Save it with git diff and drop the file here.',
}
REASONS[429] = REASONS[403]

/// The diff's bytes. Throws an `Error` a person can act on.
export async function fetchPullRequest(pr, get = fetch) {
  let r
  try {
    r = await get(pr.api, { headers: { Accept: 'application/vnd.github.diff' }, credentials: 'omit', referrerPolicy: 'no-referrer' })
  } catch {
    throw Error(`Cannot open ${pr.name}: GitHub could not be reached.`)
  }
  if (!r.ok) throw Error(`Cannot open ${pr.name}: ${REASONS[r.status] ?? `GitHub answered ${r.status}.`}`)
  return new Uint8Array(await r.arrayBuffer())
}
