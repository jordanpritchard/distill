import { useLayoutEffect, useRef } from 'react'
import { columnSubtitle, columnTitle, factPeriod, periodDiffers } from '../../../shared/labels'
import type { Table } from '../../../shared/types'
import { FactValue, FlagButton, TagName } from './Value'
import { TableActions } from './TableActions'
import { api } from '../lib/api'

/** A table of reported values: one row per item, one column per period. Every number has its 📎. */
export function DataTable({
  table,
  cik,
  companyName,
  heading = true
}: {
  table: Table
  cik: string
  companyName: string
  heading?: boolean
}): React.JSX.Element {
  const scroller = useRef<HTMLDivElement>(null)
  // Periods run oldest to newest, left to right: start scrolled to the newest.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [table])
  if (table.columns.length === 0) {
    return <p className="hint">No periods found for this table.</p>
  }
  return (
    <div>
      <div className="table-tools">
        {heading && <h2 style={{ margin: 0 }}>{table.title}</h2>}
        <span className="spacer" />
        <TableActions
          exportCsv={() => api.exportTable(cik, table, `${companyName} - ${table.title}`)}
          pdfName={`${companyName} - ${table.title}`}
        />
      </div>
      <div className="table-scroll" ref={scroller}>
        <table className="data">
          <thead>
            <tr>
              <th className="rowname">Item</th>
              {table.columns.map((c) => {
                const [a, b] = columnTitle(c)
                return (
                  <th key={c.key} scope="col">
                    {a}
                    <br />
                    {b}
                    <span className="sub">{columnSubtitle(c)}</span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className="rowname">
                  <span className="row" style={{ gap: '0.2rem', flexWrap: 'nowrap' }}>
                    <span>{row.name}</span>
                    {row.flags.length > 0 && <FlagButton flags={row.flags} />}
                  </span>
                  {row.tagsUsed.length > 0 && (
                    <span className="tag">
                      {row.tagsUsed.map((t, i) => (
                        <span key={t}>
                          {i > 0 && ', '}
                          <TagName name={t} />
                        </span>
                      ))}
                    </span>
                  )}
                </th>
                {row.cells.map((cell, i) => {
                  const col = table.columns[i]
                  return (
                    <td key={col.key}>
                      {cell.fact ? (
                        <FactValue
                          fact={cell.fact}
                          flags={cell.flags}
                          caption={
                            periodDiffers(cell.fact, col) ? factPeriod(cell.fact) : undefined
                          }
                          copy={false}
                        />
                      ) : (
                        <span className="value">
                          <span className="not-reported">Not reported</span>
                          {cell.flags.length > 0 && <FlagButton flags={cell.flags} />}
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
