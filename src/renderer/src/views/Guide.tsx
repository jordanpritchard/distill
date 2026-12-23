import MarkdownIt from 'markdown-it'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { AppErrorShape } from '../../../shared/types'
import { ErrorBox, Loading } from '../components/ErrorBox'
import { api, errorShape, run } from '../lib/api'
import { useApp, useToast } from '../lib/app-context'

// html: false — the guide is shown as text and formatting only; no HTML from the file is ever run.
const md = new MarkdownIt({ html: false, linkify: true, typographer: false })

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .trim()
    .replace(/\s+/g, '-')
}

// Give headings ids (GitHub style) so the guide's table of contents links work.
md.renderer.rules.heading_open = (tokens, idx, options, _env, self) => {
  const inline = tokens[idx + 1]
  if (inline?.type === 'inline') tokens[idx].attrSet('id', slug(inline.content))
  return self.renderToken(tokens, idx, options)
}

export function Guide(): React.JSX.Element {
  const { nav } = useApp()
  const toast = useToast()
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<AppErrorShape | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    run(api.getGuide()).then(setText, (e) => setError(errorShape(e)))
  }, [])
  const html = useMemo(() => (text ? md.render(text) : ''), [text])

  return (
    <main className="page">
      <div className="guide">
        <div className="row no-print">
          <span className="spacer" />
          <button className="btn" onClick={() => nav.close()}>
            Close the guide
          </button>
        </div>
        {error && <ErrorBox error={error} />}
        {!text && !error && <Loading text="Opening the guide…" />}
        <div
          ref={ref}
          // Safe: markdown-it with html disabled escapes all HTML in the source file.
          dangerouslySetInnerHTML={{ __html: html }}
          onClick={(e) => {
            const a = (e.target as HTMLElement).closest('a')
            if (!a) return
            e.preventDefault()
            const href = a.getAttribute('href') ?? ''
            if (href.startsWith('#')) {
              const target = ref.current?.querySelector(
                `[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`
              )
              target?.scrollIntoView({ behavior: 'smooth' })
            } else if (/^https:\/\//.test(href)) {
              void run(api.openExternal(href)).catch(() =>
                toast(
                  'For your safety, Distill only opens links to sec.gov, GitHub, Finnhub and the AI companies’ websites.'
                )
              )
            }
          }}
        />
      </div>
    </main>
  )
}
