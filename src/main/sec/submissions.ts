import type { CompanyInfo, Filing } from '../../shared/types'
import { filingDocumentUrl, filingIndexUrl, padCik } from './links'

interface FilingArrays {
  accessionNumber: string[]
  filingDate: string[]
  reportDate: string[]
  form: string[]
  primaryDocument: string[]
  primaryDocDescription: string[]
  items: string[]
}

export interface ParsedSubmissions {
  info: CompanyInfo
  filings: Filing[]
  olderPages: string[] // names of older filing-history pages, newest first
}

const PERIODIC_FORMS = new Set([
  '10-K',
  '10-Q',
  '10-K/A',
  '10-Q/A',
  '10-KT',
  '10-QT',
  '10-KT/A',
  '10-QT/A'
])

export function parseSubmissions(text: string): ParsedSubmissions {
  const d = JSON.parse(text)
  const cik = padCik(String(d.cik))
  const filings = parseFilingArrays(d.filings?.recent, cik)
  const info: CompanyInfo = {
    cik,
    name: String(d.name ?? ''),
    tickers: Array.isArray(d.tickers) ? d.tickers.map(String) : [],
    exchanges: Array.isArray(d.exchanges) ? d.exchanges.filter(Boolean).map(String) : [],
    sicDescription: String(d.sicDescription ?? ''),
    fiscalYearEnd: String(d.fiscalYearEnd ?? ''),
    stateOfIncorporation: String(d.stateOfIncorporationDescription || d.stateOfIncorporation || ''),
    category: String(d.category ?? ''),
    filesTenK: filings.some((f) => PERIODIC_FORMS.has(f.form))
  }
  const olderPages = Array.isArray(d.filings?.files)
    ? d.filings.files.map((f: { name: string }) => String(f.name))
    : []
  return { info, filings, olderPages }
}

/** Older pages have the same parallel arrays at the top level. */
export function parseOlderPage(text: string, cik: string): Filing[] {
  return parseFilingArrays(JSON.parse(text), padCik(cik))
}

function parseFilingArrays(a: FilingArrays | undefined, cik: string): Filing[] {
  if (!a || !Array.isArray(a.accessionNumber)) return []
  const out: Filing[] = []
  for (let i = 0; i < a.accessionNumber.length; i++) {
    const accn = String(a.accessionNumber[i])
    const doc = String(a.primaryDocument?.[i] ?? '')
    out.push({
      accn,
      form: String(a.form?.[i] ?? ''),
      filingDate: String(a.filingDate?.[i] ?? ''),
      reportDate: String(a.reportDate?.[i] ?? ''),
      primaryDocument: doc,
      description: String(a.primaryDocDescription?.[i] ?? ''),
      items: String(a.items?.[i] ?? ''),
      url: doc ? filingDocumentUrl(cik, accn, doc) : filingIndexUrl(cik, accn),
      indexUrl: filingIndexUrl(cik, accn)
    })
  }
  return out
}
