import { AppError } from '../errors'
import type { DiskCache } from './cache'

/**
 * SEC fair-access policy (sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data):
 *  - no more than 10 requests per second
 *  - declare a User-Agent with a name and contact email
 *  - over-limit traffic is limited until it stays under the threshold for 10 minutes
 * Distill sends one request at a time, at most 5 per second (half the limit), and if SEC
 * ever answers 403/429 it stops asking for 10 minutes.
 */
export const MIN_INTERVAL_MS = 200 // => at most 5 requests per second
export const PAUSE_MS = 10 * 60 * 1000

const ALLOWED_HOSTS = new Set(['www.sec.gov', 'data.sec.gov'])

/** How long one SEC download may take before Distill gives up (large companies' data is ~50 MB). */
export const REQUEST_TIMEOUT_MS = 3 * 60 * 1000

export interface Fetched<T = string> {
  value: T
  fetchedAt: number
  stale: boolean // true when SEC could not be reached and an older saved copy is returned
}

export interface GetOptions<T> {
  /** Reads the reply. A reply that can't be read is never saved, so a bad download can't stick. */
  parse?: (body: string) => T
}

export interface SecClientOptions {
  cache: DiskCache
  userAgent: () => string | null
  minIntervalMs?: number
  pauseMs?: number
  fetchImpl?: typeof fetch
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  timeoutMs?: number
  /** A pause still running from an earlier session (ms since epoch), so quitting Distill doesn't end it. */
  pausedUntil?: number
  /** Called when the SEC asks Distill to pause, so the pause can be remembered. */
  onPause?: (until: number) => void
}

export class SecClient {
  private readonly cache: DiskCache
  private readonly userAgent: () => string | null
  private readonly minIntervalMs: number
  private readonly pauseMs: number
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly timeoutMs: number
  private readonly onPause?: (until: number) => void
  private queue: Promise<void> = Promise.resolve()
  /** Downloads in progress, so two requests for the same address share one download. */
  private readonly inflight = new Map<string, Promise<string>>()
  private lastStart = Number.NEGATIVE_INFINITY
  private pausedUntil = 0
  /** Timestamps of every request actually sent (used by tests to prove the rate). */
  readonly sentAt: number[] = []

  constructor(opts: SecClientOptions) {
    this.cache = opts.cache
    this.userAgent = opts.userAgent
    this.minIntervalMs = opts.minIntervalMs ?? MIN_INTERVAL_MS
    this.pauseMs = opts.pauseMs ?? PAUSE_MS
    this.fetchImpl = opts.fetchImpl ?? fetch
    this.now = opts.now ?? Date.now
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    this.timeoutMs = opts.timeoutMs ?? REQUEST_TIMEOUT_MS
    this.onPause = opts.onPause
    // Never trust a remembered pause longer than one pause period (e.g. after a clock change).
    const remembered = opts.pausedUntil ?? 0
    if (remembered > this.now() && remembered <= this.now() + this.pauseMs)
      this.pausedUntil = remembered
  }

  /** Paused until (ms since epoch), or 0. */
  get pausedUntilMs(): number {
    return this.pausedUntil > this.now() ? this.pausedUntil : 0
  }

  /**
   * Returns SEC's reply, read by `opts.parse` (default: the text itself). Uses the saved copy if it
   * is younger than `ttlMs` (or if SEC can't be reached right now and any saved copy exists).
   */
  async get<T = string>(url: string, ttlMs: number, opts: GetOptions<T> = {}): Promise<Fetched<T>> {
    assertSecUrl(url)
    const parse = opts.parse ?? ((b: string) => b as T)
    const cached = await this.cache.get(url)
    const fromCache = (stale: boolean): Fetched<T> | null => {
      try {
        return cached ? { value: parse(cached.body), fetchedAt: cached.fetchedAt, stale } : null
      } catch {
        return null // a damaged saved copy is treated as missing
      }
    }
    if (cached && this.now() - cached.fetchedAt < ttlMs) {
      const hit = fromCache(false)
      if (hit) return hit
    }
    try {
      const body = await this.download(url)
      let value: T
      try {
        value = parse(body)
      } catch {
        throw new AppError(
          'sec-unreachable',
          'The SEC sent an incomplete reply. Please try again in a few minutes.'
        )
      }
      const fetchedAt = this.now()
      await this.cache.put(url, body, fetchedAt)
      return { value, fetchedAt, stale: false }
    } catch (err) {
      const canFallBack =
        err instanceof AppError && (err.code === 'sec-paused' || err.code === 'sec-unreachable')
      const old = canFallBack ? fromCache(true) : null
      if (old) return old
      throw err
    }
  }

