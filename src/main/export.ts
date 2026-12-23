// CSV export. One line per value with its source, so it stays traceable in Excel.
// Values are written with thousands separators only (exact digits, ASCII minus);
// text cells that could be read as a spreadsheet formula are neutralised.

import type { CompanyInfo, Fact, Filing, Table } from '../shared/types'
import { formatNumberText } from '../shared/format'
import { formTypeName, describe8kItems } from '../shared/forms'

const NUMERIC = /^-?[0-9][0-9,]*(\.[0-9]+)?$/

function textCell(v: string): string {
  let s = v ?? ''
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}` // formula-injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function valueCell(val: string): string {
  const s = formatNumberText(val).replace(/−/g, '-')
  if (!NUMERIC.test(s)) return textCell(s)
  return `"${s}"`
}

const line = (cells: string[]): string => cells.join(',')

export function tableToCsv(table: Table, info: CompanyInfo): string {
  const out: string[] = [
    line(
      [
        'Company',
        'CIK',
        'Item',
        'XBRL item',
        'Period start',
        'Period end',
        'Value (as filed)',
        'Unit',
        'Form',
        'Filed',
        'Accession number',
        'Source link',
        'Flags'
      ].map(textCell)
    )
  ]
  for (const row of table.rows) {
    row.cells.forEach((cell, i) => {
      const col = table.columns[i]
      const f = cell.fact
      const flags = [...row.flags.filter((fl) => fl.kind === 'tag-changed'), ...cell.flags]
        .map((fl) => fl.message)
        .join(' | ')
      out.push(
        line([
          textCell(info.name),
          textCell(info.cik),
          textCell(row.name),
          textCell(f ? `${f.taxonomy}:${f.tag}` : ''),
          textCell(f?.start ?? ''),
          textCell(f ? f.end : col.end),
          f ? valueCell(f.val) : textCell('Not reported'),
          textCell(f?.unit ?? ''),
          textCell(f?.form ?? col.form),
          textCell(f?.filed ?? ''),
          textCell(f?.accn ?? col.accn),
          textCell(f?.url ?? ''),
          textCell(flags)
        ])
      )
    })
  }
  return '﻿' + out.join('\r\n') + '\r\n'
}

export function factsToCsv(facts: Fact[], info: CompanyInfo): string {
  const out = [
    line(
      [
        'Company',
        'CIK',
        'XBRL item',
        'Label',
        'Period start',
        'Period end',
        'Value (as filed)',
        'Unit',
        'Form',
        'Filed',
        'Accession number',
        'Source link'
      ].map(textCell)
    )
  ]
  for (const f of facts) {
    out.push(
      line([
        textCell(info.name),
        textCell(info.cik),
        textCell(`${f.taxonomy}:${f.tag}`),
        textCell(f.label),
        textCell(f.start ?? ''),
        textCell(f.end),
        valueCell(f.val),
        textCell(f.unit),
        textCell(f.form),
        textCell(f.filed),
        textCell(f.accn),
        textCell(f.url)
      ])
    )
  }
  return '﻿' + out.join('\r\n') + '\r\n'
}

export function filingsToCsv(filings: Filing[], info: CompanyInfo): string {
  const out = [
    line(
      [
        'Company',
        'CIK',
        'Form',
        'What it is',
        'Filed',
        'Period of report',
        '8-K items',
        'Description',
        'Accession number',
        'Link'
      ].map(textCell)
    )
  ]
  for (const f of filings) {
    out.push(
      line(
        [
          info.name,
          info.cik,
          f.form,
          formTypeName(f.form),
          f.filingDate,
          f.reportDate,
          describe8kItems(f.items).join('; '),
          f.description,
          f.accn,
          f.url
        ].map(textCell)
      )
    )
  }
  return '﻿' + out.join('\r\n') + '\r\n'
}
