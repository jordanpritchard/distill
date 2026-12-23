// Builds "Read Me.html" from README.md for the downloads (opens in any web browser, Mac or Windows).
// Run: npm run readme:html
import MarkdownIt from 'markdown-it'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_URL } from '../src/shared/project'

const root = join(__dirname, '..')
const md = new MarkdownIt({ html: false, linkify: true })
const slug = (t: string): string =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .trim()
    .replace(/\s+/g, '-')
md.renderer.rules.heading_open = (tokens, idx, options, _env, self) => {
  const inline = tokens[idx + 1]
  if (inline?.type === 'inline') tokens[idx].attrSet('id', slug(inline.content))
  return self.renderToken(tokens, idx, options)
}
// Relative links (Releases page, source files) point at the GitHub repository.
md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
  const href = String(tokens[idx].attrGet('href') ?? '')
  if (REPO_URL && !/^(https?:|#|mailto:)/.test(href)) {
    const path = href.replace(/^(\.\.\/)+/, '')
    tokens[idx].attrSet(
      'href',
      href.startsWith('../../') ? `${REPO_URL}/${path}` : `${REPO_URL}/blob/main/${path}`
    )
  }
  return self.renderToken(tokens, idx, options)
}

const body = md.render(readFileSync(join(root, 'README.md'), 'utf8'))
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Distill — Read Me</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { font: 19px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; color: #16181d;
         max-width: 860px; margin: 2rem auto; padding: 0 1.5rem 4rem; }
  h1 { font-size: 2.1rem; } h2 { margin-top: 2.2rem; padding-top: .6rem; border-top: 1px solid #d9dde3; }
  a { color: #1747c9; } table { border-collapse: collapse; margin: 1rem 0; font-size: .92rem; }
  th, td { border: 1px solid #d9dde3; padding: .45rem .6rem; text-align: left; vertical-align: top; }
  th { background: #f3f5f8; } code { background: #f3f5f8; padding: .05rem .3rem; border-radius: 5px; font-size: .88em; }
  pre { background: #f3f5f8; padding: .8rem 1rem; border-radius: 10px; overflow-x: auto; } pre code { background: none; }
  blockquote { margin: 1rem 0; padding: .6rem 1rem; background: #fff5e1; border-left: 5px solid #e3a23b; }
  li { margin-bottom: .25rem; }
</style></head><body>
${body}
</body></html>
`
const out = join(root, 'build', 'readme')
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'Read Me.html'), html)
console.log(`Wrote ${join(out, 'Read Me.html')}`)
