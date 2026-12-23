// Loads a company from SEC (through the rate-limited, cached client) and keeps the parsed model
// for the few most recently opened companies.

import type {
  CompanyData,
  CompanyHit,
  CompanyInfo,
  Fact,
  Filing,
  FilingsPage
} from '../shared/types'
import { AppError } from './errors'
import { TTL } from './sec/cache'
import type { Fetched, SecClient } from './sec/client'
import { parseCompanyFacts } from './sec/facts'
import {
  TICKERS_URL,
  companyFactsUrl,
  isValidCik,
  olderSubmissionsUrl,
  padCik,
  submissionsUrl
} from './sec/links'
import { KEY_METRICS } from './sec/metrics'
import { parseOlderPage, parseSubmissions, type ParsedSubmissions } from './sec/submissions'
import { CompanyModel } from './sec/table'
import { parseTickers, searchCompanies } from './sec/tickers'

const REFRESH_MIN_INTERVAL_MS = 10 * 60 * 1000
const KEEP_IN_MEMORY = 3

export interface LoadedCompany {
  info: CompanyInfo
  model: CompanyModel
  filings: Filing[]
  olderPages: string[]
  olderLoaded: number
  fetchedAt: number
  stale: boolean
}

export class CompanyService {
  private tickers: CompanyHit[] | null = null
  private tickersAt = 0
  private readonly loaded = new Map<string, LoadedCompany>()

  constructor(private readonly sec: SecClient) {}

  async search(query: string): Promise<CompanyHit[]> {
    if (!this.tickers || Date.now() - this.tickersAt > TTL.tickers) {
      const r = await this.sec.get(TICKERS_URL, TTL.tickers, { parse: parseTickers })
      this.tickers = r.value
      this.tickersAt = Date.now()
    }
    return searchCompanies(this.tickers, query)
  }

  private validCik(cik: string): string {
    if (typeof cik !== 'string' || !isValidCik(cik))
      throw new AppError('invalid-input', 'Invalid company number (CIK).')
    return padCik(cik)
  }

  async load(cikIn: string, refresh = false): Promise<CompanyData> {
    const cik = this.validCik(cikIn)
    const prev = this.loaded.get(cik)
    if (prev && !(refresh && Date.now() - prev.fetchedAt > REFRESH_MIN_INTERVAL_MS))
      return this.toData(prev)
    // Refresh = accept saved data only if it is under 10 minutes old, so even repeated
    // refreshes download each file at most once every 10 minutes.
    const ttl = (normal: number): number =>
      refresh ? Math.min(normal, REFRESH_MIN_INTERVAL_MS) : normal

    let subs: Fetched<ParsedSubmissions>
    try {
      subs = await this.sec.get(submissionsUrl(cik), ttl(TTL.filings), { parse: parseSubmissions })
    } catch (err) {
      if (err instanceof AppError && err.code === 'not-found') {
        throw new AppError('not-found', 'The SEC has no company with that number (CIK).')
      }
      throw err
    }
    const parsed = subs.value
    let facts: Fact[] = []
    let factsAt = subs.fetchedAt
    let factsStale = false
    const docs = new Map(parsed.filings.map((f) => [f.accn, f.primaryDocument]))
    try {
      const r = await this.sec.get(companyFactsUrl(cik), ttl(TTL.facts), {
        parse: (b) => parseCompanyFacts(b, docs)
      })
      facts = r.value
      factsAt = r.fetchedAt
      factsStale = r.stale
    } catch (err) {
      // companies without XBRL financial data (e.g. some funds) return 404: show filings only
      if (!(err instanceof AppError && err.code === 'not-found')) throw err
    }
    const reportDates = new Map(
      parsed.filings.filter((f) => f.reportDate).map((f) => [f.accn, f.reportDate])
    )
    const entry: LoadedCompany = {
      info: parsed.info,
      model: new CompanyModel(facts, reportDates),
      filings: parsed.filings,
      olderPages: parsed.olderPages,
      olderLoaded: 0,
      fetchedAt: Math.min(subs.fetchedAt, factsAt),
      stale: subs.stale || factsStale
    }
    this.loaded.delete(cik)
    this.loaded.set(cik, entry)
    while (this.loaded.size > KEEP_IN_MEMORY) this.loaded.delete(this.loaded.keys().next().value!)
    return this.toData(entry)
  }

  /** The company in memory, reloaded (normally from the saved copy) if it was dropped to save memory. */
  async get(cikIn: string): Promise<LoadedCompany> {
    const cik = this.validCik(cikIn)
    if (!this.loaded.has(cik)) await this.load(cik)
    const c = this.loaded.get(cik)!
    this.loaded.delete(cik)
    this.loaded.set(cik, c) // most recently used is kept longest
    return c
  }

  private toData(c: LoadedCompany): CompanyData {
    const m = c.model
    return {
      info: c.info,
      cards: m.cards(),
      annual: m.table('By year', KEY_METRICS, m.annualColumns().slice(-5)),
      quarterly: m.table('By quarter', KEY_METRICS, m.quarterColumns().slice(-8)),
      concepts: m.concepts(),
      fetchedAt: c.fetchedAt,
      stale: c.stale
    }
  }

  async filings(cikIn: string, loadMore: boolean): Promise<FilingsPage> {
    const c = await this.get(cikIn)
    if (loadMore && c.olderLoaded < c.olderPages.length) {
      const name = c.olderPages[c.olderLoaded]
      const r = await this.sec.get(olderSubmissionsUrl(name), TTL.olderFilings, {
        parse: (b) => parseOlderPage(b, c.info.cik)
      })
      c.filings = [...c.filings, ...r.value]
      c.olderLoaded++
    }
    return {
      filings: c.filings,
      olderPagesRemaining: c.olderPages.length - c.olderLoaded,
      fetchedAt: c.fetchedAt,
      stale: c.stale
    }
  }

  async history(cikIn: string, key: string): Promise<Fact[]> {
    if (typeof key !== 'string' || !/^[a-z-]+:[A-Za-z0-9_]+$/.test(key))
      throw new AppError('invalid-input', 'Invalid item.')
    return (await this.get(cikIn)).model.history(key)
  }
}
