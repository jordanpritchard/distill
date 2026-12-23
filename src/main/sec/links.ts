// Source links for the 📎 paperclips. Pure string building — every URL is tested live by
// scripts/verify-links.ts. SEC documents no way to link to a single value inside a filing,
// so a paperclip opens the filing document itself (or its index page).

/** '0000320193' -> '320193' (SEC's archive folders use the CIK without leading zeros). */
export function cikFolder(cik: string): string {
  const s = cik.replace(/^0+/, '')
  return s === '' ? '0' : s
}

/** '0000320193-26-000026' -> '000032019326000026' */
export function accnFolder(accn: string): string {
  return accn.replace(/-/g, '')
}

export function padCik(cik: string | number): string {
  return String(cik).padStart(10, '0')
}

export function isValidCik(cik: string): boolean {
  return /^\d{1,10}$/.test(cik)
}

export function isValidAccn(accn: string): boolean {
  return /^\d{10}-\d{2}-\d{6}$/.test(accn)
}

export function filingDocumentUrl(cik: string, accn: string, primaryDocument: string): string {
  const doc = primaryDocument.split('/').map(encodeURIComponent).join('/')
  return `https://www.sec.gov/Archives/edgar/data/${cikFolder(cik)}/${accnFolder(accn)}/${doc}`
}

export function filingIndexUrl(cik: string, accn: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${cikFolder(cik)}/${accnFolder(accn)}/${accn}-index.htm`
}

/** Best link for a filing: its main document if we know the file name, otherwise its index page. */
export function filingUrl(
  cik: string,
  accn: string,
  primaryDocument: string | undefined
): { url: string; isIndex: boolean } {
  if (primaryDocument) return { url: filingDocumentUrl(cik, accn, primaryDocument), isIndex: false }
  return { url: filingIndexUrl(cik, accn), isIndex: true }
}

export const submissionsUrl = (cik: string): string =>
  `https://data.sec.gov/submissions/CIK${padCik(cik)}.json`
export const olderSubmissionsUrl = (name: string): string => {
  if (!/^CIK\d{10}-submissions-\d{3}\.json$/.test(name)) throw new Error('bad page name')
  return `https://data.sec.gov/submissions/${name}`
}
export const companyFactsUrl = (cik: string): string =>
  `https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(cik)}.json`
export const TICKERS_URL = 'https://www.sec.gov/files/company_tickers_exchange.json'
