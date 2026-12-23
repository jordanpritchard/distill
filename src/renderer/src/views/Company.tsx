import { useEffect, useState } from 'react'
import type { AppErrorShape, CompanyData } from '../../../shared/types'
import { ErrorBox, Loading } from '../components/ErrorBox'
import { api, downloadedAt, errorShape, run } from '../lib/api'
import { useToast } from '../lib/app-context'
import { AllData } from './AllData'
import { Ask } from './Ask'
import { Filings } from './Filings'
import { Overview } from './Overview'

export type CompanyTab = 'overview' | 'ask' | 'all' | 'filings'
const TABS: { id: CompanyTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'ask', label: 'Ask' },
  { id: 'all', label: 'All reported data' },
  { id: 'filings', label: 'Filings' }
]

export function Company({
  cik,
  name,
  tab,
  setTab
}: {
  cik: string
  name: string
  tab: CompanyTab
  setTab: (t: CompanyTab) => void
}): React.JSX.Element {
  const toast = useToast()
  const [data, setData] = useState<CompanyData | null>(null)
  const [error, setError] = useState<AppErrorShape | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [visited, setVisited] = useState<Set<CompanyTab>>(() => new Set([tab]))
  const [attempt, setAttempt] = useState(0)

  // Tabs stay mounted once opened, so their contents survive switching tabs.
  if (!visited.has(tab)) setVisited(new Set(visited).add(tab))

  // (This component is keyed by CIK, so a different company always starts fresh.)
  useEffect(() => {
    let live = true
    run(api.loadCompany(cik)).then(
      (d) => live && setData(d),
      (e) => live && setError(errorShape(e))
    )
    return () => {
      live = false
    }
  }, [cik, attempt])
  const load = (): void => {
    setError(null)
    setAttempt((n) => n + 1)
  }

  const refresh = async (): Promise<void> => {
    if (!data) return
    setRefreshing(true)
    try {
      const next = await run(api.loadCompany(cik, true))
      setData(next)
      toast(
        next.fetchedAt === data.fetchedAt
          ? 'Already up to date. To respect the SEC’s limits, Distill re-downloads a company at most once every 10 minutes.'
          : 'Downloaded the latest data from the SEC.'
      )
    } catch (e) {
      toast(errorShape(e).message)
    } finally {
      setRefreshing(false)
    }
  }

  if (!data) {
    return (
      <main className="page">
        <h1>{name}</h1>
        {error ? (
          <ErrorBox error={error} onRetry={() => void load()} />
        ) : (
          <Loading
            text={`Downloading ${name} from the SEC… The first time can take up to half a minute.`}
          />
        )}
      </main>
    )
  }

  const info = data.info
  const meta = [
    info.tickers.join(', '),
    info.exchanges.join(', '),
    `CIK ${info.cik.replace(/^0+/, '')}`,
    info.sicDescription
  ].filter(Boolean)

  return (
    <main className="page">
      <div className="print-only">
        <p>
          <strong>Distill</strong> — numbers exactly as filed with the SEC. Printed{' '}
          {new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}.
        </p>
      </div>
      <div className="company-head row" style={{ alignItems: 'flex-end' }}>
        <div>
          <h1>{info.name}</h1>
          <div className="company-meta">{meta.join(' · ')}</div>
        </div>
        <span className="spacer" />
        <div className="downloaded">
          Data from the SEC, downloaded {downloadedAt(data.fetchedAt)}
          <button
            className="btn small no-print"
            style={{ marginLeft: '0.6rem' }}
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>
      {data.stale && (
        <div className="banner warn" style={{ marginTop: '1rem' }}>
          Distill couldn’t reach the SEC just now, so it is showing the data saved on this computer
          (downloaded {downloadedAt(data.fetchedAt)}).
        </div>
      )}
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            className="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {visited.has('overview') && (
        <div hidden={tab !== 'overview'}>
          <Overview data={data} />
        </div>
      )}
      {visited.has('ask') && (
        <div hidden={tab !== 'ask'}>
          <Ask cik={info.cik} companyName={info.name} />
        </div>
      )}
      {visited.has('all') && (
        <div hidden={tab !== 'all'}>
          <AllData cik={info.cik} companyName={info.name} concepts={data.concepts} />
        </div>
      )}
      {visited.has('filings') && (
        <div hidden={tab !== 'filings'}>
          <Filings cik={info.cik} companyName={info.name} />
        </div>
      )}
    </main>
  )
}
