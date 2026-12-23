// Builds the tables and cards from one company's facts. Every Cell holds an untouched Fact;
// every Flag message is written here by Distill (never by an AI).

import type {
  Cell,
  ConceptSummary,
  Fact,
  Flag,
  MetricCard,
  PeriodColumn,
  Row,
  Table
} from '../../shared/types'
import { formatDate } from '../../shared/format'
import { KEY_METRICS, METRIC_BY_ID, type MetricSpec } from './metrics'
import {
  ANNUAL_FORMS,
  QUARTER_FORMS,
  dayNumber,
  durationClass,
  findFilingPeriods,
  normalizeNumberText,
  primaryPeriods,
  type DurationClass,
  type FilingPeriod
} from './periods'

const conceptKey = (f: Pick<Fact, 'taxonomy' | 'tag'>): string => `${f.taxonomy}:${f.tag}`
const periodKey = (f: Fact): string => `${conceptKey(f)}|${f.unit}|${f.start ?? ''}|${f.end}`

function toColumn(p: FilingPeriod, kind: 'annual' | 'quarter'): PeriodColumn {
  return {
    key: `${kind}:${p.end}`,
    kind,
    end: p.end,
    accn: p.accn,
    form: p.form,
    filed: p.filed,
    fy: p.fy,
    fp: p.fp
  }
}

export class CompanyModel {
  readonly facts: Fact[]
  readonly periods: Map<string, FilingPeriod>
  /** accn -> concept -> facts that are that filing's OWN values (end = the filing's period end). */
  private readonly own = new Map<string, Map<string, Fact[]>>()
  /** concept|unit|start|end -> every fact for exactly that period (across all filings). */
  private readonly samePeriod = new Map<string, Fact[]>()
  private readonly byConcept = new Map<string, Fact[]>()

  constructor(facts: Fact[], reportDates: Map<string, string>) {
    this.facts = facts
    this.periods = findFilingPeriods(facts, reportDates)
    for (const f of facts) {
      const ck = conceptKey(f)
      push(this.byConcept, ck, f)
      push(this.samePeriod, periodKey(f), f)
      const p = this.periods.get(f.accn)
      if (!p) continue
      const isOwn = f.taxonomy === 'dei' ? true : f.end === p.end
      if (!isOwn) continue
      let m = this.own.get(f.accn)
      if (!m) this.own.set(f.accn, (m = new Map()))
      push(m, ck, f)
    }
  }

  annualColumns(): PeriodColumn[] {
    return primaryPeriods(this.periods.values(), 'annual').map((p) => toColumn(p, 'annual'))
  }

  /** 10-Q periods plus each 10-K period as the fourth quarter. */
  quarterColumns(): PeriodColumn[] {
    const byEnd = new Map<string, PeriodColumn>()
    for (const p of primaryPeriods(this.periods.values(), 'annual'))
      byEnd.set(p.end, toColumn(p, 'quarter'))
    for (const p of primaryPeriods(this.periods.values(), 'quarter'))
      byEnd.set(p.end, toColumn(p, 'quarter'))
    return [...byEnd.values()].sort((a, b) => (a.end < b.end ? -1 : a.end > b.end ? 1 : 0))
  }

