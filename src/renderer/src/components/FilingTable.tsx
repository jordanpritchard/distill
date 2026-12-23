import { formatDate } from '../../../shared/format'
import { describe8kItems, formTypeName } from '../../../shared/forms'
import type { Filing } from '../../../shared/types'
import { Paperclip } from './Value'

/** A list of SEC filings: date, form, what it is in plain English, and a 📎 to open it. */
export function FilingTable({ filings }: { filings: Filing[] }): React.JSX.Element {
  if (filings.length === 0) return <p className="hint">No filings match.</p>
  return (
    <div className="table-scroll">
      <table className="data">
        <thead>
          <tr>
            <th className="left">Filed</th>
            <th className="left">Form</th>
            <th className="left">Period</th>
            <th className="left">Details</th>
            <th className="left">Open</th>
          </tr>
        </thead>
        <tbody>
          {filings.map((f) => {
            const items = describe8kItems(f.items)
            return (
              <tr key={f.accn}>
                <td className="left" style={{ whiteSpace: 'nowrap' }}>
                  {formatDate(f.filingDate)}
                </td>
                <td className="left">
                  <span className="form-code">{f.form}</span>
                  <span className="caption">{formTypeName(f.form)}</span>
                </td>
                <td className="left" style={{ whiteSpace: 'nowrap' }}>
                  {f.reportDate ? formatDate(f.reportDate) : '—'}
                </td>
                <td className="left">
                  {f.description && <div>{f.description}</div>}
                  {items.length > 0 && (
                    <ul style={{ margin: '0.2rem 0 0', paddingLeft: '1.1rem' }} className="hint">
                      {items.map((it) => (
                        <li key={it}>{it}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="left">
                  <Paperclip
                    url={f.url}
                    note={`Opening the ${f.form} filed ${formatDate(f.filingDate)} on sec.gov.`}
                    label={`Open this ${f.form} on sec.gov`}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
