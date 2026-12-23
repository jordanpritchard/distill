import { useState } from 'react'
import { ApiKeyPanel } from './ApiKeyPanel'
import { SecExplainer, SecForm } from './SecForm'

/** First run: (1) name + email for the SEC, (2) optional AI key. */
export function Setup({ onDone }: { onDone: () => void }): React.JSX.Element {
  const [step, setStep] = useState<1 | 2>(1)
  return (
    <main className="page">
      <div className="narrow" style={{ marginTop: '2rem' }}>
        <p className="hint" style={{ fontWeight: 600 }}>
          Step {step} of 2
        </p>
        {step === 1 ? (
          <>
            <h1>Welcome to Distill</h1>
            <p style={{ fontSize: '1.05rem' }}>
              Distill shows the numbers companies report to the SEC — exactly as filed, each with a
              📎 link to the filing it came from. It is free and runs on your computer.
            </p>
            <div className="panel" style={{ marginTop: '1.5rem' }}>
              <h2>Your name and email for the SEC</h2>
              <SecExplainer />
              <SecForm submitLabel="Continue" onSaved={() => setStep(2)} />
            </div>
          </>
        ) : (
          <>
            <h1>Add an AI key (optional)</h1>
            <p>
              You need this only to ask questions in plain English. The dashboard, all reported data
              and the filings list work without it. You can do this later in Settings → API Key.
            </p>
            <div className="row" style={{ marginBottom: '1.5rem' }}>
              <button className="btn primary" onClick={onDone}>
                Done — start using Distill
              </button>
              <button className="btn" onClick={onDone}>
                Skip for now
              </button>
            </div>
            <ApiKeyPanel />
          </>
        )}
      </div>
    </main>
  )
}
