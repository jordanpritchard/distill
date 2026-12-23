import { useEffect, useMemo, useState } from 'react'
import { formTypeName } from '../../../shared/forms'
import type { AppErrorShape, Filing, FilingsPage } from '../../../shared/types'
import { ErrorBox, Loading } from '../components/ErrorBox'
import { FilingTable } from '../components/FilingTable'
import { TableActions } from '../components/TableActions'
import { api, errorShape, run } from '../lib/api'

type FilterId = 'all' | 'reports' | '8k' | 'proxy' | 'insider' | 'other'

const base = (form: string): string => form.replace(/\/A$/, '')
const IN: Record<Exclude<FilterId, 'all' | 'other'>, (f: string) => boolean> = {
  reports: (f) => ['10-K', '10-Q', '10-KT', '10-QT', '20-F', '40-F'].includes(base(f)),
  '8k': (f) => ['8-K', '6-K'].includes(base(f)),
  proxy: (f) => /^(DEF|DEFA|PRE|DEFM|PREM)\s?14[AC]$/.test(base(f)),
  insider: (f) => ['3', '4', '5', '144'].includes(base(f))
}
const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all', label: 'All filings' },
  { id: 'reports', label: 'Annual & quarterly reports' },
  { id: '8k', label: 'Current reports (8-K)' },
  { id: 'proxy', label: 'Proxy statements' },
  { id: 'insider', label: 'Insider trading forms' },
  { id: 'other', label: 'Other' }
]

function matches(filter: FilterId, f: Filing): boolean {
  if (filter === 'all') return true
  if (filter === 'other') return !Object.values(IN).some((test) => test(f.form))
  return IN[filter](f.form)
}

const PAGE = 200

export function Filings({
  cik,
  companyName
}: {
  cik: string
  companyName: string
}): React.JSX.Element {
  const [page, setPage] = useState<FilingsPage | null>(null)
  const [filter, setFilter] = useState<FilterId>('all')
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AppErrorShape | null>(null)

  const load = async (more: boolean): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      setPage(await run(api.getFilings(cik, more)))
    } catch (e) {
      setError(errorShape(e))
    } finally {
      setBusy(false)
    }
  }

  // First load: no spinner state needed — the page shows "Loading…" until `page` arrives.
  useEffect(() => {
    let live = true
    run(api.getFilings(cik, false)).then(
      (p) => live && setPage(p),
      (e) => live && setError(errorShape(e))
    )
    return () => {
      live = false
    }
  }, [cik])

  const list = useMemo(() => {
    if (!page) return []
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return page.filings.filter((f) => {
      if (!matches(filter, f)) return false
      if (!words.length) return true
      const hay = `${f.form} ${formTypeName(f.form)} ${f.description} ${f.filingDate}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [page, filter, q])

  if (!page)
    return error ? (
      <ErrorBox error={error} onRetry={() => void load(false)} />
    ) : (
      <Loading text="Loading the filing list from the SEC…" />
    )

  return (
    <div>
      <div className="table-tools">
        <p className="hint" style={{ margin: 0 }}>
          {page.filings.length} filings, newest first. Click 📎 to open one on sec.gov.
        </p>
        <span className="spacer" />
        <TableActions
          exportCsv={() => api.exportFilings(cik, `${companyName} - filings`)}
          pdfName={`${companyName} - filings`}
        />
      </div>
      <div className="chips no-print" role="group" aria-label="Filter filings">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            className="chip"
            aria-pressed={filter === f.id}
            onClick={() => {
              setFilter(f.id)
              setShown(PAGE)
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <input
        type="search"
        className="no-print"
        value={q}
        placeholder="Search filings (form, description, or a year like 2024)"
        aria-label="Search filings"
        onChange={(e) => {
          setQ(e.target.value)
          setShown(PAGE)
        }}
        style={{ marginBottom: '1rem' }}
      />
      <FilingTable filings={list.slice(0, shown)} />
      <div className="row no-print" style={{ marginTop: '1rem' }}>
        {list.length > shown && (
          <button className="btn" onClick={() => setShown((n) => n + PAGE)}>
            Show {Math.min(PAGE, list.length - shown)} more
          </button>
        )}
        {page.olderPagesRemaining > 0 && (
          <button className="btn" disabled={busy} onClick={() => void load(true)}>
            {busy ? 'Loading…' : 'Load older filings from the SEC'}
          </button>
        )}
      </div>
      {error && (
        <div style={{ marginTop: '1rem' }}>
          <ErrorBox error={error} />
        </div>
      )}
    </div>
  )
}
