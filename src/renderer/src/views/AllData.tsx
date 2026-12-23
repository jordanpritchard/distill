import { useMemo, useState } from 'react'
import { formatDate } from '../../../shared/format'
import { factPeriod } from '../../../shared/labels'
import type { AppErrorShape, ConceptSummary, Fact } from '../../../shared/types'
import { ErrorBox, Loading } from '../components/ErrorBox'
import { TableActions } from '../components/TableActions'
import { FactValue } from '../components/Value'
import { api, errorShape, run } from '../lib/api'

const SHOW_MAX = 300

export function AllData({
  cik,
  companyName,
  concepts
}: {
  cik: string
  companyName: string
  concepts: ConceptSummary[]
}): React.JSX.Element {
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<ConceptSummary | null>(null)
  const [facts, setFacts] = useState<Fact[] | null>(null)
  const [error, setError] = useState<AppErrorShape | null>(null)

  const matches = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return concepts.filter((c) => {
      const hay = `${c.label} ${c.tag} ${c.taxonomy}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [q, concepts])

  const open = async (c: ConceptSummary): Promise<void> => {
    setSelected(c)
    setFacts(null)
    setError(null)
    try {
      setFacts(await run(api.getHistory(cik, `${c.taxonomy}:${c.tag}`)))
    } catch (e) {
      setError(errorShape(e))
    }
  }

  if (concepts.length === 0) {
    return (
      <div className="banner info">The SEC has no structured (XBRL) data for this company.</div>
    )
  }

  if (selected) {
    const key = `${selected.taxonomy}:${selected.tag}`
    return (
      <div>
        <button className="btn no-print" onClick={() => setSelected(null)}>
          ← Back to the list
        </button>
        <div className="table-tools" style={{ marginTop: '1rem' }}>
          <div>
            <h2 style={{ margin: 0 }}>{selected.label}</h2>
            <span className="hint">XBRL item {key}</span>
          </div>
          <span className="spacer" />
          <TableActions
            exportCsv={() => api.exportHistory(cik, key, `${companyName} - ${selected.tag}`)}
            pdfName={`${companyName} - ${selected.tag}`}
          />
        </div>
        <p className="hint">
          Every value the company reported for this item, newest period first. The same period can
          appear more than once, because later filings repeat earlier numbers for comparison — each
          row shows the filing it came from.
        </p>
        {error && <ErrorBox error={error} onRetry={() => void open(selected)} />}
        {!facts && !error && <Loading text="Loading…" />}
        {facts && (
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr>
                  <th className="left">Period</th>
                  <th>Value as filed</th>
                  <th className="left">From</th>
                  <th className="left">Filed</th>
                </tr>
              </thead>
              <tbody>
                {facts.map((f, i) => (
                  <tr key={`${f.accn}|${f.start}|${f.end}|${f.unit}|${i}`}>
                    <td className="left">{factPeriod(f)}</td>
                    <td>
                      <FactValue fact={f} copy={false} />
                    </td>
                    <td className="left">{f.form}</td>
                    <td className="left" style={{ whiteSpace: 'nowrap' }}>
                      {formatDate(f.filed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      <p className="hint">
        Every item {companyName} has reported in its XBRL financial data ({concepts.length} items).
        Search, then click an item to see all of its values.
      </p>
      <input
        type="search"
        value={q}
        placeholder="Search, for example: research, dividends, inventory"
        aria-label="Search reported items"
        onChange={(e) => setQ(e.target.value)}
        style={{ marginBottom: '1rem' }}
      />
      <ul className="concept-list">
        {matches.slice(0, SHOW_MAX).map((c) => (
          <li key={`${c.taxonomy}:${c.tag}`}>
            <button onClick={() => void open(c)}>
              <span>
                {c.label}
                <span className="tag">
                  {' '}
                  · {c.taxonomy}:{c.tag}
                </span>
              </span>
              <span className="meta">
                {c.count} value{c.count === 1 ? '' : 's'} · latest {formatDate(c.latestEnd)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {matches.length > SHOW_MAX && (
        <p className="hint" style={{ marginTop: '0.8rem' }}>
          Showing the first {SHOW_MAX} of {matches.length}. Type in the search box to narrow the
          list.
        </p>
      )}
      {matches.length === 0 && <p className="hint">Nothing matches “{q}”.</p>}
    </div>
  )
}
