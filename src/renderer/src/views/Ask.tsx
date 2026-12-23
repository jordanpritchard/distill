import { useState } from 'react'
import { factPeriodInSentence } from '../../../shared/labels'
import { PROVIDER_BY_ID } from '../../../shared/models'
import type { AppErrorShape, AskResult, InterpretationPart } from '../../../shared/types'
import { DataTable } from '../components/DataTable'
import { ErrorBox, Loading } from '../components/ErrorBox'
import { FilingTable } from '../components/FilingTable'
import { FactValue } from '../components/Value'
import { api, errorShape, run } from '../lib/api'
import { useApp } from '../lib/app-context'

const EXAMPLES = [
  'Revenue for the last 5 years',
  'How has net income moved year over year?',
  'Quarterly revenue for the last 8 quarters',
  'Total assets and total liabilities over the last 10 years',
  'Show this year’s 8-K filings'
]

function Interpretation({ parts }: { parts: InterpretationPart[] }): React.JSX.Element {
  return (
    <section className="interpretation" aria-label="AI interpretation">
      <h3>⚠ AI interpretation — you asked for this. It is not from the filings.</h3>
      <p className="hint">
        Numbers with a 📎 are exact values from the filings, inserted by Distill. Anything
        highlighted in red was typed by the AI and is <strong>not from the records</strong>.
      </p>
      <div className="body">
        {parts.map((p, i) => {
          if (p.type === 'fact' && p.fact) {
            return (
              <span key={i} style={{ display: 'inline-block' }}>
                <FactValue
                  fact={p.fact}
                  copy={false}
                  caption={`${p.rowName ?? ''}, ${factPeriodInSentence(p.fact)}`}
                />
              </span>
            )
          }
          if (p.type === 'unverified') {
            return (
              <span key={i} className="unverified" title="Typed by the AI — not from the records">
                ⚠ {p.text}
              </span>
            )
          }
          return <span key={i}>{p.text}</span>
        })}
      </div>
    </section>
  )
}

export function Ask({ cik, companyName }: { cik: string; companyName: string }): React.JSX.Element {
  const { settings, nav } = useApp()
  const [question, setQuestion] = useState('')
  const [allow, setAllow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AskResult | null>(null)
  const [error, setError] = useState<AppErrorShape | null>(null)

  const provider = settings.activeProvider ? PROVIDER_BY_ID.get(settings.activeProvider) : undefined
  const hasKey = !!provider && settings.providersWithKey.includes(provider.id)

  const submit = async (q: string): Promise<void> => {
    const text = q.trim()
    if (!text || busy) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      setResult(await run(api.ask(cik, text, allow)))
    } catch (e) {
      setError(errorShape(e))
    } finally {
      setBusy(false)
      setAllow(false) // interpretation is allowed for one question at a time
    }
  }

  return (
    <div>
      {!hasKey && (
        <div className="banner info">
          <h3>Add an AI key to ask questions</h3>
          <p>
            Asking needs a key from an AI company (Gemini has a free tier). Everything else in
            Distill works without one.
          </p>
          <button className="btn primary" onClick={() => nav.openSettings('api')}>
            Open Settings → API Key
          </button>
        </div>
      )}
      <form
        className="no-print"
        onSubmit={(e) => {
          e.preventDefault()
          void submit(question)
        }}
      >
        <label className="field">
          <span>Ask for data about {companyName}</span>
          <textarea
            rows={2}
            value={question}
            maxLength={1000}
            placeholder="For example: Revenue and net income for the last 5 years"
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void submit(question)
              }
            }}
          />
        </label>
        <div className="examples" aria-label="Examples">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="btn small"
              disabled={busy}
              onClick={() => {
                setQuestion(ex)
                void submit(ex)
              }}
            >
              {ex}
            </button>
          ))}
        </div>
        <div className="row">
          <label className="switch">
            <input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} />
            <span>
              <strong>Allow AI interpretation for this question</strong>
              <span className="caption">
                Off: you get only the numbers as filed. On: the AI may add a short explanation,
                clearly marked. It still can’t calculate.
              </span>
            </span>
          </label>
          <span className="spacer" />
          <button
            type="submit"
            className="btn primary"
            disabled={busy || !question.trim() || !hasKey}
          >
            Ask
          </button>
        </div>
      </form>

      {busy && <Loading text={`Asking ${provider?.name ?? 'the AI'} which data you need…`} />}
      {error && (
        <div style={{ marginTop: '1rem' }}>
          <ErrorBox error={error} />
        </div>
      )}

      {result && (
        <section style={{ marginTop: '1.5rem' }} aria-label="Answer">
          <p className="print-only">
            <strong>Question:</strong> {result.question}
          </p>
          <div className="choices">
            <strong>⚑ What the AI chose</strong> — check that it matches your question:
            <ul>
              {result.choices.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
            {result.droppedItems.length > 0 && (
              <p className="hint" style={{ margin: '0.4rem 0 0' }}>
                The AI also asked for items this company doesn’t report, so they were left out
                (names as the AI typed them):{' '}
                <span className="tag">{result.droppedItems.join(', ')}</span>
              </p>
            )}
            {result.droppedOther > 0 && (
              <p className="hint" style={{ margin: '0.4rem 0 0' }}>
                The AI also asked for{' '}
                {result.droppedOther === 1 ? 'one item' : `${result.droppedOther} items`} that
                Distill couldn’t match to anything this company reports, so{' '}
                {result.droppedOther === 1 ? 'it was' : 'they were'} left out.
              </p>
            )}
          </div>
          {result.message && <div className="banner info">{result.message}</div>}
          {result.table && <DataTable table={result.table} cik={cik} companyName={companyName} />}
          {result.filings && <FilingTable filings={result.filings} />}
          {result.interpretation && <Interpretation parts={result.interpretation} />}
          {result.interpretationError && (
            <div className="banner warn" role="status">
              The numbers above are complete, but the AI’s explanation could not be added:{' '}
              {result.interpretationError}
            </div>
          )}
          <p className="answered-by">
            Question understood by {result.provider} (model {result.model}). The AI only chose which
            data to show; every number above comes straight from the SEC.
          </p>
        </section>
      )}
    </div>
  )
}
