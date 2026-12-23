// The key rows on the Overview. Each plain-English row name maps to an ORDERED list of XBRL tags.
// That mapping is Distill's labeling choice, so the tag actually used is always shown, and any
// case where the choice matters (tag changed, another tag reported a different value) is flagged.

export type MetricType = 'duration' | 'instant' | 'cover'

export interface MetricSpec {
  id: string
  name: string
  type: MetricType // duration = over a period (income, cash flow); instant = on a date (balance sheet)
  tags: string[] // `${taxonomy}:${tag}`, in priority order
  units: string[] // preferred units, in order
  card: boolean // shown as a big card on the Overview
  /** Words that describe this row, given to the AI so it can pick it. */
  hint: string
}

export const KEY_METRICS: MetricSpec[] = [
  {
    id: 'revenue',
    name: 'Revenue',
    type: 'duration',
    tags: [
      'us-gaap:Revenues',
      'us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax',
      'us-gaap:RevenueFromContractWithCustomerIncludingAssessedTax',
      'us-gaap:SalesRevenueNet',
      'us-gaap:SalesRevenueGoodsNet',
      'us-gaap:RevenuesNetOfInterestExpense'
    ],
    units: ['USD'],
    card: true,
    hint: 'revenue, sales, top line, total net revenue'
  },
  {
    id: 'netIncome',
    name: 'Net income',
    type: 'duration',
    tags: [
      'us-gaap:NetIncomeLoss',
      'us-gaap:ProfitLoss',
      'us-gaap:NetIncomeLossAvailableToCommonStockholdersBasic'
    ],
    units: ['USD'],
    card: true,
    hint: 'net income, profit, earnings, bottom line, net loss'
  },
  {
    id: 'epsDiluted',
    name: 'Earnings per share (diluted)',
    type: 'duration',
    tags: ['us-gaap:EarningsPerShareDiluted', 'us-gaap:EarningsPerShareBasicAndDiluted'],
    units: ['USD/shares'],
    card: true,
    hint: 'EPS, earnings per share, diluted EPS'
  },
  {
    id: 'operatingIncome',
    name: 'Operating income',
    type: 'duration',
    tags: ['us-gaap:OperatingIncomeLoss'],
    units: ['USD'],
    card: false,
    hint: 'operating income, operating profit, EBIT-like line as reported'
  },
  {
    id: 'totalAssets',
    name: 'Total assets',
    type: 'instant',
    tags: ['us-gaap:Assets'],
    units: ['USD'],
    card: true,
    hint: 'total assets'
  },
  {
    id: 'totalLiabilities',
    name: 'Total liabilities',
    type: 'instant',
    tags: ['us-gaap:Liabilities'],
    units: ['USD'],
    card: true,
    hint: 'total liabilities'
  },
  {
    id: 'equity',
    name: "Shareholders' equity",
    type: 'instant',
    tags: [
      'us-gaap:StockholdersEquity',
      'us-gaap:StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'
    ],
    units: ['USD'],
    card: true,
    hint: "shareholders' equity, stockholders' equity, book value"
  },
  {
    id: 'cash',
    name: 'Cash',
    type: 'instant',
    tags: [
      'us-gaap:CashAndCashEquivalentsAtCarryingValue',
      'us-gaap:CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents',
      'us-gaap:CashAndDueFromBanks',
      'us-gaap:Cash'
    ],
    units: ['USD'],
    card: true,
    hint: 'cash, cash and cash equivalents'
  },
  {
    id: 'operatingCashFlow',
    name: 'Cash from operations',
    type: 'duration',
    tags: [
      'us-gaap:NetCashProvidedByUsedInOperatingActivities',
      'us-gaap:NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'
    ],
    units: ['USD'],
    card: true,
    hint: 'operating cash flow, cash from operations, cash provided by operating activities'
  },
  {
    id: 'sharesOutstanding',
    name: 'Shares outstanding',
    type: 'cover',
    tags: ['dei:EntityCommonStockSharesOutstanding'],
    units: ['shares'],
    card: true,
    hint: 'shares outstanding (from the cover page of the filing)'
  }
]

export const METRIC_BY_ID = new Map(KEY_METRICS.map((m) => [m.id, m]))
