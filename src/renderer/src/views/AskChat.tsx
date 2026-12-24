import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { factPeriodInSentence } from '../../../shared/labels'
import { PROVIDER_BY_ID } from '../../../shared/models'
import type { AskResult, InterpretationPart } from '../../../shared/types'
import { DataTable } from '../components/DataTable'
import { ErrorBox, Loading } from '../components/ErrorBox'
import { FilingTable } from '../components/FilingTable'
import { FactValue } from '../components/Value'
import { useApp } from '../lib/app-context'
import type { Turn } from '../lib/chat'
import { chat } from '../lib/conversations'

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

function Answer({
  result,
  cik,
  companyName
}: {
  result: AskResult
  cik: string
  companyName: string
}): React.JSX.Element {
  return (
    <section aria-label="Answer">
      <div className="choices">
        <strong>⚑ What the AI chose</strong> — check that it matches your question:
        <ul>
          {result.choices.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
        {result.droppedItems.length > 0 && (
          <p className="hint" style={{ margin: '0.4rem 0 0' }}>
            The AI also asked for items this company doesn’t report, so they were left out (names as
            the AI typed them): <span className="tag">{result.droppedItems.join(', ')}</span>
          </p>
        )}
        {result.droppedOther > 0 && (
          <p className="hint" style={{ margin: '0.4rem 0 0' }}>
            The AI also asked for{' '}
            {result.droppedOther === 1 ? 'one item' : `${result.droppedOther} items`} that Distill
            couldn’t match to anything this company reports, so{' '}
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
  )
}

function ChatTurn({
  turn,
  cik,
  companyName,
  asking
}: {
  turn: Turn
  cik: string
  companyName: string
  asking: string
}): React.JSX.Element {
  return (
    // Print or "Save as PDF" on an answer prints just this turn (see lib/print.ts).
    <article className="chat-turn" data-print-scope="" data-turn={turn.id}>
      <p className="print-only">
        <strong>Distill</strong> — {companyName}, numbers exactly as filed with the SEC. Printed{' '}
        {new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}.
      </p>
      <p className="chat-q">
        <span className="sr-only">You asked: </span>
        {turn.question}
      </p>
      {turn.state === 'asking' && <Loading text={asking} />}
      {turn.state === 'error' && (
        <ErrorBox error={turn.error} onRetry={() => void chat.ask(cik, turn.question, false)} />
      )}
      {turn.state === 'done' && <Answer result={turn.result} cik={cik} companyName={companyName} />}
    </article>
  )
}

/** The "Ask a question" button on a company page and the Ask panel it opens. */
export function AskChat({
  cik,
  companyName
}: {
  cik: string
  companyName: string
}): React.JSX.Element {
  const { settings, nav } = useApp()
  const turns = useSyncExternalStore(chat.subscribe, () => chat.turns(cik))
  const open = useSyncExternalStore(chat.subscribe, () => chat.openFor() === cik)
  const [question, setQuestion] = useState('')
  const [allow, setAllow] = useState(false)
  const bubble = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(open)

  const provider = settings.activeProvider ? PROVIDER_BY_ID.get(settings.activeProvider) : undefined
  const hasKey = !!provider && settings.providersWithKey.includes(provider.id)
  const busy = turns.some((t) => t.state === 'asking')
  const asking = `Asking ${provider?.name ?? 'the AI'} which data you need…`

  // Opening puts the cursor in the question box; closing puts focus back on the bubble.
  useEffect(() => {
    if (open && !wasOpen.current) input.current?.focus()
    if (!open && wasOpen.current) bubble.current?.focus()
    wasOpen.current = open
  }, [open])

  // A new question, or reopening the panel, scrolls the latest question to the top of the panel,
  // so its answer is read from the start.
  const lastId = turns.at(-1)?.id
  useEffect(() => {
    const box = thread.current
    const el =
      open && lastId ? box?.querySelector<HTMLElement>(`[data-turn="${lastId}"] .chat-q`) : null
    if (box && el) {
      box.scrollTop = el.offsetTop - parseFloat(getComputedStyle(box).paddingTop)
    }
  }, [lastId, open])

  const send = (q: string): void => {
    const text = q.trim()
    if (!text || busy || !hasKey) return
    setQuestion('')
    setAllow(false) // interpretation is allowed for one question at a time
    void chat.ask(cik, text, allow)
  }

  return (
    <>
      {!open && (
        <button
          ref={bubble}
          className="ask-bubble no-print"
          aria-label={
            busy
              ? `Ask about ${companyName} — an answer is on its way`
              : `Ask a question about ${companyName}`
          }
          onClick={() => chat.open(cik)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24">
            <path d="M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-4.5 3.5V17.5H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" />
          </svg>
          {busy ? 'Asking…' : 'Ask a question'}
        </button>
      )}
      <section
        className="chat-panel"
        role="dialog"
        aria-labelledby={`chat-title-${cik}`}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            chat.close()
          }
        }}
      >
        <div className="chat-head no-print">
          <h2 id={`chat-title-${cik}`}>Ask about {companyName}</h2>
          <span className="spacer" />
          {turns.length > 0 && (
            <button className="btn small" onClick={() => chat.clear(cik)}>
              Clear conversation
            </button>
          )}
          <button className="btn chat-close" aria-label="Close Ask" onClick={() => chat.close()}>
            ✕
          </button>
        </div>

        <div className="chat-thread" ref={thread}>
          {!hasKey && (
            <div className="banner info no-print">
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
          {turns.length === 0 ? (
            <div className="chat-empty no-print">
              <p>
                Ask for data in plain English. Each question is answered on its own, from{' '}
                {companyName}’s filings, and every number comes straight from the SEC.
              </p>
              <div className="examples" aria-label="Examples">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="btn small"
                    disabled={!hasKey}
                    onClick={() => send(ex)}
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((t) => (
              <ChatTurn key={t.id} turn={t} cik={cik} companyName={companyName} asking={asking} />
            ))
          )}
        </div>

        <form
          className="chat-composer no-print"
          onSubmit={(e) => {
            e.preventDefault()
            send(question)
          }}
        >
          <label className="field">
            <span className="sr-only">Your question about {companyName}</span>
            <textarea
              ref={input}
              rows={2}
              value={question}
              maxLength={1000}
              placeholder="For example: Revenue and net income for the last 5 years"
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send(question)
                }
              }}
            />
          </label>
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
      </section>
    </>
  )
}
