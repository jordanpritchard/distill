import { describe, expect, it } from 'vitest'
import { parseJsonLossless } from '../src/main/sec/facts'
import { KEY_METRICS } from '../src/main/sec/metrics'
import { durationClass, findFilingPeriods, normalizeNumberText } from '../src/main/sec/periods'
import { parseTickers, searchCompanies } from '../src/main/sec/tickers'
import { FIXTURES, appearsVerbatim, loadCompany } from './helpers'

describe('lossless JSON parse', () => {
  it('keeps value text exactly', () => {
    const d = parseJsonLossless('{"val":0.10,"other":1.50,"big":{"val":9007199254740993}}') as {
      val: string
      other: number
      big: { val: string }
    }
    expect(d.val).toBe('0.10')
    expect(d.big.val).toBe('9007199254740993')
    expect(d.other).toBe(1.5) // only "val" fields are reported values
  })
})

describe('period classification', () => {
  const f = (start: string, end: string) => ({ start, end })
  it('classifies by length (incl. 53-week years)', () => {
    expect(durationClass(f('2024-09-29', '2025-09-27'))).toBe('Y') // 363 days
    expect(durationClass(f('2022-09-25', '2023-09-30'))).toBe('Y') // 370 days
    expect(durationClass(f('2025-09-28', '2025-12-27'))).toBe('Q')
    expect(durationClass(f('2025-09-28', '2026-03-28'))).toBe('H')
    expect(durationClass(f('2025-09-28', '2026-06-27'))).toBe('N')
    expect(durationClass({ start: null, end: '2025-09-27' })).toBe('I')
  })
  it('compares number text without arithmetic', () => {
    expect(normalizeNumberText('6.10')).toBe(normalizeNumberText('6.1'))
    expect(normalizeNumberText('-0')).toBe('0')
    expect(normalizeNumberText('007')).toBe('7')
    expect(normalizeNumberText('100')).not.toBe(normalizeNumberText('10'))
  })
})

