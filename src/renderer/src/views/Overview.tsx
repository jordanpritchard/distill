import { useState } from 'react'
import { formatDate } from '../../../shared/format'
import { factPeriod } from '../../../shared/labels'
import type { Cell, CompanyData, MetricCard } from '../../../shared/types'
import { DataTable } from '../components/DataTable'
import { FlagButton, ValueActions, ValueText } from '../components/Value'

function CardValue({
  cell,
  size,
  missing
}: {
  cell: Cell
  size: 'big' | 'medium'
  missing: string | null
}): React.JSX.Element | null {
  const f = cell.fact
  if (!f) {
    if (!missing) return null
    return (
      <div className="when">
        <span className="not-reported">{missing}</span>
        {cell.flags.length > 0 && <FlagButton flags={cell.flags} />}
      </div>
    )
  }
  return (
    <div className="card-value">
      <div className={size}>
        <ValueText fact={f} fit={size === 'big'} />
      </div>
      <div className="when">
        <span>
          {factPeriod(f)} · {f.form} filed {formatDate(f.filed)}
        </span>
        <ValueActions fact={f} flags={cell.flags} />
      </div>
    </div>
  )
}

function Card({ card }: { card: MetricCard }): React.JSX.Element {
  return (
    <div className="card" data-card={card.id}>
      <h3>{card.name}</h3>
      <CardValue
        cell={card.annual.cell}
        size="big"
        missing="Not reported in the latest annual report"
      />
      <CardValue
        cell={card.quarter.cell}
        size="medium"
        missing={card.quarter.column ? 'Not reported in the latest quarterly report' : null}
      />
    </div>
  )
}

export function Overview({ data }: { data: CompanyData }): React.JSX.Element {
  const [period, setPeriod] = useState<'annual' | 'quarterly'>('annual')
  const hasNumbers = data.annual.columns.length > 0 || data.quarterly.columns.length > 0

  if (!data.info.filesTenK) {
    return (
      <div className="banner info">
        <h3>The dashboard covers companies that file 10-K and 10-Q reports</h3>
        <p style={{ margin: 0 }}>
          {data.info.name} doesn’t file 10-K or 10-Q reports (foreign companies file forms such as
          20-F or 40-F instead). You can still see every filing in the <strong>Filings</strong> tab
          {data.concepts.length > 0 && (
            <>
              {' '}
              and every number it reported in <strong>All reported data</strong>
            </>
          )}
          .
        </p>
      </div>
    )
  }
  if (!hasNumbers) {
    return (
      <div className="banner info">
        <h3>No financial statement data</h3>
        <p style={{ margin: 0 }}>
          The SEC has no structured (XBRL) financial data from this company’s 10-K or 10-Q reports.
          Its filings are listed in the <strong>Filings</strong> tab.
        </p>
      </div>
    )
  }

  const table = period === 'annual' ? data.annual : data.quarterly
  return (
    <div>
      <p className="hint">
        Each number is exactly as the company filed it. Click 📎 to open the filing it came from. ⚑
        marks anything that needs a note.
      </p>
      <div className="cards">
        {data.cards.map((c) => (
          <Card key={c.id} card={c} />
        ))}
      </div>
      <div className="chips no-print" role="group" aria-label="Choose years or quarters">
        <button
          className="chip"
          aria-pressed={period === 'annual'}
          onClick={() => setPeriod('annual')}
        >
          Last 5 years
        </button>
        <button
          className="chip"
          aria-pressed={period === 'quarterly'}
          onClick={() => setPeriod('quarterly')}
        >
          Last 8 quarters
        </button>
      </div>
      <DataTable table={table} cik={data.info.cik} companyName={data.info.name} />
    </div>
  )
}
