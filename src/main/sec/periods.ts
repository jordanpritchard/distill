// Which reporting period does each value belong to?
//
// SEC's `fy`/`fp` describe the FILING, not the value: a 10-K repeats prior years as
// comparatives. So Distill identifies periods only from each value's own start/end dates.
// Date arithmetic here only CLASSIFIES periods (about 3 months? about a year?); it never
// touches a reported value.

import { expandExponent } from '../../shared/format'
import type { Fact } from '../../shared/types'

export const ANNUAL_FORMS = new Set(['10-K', '10-K/A', '10-KT', '10-KT/A'])
export const QUARTER_FORMS = new Set(['10-Q', '10-Q/A', '10-QT', '10-QT/A'])

/** Q ≈ 3 months · H ≈ 6 months · N ≈ 9 months · Y ≈ 1 year (52/53 weeks) · I = point in time · odd */
export type DurationClass = 'Q' | 'H' | 'N' | 'Y' | 'I' | 'odd'

export function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map((p) => parseInt(p, 10))
  return Date.UTC(y, m - 1, d) / 86_400_000
}

export function durationClass(f: Pick<Fact, 'start' | 'end'>): DurationClass {
  if (!f.start) return 'I'
  const days = dayNumber(f.end) - dayNumber(f.start)
  if (days >= 84 && days <= 98) return 'Q'
  if (days >= 175 && days <= 190) return 'H'
  if (days >= 266 && days <= 280) return 'N'
  if (days >= 350 && days <= 380) return 'Y'
  return 'odd'
}

export interface FilingPeriod {
  accn: string
  form: string
  filed: string
  end: string // the filing's own period end ("anchor date")
  fy: number | null
  fp: string | null
  kind: 'annual' | 'quarter'
  amended: boolean
  transition: boolean
  anchorSource: 'reportDate' | 'facts'
  /**
   * Start date of this filing's own quarter, read from the filing itself: the most common start
   * among its values of 11–18 weeks that end on the period end. Covers 13-week quarters as well as
   * the 12- and 16-week quarters some retailers use. Null when the filing has none.
   */
  quarterStart: string | null
}

/** The filing's own quarter start (see FilingPeriod.quarterStart). */
function findQuarterStart(financial: Fact[], end: string): string | null {
  const counts = new Map<string, number>()
  for (const f of financial) {
    if (!f.start || f.end !== end) continue
    const days = dayNumber(f.end) - dayNumber(f.start)
    if (days < 77 || days > 125) continue
    counts.set(f.start, (counts.get(f.start) ?? 0) + 1)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [start, n] of counts) {
    if (n > bestCount || (n === bestCount && best !== null && start > best)) {
      best = start
      bestCount = n
    }
  }
  return best
}

/**
 * One entry per 10-K / 10-Q (incl. amendments and transition reports).
 * The anchor is SEC's reportDate when we know it and the filing has values ending that day;
 * otherwise the latest end date among the filing's own ~3-month / ~1-year values.
 */
export function findFilingPeriods(
  facts: Fact[],
  reportDates: Map<string, string>
): Map<string, FilingPeriod> {
  const byAccn = new Map<string, Fact[]>()
  for (const f of facts) {
    if (!ANNUAL_FORMS.has(f.form) && !QUARTER_FORMS.has(f.form)) continue
    let list = byAccn.get(f.accn)
    if (!list) byAccn.set(f.accn, (list = []))
    list.push(f)
  }
  const out = new Map<string, FilingPeriod>()
  for (const [accn, list] of byAccn) {
    const financial = list.filter((f) => f.taxonomy !== 'dei')
    if (financial.length === 0) continue
    let end: string | null = null
    let anchorSource: FilingPeriod['anchorSource'] = 'facts'
    const rd = reportDates.get(accn)
    if (rd && financial.some((f) => f.end === rd)) {
      end = rd
      anchorSource = 'reportDate'
    } else {
      for (const f of financial) {
        const c = durationClass(f)
        if ((c === 'Q' || c === 'Y' || c === 'H' || c === 'N') && (end === null || f.end > end))
          end = f.end
      }
      if (end === null) {
        for (const f of financial) if (!f.start && (end === null || f.end > end)) end = f.end
      }
    }
    if (end === null) continue
    const first = list[0]
    out.set(accn, {
      accn,
      form: first.form,
      filed: first.filed,
      end,
      fy: first.fy,
      fp: first.fp,
      kind: ANNUAL_FORMS.has(first.form) ? 'annual' : 'quarter',
      amended: first.form.endsWith('/A'),
      transition: first.form.includes('T'),
      anchorSource,
      quarterStart: findQuarterStart(financial, end)
    })
  }
  return out
}

/**
 * Picks one filing per period end: the original report (earliest filed, non-amended) when it
 * exists. Amendments that report different numbers are surfaced as "later filing" flags instead.
 */
export function primaryPeriods(
  periods: Iterable<FilingPeriod>,
  kind: 'annual' | 'quarter'
): FilingPeriod[] {
  const byEnd = new Map<string, FilingPeriod>()
  for (const p of periods) {
    if (p.kind !== kind) continue
    const cur = byEnd.get(p.end)
    if (!cur || rank(p) < rank(cur)) byEnd.set(p.end, p)
  }
  return [...byEnd.values()].sort((a, b) => (a.end < b.end ? -1 : a.end > b.end ? 1 : 0))
}

function rank(p: FilingPeriod): string {
  // originals before amendments, then earliest filed
  return `${p.amended ? 1 : 0}|${p.filed}|${p.accn}`
}

/** Two value texts denote the same number? (string normalisation only — no arithmetic) */
export function sameNumberText(a: string, b: string): boolean {
  return normalizeNumberText(a) === normalizeNumberText(b)
}

export function normalizeNumberText(s: string): string {
  // "1E+3" and "1000" are the same number: move the decimal point in the text first (no arithmetic).
  let t = expandExponent(s.trim())
  let sign = ''
  if (t.startsWith('-') || t.startsWith('+')) {
    sign = t[0] === '-' ? '-' : ''
    t = t.slice(1)
  }
  let [int, frac = ''] = t.split('.')
  int = int.replace(/^0+(?=\d)/, '')
  frac = frac.replace(/0+$/, '')
  const body = frac ? `${int}.${frac}` : int
  return body === '0' ? '0' : sign + body
}
