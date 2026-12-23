// Opt-in interpretation. The AI may describe the retrieved values but must refer to every
// value with a placeholder ({{f3}}) and every period with {{p2}}. Distill swaps placeholders
// for the verbatim value (with its 📎) and marks ANY digit the AI typed itself as unverified.

import type { InterpretationPart, PeriodColumn, Table } from '../../shared/types'
import { formatDate } from '../../shared/format'

export const INTERPRET_SYSTEM_PROMPT = `You are helping a busy investor read SEC filing data that Distill has already retrieved. The user explicitly asked for an interpretation.

Strict rules:
- Never write any digit (0-9) anywhere in your answer. Not amounts, not percentages, not years, not counts. Do not write numbers as words either ("two", "million", "half", "double", "percent").
- To mention a value, write its placeholder exactly, for example {{f3}}. To mention a period, write its placeholder, for example {{p2}}.
- Never calculate anything: no differences, percentages, growth rates, ratios, sums or averages. You may say a value is higher or lower than another.
- Use only the data given. If it is not enough to answer, say so plainly.
- Plain English for a non-specialist, at most 150 words, no headings, no bullet points.`

export function periodLabel(c: PeriodColumn): string {
  return c.kind === 'annual'
    ? `the year ended ${formatDate(c.end)}`
    : `the period ended ${formatDate(c.end)}`
}

export function buildInterpretMessage(
  question: string,
  table: Table
): {
  message: string
  facts: Map<string, InterpretationPart>
  periods: Map<string, string>
} {
  const facts = new Map<string, InterpretationPart>()
  const periods = new Map<string, string>()
  const lines: string[] = ['Periods:']
  table.columns.forEach((c, i) => {
    const id = `p${i + 1}`
    periods.set(id, periodLabel(c))
    lines.push(`{{${id}}} = ${periodLabel(c)}`)
  })
  lines.push('', 'Values (exactly as filed):')
  let n = 0
  table.rows.forEach((row) => {
    row.cells.forEach((cell, ci) => {
      if (!cell.fact) return
      const id = `f${++n}`
      facts.set(id, { type: 'fact', fact: cell.fact, column: table.columns[ci], rowName: row.name })
      lines.push(`{{${id}}} = ${row.name}, {{p${ci + 1}}}: ${cell.fact.val} ${cell.fact.unit}`)
    })
  })
  return { message: `Question: """${question}"""\n\n${lines.join('\n')}`, facts, periods }
}

/** Splits the AI's text into verified parts (placeholders) and flags every typed digit. */
/**
 * Anything in the AI's text that states a quantity Distill didn't supply: digits in any script
 * (including fractions like ½ and full-width digits), and English number and proportion words.
 * These are highlighted "Not from the records". Over-flagging is fine; missing one is not.
 */
const UNVERIFIED_NUMBER = new RegExp(
  String.raw`\p{N}+(?:[.,٫٬]\p{N}+)*(?:\s?[%٪％‰])?` +
    String.raw`|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|dozen|half|halved|double|doubled|twice|triple|tripled|quadruple|quadrupled|percent|per\s+cent|percentage)(?:fold)?s?\b`,
  'giu'
)

export function parseInterpretation(
  text: string,
  facts: Map<string, InterpretationPart>,
  periods: Map<string, string>
): InterpretationPart[] {
  const parts: InterpretationPart[] = []
  const pushText = (t: string): void => {
    if (!t) return
    const re = new RegExp(UNVERIFIED_NUMBER.source, UNVERIFIED_NUMBER.flags)
    let last = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(t))) {
      if (m.index > last) parts.push({ type: 'text', text: t.slice(last, m.index) })
      parts.push({ type: 'unverified', text: m[0] })
      last = m.index + m[0].length
    }
    if (last < t.length) parts.push({ type: 'text', text: t.slice(last) })
  }
  const re = /\{\{\s*([fp])(\d+)\s*\}\}/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    pushText(text.slice(last, m.index))
    const id = `${m[1]}${m[2]}`
    if (m[1] === 'f' && facts.has(id)) parts.push(facts.get(id)!)
    else if (m[1] === 'p' && periods.has(id)) parts.push({ type: 'text', text: periods.get(id)! })
    else parts.push({ type: 'unverified', text: m[0] })
    last = m.index + m[0].length
  }
  pushText(text.slice(last))
  return parts
}
