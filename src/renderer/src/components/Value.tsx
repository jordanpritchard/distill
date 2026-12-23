import { useState } from 'react'
import { formatDate, formatValue } from '../../../shared/format'
import { factPeriod, factPeriodInSentence } from '../../../shared/labels'
import type { Fact, Flag, FlagKind } from '../../../shared/types'
import { api, run } from '../lib/api'
import { useToast } from '../lib/app-context'
import { Dialog } from './Dialog'

/** 📎 — opens the SEC filing a number (or filing) came from, in the user's web browser. */
export function Paperclip({
  url,
  note,
  label
}: {
  url: string
  note: string
  label: string
}): React.JSX.Element {
  const toast = useToast()
  return (
    <button
      className="icon-btn clip"
      title={label}
      aria-label={label}
      data-url={url}
      onClick={async () => {
        try {
          await run(api.openExternal(url))
          toast(note)
        } catch {
          toast('Distill could not open that link.')
        }
      }}
    >
      📎
    </button>
  )
}

function factClipNote(f: Fact): string {
  const where = f.urlIsIndex
    ? `Opening the SEC index page for the ${f.form} filed ${formatDate(f.filed)} — click the main document there.`
    : `Opening the ${f.form} filed ${formatDate(f.filed)} on sec.gov.`
  return `${where} Look for “${f.label}”, ${factPeriodInSentence(f)}. Filings often print tables in thousands or millions, so the same number may look shorter there.`
}

export function FactClip({ fact }: { fact: Fact }): React.JSX.Element {
  return (
    <Paperclip
      url={fact.url}
      note={factClipNote(fact)}
      label={`Open the source: ${fact.form} filed ${formatDate(fact.filed)}`}
    />
  )
}

export function CopyButton({ text }: { text: string }): React.JSX.Element {
  const toast = useToast()
  return (
    <button
      className="icon-btn copy"
      title="Copy this number"
      aria-label="Copy this number"
      onClick={async () => {
        try {
          await run(api.copyText(text))
          toast(`Copied ${text}`)
        } catch {
          toast('Could not copy.')
        }
      }}
    >
      Copy
    </button>
  )
}

/**
 * A reported value exactly as filed. `data-fact` holds the SEC source text; the visible number is
 * that same text with only separators, sign, currency and unit words added.
 */
export function FactValue({
  fact,
  flags = [],
  caption,
  size,
  copy = true
}: {
  fact: Fact
  flags?: Flag[]
  caption?: string
  size?: 'big' | 'medium'
  copy?: boolean
}): React.JSX.Element {
  return (
    <span className={size}>
      <span className="value">
        <ValueText fact={fact} />
        <ValueActions fact={fact} flags={flags} copy={copy} />
      </span>
      {caption && <span className="caption">{caption}</span>}
    </span>
  )
}

/** Just the number (and its unit words), as filed. */
export function ValueText({ fact, fit }: { fact: Fact; fit?: boolean }): React.JSX.Element {
  const v = formatValue(fact.val, fact.unit)
  // Very long numbers get a slightly smaller font so they fit their card (display only).
  const fontSize = fit
    ? v.main.length > 18
      ? '1.5rem'
      : v.main.length > 16
        ? '1.75rem'
        : undefined
    : undefined
  return (
    <span title={`${fact.label} — XBRL item ${fact.taxonomy}:${fact.tag}, unit ${fact.unit}`}>
      <span
        className="num"
        data-fact={fact.val}
        data-unit={fact.unit}
        style={fontSize ? { fontSize } : undefined}
      >
        {v.main}
      </span>
      {v.suffix && <span className="unit">{v.suffix}</span>}
    </span>
  )
}

/** 📎, ⚑ and Copy for one value. */
export function ValueActions({
  fact,
  flags = [],
  copy = true
}: {
  fact: Fact
  flags?: Flag[]
  copy?: boolean
}): React.JSX.Element {
  return (
    <span className="actions">
      <FactClip fact={fact} />
      {flags.length > 0 && <FlagButton flags={flags} />}
      {copy && <CopyButton text={formatValue(fact.val, fact.unit).plain} />}
    </span>
  )
}

// ── Flags ─────────────────────────────────────────────────────────

const FLAG_TITLES: Record<FlagKind, string> = {
  mapping: 'Plain-English name',
  'tag-changed': 'Different XBRL items over time',
  'also-reported': 'Also reported as a different number',
  'later-filing': 'A later filing reported a different number',
  'not-reported': 'Not reported',
  'q4-full-year': 'No separate fourth-quarter number',
  'year-to-date': 'Year-to-date figure',
  'unusual-period': 'Unusual period',
  'multiple-values': 'More than one number in this filing',
  'as-of-date': 'Count taken on a different date',
  'ai-choice': 'Chosen by the AI',
  'ai-interpretation': 'AI interpretation'
}

/** Kinds that are background information rather than something to double-check. */
const INFO_KINDS = new Set<FlagKind>(['mapping', 'not-reported'])

export function FlagButton({ flags }: { flags: Flag[] }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const info = flags.every((f) => INFO_KINDS.has(f.kind))
  const label = info ? 'About this item' : 'Why is this flagged?'
  return (
    <>
      <button
        className={`icon-btn flag${info ? ' info' : ''}`}
        title={label}
        aria-label={label}
        data-flags={flags.map((f) => f.kind).join(' ')}
        onClick={() => setOpen(true)}
      >
        ⚑
      </button>
      <Dialog
        open={open}
        title={info ? 'About this item' : 'Please note'}
        onClose={() => setOpen(false)}
      >
        <FlagList flags={flags} />
      </Dialog>
    </>
  )
}

export function FlagList({ flags }: { flags: Flag[] }): React.JSX.Element {
  return (
    <div>
      {flags.map((f, i) => (
        <div key={i} className={`flag-item${INFO_KINDS.has(f.kind) ? ' info' : ''}`}>
          <h3>{FLAG_TITLES[f.kind]}</h3>
          <p>{f.message}</p>
          {f.related?.map((r, j) => (
            <div key={j} className="related">
              <FactValue fact={r} copy={false} />
              <span className="caption">
                {factPeriod(r)} · {r.form} filed {formatDate(r.filed)} · XBRL item {r.taxonomy}:
                {r.tag}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/** An XBRL item name such as us-gaap:NetIncomeLoss, allowed to wrap between words (display only). */
export function TagName({ name }: { name: string }): React.JSX.Element {
  const parts = name.split(/(?<=[a-z0-9:])(?=[A-Z])/)
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <wbr />}
          {p}
        </span>
      ))}
    </>
  )
}
