import { useEffect, useState } from 'react'
import { PROVIDERS } from '../../../shared/models'
import { REPO_URL, WEBSITE_URL } from '../../../shared/project'
import type { UpdateStatus } from '../../../shared/types'
import { api, errorShape, run } from '../lib/api'
import { useApp, useToast, type SettingsTab } from '../lib/app-context'
import { useUpdateStatus } from '../lib/updates'
import { ApiKeyPanel } from './ApiKeyPanel'
import { MarketKeyPanel } from './MarketKeyPanel'
import { SecExplainer, SecForm } from './SecForm'

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'api', label: 'API Key' },
  { id: 'prices', label: 'Stock prices' },
  { id: 'sec', label: 'SEC Access' },
  { id: 'data', label: 'Data & Cache' },
  { id: 'about', label: 'About' }
]

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function DataCache(): React.JSX.Element {
  const toast = useToast()
  const [info, setInfo] = useState<{ bytes: number; pausedUntil: number } | null>(null)
  const refresh = (): Promise<void> => run(api.cacheInfo()).then(setInfo, () => undefined)
  useEffect(() => {
    let live = true
    run(api.cacheInfo()).then(
      (i) => live && setInfo(i),
      () => {}
    )
    return () => {
      live = false
    }
  }, [])
  return (
    <div>
      <h2>Data &amp; Cache</h2>
      <p>
        To go easy on the SEC’s servers (and to work faster), Distill saves what it downloads on
        this computer and reuses it for a while:
      </p>
      <ul>
        <li>Company list (names and tickers): 24 hours</li>
        <li>A company’s list of filings: 1 hour</li>
        <li>A company’s financial data: 12 hours</li>
        <li>Older filing history: 30 days</li>
      </ul>
      <p>
        Distill makes at most 5 requests per second (the SEC allows 10) and one at a time. If the
        SEC ever asks it to slow down, Distill pauses all SEC requests for 10 minutes.
      </p>
      {info && info.pausedUntil > 0 && (
        <div className="banner warn">
          SEC requests are paused until{' '}
          {new Date(info.pausedUntil).toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit'
          })}
          .
        </div>
      )}
      <div className="panel soft row">
        <span>
          Saved data on this computer: <strong>{info ? size(info.bytes) : '…'}</strong>
        </span>
        <span className="spacer" />
        <button
          className="btn"
          onClick={async () => {
            try {
              await run(api.clearCache())
              toast('Saved SEC data cleared. It will be downloaded again when needed.')
            } catch (e) {
              toast(errorShape(e).message)
            }
            await refresh()
          }}
        >
          Clear saved data
        </button>
      </div>
    </div>
  )
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

/** What the automatic update is doing, in plain words. A failed background check stays quiet
 *  (it simply tries again later) unless you asked Distill to check. */
function describe(s: UpdateStatus, asked: boolean): string {
  switch (s.state) {
    case 'unavailable':
      return 'Automatic updates work in the installed copy of Distill (not in this test copy).'
    case 'checking':
      return 'Checking for updates…'
    case 'none':
      return `Distill is up to date (checked at ${clock(s.checkedAt)}).`
    case 'downloading':
      return `Downloading Distill ${s.version}… It will install the next time you quit Distill.`
    case 'ready':
      return `Distill ${s.version} is ready. It installs the next time you quit Distill.`
    case 'error':
      if (asked) return s.message
  }
  return 'Distill checks for updates by itself, a few times a day, and installs them when you quit.'
}

/** Settings → About: where the automatic update stands, and a button to check now. */
function Updates(): React.JSX.Element {
  const status = useUpdateStatus()
  const [asked, setAsked] = useState(false)
  const canCheck = status.state === 'idle' || status.state === 'none' || status.state === 'error'
  return (
    <div className="panel soft" style={{ marginBottom: '1.5rem' }}>
      <h3 style={{ marginTop: 0 }}>Updates</h3>
      <p aria-live="polite">{describe(status, asked)}</p>
      <div className="row">
        {status.state === 'ready' ? (
          <button className="btn primary" onClick={() => void api.restartToUpdate()}>
            Restart now
          </button>
        ) : (
          <button
            className="btn"
            disabled={!canCheck}
            onClick={() => {
              setAsked(true)
              void api.checkForUpdates()
            }}
          >
            Check for updates
          </button>
        )}
      </div>
    </div>
  )
}

function About(): React.JSX.Element {
  const [version, setVersion] = useState('')
  useEffect(() => {
    run(api.appInfo()).then(
      (i) => setVersion(i.version),
      () => undefined
    )
  }, [])
  return (
    <div>
      <h2>About Distill</h2>
      <p>
        <strong>Distill {version}</strong> — free and open source (MIT License). Copyright © 2026
        The Distill Contributors.
      </p>
      <Updates />
      <h3>How Distill keeps numbers exact</h3>
      <ul>
        <li>
          Every number comes from the SEC’s own structured (XBRL) copy of the company’s filings.
        </li>
        <li>
          Distill keeps each number as the exact text the SEC provides. It only adds commas, a “$”
          and words like “per share” — it never rounds, shortens, adds, subtracts or calculates.
        </li>
        <li>Every number has a 📎 link to the filing it came from.</li>
        <li>The AI only picks which data to show. It never writes a number.</li>
        <li>Anything that needed a judgment call is marked with ⚑ and explained.</li>
        <li>
          Live prices come from Finnhub (with your own free key), not from SEC filings, and are
          labelled that way. Distill shows them exactly as Finnhub sends them.
        </li>
      </ul>
      <h3>AI models (built in)</h3>
      <ul>
        {PROVIDERS.map((p) => (
          <li key={p.id}>
            {p.name}: <code>{p.model}</code>
          </li>
        ))}
      </ul>
      <div className="row">
        <button className="btn" onClick={() => void api.openExternal(WEBSITE_URL)}>
          Website: distill-tool.com ↗
        </button>
        {REPO_URL && (
          <button className="btn" onClick={() => void api.openExternal(REPO_URL)}>
            Source code &amp; updates ↗
          </button>
        )}
        <button
          className="btn"
          onClick={() =>
            void api.openExternal(
              'https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data'
            )
          }
        >
          SEC data access policy ↗
        </button>
      </div>
    </div>
  )
}

export function Settings({
  tab,
  setTab
}: {
  tab: SettingsTab
  setTab: (t: SettingsTab) => void
}): React.JSX.Element {
  const { nav } = useApp()
  return (
    <main className="page">
      <div className="row" style={{ marginBottom: '1rem' }}>
        <h1 style={{ margin: 0 }}>Settings</h1>
        <span className="spacer" />
        <button className="btn" onClick={() => nav.close()}>
          Done
        </button>
      </div>
      <div className="settings">
        <nav className="side-tabs" role="tablist" aria-orientation="vertical">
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
        </nav>
        <div className="narrow" style={{ margin: 0, maxWidth: 900 }}>
          {tab === 'api' && <ApiKeyPanel />}
          {tab === 'prices' && <MarketKeyPanel />}
          {tab === 'sec' && (
            <div>
              <h2>SEC Access</h2>
              <SecExplainer />
              <SecForm />
            </div>
          )}
          {tab === 'data' && <DataCache />}
          {tab === 'about' && <About />}
        </div>
      </div>
    </main>
  )
}
