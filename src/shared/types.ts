// Types shared by the main process (data) and the window (display).
// RULE: a reported value is always carried as its exact source text (`val: string`).
// Nothing in Distill converts it to a JavaScript number.

/** One reported value, exactly as SEC's XBRL "companyfacts" data gives it. */
export interface Fact {
  taxonomy: string // 'us-gaap' | 'dei' | 'ifrs-full' | 'srt' | ...
  tag: string // XBRL concept name, e.g. 'NetIncomeLoss'
  label: string // SEC's standard label for the concept
  unit: string // 'USD' | 'USD/shares' | 'shares' | 'pure' | 'EUR' | ...
  start: string | null // YYYY-MM-DD, null for point-in-time (balance sheet) values
  end: string // YYYY-MM-DD
  val: string // EXACT source text of the number, e.g. "416161000000" or "6.13"
  accn: string // accession number of the filing that reported it, e.g. 0000320193-26-000026
  fy: number | null // fiscal year focus OF THE FILING (not of this value)
  fp: string | null // fiscal period focus OF THE FILING
  form: string // form type of the filing, e.g. '10-K'
  filed: string // YYYY-MM-DD the filing was filed
  frame: string | null
  /** Where to read it: the filing document (or its index page). */
  url: string
  /** True when `url` is the filing's index page (document name not known). */
  urlIsIndex: boolean
}

export type FlagKind =
  | 'mapping' // a plain-English row name is mapped to an XBRL tag
  | 'tag-changed' // the tag behind a row differs between periods
  | 'also-reported' // another tag in the row's list has a different value for the same period
  | 'later-filing' // a later filing reported a different number for the same period
  | 'not-reported' // the company did not report this item for this period
  | 'q4-full-year' // no separate Q4; full-year value shown
  | 'year-to-date' // no 3-month value; year-to-date value shown
  | 'unusual-period' // e.g. a transition period, or a 12- or 16-week quarter
  | 'multiple-values' // one filing gave several numbers for the same item and period
  | 'as-of-date' // cover-page value dated after the period end
  | 'ai-choice' // the AI chose this item / period
  | 'ai-interpretation'

export interface Flag {
  kind: FlagKind
  /** Plain-English explanation, written by Distill (never by an AI). */
  message: string
  /** Other verbatim values the explanation refers to, each with its own source link. */
  related?: Fact[]
}

export interface PeriodColumn {
  key: string // unique id: `${kind}:${end}`
  kind: 'annual' | 'quarter'
  end: string // YYYY-MM-DD period end (the filing's anchor date)
  accn: string // the filing this column comes from
  form: string
  filed: string
  fy: number | null // company's own fiscal-year label (from that filing)
  fp: string | null
}

export interface Cell {
  fact: Fact | null
  flags: Flag[]
}

export interface Row {
  id: string // metric id or `${taxonomy}:${tag}`
  name: string // plain-English row name (Distill's) or SEC label
  tagsUsed: string[] // `${taxonomy}:${tag}` values actually shown in this row
  flags: Flag[] // row-level flags (mapping, tag changed)
  cells: Cell[] // one per column
}

export interface Table {
  title: string
  columns: PeriodColumn[]
  rows: Row[]
}

export interface Filing {
  accn: string
  form: string
  filingDate: string
  reportDate: string
  primaryDocument: string
  description: string // SEC's primaryDocDescription (verbatim)
  items: string // 8-K item codes, verbatim, e.g. "2.02,9.01"
  url: string
  indexUrl: string
}

export interface CompanyInfo {
  cik: string // 10-digit, zero padded
  name: string
  tickers: string[]
  exchanges: string[]
  sicDescription: string
  fiscalYearEnd: string // MMDD as SEC gives it
  stateOfIncorporation: string
  category: string
  /** True when the company files 10-K/10-Q (US domestic filer). */
  filesTenK: boolean
}

export interface CompanyHit {
  cik: string
  name: string
  tickers: string[]
  exchange: string
}

export interface MetricCard {
  id: string
  name: string
  annual: { column: PeriodColumn | null; cell: Cell }
  quarter: { column: PeriodColumn | null; cell: Cell }
}

export interface ConceptSummary {
  taxonomy: string
  tag: string
  label: string
  units: string[]
  count: number
  latestEnd: string
}

