// Plain-English names for SEC form types and 8-K item codes. Fixed text written by Distill
// (not by an AI); the form code itself is always shown next to it.

const FORM_NAMES: Record<string, string> = {
  '10-K': 'Annual report',
  '10-K/A': 'Annual report (amended)',
  '10-KT': 'Transition-period annual report',
  '10-Q': 'Quarterly report',
  '10-Q/A': 'Quarterly report (amended)',
  '10-QT': 'Transition-period quarterly report',
  '8-K': 'Current report (a major company event)',
  '8-K/A': 'Current report (amended)',
  'DEF 14A': 'Proxy statement (shareholder meeting)',
  DEFA14A: 'Additional proxy material',
  'PRE 14A': 'Preliminary proxy statement',
  'DEF 14C': 'Information statement',
  '3': 'Insider: first report of ownership',
  '4': 'Insider trade (change in ownership)',
  '5': 'Insider: annual ownership statement',
  '144': 'Notice of a planned insider stock sale',
  'SC 13G': 'Owner of 5% or more (passive investor)',
  'SC 13G/A': 'Owner of 5% or more (passive investor), update',
  'SCHEDULE 13G': 'Owner of 5% or more (passive investor)',
  'SCHEDULE 13G/A': 'Owner of 5% or more (passive investor), update',
  'SC 13D': 'Owner of 5% or more (active investor)',
  'SC 13D/A': 'Owner of 5% or more (active investor), update',
  'SCHEDULE 13D': 'Owner of 5% or more (active investor)',
  'SCHEDULE 13D/A': 'Owner of 5% or more (active investor), update',
  '13F-HR': 'Institutional investment holdings report',
  'S-1': 'Registration of a new securities offering',
  'S-3': 'Shelf registration of securities',
  S3ASR: 'Automatic shelf registration',
  'S-3ASR': 'Automatic shelf registration',
  'S-4': 'Registration for a merger or exchange offer',
  'S-8': 'Registration of shares for employee plans',
  FWP: 'Offering material (free writing prospectus)',
  '11-K': 'Employee savings-plan annual report',
  SD: 'Specialized disclosure (conflict minerals)',
  ARS: 'Annual report to shareholders',
  CORRESP: 'Letter from the company to the SEC',
  UPLOAD: 'Letter from the SEC to the company',
  '20-F': 'Annual report (foreign company)',
  '40-F': 'Annual report (Canadian company)',
  '6-K': 'Current report (foreign company)',
  PX14A6G: 'Shareholder proxy solicitation (exempt)',
  'NT 10-K': 'Notice of a late annual report',
  'NT 10-Q': 'Notice of a late quarterly report',
  EFFECT: 'SEC notice that a registration is effective',
  '25-NSE': 'Notice of removal from an exchange',
  IRANNOTICE: 'Notice of Iran-related activities',
  CERT: 'Exchange certification of listing'
}

export function formTypeName(form: string): string {
  const f = form.trim().toUpperCase()
  if (FORM_NAMES[f]) return FORM_NAMES[f]
  if (/^424B\d/.test(f)) return 'Prospectus (securities offering)'
  if (f.endsWith('/A') && FORM_NAMES[f.slice(0, -2)])
    return `${FORM_NAMES[f.slice(0, -2)]} (amended)`
  return 'Other SEC filing'
}

const ITEMS_8K: Record<string, string> = {
  '1.01': 'Entry into a material agreement',
  '1.02': 'End of a material agreement',
  '1.03': 'Bankruptcy or receivership',
  '1.04': 'Mine safety',
  '1.05': 'Material cybersecurity incident',
  '2.01': 'Completed acquisition or sale of assets',
  '2.02': 'Results of operations (earnings release)',
  '2.03': 'New debt or financial obligation',
  '2.04': 'Event that speeds up a debt obligation',
  '2.05': 'Costs of exiting or restructuring',
  '2.06': 'Material impairment',
  '3.01': 'Delisting notice or listing-rule problem',
  '3.02': 'Unregistered sale of shares',
  '3.03': 'Change to shareholder rights',
  '4.01': 'Change of auditor',
  '4.02': 'Earlier financial statements should no longer be relied on',
  '5.01': 'Change in control of the company',
  '5.02': 'Executive or director change, or pay arrangement',
  '5.03': 'Change to articles, bylaws or fiscal year',
  '5.04': 'Trading suspended in employee benefit plans',
  '5.05': 'Change to or waiver of the code of ethics',
  '5.06': 'Change in shell-company status',
  '5.07': 'Results of a shareholder vote',
  '5.08': 'Shareholder director nominations',
  '6.01': 'Asset-backed securities information',
  '7.01': 'Regulation FD disclosure',
  '8.01': 'Other events',
  '9.01': 'Financial statements and exhibits'
}

/** "2.02,9.01" -> ["2.02 Results of operations (earnings release)", "9.01 Financial statements and exhibits"] */
export function describe8kItems(items: string): string[] {
  return items
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((code) => (ITEMS_8K[code] ? `${code} ${ITEMS_8K[code]}` : `Item ${code}`))
}
