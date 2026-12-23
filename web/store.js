// What the app keeps between visits, in this browser only. An entry is a name and a text; both ways
// they travel as `name US text RS`. A browser that refuses storage just forgets.

const PREFIX = 'diffglass:', US = '\x1f', RS = '\x1e'

export function openStore(disk = () => localStorage) {
  const safely = (run, otherwise) => { try { return run(disk()) } catch { return otherwise } }
  return {
    /// The names of all entries, one per line.
    names: () => safely(d => Array.from({ length: d.length }, (_, i) => d.key(i))
      .filter(k => k?.startsWith(PREFIX)).map(k => k.slice(PREFIX.length)).join('\n'), ''),
    /// The entries with these names (one per line), ready to send.
    read: names => names.split('\n').filter(Boolean).map(n => n + US + safely(d => d.getItem(PREFIX + n) ?? '', '') + RS).join(''),
    save(entries) {
      for (const e of entries.split(RS)) {
        const at = e.indexOf(US)
        if (at < 0) continue
        const name = PREFIX + e.slice(0, at), text = e.slice(at + 1)
        safely(d => text ? d.setItem(name, text) : d.removeItem(name))
      }
    },
  }
}
