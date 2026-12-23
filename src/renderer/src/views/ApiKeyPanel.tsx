import { useState } from 'react'
import { PROVIDERS, PROVIDER_BY_ID } from '../../../shared/models'
import type { AppErrorShape, ProviderId } from '../../../shared/types'
import { ErrorBox } from '../components/ErrorBox'
import { api, errorShape, run } from '../lib/api'
import { useApp } from '../lib/app-context'

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; text: string }
  | { kind: 'ok'; text: string }
  | { kind: 'error'; error: AppErrorShape }

/** Settings → API Key: pick an AI company, follow the steps, paste the key. */
export function ApiKeyPanel(): React.JSX.Element {
  const { settings, setSettings } = useApp()
  const [selected, setSelected] = useState<ProviderId>(settings.activeProvider ?? 'gemini')
  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [endpoint, setEndpoint] = useState(settings.azureEndpoint)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  const p = PROVIDER_BY_ID.get(selected)!
  const saved = settings.providersWithKey.includes(p.id)
  const active = settings.activeProvider === p.id
  const needsReentry = settings.keyNeedsReentry.includes(p.id)

  const test = async (): Promise<void> => {
    setStatus({ kind: 'busy', text: `Checking the key with ${p.company}…` })
    try {
      await run(api.testApiKey(p.id))
      setStatus({
        kind: 'ok',
        text: `✓ The key works. Distill will use ${p.modelLabel} for the Ask tab.`
      })
    } catch (e) {
      setStatus({ kind: 'error', error: errorShape(e) })
      // The key may have been marked "enter again"; show the current state.
      await run(api.getSettings()).then(setSettings, () => undefined)
    }
  }

  /** Runs a settings change and shows any problem instead of failing silently. */
  const change = async (fn: () => Promise<void>): Promise<void> => {
    try {
      await fn()
    } catch (e) {
      setStatus({ kind: 'error', error: errorShape(e) })
    }
  }

  const save = async (): Promise<void> => {
    setStatus({ kind: 'busy', text: 'Saving…' })
    try {
      setSettings(await run(api.saveApiKey(p.id, key, p.id === 'azure' ? endpoint : undefined)))
      setKey('')
      setShow(false)
      await test()
    } catch (e) {
      setStatus({ kind: 'error', error: errorShape(e) })
    }
  }

  const select = (id: ProviderId): void => {
    setSelected(id)
    setKey('')
    setStatus({ kind: 'idle' })
  }

  return (
    <div>
      <h2>API Key</h2>
      <p>
        Distill uses an AI only to understand your questions in the Ask tab — it never writes or
        changes a number. Choose the AI company you have an account with, then paste your key.
        Everything else in Distill works without a key.
      </p>

      <div className="providers" role="group" aria-label="AI company">
        {PROVIDERS.map((x) => (
          <button
            key={x.id}
            className="provider"
            aria-pressed={selected === x.id}
            onClick={() => select(x.id)}
          >
            <strong>{x.name}</strong>
            {x.id === 'gemini' && <span className="badge free">Free tier</span>}
            {x.advanced && <span className="badge adv">Advanced</span>}
            {settings.providersWithKey.includes(x.id) && (
              <span className="badge saved">Key saved</span>
            )}
            {settings.activeProvider === x.id && settings.providersWithKey.includes(x.id) && (
              <span className="badge active">In use</span>
            )}
          </button>
        ))}
      </div>

      <div className="banner info">
        <strong>Looking for Copilot?</strong> Microsoft Copilot and GitHub Copilot don’t offer API
        keys for apps like Distill. Microsoft’s option is <em>Azure OpenAI</em> (listed above as
        “Microsoft”, for advanced users). If you just want something that works, choose{' '}
        <strong>Gemini</strong> — it is free to start.
      </div>

      <section className="panel">
        <h3>{p.name}</h3>
        <p className="model-line">
          Distill uses this model: <strong>{p.modelLabel}</strong> (<code>{p.model}</code>). It is
          built into Distill and can’t be changed here.
        </p>
        <p>
          <strong>Cost:</strong> {p.cost}
        </p>
        {p.note && <p className="hint">{p.note}</p>}
        <h3>How to get your key</h3>
        <ol className="steps">
          {p.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        <div className="row" style={{ marginBottom: '1.2rem' }}>
          <button className="btn" onClick={() => void api.openExternal(p.keyPage)}>
            Open the website ↗
          </button>
          <button className="btn" onClick={() => void api.openExternal(p.billingPage)}>
            Billing &amp; usage ↗
          </button>
        </div>

        {needsReentry && (
          <div className="banner warn">
            Distill couldn’t unlock the saved {p.company} key (this can happen after a computer or
            Distill update). Please paste it again.
          </div>
        )}

        {p.id === 'azure' && (
          <label className="field">
            <span>Azure endpoint</span>
            <input
              type="text"
              value={endpoint}
              placeholder="https://YOUR-NAME.openai.azure.com"
              onChange={(e) => setEndpoint(e.target.value)}
            />
          </label>
        )}
        <label className="field">
          <span>{saved ? `Replace your ${p.company} key` : `Paste your ${p.company} key`}</span>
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
          {saved && !active && (
            <button
              className="btn"
              onClick={() =>
                void change(async () => setSettings(await run(api.setActiveProvider(p.id))))
              }
            >
              Use {p.company} for questions
            </button>
          )}
          <span className="spacer" />
          {saved && (
            <button
              className="btn danger"
              onClick={() =>
                void change(async () => {
                  setSettings(await run(api.removeApiKey(p.id)))
                  setStatus({ kind: 'idle' })
                })
              }
            >
              Remove key
            </button>
          )}
        </div>
        <div style={{ marginTop: '1rem' }} aria-live="polite">
          {status.kind === 'busy' && <p className="hint">{status.text}</p>}
          {status.kind === 'ok' && <div className="banner good">{status.text}</div>}
          {status.kind === 'error' && <ErrorBox error={status.error} />}
        </div>
        <p className="hint" style={{ marginTop: '0.5rem' }}>
          Your key is stored encrypted on this computer and is sent only to {p.company}, only when
          you ask a question.
        </p>
      </section>
    </div>
  )
}
