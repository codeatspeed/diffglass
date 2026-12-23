// The reader's GitHub token for private repositories. It stays in this tab, or in this browser when the
// reader says so, and the app itself never sees it.

const NAME = 'diffglass-token'

export function openToken(tab = () => sessionStorage, disk = () => localStorage) {
  const safely = (run, otherwise) => { try { return run() } catch { return otherwise } }
  let now = ''
  return {
    get: () => now || safely(() => tab().getItem(NAME), '') || safely(() => disk().getItem(NAME), '') || '',
    /// An empty text forgets the token.
    set(text, keep = false) {
      now = text
      safely(() => { tab().removeItem(NAME); if (text && !keep) tab().setItem(NAME, text) })
      safely(() => { disk().removeItem(NAME); if (text && keep) disk().setItem(NAME, text) })
    },
  }
}
