// Runs a validated QueryPlan deterministically. Every word written here is Distill's.

import type { Filing, PeriodColumn, QueryPlan, Table } from '../../shared/types'
import { formTypeName } from '../../shared/forms'
import { METRIC_BY_ID, type MetricSpec } from '../sec/metrics'
import type { CompanyModel } from '../sec/table'

export interface Execution {
  table: Table | null
  filings: Filing[] | null
  choices: string[]
  message: string | null
}

export const CANNOT_ANSWER_MESSAGES: Record<
  NonNullable<QueryPlan['cannotAnswerReason']>,
  string
> = {
  needs_filing_text:
    'That question needs the written text of a filing (for example risk factors or management’s discussion). Distill shows reported numbers and lists of filings. Open any filing with its 📎 in the Filings tab to read it.',
  other_company:
    'That question seems to be about a different company. Search for that company at the top of the screen, then ask again.',
  opinion_or_prediction:
    'Distill shows only what companies reported — no opinions or predictions. If you want an AI interpretation of the numbers, turn on “Allow AI interpretation” and ask about specific figures.',
  not_in_sec_data:
    'That information is not part of SEC filing data (for example, stock prices or news). Distill only uses SEC data.',
  unclear:
    'Distill couldn’t tell what to look up. Try naming an item and a time span, for example “Revenue for the last 5 years”.'
}

const yearOf = (iso: string): string => iso.slice(0, 4)

function filterByYears<T>(
  list: T[],
  date: (t: T) => string,
  plan: QueryPlan,
  defaultN: number
): T[] {
  let out = list
  if (plan.fromYear !== null) out = out.filter((x) => yearOf(date(x)) >= String(plan.fromYear))
  if (plan.toYear !== null) out = out.filter((x) => yearOf(date(x)) <= String(plan.toYear))
  const n = plan.lastN ?? (plan.fromYear === null && plan.toYear === null ? defaultN : null)
  if (n !== null) out = out.slice(-n)
  return out
}

function describeYears(plan: QueryPlan, unit: string, defaultN: number): string {
  const parts: string[] = []
  if (plan.fromYear !== null || plan.toYear !== null) {
    parts.push(`${unit} ending ${plan.fromYear ?? 'any time'} through ${plan.toYear ?? 'now'}`)
  }
  if (plan.lastN !== null) parts.push(`the most recent ${plan.lastN}`)
  return parts.length ? parts.join(', ') : `the most recent ${defaultN} (Distill’s default)`
}

/** Most periods one answer shows, so the table stays readable. */
const MAX_COLUMNS = 20

export function executePlan(model: CompanyModel, filings: Filing[], plan: QueryPlan): Execution {
  if (plan.request === 'cannot_answer') {
    return {
      table: null,
      filings: null,
      choices: [],
      message: CANNOT_ANSWER_MESSAGES[plan.cannotAnswerReason ?? 'unclear']
    }
  }

  if (plan.request === 'filing_list') {
    // Only form types Distill recognises (or that this company actually filed) are used or shown,
    // so no AI-typed text reaches the screen.
    const filed = new Set(filings.map((f) => f.form.toUpperCase()))
    const asked = plan.formTypes.map((f) => f.trim().toUpperCase()).filter(Boolean)
    const wanted = asked.filter(
      (w, i) => asked.indexOf(w) === i && (filed.has(w) || formTypeName(w) !== 'Other SEC filing')
    )
    if (asked.length && !wanted.length) {
      return {
        table: null,
        filings: null,
        choices: [],
        message:
          'The AI asked for a filing type Distill doesn’t recognise. Please rephrase — for example “Show this year’s 8-K filings”.'
      }
    }
    let list = [...filings].sort((a, b) => (a.filingDate < b.filingDate ? -1 : 1))
    if (wanted.length) list = list.filter((f) => wanted.includes(f.form.toUpperCase()))
    list = filterByYears(list, (f) => f.filingDate, plan, 25).reverse()
    const choices = [
      `Filing types: ${wanted.length ? wanted.map((w) => `${w} (${formTypeName(w)})`).join(', ') : 'all types'}`,
      `Dates: ${describeYears(plan, 'filed in years', 25)}`
    ]
    if (wanted.length < asked.length)
      choices.push(
        'The AI also asked for a filing type Distill doesn’t recognise; it was left out.'
      )
    return {
      table: null,
      filings: list,
      choices,
      message: list.length
        ? null
        : 'No filings match. (Older filings may need “Load older filings” in the Filings tab.)'
    }
  }

  const specs: MetricSpec[] = []
  const itemNames: string[] = []
  for (const item of plan.items) {
    const metric = METRIC_BY_ID.get(item)
    const spec = metric ?? model.conceptSpec(item)
    if (!spec) continue
    specs.push(spec)
    itemNames.push(
      metric ? `${metric.name} (Distill key figure)` : `${spec.name} (XBRL item ${item})`
    )
  }
  const quarterly = plan.period === 'quarterly'
  const all: PeriodColumn[] = quarterly ? model.quarterColumns() : model.annualColumns()
  const matching = filterByYears(all, (c) => c.end, plan, quarterly ? 8 : 5)
  const columns = matching.slice(-MAX_COLUMNS)
  const table = model.table(quarterly ? 'By quarter' : 'By year', specs, columns)
  const unit = quarterly ? 'quarters' : 'years'
  const choices = [
    `Items: ${itemNames.join('; ')}`,
    `Periods: ${unit} — ${describeYears(plan, unit, quarterly ? 8 : 5)}`
  ]
  if (matching.length > MAX_COLUMNS) {
    choices.push(
      `Distill shows at most ${MAX_COLUMNS} ${unit} at a time, so the oldest ones were left out. Use All reported data for the full history.`
    )
  }
  return {
    table,
    filings: null,
    choices,
    message: columns.length
      ? null
      : all.length
        ? 'No reporting periods match those years.'
        : 'This company has no 10-K or 10-Q financial data, so Distill can’t build this table (foreign companies file forms such as 20-F instead). Every number it did report is in All reported data, and every filing is in the Filings tab.'
  }
}
