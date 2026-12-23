import type { CompanyHit } from '../../shared/types'
import { padCik } from './links'

/** Parses SEC's company_tickers_exchange.json: {"fields":[cik,name,ticker,exchange],"data":[[...]]} */
export function parseTickers(text: string): CompanyHit[] {
  const json = JSON.parse(text) as { fields: string[]; data: unknown[][] }
  const iCik = json.fields.indexOf('cik')
  const iName = json.fields.indexOf('name')
  const iTicker = json.fields.indexOf('ticker')
  const iExch = json.fields.indexOf('exchange')
  const byCik = new Map<string, CompanyHit>()
  for (const row of json.data) {
    const cik = padCik(String(row[iCik]))
    const ticker = row[iTicker] == null ? '' : String(row[iTicker])
    const existing = byCik.get(cik)
    if (existing) {
      if (ticker && !existing.tickers.includes(ticker)) existing.tickers.push(ticker)
      continue
    }
    byCik.set(cik, {
      cik,
      name: String(row[iName] ?? ''),
      tickers: ticker ? [ticker] : [],
      exchange: row[iExch] == null ? '' : String(row[iExch])
    })
  }
  return [...byCik.values()]
}

/** Name, ticker or CIK search, best matches first. */
export function searchCompanies(list: CompanyHit[], query: string, limit = 12): CompanyHit[] {
  const q = query.trim()
  if (!q) return []
  if (/^\d{1,10}$/.test(q)) {
    const cik = padCik(q)
    const hit = list.find((c) => c.cik === cik)
    return [hit ?? { cik, name: `Company with CIK ${q}`, tickers: [], exchange: '' }]
  }
  const up = q.toUpperCase()
  const scored: { hit: CompanyHit; score: number }[] = []
  for (const c of list) {
    const name = c.name.toUpperCase()
    let score = -1
    if (c.tickers.some((t) => t.toUpperCase() === up)) score = 0
    else if (c.tickers.some((t) => t.toUpperCase().startsWith(up))) score = 1
    else if (name.startsWith(up)) score = 2
    else if (name.split(/[\s.,&-]+/).some((w) => w.startsWith(up))) score = 3
    else if (name.includes(up)) score = 4
    if (score >= 0) scored.push({ hit: c, score })
  }
  scored.sort((a, b) => a.score - b.score || a.hit.name.length - b.hit.name.length)
  return scored.slice(0, limit).map((s) => s.hit)
}
