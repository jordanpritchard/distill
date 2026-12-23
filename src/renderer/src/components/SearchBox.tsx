import { useEffect, useRef, useState } from 'react'
import type { AppErrorShape, CompanyHit } from '../../../shared/types'
import { api, errorShape, run } from '../lib/api'
import { ErrorBox } from './ErrorBox'

/** Find a company by name, ticker or CIK number. Searches SEC's company list saved on this computer. */
export function SearchBox({
  onPick,
  autoFocus,
  placeholder = 'Company name, ticker (like AAPL) or CIK number'
}: {
  onPick: (hit: CompanyHit) => void
  autoFocus?: boolean
  placeholder?: string
}): React.JSX.Element {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<CompanyHit[]>([])
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AppErrorShape | null>(null)
  const seq = useRef(0)

  const change = (v: string): void => {
    setQ(v)
    if (!v.trim()) {
      seq.current++ // drop any search still on its way back
      setHits([])
      setBusy(false)
    }
  }

  useEffect(() => {
    const query = q.trim()
    if (!query) return
    const n = ++seq.current
    const t = setTimeout(async () => {
      setBusy(true)
      try {
        const r = await run(api.searchCompanies(query))
        if (n !== seq.current) return
        setHits(r)
        setActive(0)
        setOpen(true)
        setError(null)
      } catch (e) {
        if (n === seq.current) setError(errorShape(e))
      } finally {
        if (n === seq.current) setBusy(false)
      }
    }, 150)
    return () => clearTimeout(t)
  }, [q])

  const pick = (h: CompanyHit): void => {
    setOpen(false)
    change('')
    onPick(h)
  }

  return (
    <div className="search-wrap">
      <input
        type="search"
        value={q}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label="Search for a company"
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls="search-suggestions"
        onChange={(e) => change(e.target.value)}
        onFocus={() => hits.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, hits.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter' && hits[active]) {
            pick(hits[active])
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {open && q.trim() && (
        <ul className="suggestions" id="search-suggestions" role="listbox">
          {hits.length === 0 && !busy && (
            <li className="hint" style={{ padding: '0.8rem 1rem' }}>
              No company found. Try the ticker symbol or part of the name.
            </li>
          )}
          {hits.map((h, i) => (
            <li key={h.cik}>
              <button
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(h)}
                onMouseEnter={() => setActive(i)}
              >
                <span className="tick">{h.tickers[0] ?? '—'}</span>
                <span>{h.name}</span>
                <span className="ex">
                  {h.exchange ? `${h.exchange} · ` : ''}CIK {h.cik.replace(/^0+/, '')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {busy && hits.length === 0 && (
        <p className="hint" style={{ marginTop: '0.4rem' }}>
          Searching…
        </p>
      )}
      {error && (
        <div style={{ marginTop: '0.6rem' }}>
          <ErrorBox error={error} />
        </div>
      )}
    </div>
  )
}