describe.each(FIXTURES)('%s fixture', (name) => {
  const { facts, model, reportDates, factsText } = loadCompany(name)

  it('derives every filing period end from the data alone, matching SEC reportDate', () => {
    const derived = findFilingPeriods(facts, new Map())
    let compared = 0
    for (const [accn, p] of derived) {
      const rd = reportDates.get(accn)
      if (!rd) continue
      compared++
      expect({ accn, end: p.end }).toEqual({ accn, end: rd })
    }
    // JPM's recent-filings list only reaches back about a year
    expect(compared).toBeGreaterThan(name === 'jpm' ? 2 : 10)
  })

  it('every value in every table and card appears verbatim in SEC data, with its filing link', () => {
    const tables = [
      model.table('a', KEY_METRICS, model.annualColumns()),
      model.table('q', KEY_METRICS, model.quarterColumns())
    ]
    let checked = 0
    for (const t of tables) {
      for (const row of t.rows) {
        for (const cell of row.cells) {
          for (const f of [cell.fact, ...cell.flags.flatMap((fl) => fl.related ?? [])]) {
            if (!f) continue
            checked++
            expect(appearsVerbatim(factsText, f)).toBe(true)
            expect(f.url).toMatch(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\//)
          }
        }
      }
    }
    for (const c of model.cards()) {
      for (const f of [c.annual.cell.fact, c.quarter.cell.fact])
        if (f) expect(appearsVerbatim(factsText, f)).toBe(true)
    }
    expect(checked).toBeGreaterThan(100)
  })

  it('annual cells only use values from that period’s own 10-K', () => {
    const cols = model.annualColumns()
    const t = model.table('a', KEY_METRICS, cols)
    t.rows.forEach((row) =>
      row.cells.forEach((cell, i) => {
        if (!cell.fact || row.id === 'sharesOutstanding') return
        expect(cell.fact.accn).toBe(cols[i].accn)
        expect(cell.fact.end).toBe(cols[i].end)
      })
    )
  })
})

describe('Apple specifics', () => {
  const { model } = loadCompany('aapl')
  const revenue = KEY_METRICS.find((m) => m.id === 'revenue')!

  it('FY2025 revenue comes from the FY2025 10-K, not the FY2026 comparative', () => {
    const col = model.annualColumns().find((c) => c.end === '2025-09-27')!
    const { cell } = model.cell(revenue, col)
    expect(cell.fact?.val).toBe('416161000000')
    expect(cell.fact?.accn).toBe('0000320193-25-000079')
    expect(cell.fact?.form).toBe('10-K')
  })

  it('flags that the revenue tag changed over the years', () => {
    const row = model.row(revenue, model.annualColumns(), true)
    expect(row.tagsUsed.length).toBeGreaterThan(1)
    expect(row.flags.map((f) => f.kind)).toContain('tag-changed')
  })

  it('quarterly cash flow from a 10-Q is year-to-date and flagged', () => {
    const ocf = KEY_METRICS.find((m) => m.id === 'operatingCashFlow')!
    const q2 = model.quarterColumns().find((c) => c.fp === 'Q2' && c.form === '10-Q')!
    const { cell } = model.cell(ocf, q2)
    expect(cell.fact).not.toBeNull()
    expect(cell.flags.map((f) => f.kind)).toContain('year-to-date')
  })

  it('a 10-K used as the fourth quarter is flagged when it only has the full-year number', () => {
    const cols = model.quarterColumns().filter((c) => c.form === '10-K')
    const flagged = cols.some((c) =>
      model.cell(revenue, c).cell.flags.some((f) => f.kind === 'q4-full-year')
    )
    expect(flagged).toBe(true)
  })

  it('shares outstanding is labelled with its cover-page date', () => {
    const card = model.cards().find((c) => c.id === 'sharesOutstanding')!
    expect(card.annual.cell.fact?.taxonomy).toBe('dei')
    expect(card.annual.cell.flags.map((f) => f.kind)).toContain('as-of-date')
  })
})

describe('JPMorgan specifics', () => {
  const { model } = loadCompany('jpm')
  it('FY2025 revenue is shown verbatim; equal values under two tags are not flagged', () => {
    const revenue = KEY_METRICS.find((m) => m.id === 'revenue')!
    const col = model.annualColumns().find((c) => c.end === '2025-12-31')!
    const { cell } = model.cell(revenue, col)
    expect(cell.fact?.val).toBe('182447000000')
    expect(cell.flags.map((f) => f.kind)).not.toContain('also-reported')
  })
  it('older filings link to the filing index page when the document name is unknown', () => {
    const cols = model.annualColumns()
    const old = model.cell(KEY_METRICS[0], cols[0]).cell.fact!
    expect(old.urlIsIndex).toBe(true)
    expect(old.url).toMatch(/-index\.htm$/)
  })
})

describe('company search', () => {
  const list = parseTickers(
    JSON.stringify({
      fields: ['cik', 'name', 'ticker', 'exchange'],
      data: [
        [320193, 'Apple Inc.', 'AAPL', 'Nasdaq'],
        [1652044, 'Alphabet Inc.', 'GOOGL', 'Nasdaq'],
        [1652044, 'Alphabet Inc.', 'GOOG', 'Nasdaq'],
        [1418091, 'Applied Digital Corp.', 'APLD', 'Nasdaq']
      ]
    })
  )
  it('merges tickers per company', () => {
    expect(list.find((c) => c.cik === '0001652044')?.tickers).toEqual(['GOOGL', 'GOOG'])
  })
  it('exact ticker first, then names', () => {
    expect(searchCompanies(list, 'aapl')[0].name).toBe('Apple Inc.')
    expect(searchCompanies(list, 'appl').map((c) => c.name)).toEqual([
      'Apple Inc.',
      'Applied Digital Corp.'
    ])
    expect(searchCompanies(list, 'goog')[0].cik).toBe('0001652044')
  })
  it('finds by CIK, even one not in the list', () => {
    expect(searchCompanies(list, '320193')[0].name).toBe('Apple Inc.')
    expect(searchCompanies(list, '1234')[0].cik).toBe('0000001234')
  })
})
