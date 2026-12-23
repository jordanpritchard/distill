// Plain-English period labels. Dates are read from their YYYY-MM-DD text; day counts are used only
// to name the length of a period ("3 months", "year") and never touch a reported value.
import { formatDate } from './format'
import type { Fact, PeriodColumn } from './types'

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map((x) => parseInt(x, 10))
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/** "3 months", "6 months", "9 months", "year" or null for any other length. */
export function durationName(start: string, end: string): string | null {
  const days = dayNumber(end) - dayNumber(start)
  if (days >= 84 && days <= 98) return '3 months'
  if (days >= 175 && days <= 190) return '6 months'
  if (days >= 266 && days <= 280) return '9 months'
  if (days >= 350 && days <= 380) return 'year'
  return null
}

/** "Year ended Sep 27, 2025", "3 months ended Dec 27, 2025", "As of Sep 27, 2025", … */
export function factPeriod(f: Pick<Fact, 'start' | 'end'>): string {
  if (!f.start) return `As of ${formatDate(f.end)}`
  const name = durationName(f.start, f.end)
  if (name === 'year') return `Year ended ${formatDate(f.end)}`
  if (name) return `${name.charAt(0).toUpperCase()}${name.slice(1)} ended ${formatDate(f.end)}`
  return `${formatDate(f.start)} to ${formatDate(f.end)}`
}

/** factPeriod for use mid-sentence: "year ended Sep 27, 2025" (month names keep their capital). */
export function factPeriodInSentence(f: Pick<Fact, 'start' | 'end'>): string {
  const s = factPeriod(f)
  return s.charAt(0).toLowerCase() + s.slice(1)
}

/** Column heading, e.g. ["Year ended", "Sep 27, 2025"]. */
export function columnTitle(c: PeriodColumn): [string, string] {
  return [c.kind === 'annual' ? 'Year ended' : 'Quarter ended', formatDate(c.end)]
}

/** The company's own fiscal label and the source form, e.g. "FY2025 · 10-K". */
export function columnSubtitle(c: PeriodColumn): string {
  const parts: string[] = []
  if (c.fy !== null) {
    if (c.kind === 'annual') parts.push(`FY${c.fy}`)
    else parts.push(`FY${c.fy} ${c.fp && c.fp !== 'FY' ? c.fp : 'Q4'}`)
  }
  parts.push(c.form)
  return parts.join(' · ')
}

/** True when a value's own period differs from its column's, so the cell must say which period. */
export function periodDiffers(f: Fact, c: PeriodColumn): boolean {
  if (f.end !== c.end) return true
  if (!f.start) return false
  const name = durationName(f.start, f.end)
  return c.kind === 'annual' ? name !== 'year' : name !== '3 months'
}
