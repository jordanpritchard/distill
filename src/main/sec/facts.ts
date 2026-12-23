import type { Fact } from '../../shared/types'
import { parseJsonKeepingNumberText } from '../json'
import { filingUrl, padCik } from './links'

/** Keeps every "val" as the exact characters SEC sent (e.g. "0.10" stays "0.10"). */
export function parseJsonLossless(text: string): unknown {
  return parseJsonKeepingNumberText(text, (key) => key === 'val')
}

interface RawFact {
  start?: string
  end?: string
  val?: string
  accn?: string
  fy?: number | null
  fp?: string | null
  form?: string
  filed?: string
  frame?: string
}

interface RawCompanyFacts {
  cik: number
  entityName: string
  facts: Record<string, Record<string, { label: string | null; units: Record<string, RawFact[]> }>>
}

/**
 * Flattens SEC companyfacts into Fact[]. `primaryDocs` maps accession -> main document file
 * name (from the submissions data) so paperclips can open the document itself.
 */
export function parseCompanyFacts(text: string, primaryDocs: Map<string, string>): Fact[] {
  const data = parseJsonLossless(text) as RawCompanyFacts
  const cik = padCik(String(data.cik))
  const links = new Map<string, { url: string; isIndex: boolean }>()
  const linkFor = (accn: string): { url: string; isIndex: boolean } => {
    let l = links.get(accn)
    if (!l) {
      l = filingUrl(cik, accn, primaryDocs.get(accn))
      links.set(accn, l)
    }
    return l
  }
  const out: Fact[] = []
  for (const [taxonomy, concepts] of Object.entries(data.facts ?? {})) {
    for (const [tag, concept] of Object.entries(concepts)) {
      const label = concept.label ?? tag
      for (const [unit, facts] of Object.entries(concept.units ?? {})) {
        for (const f of facts) {
          if (typeof f.val !== 'string' || !f.end || !f.accn) continue
          const link = linkFor(f.accn)
          out.push({
            taxonomy,
            tag,
            label,
            unit,
            start: f.start ?? null,
            end: f.end,
            val: f.val,
            accn: f.accn,
            fy: f.fy ?? null,
            fp: f.fp ?? null,
            form: f.form ?? '',
            filed: f.filed ?? '',
            frame: f.frame ?? null,
            url: link.url,
            urlIsIndex: link.isIndex
          })
        }
      }
    }
  }
  return out
}
