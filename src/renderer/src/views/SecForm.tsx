import { useState } from 'react'
import type { AppErrorShape } from '../../../shared/types'
import { ErrorBox } from '../components/ErrorBox'
import { api, errorShape, run } from '../lib/api'
import { useApp } from '../lib/app-context'

/** Name + email the SEC requires in every request's User-Agent. */
export function SecForm({
  onSaved,
  submitLabel = 'Save'
}: {
  onSaved?: () => void
  submitLabel?: string
}): React.JSX.Element {
  const { settings, setSettings } = useApp()
  const [name, setName] = useState(settings.secName)
  const [email, setEmail] = useState(settings.secEmail)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AppErrorShape | null>(null)
  const [saved, setSaved] = useState(false)

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        setSaved(false)
        try {
          const next = await run(api.saveSecContact(name, email))
          setSettings(next)
          setName(next.secName) // shown as saved (accents are dropped for the SEC)
          setSaved(true)
          onSaved?.()
        } catch (err) {
          setError(errorShape(err))
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="field">
        <span>Your name</span>
        <input
          type="text"
          value={name}
          autoComplete="name"
          onChange={(e) => setName(e.target.value)}
          required
        />
      </label>
      <label className="field">
        <span>Your email</span>
        <input
          type="email"
          value={email}
          autoComplete="email"
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      {error && <ErrorBox error={error} />}
      <div className="row">
        <button className="btn primary" type="submit" disabled={busy}>
          {submitLabel}
        </button>
        {saved && !onSaved && (
          <span style={{ color: 'var(--good)', fontWeight: 600 }}>✓ Saved</span>
        )}
      </div>
    </form>
  )
}

export function SecExplainer(): React.JSX.Element {
  return (
    <p className="hint">
      The SEC asks every program that downloads its data to say who is using it. Distill sends your
      name and email to the SEC (sec.gov) with each request — and nowhere else. It is not used to
      sign you up for anything.
    </p>
  )
}