  /** Picks the fact for one tag in one column, following the period rules. */
  private pick(
    tagKey: string,
    spec: MetricSpec,
    col: PeriodColumn
  ): { fact: Fact; flags: Flag[] } | null {
    const cands = this.own.get(col.accn)?.get(tagKey)
    if (!cands || cands.length === 0) return null
    const unitRank = (u: string): number => {
      const i = spec.units.indexOf(u)
      return i === -1 ? 99 : i
    }
    const sorted = [...cands].sort((a, b) => unitRank(a.unit) - unitRank(b.unit))
    const flags: Flag[] = []
    const firstOf = (classes: DurationClass[]): Fact | undefined => {
      for (const c of classes) {
        const hit = sorted.find((f) => durationClass(f) === c)
        if (hit) return hit
      }
      return undefined
    }
    const quarterStart = this.periods.get(col.accn)?.quarterStart ?? null
    /** The filing's own durations ending on the period end, shortest first. */
    const durations = (): Fact[] =>
      sorted
        .filter((f) => f.start && f.end === col.end)
        .sort(
          (a, b) =>
            unitRank(a.unit) - unitRank(b.unit) || ((a.start ?? '') > (b.start ?? '') ? -1 : 1)
        )
    const oddLength = (f: Fact, what: 'quarter' | 'year'): Flag => ({
      kind: 'unusual-period',
      message: `This ${what} runs from ${formatDate(f.start ?? '')} to ${formatDate(f.end)}, which is not ${what === 'quarter' ? '3 calendar months' : 'a full year'} long. The number is exactly as reported for that period.`
    })
    /** The filing's own quarter value: same start as the filing's quarter (12-, 13- or 16-week). */
    const quarterFact = (): Fact | undefined => {
      const f =
        (quarterStart
          ? sorted.find((x) => x.start === quarterStart && x.end === col.end)
          : undefined) ?? firstOf(['Q'])
      if (f && durationClass(f) !== 'Q') flags.push(oddLength(f, 'quarter'))
      return f
    }
    let fact: Fact | undefined
    if (spec.type === 'cover') {
      fact = [...sorted].sort(
        (a, b) => unitRank(a.unit) - unitRank(b.unit) || (a.end < b.end ? 1 : -1)
      )[0]
      if (fact && fact.end !== col.end) {
        flags.push({
          kind: 'as-of-date',
          message: `From the cover page of this filing: the count as of ${formatDate(fact.end)}, not as of the period end (${formatDate(col.end)}).`
        })
      }
    } else if (spec.type === 'instant') {
      fact = firstOf(['I'])
    } else if (col.form.includes('T')) {
      fact = firstOf(['Y', 'Q', 'H', 'N', 'odd'])
    } else if (col.kind === 'annual') {
      fact = firstOf(['Y'])
      if (!fact) {
        // e.g. an annual report covering less than a year: show the longest period it reports,
        // but never a quarter-length figure in a yearly column
        const d = durations()
        const best = d.filter(
          (f) => unitRank(f.unit) === unitRank(d[0]?.unit ?? '') && durationClass(f) !== 'Q'
        )
        const longest = best.at(-1)
        if (longest && dayNumber(longest.end) - dayNumber(longest.start ?? longest.end) > 125) {
          fact = longest
          flags.push(oddLength(fact, 'year'))
        }
      }
    } else if (QUARTER_FORMS.has(col.form)) {
      fact = quarterFact()
      if (!fact) {
        // no separate quarter figure: the shortest longer period, i.e. year-to-date
        fact = durations().find((f) => !quarterStart || (f.start ?? '') < quarterStart)
        if (fact) {
          flags.push({
            kind: 'year-to-date',
            message: `This report gives no separate figure for the quarter, so Distill shows the year-to-date figure as reported: ${formatDate(fact.start ?? '')} to ${formatDate(fact.end)}.`
          })
        }
      }
    } else if (ANNUAL_FORMS.has(col.form)) {
      fact = quarterFact()
      if (!fact) {
        fact = firstOf(['Y'])
        if (fact) {
          flags.push({
            kind: 'q4-full-year',
            message: `Companies don't file a separate fourth-quarter report. This is the full-year figure from the annual report (${formatDate(fact.start ?? '')} to ${formatDate(fact.end)}). Distill does not calculate a Q4 number.`
          })
        }
      }
    }
    if (!fact) return null
    // The same filing can give more than one number for the same item and period (for example,
    // shares outstanding for each class of stock). Show the first and list the others.
    const chosen = fact
    const siblings = cands.filter(
      (f) =>
        f !== chosen &&
        f.unit === chosen.unit &&
        f.start === chosen.start &&
        f.end === chosen.end &&
        normalizeNumberText(f.val) !== normalizeNumberText(chosen.val)
    )
    if (siblings.length) {
      flags.push({
        kind: 'multiple-values',
        message:
          'This filing reported more than one number for this item and period (for example, one for each class of stock). Distill shows the first one; the others are below, exactly as filed. Distill does not add them up.',
        related: siblings
      })
    }
    if (col.form.includes('T') && fact.start) {
      flags.push({
        kind: 'unusual-period',
        message: `From a transition report (the company changed its fiscal year). Period covered: ${formatDate(fact.start)} to ${formatDate(fact.end)}.`
      })
    }
    return { fact, flags }
  }

  private laterDifferent(f: Fact): Fact[] {
    const seen = new Set<string>([normalizeNumberText(f.val)])
    const out: Fact[] = []
    const all = [...(this.samePeriod.get(periodKey(f)) ?? [])].sort((a, b) =>
      a.filed < b.filed ? -1 : a.filed > b.filed ? 1 : 0
    )
    for (const g of all) {
      if (g.accn === f.accn || g.filed < f.filed) continue
      const n = normalizeNumberText(g.val)
      if (seen.has(n)) continue
      seen.add(n)
      out.push(g)
    }
    return out
  }

