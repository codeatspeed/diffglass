// The HTML of a Markdown file of this repository. Links to other files of it lead to GitHub.
const REPO = 'https://github.com/codeatspeed/diffglass'

export const html = async (file: { compiledContent: () => string | Promise<string> }, folder: string) =>
  (await file.compiledContent())
    .replace(/href="(?![a-z]+:|#)([^"]+)"/g, (_, to: string) => {
      const { pathname, hash } = new URL(to, `https://x/${folder}/`)
      if (pathname === '/README.md') return `href="${REPO}${hash || '#readme'}"`
      return `href="${REPO}/${/\.\w+$/.test(pathname) ? 'blob' : 'tree'}/main${pathname}"`
    })
    .replace(/<table>/g, '<div class="scroll"><table>')
    .replace(/<\/table>/g, '</table></div>')

/// The parts under each second heading. What stands before the first one is left out.
export const sections = (text: string) => text.split(/(?=<h2)/).slice(1).map(part => {
  const [, id, title, rest] = part.match(/^<h2[^>]*id="([^"]*)"[^>]*>([\s\S]*?)<\/h2>([\s\S]*)$/)!
  return { id, title: title.replace(/<[^>]+>/g, ''), html: rest }
})