export interface CompanyData {
  info: CompanyInfo
  cards: MetricCard[]
  annual: Table
  quarterly: Table
  concepts: ConceptSummary[]
  fetchedAt: number // ms since epoch, when the SEC data was downloaded
  stale: boolean // true when SEC could not be reached and older saved data is shown
}

export interface FilingsPage {
  filings: Filing[]
  olderPagesRemaining: number
  fetchedAt: number
  stale: boolean
}

export type ProviderId =
  'anthropic' | 'openai' | 'gemini' | 'xai' | 'mistral' | 'deepseek' | 'azure'

export interface PublicSettings {
  secName: string
  secEmail: string
  activeProvider: ProviderId | null
  providersWithKey: ProviderId[]
  azureEndpoint: string
  recent: CompanyHit[]
  keyNeedsReentry: ProviderId[] // keys that could not be decrypted (e.g. after an update)
  hasMarketKey: boolean // a Finnhub key is saved (and can be unlocked)
  marketKeyNeedsReentry: boolean
  watchlist: WatchItem[] // the Live prices list, in the user's order
}

/** Where Distill's automatic update stands. */
export type UpdateStatus =
  | { state: 'idle' } // not checked yet
  | { state: 'unavailable' } // development build
  | { state: 'checking' }
  | { state: 'none'; checkedAt: number } // up to date
  | { state: 'downloading'; version: string }
  | { state: 'ready'; version: string } // installs on quit or "Restart now"
  | { state: 'error'; message: string }

/** One stock on the Live prices list. */
export interface WatchItem {
  ticker: string // as the SEC lists it, e.g. "BRK-B"
  name: string
  cik: string
}

/**
 * A price exactly as Finnhub sent it: every value is Finnhub's own text (never calculated by
 * Distill), or null when Finnhub sent none.
 */
export interface Quote {
  price: string | null
  change: string | null
  changePercent: string | null
  previousClose: string | null
  open: string | null
  high: string | null
  low: string | null
  time: number | null // when Finnhub's price is from, ms since epoch
}

export interface QuoteRow {
  ticker: string
  quote: Quote | null
  problem: string | null // plain English, when Finnhub has no price for this ticker
}

/** The only thing an AI is allowed to produce: a structured request for data. */
export interface QueryPlan {
  request: 'financial_data' | 'filing_list' | 'cannot_answer'
  items: string[] // key-metric ids ('revenue') or 'taxonomy:Tag'
  period: 'annual' | 'quarterly'
  lastN: number | null
  fromYear: number | null
  toYear: number | null
  formTypes: string[]
  cannotAnswerReason:
    | null
    | 'needs_filing_text'
    | 'other_company'
    | 'opinion_or_prediction'
    | 'not_in_sec_data'
    | 'unclear'
}

export interface InterpretationPart {
  type: 'text' | 'fact' | 'unverified'
  text?: string // for 'text' and 'unverified' (raw digits the AI typed)
  fact?: Fact // for 'fact' (filled in by Distill from a {{fN}} placeholder)
  column?: PeriodColumn
  rowName?: string
}

export interface AskResult {
  question: string
  plan: QueryPlan
  /** Distill's plain-English description of what the AI chose (never AI-written). */
  choices: string[]
  droppedItems: string[] // item names the AI asked for that this company doesn't report (identifier-shaped only)
  droppedOther: number // how many other requested items were left out (not shown: could be free text)
  table: Table | null
  filings: Filing[] | null
  message: string | null // Distill-written message (e.g. why it can't answer)
  interpretation: InterpretationPart[] | null
  interpretationError: string | null // Distill-written reason the requested explanation is missing
  provider: string
  model: string
}

export type ErrorCode =
  | 'no-sec-contact'
  | 'sec-paused'
  | 'sec-unreachable'
  | 'not-found'
  | 'no-api-key'
  | 'bad-key'
  | 'out-of-credits'
  | 'rate-limited'
  | 'model-retired'
  | 'provider-error'
  | 'bad-ai-output'
  | 'invalid-input'

export interface AppErrorShape {
  code: ErrorCode
  message: string // plain English, safe to show
  retryAt?: number // ms since epoch
  link?: string
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: AppErrorShape }
