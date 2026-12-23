// Shared setup for the live verification scripts: loads companies through Distill's own
// rate-limited, cached SEC client, exactly as the app does.
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CompanyService } from '../src/main/company'
import { DiskCache, TTL } from '../src/main/sec/cache'
import { SecClient } from '../src/main/sec/client'
import { companyFactsUrl, padCik } from '../src/main/sec/links'
import type { CompanyData, Fact, Table } from '../src/shared/types'

export const COMPANIES = [
  { name: 'Apple', cik: '320193' },
  { name: 'Microsoft', cik: '789019' },
  { name: 'JPMorgan Chase', cik: '19617' },
  { name: 'Costco (12-week quarters)', cik: '909832' },
  { name: 'Kroger (16-week first quarter)', cik: '56873' },
  { name: 'Alphabet (3 share classes)', cik: '1652044' }
]

export function contact(): string {
  const email = process.env.DISTILL_SEC_EMAIL
  if (!email) {
    console.error('Set DISTILL_SEC_EMAIL (the SEC requires a contact email in every request).')
    process.exit(2)
  }
  return `Distill-verify ${email}`
}

export function makeServices(): { sec: SecClient; companies: CompanyService; cache: DiskCache } {
  const dir = join(tmpdir(), 'distill-verify-cache')
  mkdirSync(dir, { recursive: true })
  const cache = new DiskCache(dir)
  const ua = contact()
  const sec = new SecClient({ cache, userAgent: () => ua })
  return { sec, companies: new CompanyService(sec), cache }
}

/** Raw companyfacts text exactly as the SEC sent it (served from the cache filled by load()). */
export async function rawFacts(sec: SecClient, cik: string): Promise<string> {
  return (await sec.get(companyFactsUrl(padCik(cik)), TTL.facts)).value
}

/** Every value Distill displays for a company: cards, 5-year and 8-quarter tables, and flag notes. */
export function displayedFacts(data: CompanyData): Fact[] {
  const out: Fact[] = []
  const addTable = (t: Table): void => {
    for (const row of t.rows) {
      for (const cell of row.cells) {
        if (cell.fact) out.push(cell.fact)
        for (const fl of cell.flags) out.push(...(fl.related ?? []))
      }
    }
  }
  for (const c of data.cards) {
    for (const cell of [c.annual.cell, c.quarter.cell]) {
      if (cell.fact) out.push(cell.fact)
      for (const fl of cell.flags) out.push(...(fl.related ?? []))
    }
  }
  addTable(data.annual)
  addTable(data.quarterly)
  return out
}
