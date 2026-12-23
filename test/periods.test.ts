// Period rules for companies whose quarters aren't 3 calendar months (retailers' 12-/16-week
// quarters), and filings that give several numbers for one item and period.
import { describe, expect, it } from 'vitest'
import { KEY_METRICS } from '../src/main/sec/metrics'
import { normalizeNumberText } from '../src/main/sec/periods'
import { CompanyModel } from '../src/main/sec/table'
import type { Fact } from '../src/shared/types'

let n = 0
function fact(p: Partial<Fact> & Pick<Fact, 'tag' | 'end' | 'val' | 'accn' | 'form'>): Fact {
  return {
    taxonomy: 'us-gaap',
    label: p.tag,
    unit: 'USD',
    start: null,
    fy: 2025,
    fp: 'Q2',
    filed: '2025-03-10',
    frame: null,
    url: `https://www.sec.gov/Archives/edgar/data/1/${p.accn.replace(/-/g, '')}/doc${n++}.htm`,
    urlIsIndex: false,
    ...p
  }
}

const row = (model: CompanyModel, id: string) => {
  const t = model.table(
    'q',
    KEY_METRICS.filter((m) => m.id === id),
    model.quarterColumns()
  )
  return t.rows[0].cells
}

describe('12-week quarters (Costco-style)', () => {
  const A = '0000000001-25-000002' // Q2 10-Q: 12-week quarter + 24-week year-to-date
  const facts: Fact[] = [
    fact({
      tag: 'Revenues',
      start: '2024-11-25',
      end: '2025-02-16',
      val: '63723000000',
      accn: A,
      form: '10-Q'
    }),
    fact({
      tag: 'Revenues',
      start: '2024-09-02',
      end: '2025-02-16',
      val: '125874000000',
      accn: A,
      form: '10-Q'
    }),
    fact({
      tag: 'Revenues',
      start: '2023-11-27',
      end: '2024-02-18',
      val: '58442000000',
      accn: A,
      form: '10-Q'
    }),
    fact({
      tag: 'NetCashProvidedByUsedInOperatingActivities',
      start: '2024-09-02',
      end: '2025-02-16',
      val: '7061000000',
      accn: A,
      form: '10-Q'
    }),
    fact({ tag: 'Assets', end: '2025-02-16', val: '70000000000', accn: A, form: '10-Q' })
  ]
  const model = new CompanyModel(facts, new Map([[A, '2025-02-16']]))

  it('finds the 12-week quarter (83 days) instead of saying "Not reported"', () => {
    const [cell] = row(model, 'revenue')
    expect(cell.fact?.val).toBe('63723000000')
    expect(cell.fact?.start).toBe('2024-11-25')
    expect(cell.flags.map((f) => f.kind)).toContain('unusual-period')
  })

  it('shows the 24-week year-to-date figure, flagged, when there is no quarter figure', () => {
    const [cell] = row(model, 'operatingCashFlow')
    expect(cell.fact?.val).toBe('7061000000')
    expect(cell.flags.map((f) => f.kind)).toContain('year-to-date')
  })

  it('records the quarter start read from the filing', () => {
    expect(model.periods.get(A)?.quarterStart).toBe('2024-11-25')
  })
})

describe('16-week quarters (Kroger-style)', () => {
  const B = '0000000002-25-000001'
  const facts: Fact[] = [
    fact({
      tag: 'Revenues',
      start: '2025-02-02',
      end: '2025-05-24',
      val: '45118000000',
      accn: B,
      form: '10-Q',
      fp: 'Q1'
    }),
    fact({
      tag: 'NetIncomeLoss',
      start: '2025-02-02',
      end: '2025-05-24',
      val: '866000000',
      accn: B,
      form: '10-Q',
      fp: 'Q1'
    }),
    fact({ tag: 'Assets', end: '2025-05-24', val: '52000000000', accn: B, form: '10-Q', fp: 'Q1' })
  ]
  const model = new CompanyModel(facts, new Map())

  it('finds the 16-week quarter (111 days) and flags its length', () => {
    const [rev] = row(model, 'revenue')
    const [ni] = row(model, 'netIncome')
    expect(rev.fact?.val).toBe('45118000000')
    expect(ni.fact?.val).toBe('866000000')
    expect(rev.flags.map((f) => f.kind)).toContain('unusual-period')
    expect(rev.flags.map((f) => f.kind)).not.toContain('not-reported')
  })
})

describe('several numbers for one item in one filing', () => {
  const C = '0000000003-25-000001'
  const facts: Fact[] = [
    fact({ tag: 'Assets', end: '2025-03-31', val: '1000', accn: C, form: '10-Q' }),
    fact({
      taxonomy: 'dei',
      tag: 'EntityCommonStockSharesOutstanding',
      unit: 'shares',
      end: '2025-04-20',
      val: '5800000000',
      accn: C,
      form: '10-Q'
    }),
    fact({
      taxonomy: 'dei',
      tag: 'EntityCommonStockSharesOutstanding',
      unit: 'shares',
      end: '2025-04-20',
      val: '860000000',
      accn: C,
      form: '10-Q'
    })
  ]
  const model = new CompanyModel(facts, new Map([[C, '2025-03-31']]))

  it('shows the first and lists the others, exactly as filed, without adding them up', () => {
    const [cell] = row(model, 'sharesOutstanding')
    const flag = cell.flags.find((f) => f.kind === 'multiple-values')
    expect(flag).toBeTruthy()
    const shown = [cell.fact!.val, ...flag!.related!.map((f) => f.val)].sort()
    expect(shown).toEqual(['5800000000', '860000000'])
  })
})

describe('number text comparison', () => {
  it('treats exponent and plain forms of the same number as the same', () => {
    expect(normalizeNumberText('1E+3')).toBe(normalizeNumberText('1000'))
    expect(normalizeNumberText('2.50')).toBe(normalizeNumberText('2.5'))
    expect(normalizeNumberText('-0.10')).toBe('-0.1')
    expect(normalizeNumberText('1000')).not.toBe(normalizeNumberText('1001'))
  })
})
