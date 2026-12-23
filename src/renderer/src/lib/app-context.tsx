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

export type SettingsTab = 'api' | 'sec' | 'data' | 'about'

export interface Nav {
  home(): void
  /** Back to the home page or company page the user was on before Settings / Help. */
  back(): void
  openCompany(cik: string, name: string): void
  openSettings(tab?: SettingsTab): void
  openGuide(): void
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
