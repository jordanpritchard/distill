import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseCompanyFacts } from '../src/main/sec/facts'
import { parseSubmissions } from '../src/main/sec/submissions'
import { CompanyModel } from '../src/main/sec/table'
import type { Fact } from '../src/shared/types'

export const FIXTURES = ['aapl', 'msft', 'jpm'] as const
export type FixtureName = (typeof FIXTURES)[number]

export function fixtureText(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf8')
}

export function loadCompany(name: FixtureName): {
  facts: Fact[]
  model: CompanyModel
  reportDates: Map<string, string>
  factsText: string
} {
  const subs = parseSubmissions(fixtureText(`${name}-submissions.json`))
  const docs = new Map(subs.filings.map((f) => [f.accn, f.primaryDocument]))
  const reportDates = new Map(
    subs.filings.filter((f) => f.reportDate).map((f) => [f.accn, f.reportDate])
  )
  const factsText = fixtureText(`${name}-facts.json`)
  const facts = parseCompanyFacts(factsText, docs)
  return { facts, model: new CompanyModel(facts, reportDates), reportDates, factsText }
}

/**
 * Independent verbatim check: the exact characters `"end":"…","val":<text>,"accn":"…"`
 * must appear in SEC's raw response text.
 */
export function appearsVerbatim(rawText: string, f: Fact): boolean {
  return rawText.includes(`"end":"${f.end}","val":${f.val},"accn":"${f.accn}"`)
}
