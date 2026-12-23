// LIVE CHECK: every value Distill displays equals the SEC's raw source text — same characters,
// same filing (accession), same period, same unit. 100% required.
// Run: DISTILL_SEC_EMAIL=you@example.com npm run verify:verbatim
import { expandExponent, formatValue, stripFormatting } from '../src/shared/format'
import type { Fact } from '../src/shared/types'
import { COMPANIES, displayedFacts, makeServices, rawFacts } from './verify-common'

/**
 * Finds the flat JSON object in the raw text for this fact's concept and unit with the same
 * accession and end date, and checks its "val" characters are exactly the displayed source text.
 * Independent of Distill's parser: plain text search on what the SEC sent.
 */
function checkInRaw(raw: string, f: Fact): string | null {
  const conceptAt = raw.indexOf(`"${f.tag}":{`, raw.indexOf(`"${f.taxonomy}":{`))
  if (conceptAt < 0) return `concept ${f.taxonomy}:${f.tag} not found`
  const unitAt = raw.indexOf(`"${f.unit}":[`, conceptAt)
  if (unitAt < 0) return `unit ${f.unit} not found`
  const unitEnd = raw.indexOf(']', unitAt)
  const section = raw.slice(unitAt, unitEnd)
  const objects = section.match(/\{[^{}]*\}/g) ?? []
  const hit = objects.find(
    (o) =>
      o.includes(`"accn":"${f.accn}"`) &&
      o.includes(`"end":"${f.end}"`) &&
      (f.start ? o.includes(`"start":"${f.start}"`) : !o.includes('"start"'))
  )
  if (!hit) return `no entry with accn ${f.accn}, end ${f.end}`
  const m = /"val":(-?[0-9.eE+-]+)[,}]/.exec(hit)
  if (!m) return 'entry has no numeric val'
  if (m[1] !== f.val) return `raw val ${m[1]} ≠ displayed source ${f.val}`
  if (!hit.includes(`"form":"${f.form}"`)) return `form differs (${f.form})`
  return null
}

async function main(): Promise<void> {
  const { sec, companies } = makeServices()
  let total = 0
  let bad = 0
  for (const c of COMPANIES) {
    const data = await companies.load(c.cik)
    const raw = await rawFacts(sec, c.cik)
    const facts = displayedFacts(data)
    // Self-test: the check must reject a value that differs by one digit, and a wrong filing.
    if (facts[0]) {
      const f = facts[0]
      if (
        !checkInRaw(raw, { ...f, val: `${f.val}1` }) ||
        !checkInRaw(raw, { ...f, accn: '0000000000-00-000000' })
      ) {
        console.error('Self-test failed: the checker accepted an altered value.')
        process.exit(1)
      }
    }
    let n = 0
    for (const f of facts) {
      total++
      n++
      const problem = checkInRaw(raw, f)
      // The visible text, stripped of formatting, must be the source number (exponents expanded).
      const shown = stripFormatting(formatValue(f.val, f.unit).text)
      const displayProblem =
        shown === expandExponent(f.val) ? null : `display "${shown}" ≠ "${f.val}"`
      if (problem || displayProblem) {
        bad++
        console.log(
          `  ✗ ${c.name} ${f.taxonomy}:${f.tag} ${f.end} ${f.accn}: ${problem ?? displayProblem}`
        )
      }
    }
    console.log(`${c.name}: ${n} displayed values checked`)
    // Report gaps in the main rows so a period-logic regression is visible at a glance.
    for (const t of [data.annual, data.quarterly]) {
      for (const row of t.rows.filter((r) => ['revenue', 'netIncome'].includes(r.id))) {
        const missing = row.cells
          .map((cell, i) => (cell.fact ? null : t.columns[i].end))
          .filter(Boolean)
        if (missing.length)
          console.log(`    note: ${t.title} ${row.name} not reported for ${missing.join(', ')}`)
      }
    }
  }
  console.log(`\n${total - bad} of ${total} values match the SEC source text exactly.`)
  if (bad > 0 || total === 0) process.exit(1)
  console.log('PASS: 100% verbatim.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
