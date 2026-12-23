import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PublicSettings } from '../../shared/types'
import { ErrorBox, Loading } from './components/ErrorBox'
import { SearchBox } from './components/SearchBox'
import { api, errorShape, run } from './lib/api'
import { AppContext, ToastProvider, useToast, type Nav, type SettingsTab } from './lib/app-context'
import { Company, type CompanyTab } from './views/Company'
import { Guide } from './views/Guide'
import { Home } from './views/Home'
import { Settings } from './views/Settings'
import { Setup } from './views/Setup'

type View = 'home' | 'company' | 'settings' | 'guide'

function Shell({
  settings,
  setSettings
}: {
  settings: PublicSettings
  setSettings: (s: PublicSettings) => void
}): React.JSX.Element {
  const toast = useToast()
  const [setupDone, setSetupDone] = useState(!!settings.secName && !!settings.secEmail)
  const [view, setView] = useState<View>('home')
  const [company, setCompany] = useState<{ cik: string; name: string } | null>(null)
  const [companyTab, setCompanyTab] = useState<CompanyTab>('overview')
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('api')
  const lastMain = useRef<View>('home') // where "Done"/"Close" returns to

  const go = useCallback((v: View) => {
    if (v === 'home' || v === 'company') lastMain.current = v
    setView(v)
    window.scrollTo(0, 0)
  }, [])

  const nav: Nav = useMemo(
    () => ({
      home: () => go('home'),
      back: () => go(lastMain.current),
      openCompany: (cik, name) => {
        setCompany((c) => (c?.cik === cik ? c : { cik, name }))
        setCompanyTab((t) => (company?.cik === cik ? t : 'overview'))
        go('company')
      },
      openSettings: (tab) => {
        if (tab) setSettingsTab(tab)
        go('settings')
      },
      openGuide: () => go('guide')
    }),
    [go, company]
  )

  // Menu: File → Print / Save as PDF, Help → Distill guide
  useEffect(
    () =>
      api.onMenu((action) => {
        if (action === 'print') void api.print()
        else if (action === 'guide') go('guide')
        else
          void run(api.savePdf(company && view === 'company' ? company.name : 'Distill')).then(
            (p) => p && toast(`Saved: ${p}`),
            (e) => toast(errorShape(e).message)
          )
      }),
    [go, company, view, toast]
  )

  // Keep the recent-companies list current after a company loads.
  useEffect(() => {
    if (view === 'home') void run(api.getSettings()).then(setSettings, () => {})
  }, [view, setSettings])

  const ctx = { nav, settings, setSettings }

  if (!setupDone) {
    return (
      <AppContext.Provider value={ctx}>
        <Setup onDone={() => setSetupDone(true)} />
      </AppContext.Provider>
    )
  }

  return (
    <AppContext.Provider value={ctx}>
      <header className="topbar">
        <button className="wordmark" onClick={() => nav.home()} aria-label="Distill — home">
          Dist<span>ill</span>
        </button>
        {view !== 'home' ? (
          <div className="search-wrap">
            <SearchBox
              placeholder="Find another company"
              onPick={(h) => nav.openCompany(h.cik, h.name)}
            />
          </div>
        ) : (
          <span className="spacer" />
        )}
        <span className="spacer" />
        {company && view !== 'company' && (
          <button className="btn" onClick={() => go('company')}>
            ← {company.name}
          </button>
        )}
        <button className="btn" onClick={() => nav.openGuide()}>
          Help
        </button>
        <button className="btn" onClick={() => nav.openSettings()}>
          Settings
        </button>
      </header>
      {view === 'home' && <Home />}
      {company && (
        <div hidden={view !== 'company'}>
          <Company
            key={company.cik}
            cik={company.cik}
            name={company.name}
            tab={companyTab}
            setTab={setCompanyTab}
          />
        </div>
      )}
      {view === 'settings' && <Settings tab={settingsTab} setTab={setSettingsTab} />}
      {view === 'guide' && <Guide />}
    </AppContext.Provider>
  )
}

export default function App(): React.JSX.Element {
  const [settings, setSettings] = useState<PublicSettings | null>(null)
  const [error, setError] = useState<ReturnType<typeof errorShape> | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    run(api.getSettings()).then(setSettings, (e) => setError(errorShape(e)))
  }, [attempt])
  const load = useCallback(() => {
    setError(null)
    setAttempt((n) => n + 1)
  }, [])

  return (
    <ToastProvider>
      {settings ? (
        <Shell settings={settings} setSettings={setSettings} />
      ) : (
        <main className="page">
          {error ? (
            <AppContext.Provider
              value={{
                settings: {
                  secName: '',
                  secEmail: '',
                  activeProvider: null,
                  providersWithKey: [],
                  azureEndpoint: '',
                  recent: [],
                  keyNeedsReentry: []
                },
                setSettings,
                nav: {
                  home: load,
                  back: load,
                  openCompany: load,
                  openSettings: load,
                  openGuide: load
                }
              }}
            >
              <ErrorBox error={error} onRetry={load} />
            </AppContext.Provider>
          ) : (
            <Loading text="Starting Distill…" />
          )}
        </main>
      )}
    </ToastProvider>
  )
}
