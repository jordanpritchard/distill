import { useState } from 'react'
import { MARKET } from '../../../shared/market'
import type { AppErrorShape } from '../../../shared/types'
import { ErrorBox } from '../components/ErrorBox'
import { api, errorShape, run } from '../lib/api'
import { useApp } from '../lib/app-context'

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; text: string }
  | { kind: 'ok' }
  | { kind: 'error'; error: AppErrorShape }

/** Settings → Stock prices: an optional free Finnhub key for the Live prices page. */
export function MarketKeyPanel(): React.JSX.Element {
  const { settings, setSettings, nav } = useApp()
  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const saved = settings.hasMarketKey

  const test = async (): Promise<void> => {
    setStatus({ kind: 'busy', text: `Checking the key with ${MARKET.name}…` })
    try {
      await run(api.testMarketKey())
      setStatus({ kind: 'ok' })
    } catch (e) {
      setStatus({ kind: 'error', error: errorShape(e) })
      await run(api.getSettings()).then(setSettings, () => undefined)
    }
  }

  const save = async (): Promise<void> => {
    setStatus({ kind: 'busy', text: 'Saving…' })
    try {
      setSettings(await run(api.saveMarketKey(key)))
      setKey('')
      setShow(false)
      await test()
    } catch (e) {
      setStatus({ kind: 'error', error: errorShape(e) })
    }
  }

  const remove = async (): Promise<void> => {
    try {
      setSettings(await run(api.removeMarketKey()))
      setStatus({ kind: 'idle' })
    } catch (e) {
      setStatus({ kind: 'error', error: errorShape(e) })
    }
  }

  return (
    <div>
      <h2>Stock prices</h2>
      <p>
        The <strong>Live prices</strong> page can show the latest price of the stocks you pick. The
        prices come from {MARKET.name}, a market-data company, with your own free {MARKET.name} key.
        This is optional: the rest of Distill works without it.
      </p>
      <p className="hint">
        Prices are not from SEC filings, so they have no 📎 link. Distill shows them exactly as{' '}
        {MARKET.name} sends them.
      </p>

      <section className="panel">
        <h3 style={{ marginTop: 0 }}>{MARKET.name}</h3>
        <p>
          <strong>Cost:</strong> {MARKET.cost}
        </p>
        <h3>How to get your key</h3>
        <ol className="steps">
          {MARKET.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        <div className="row" style={{ marginBottom: '1.2rem' }}>
          <button className="btn" onClick={() => void api.openExternal(MARKET.signupPage)}>
            Open the website ↗
          </button>
          <button className="btn" onClick={() => void api.openExternal(MARKET.dashboardPage)}>
            Your {MARKET.name} dashboard ↗
          </button>
        </div>

        {settings.marketKeyNeedsReentry && (
          <div className="banner warn">
            Distill couldn’t unlock the saved {MARKET.name} key (this can happen after a computer or
            Distill update). Please paste it again.
          </div>
        )}

        <label className="field">
          <span>{saved ? `Replace your ${MARKET.name} key` : `Paste your ${MARKET.name} key`}</span>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input
              type={show ? 'text' : 'password'}
              value={key}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                saved ? 'A key is saved. Paste a new one to replace it.' : 'Paste the key here'
              }
              onChange={(e) => setKey(e.target.value)}
            />
            <button className="btn" type="button" onClick={() => setShow((s) => !s)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
        </label>
        <div className="row">
          <button
            className="btn primary"
            disabled={!key.trim() || status.kind === 'busy'}
            onClick={() => void save()}
          >
            Save key
          </button>
          {saved && (
            <button className="btn" disabled={status.kind === 'busy'} onClick={() => void test()}>
              Test key
            </button>
          )}
          <span className="spacer" />
          {saved && (
            <button className="btn danger" onClick={() => void remove()}>
              Remove key
            </button>
          )}
        </div>
        <div style={{ marginTop: '1rem' }} aria-live="polite">
          {status.kind === 'busy' && <p className="hint">{status.text}</p>}
          {status.kind === 'ok' && (
            <div className="banner good row">
              <span>✓ The key works.</span>
              <span className="spacer" />
              <button className="btn primary" onClick={() => nav.openPrices()}>
                Open Live prices
              </button>
            </div>
          )}
          {status.kind === 'error' && <ErrorBox error={status.error} keyTab="prices" />}
        </div>
        <p className="hint" style={{ marginTop: '0.5rem' }}>
          Your key is stored encrypted on this computer. It is sent only to {MARKET.name}, with the
          tickers on your Live prices list, while that page is open (and when you test the key).
        </p>
      </section>
    </div>
  )
}