  cell(spec: MetricSpec, col: PeriodColumn): { cell: Cell; tag: string | null } {
    for (const tagKey of spec.tags) {
      const got = this.pick(tagKey, spec, col)
      if (!got) continue
      const { fact } = got
      const flags = [...got.flags]
      const also: Fact[] = []
      for (const other of spec.tags) {
        if (other === tagKey) continue
        const alt = this.pick(other, spec, col)
        if (
          alt &&
          alt.fact.start === fact.start &&
          alt.fact.end === fact.end &&
          normalizeNumberText(alt.fact.val) !== normalizeNumberText(fact.val)
        ) {
          also.push(alt.fact)
        }
      }
      if (also.length) {
        flags.push({
          kind: 'also-reported',
          message:
            'The company also reported a different number for this same period under another XBRL item. Distill shows the first item in its list; the other number is below, exactly as filed.',
          related: also
        })
      }
      const later = this.laterDifferent(fact)
      if (later.length) {
        flags.push({
          kind: 'later-filing',
          message:
            "A later filing reported a different number for this same period. Distill shows the number from this period's own report; the later number is below, exactly as filed.",
          related: later
        })
      }
      return { cell: { fact, flags }, tag: tagKey }
    }
    return {
      cell: {
        fact: null,
        flags: [
          {
            kind: 'not-reported',
            message:
              'Not reported in this filing (or not tagged in its XBRL data). Distill never calculates a missing number from other numbers.'
          }
        ]
      },
      tag: null
    }
  }

  row(spec: MetricSpec, columns: PeriodColumn[], isKeyMetric: boolean): Row {
    const cells: Cell[] = []
    const tagsUsed: string[] = []
    for (const col of columns) {
      const { cell, tag } = this.cell(spec, col)
      cells.push(cell)
      if (tag && !tagsUsed.includes(tag)) tagsUsed.push(tag)
    }
    const flags: Flag[] = []
    if (isKeyMetric && tagsUsed.length) {
      flags.push({
        kind: 'mapping',
        message: `“${spec.name}” is Distill's plain-English name for the XBRL item${tagsUsed.length > 1 ? 's' : ''} ${tagsUsed.join(', ')}. The numbers are exactly as the company filed them.`
      })
    }
    if (tagsUsed.length > 1) {
      flags.push({
        kind: 'tag-changed',
        message: `The company used different XBRL items for this row in different periods (${tagsUsed.join(', ')}). Companies sometimes switch items when accounting rules change. Point at any number to see which item it is.`
      })
    }
    return { id: spec.id, name: spec.name, tagsUsed, flags, cells }
  }

  table(title: string, specs: MetricSpec[], columns: PeriodColumn[]): Table {
    return { title, columns, rows: specs.map((s) => this.row(s, columns, METRIC_BY_ID.has(s.id))) }
  }

  cards(): MetricCard[] {
    const annual = this.annualColumns().at(-1) ?? null
    const quarter =
      this.quarterColumns()
        .filter((c) => QUARTER_FORMS.has(c.form))
        .at(-1) ?? null
    const empty = (): Cell => ({ fact: null, flags: [] })
    return KEY_METRICS.filter((m) => m.card).map((m) => ({
      id: m.id,
      name: m.name,
      annual: { column: annual, cell: annual ? this.cell(m, annual).cell : empty() },
      quarter: { column: quarter, cell: quarter ? this.cell(m, quarter).cell : empty() }
    }))
  }

  /** Spec for any single XBRL item (used by "All reported data" and by Ask). */
  conceptSpec(key: string): MetricSpec | null {
    const facts = this.byConcept.get(key)
    if (!facts || facts.length === 0) return null
    const unitCounts = new Map<string, number>()
    for (const f of facts) unitCounts.set(f.unit, (unitCounts.get(f.unit) ?? 0) + 1)
    const units = [...unitCounts.entries()].sort((a, b) => b[1] - a[1]).map(([u]) => u)
    const type = key.startsWith('dei:')
      ? 'cover'
      : facts.some((f) => f.start)
        ? 'duration'
        : 'instant'
    return { id: key, name: facts[0].label, type, tags: [key], units, card: false, hint: '' }
  }

  concepts(): ConceptSummary[] {
    const out: ConceptSummary[] = []
    for (const [key, facts] of this.byConcept) {
      const [taxonomy, tag] = splitKey(key)
      let latestEnd = ''
      const units: string[] = []
      for (const f of facts) {
        if (f.end > latestEnd) latestEnd = f.end
        if (!units.includes(f.unit)) units.push(f.unit)
      }
      out.push({ taxonomy, tag, label: facts[0].label, units, count: facts.length, latestEnd })
    }
    return out.sort((a, b) => a.label.localeCompare(b.label))
  }

  hasConcept(key: string): boolean {
    return this.byConcept.has(key)
  }

  /** Every value ever reported for one item, newest period first. */
  history(key: string): Fact[] {
    return [...(this.byConcept.get(key) ?? [])].sort((a, b) =>
      a.end !== b.end
        ? a.end < b.end
          ? 1
          : -1
        : a.filed < b.filed
          ? -1
          : a.filed > b.filed
            ? 1
            : 0
    )
  }
}

export function splitKey(key: string): [string, string] {
  const i = key.indexOf(':')
  return [key.slice(0, i), key.slice(i + 1)]
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const list = m.get(k)
  if (list) list.push(v)
  else m.set(k, [v])
}
