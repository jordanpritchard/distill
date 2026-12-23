import { useEffect, useState } from 'react'
import type { AppErrorShape } from '../../../shared/types'
import { api } from '../lib/api'
import { useApp } from '../lib/app-context'

const KEY_TABS = { api: 'API Key', prices: 'Stock prices' } as const

/** A plain-English error with the one action that fixes it. */
export function ErrorBox({
  error,
  onRetry,
  keyTab = 'api'
}: {
  error: AppErrorShape
  onRetry?: () => void
  /** Where a missing or wrong key is fixed: the AI key (default) or the Finnhub key. */
  keyTab?: keyof typeof KEY_TABS
}): React.JSX.Element {
  const { nav } = useApp()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!error.retryAt) return
    const t = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(t)
  }, [error.retryAt])
  const minutes = error.retryAt ? Math.max(1, Math.ceil((error.retryAt - now) / 60000)) : 0
  const waiting = !!error.retryAt && error.retryAt > now
  return (
    <div className="banner bad" role="alert">
      <p style={{ margin: 0 }}>{error.message}</p>
      {waiting ? (
        <p className="hint" style={{ margin: '0.4rem 0 0' }}>
          You can try again in about {minutes} minute{minutes === 1 ? '' : 's'}.
        </p>
      ) : null}
      <div className="row" style={{ marginTop: '0.7rem' }}>
        {(error.code === 'no-api-key' || error.code === 'bad-key') && (
          <button className="btn" onClick={() => nav.openSettings(keyTab)}>
            Open Settings → {KEY_TABS[keyTab]}
          </button>
        )}
        {error.code === 'no-sec-contact' && (
          <button className="btn" onClick={() => nav.openSettings('sec')}>
            Open Settings → SEC Access
          </button>
        )}
        {error.link && (
          <button className="btn" onClick={() => void api.openExternal(error.link!)}>
            {error.code === 'out-of-credits' ? 'Open the billing page' : 'Open the website'}
          </button>
        )}
        {onRetry && (
          <button className="btn" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  )
}

export function Loading({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden />
      {text}
    </div>
  )
}