  private download(url: string): Promise<string> {
    let p = this.inflight.get(url)
    if (!p) {
      p = this.enqueue(() => this.fetchWithRetry(url)).finally(() => this.inflight.delete(url))
      this.inflight.set(url, p)
    }
    return p
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task)
    this.queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private pausedError(): AppError {
    return new AppError(
      'sec-paused',
      'The SEC asked Distill to slow down, so Distill is waiting 10 minutes before asking again, as the SEC requires. Data you already opened still works.',
      { retryAt: this.pausedUntil }
    )
  }

  private async fetchWithRetry(url: string): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      if (this.now() < this.pausedUntil) throw this.pausedError()
      const ua = this.userAgent()
      if (!ua) {
        throw new AppError(
          'no-sec-contact',
          'The SEC asks every app to include a name and email with its requests. Please add yours in Settings → SEC Access.'
        )
      }
      const wait = this.lastStart + this.minIntervalMs - this.now()
      if (wait > 0) await this.sleep(wait)
      this.lastStart = this.now()
      this.sentAt.push(this.lastStart)

      // The time limit covers the whole download, including the body.
      const signal = AbortSignal.timeout(this.timeoutMs)
      let res: Response
      let body: string | null = null
      try {
        res = await this.fetchImpl(url, { headers: { 'User-Agent': ua }, signal })
        if (res.ok) body = await res.text()
      } catch {
        if (attempt < 2 && !signal.aborted) {
          await this.sleep(1000 * (attempt + 1))
          continue
        }
        throw new AppError(
          'sec-unreachable',
          signal.aborted
            ? 'The SEC website is taking too long to answer. Please try again in a few minutes.'
            : "Distill couldn't reach the SEC website. Please check your internet connection and try again."
        )
      }
      if (body !== null) return body
      if (res.status === 403 || res.status === 429) {
        this.pausedUntil = this.now() + this.pauseMs
        this.onPause?.(this.pausedUntil)
        throw this.pausedError()
      }
      if (res.status === 404) {
        throw new AppError('not-found', 'The SEC has no record at that address.')
      }
      if (res.status >= 500 && attempt < 2) {
        await this.sleep(2000 * (attempt + 1))
        continue
      }
      throw new AppError(
        'sec-unreachable',
        `The SEC website returned an error (${res.status}). Please try again in a few minutes.`
      )
    }
  }
}

export function assertSecUrl(url: string): void {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    throw new AppError('invalid-input', 'Invalid address.')
  }
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) {
    throw new AppError('invalid-input', 'Distill only requests data from sec.gov.')
  }
}

/** "Distill/1.0 Jane Smith jane@example.com" — SEC asks for a name and an email. */
export function buildUserAgent(version: string, name: string, email: string): string | null {
  const n = plainName(name)
  const e = email.trim()
  if (!n || !isEmail(e)) return null
  return `Distill/${version} ${n} ${e}`
}

/** Email in plain ASCII (HTTP headers accept nothing else). */
export function isEmail(s: string): boolean {
  const t = s.trim()
  return /^[\x21-\x7E]+$/.test(t) && /^[^@]+@[^@]+\.[^@]+$/.test(t)
}

const SPECIAL_LETTERS: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  Æ: 'AE',
  ø: 'o',
  Ø: 'O',
  œ: 'oe',
  Œ: 'OE',
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  þ: 'th',
  Þ: 'Th',
  ı: 'i',
  '‘': "'",
  '’': "'",
  '‐': '-',
  '–': '-',
  '—': '-'
}
const SPECIAL_RE = new RegExp(`[${Object.keys(SPECIAL_LETTERS).join('')}]`, 'g')

/**
 * The name as plain ASCII, because HTTP headers accept nothing else: accents are dropped
 * ("José" → "Jose"). Returns '' if the name still has other characters (e.g. non-Latin script).
 */
export function plainName(name: string): string {
  const n = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(SPECIAL_RE, (c) => SPECIAL_LETTERS[c] ?? c)
    .trim()
    .replace(/\s+/g, ' ')
  return /^[\x20-\x7E]+$/.test(n) ? n : ''
}
