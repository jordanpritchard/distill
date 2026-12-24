import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PublicSettings } from '../../shared/types'
import { ErrorBox, Loading } from './components/ErrorBox'
import { SearchBox } from './components/SearchBox'
import { api, errorShape, run } from './lib/api'
import { chat } from './lib/conversations'
import { AppContext, ToastProvider, useToast, type Nav, type SettingsTab } from './lib/app-context'
import * as history from './lib/history'
import type { Screen } from './lib/history'
import { useUpdateStatus } from './lib/updates'
import { Company } from './views/Company'
import { Guide } from './views/Guide'
import { Home } from './views/Home'
import { Prices } from './views/Prices'
import { Settings } from './views/Settings'
import { Setup } from './views/Setup'

/** True when keys typed now belong to a text box (so Alt+← moves the cursor, not the page). */
function typingIn(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  )
}

function Shell({
  settings,
  setSettings
}: {
  settings: PublicSettings
  setSettings: (s: PublicSettings) => void
}): React.JSX.Element {
  const toast = useToast()
  const update = useUpdateStatus()
  const [setupDone, setSetupDone] = useState(!!settings.secName && !!settings.secEmail)
  const [stack, setStack] = useState<Screen[]>([{ view: 'home' }])
  const screen = history.current(stack)
  const company = history.lastCompany(stack) // stays open (hidden) while other pages show
  const view = screen.view

  const go = useCallback((s: Screen) => setStack((st) => history.push(st, s)), [])

  // Back closes the Ask panel first, when it's open on the company you're looking at.
  const goBack = useCallback(() => {
    const s = history.current(stack)
    if (s.view === 'company' && chat.openFor() === s.cik) chat.close()
    else setStack(history.back)
  }, [stack])

  const nav: Nav = useMemo(
    () => ({
      home: () => go({ view: 'home' }),
      back: goBack,
      canGoBack: stack.length > 1,
      close: () => setStack(history.leave),
      openCompany: (cik, name) => {
        // Back where you left this company: the tab you last had open.
        const before = stack.findLast((s) => s.view === 'company' && s.cik === cik)
        go({
          view: 'company',
          cik,
          name,
          tab: before?.view === 'company' ? before.tab : 'overview'
        })
      },
      openSettings: (tab?: SettingsTab) => {
        const before = stack.findLast((s) => s.view === 'settings')
        go({ view: 'settings', tab: tab ?? (before?.view === 'settings' ? before.tab : 'api') })
      },
      openGuide: () => go({ view: 'guide' }),
      openPrices: () => go({ view: 'prices' })
    }),
    [go, goBack, stack]
  )

  // A new page starts at the top (switching tabs within a page doesn't scroll).
  const pageKey = view === 'company' ? `company:${screen.cik}` : view
  useEffect(() => {
    window.scrollTo(0, 0) // (returns a Promise in this Chromium: never hand it back to React)
  }, [pageKey])

  // Back like a web browser: ⌘[ on a Mac, Alt+← on Windows, and a mouse's back button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const bracket = e.metaKey && !e.shiftKey && e.key === '['
      const arrow = e.altKey && e.key === 'ArrowLeft' && !typingIn(e.target)
      if (bracket || arrow) {
        e.preventDefault()
        goBack()
      }
    }
    const onMouse = (e: MouseEvent): void => {
      if (e.button === 3) {
        e.preventDefault()
        goBack()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [goBack])

  // Menu: File → Print / Save as PDF, Help → Distill guide
  useEffect(
    () =>
      api.onMenu((action) => {
        if (action === 'print') void api.print()
        else if (action === 'guide') go({ view: 'guide' })
        else
          void run(api.savePdf(view === 'company' ? screen.name : 'Distill')).then(
            (p) => p && toast(`Saved: ${p}`),
            (e) => toast(errorShape(e).message)
          )
      }),
    [go, screen, view, toast]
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

  const here = (v: Screen['view']): 'page' | undefined => (view === v ? 'page' : undefined)

  return (
    <AppContext.Provider value={ctx}>
      <header className="topbar">
        <button
          className="btn top-btn"
          onClick={() => nav.back()}
          disabled={!nav.canGoBack}
          title="Back (⌘[ on a Mac, Alt+← on Windows)"
        >
          <span aria-hidden>←</span> Back
        </button>
        <button className="wordmark" onClick={() => nav.home()} aria-label="Distill — home">
          Dist<span>ill</span>
        </button>
        {view !== 'home' ? (
          <div className="top-search">
            <SearchBox
              placeholder="Find a company"
              onPick={(h) => nav.openCompany(h.cik, h.name)}
            />
          </div>
        ) : (
          <span className="spacer" />
        )}
        <nav className="top-nav" aria-label="Distill">
          <button
            className="btn top-btn"
            aria-current={here('prices')}
            onClick={() => nav.openPrices()}
          >
            Live prices
          </button>
          <button
            className="btn top-btn"
            aria-current={here('guide')}
            onClick={() => nav.openGuide()}
          >
            Help
          </button>
          <button
            className="btn top-btn"
            aria-current={here('settings')}
            onClick={() => nav.openSettings()}
          >
            Settings
          </button>
        </nav>
      </header>
      {update.state === 'ready' && (
        <div className="update-bar no-print" role="status">
          <span>
            <strong>Distill {update.version} is ready.</strong> It installs the next time you quit
            Distill.
          </span>
          <button className="btn primary" onClick={() => void api.restartToUpdate()}>
            Restart now
          </button>
        </div>
      )}
      {view === 'home' && <Home />}
      {company && (
        <div hidden={view !== 'company'}>
          <Company
            key={company.cik}
            cik={company.cik}
            name={company.name}
            tab={company.tab}
            setTab={(tab) => go({ ...company, tab })}
          />
        </div>
      )}
      {view === 'prices' && <Prices />}
      {view === 'settings' && (
        <Settings tab={screen.tab} setTab={(tab) => go({ view: 'settings', tab })} />
      )}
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
                  keyNeedsReentry: [],
                  hasMarketKey: false,
                  marketKeyNeedsReentry: false,
                  watchlist: []
                },
                setSettings,
                nav: {
                  home: load,
                  back: load,
                  canGoBack: false,
                  close: load,
                  openCompany: load,
                  openSettings: load,
                  openGuide: load,
                  openPrices: load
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
