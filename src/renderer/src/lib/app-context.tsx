/* eslint-disable react-refresh/only-export-components -- this module holds the app-wide contexts and their hooks */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type { PublicSettings } from '../../../shared/types'
import type { SettingsTab } from './history'

export type { SettingsTab }

export interface Nav {
  home(): void
  /** One step back, like a web browser: the previous page or tab. */
  back(): void
  canGoBack: boolean
  /** Leaves this page (all of its tabs) for the page you were on before it. */
  close(): void
  openCompany(cik: string, name: string): void
  openSettings(tab?: SettingsTab): void
  openGuide(): void
  openPrices(): void
}

export interface AppCtx {
  nav: Nav
  settings: PublicSettings
  setSettings(s: PublicSettings): void
}

export const AppContext = createContext<AppCtx | null>(null)

export function useApp(): AppCtx {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('AppContext missing')
  return ctx
}

// ── Toast: one short message at a time, read out by screen readers ──
const ToastContext = createContext<(msg: string) => void>(() => {})

export function useToast(): (msg: string) => void {
  return useContext(ToastContext)
}

export function ToastProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [msg, setMsg] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((m: string) => {
    setMsg(m)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setMsg(null), 7000)
  }, [])
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite">
        {msg && (
          <div className="toast" role="status" onClick={() => setMsg(null)}>
            {msg}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
