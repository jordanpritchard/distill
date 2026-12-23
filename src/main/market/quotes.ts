import { z } from 'zod'
import { finnhubSymbol, isTicker, MARKET } from '../../shared/market'
import type { QuoteRow } from '../../shared/types'
import { AppError } from '../errors'
import { parseJsonKeepingNumberText } from '../json'

export const QUOTE_TIMEOUT_MS = 15_000
/** One call every 1.2 s at most = 50 a minute, under Finnhub's free 60 (see MARKET.callsPerMinute). */
export const QUOTE_MIN_INTERVAL_MS = 60_000 / MARKET.callsPerMinute

// After parseJsonKeepingNumberText every number is a string holding Finnhub's exact digits.
const value = z.string().nullable().optional()
const RawQuote = z.object({
  c: value,
  d: value,
  dp: value,
  h: value,
  l: value,
  o: value,
  pc: value,
  t: value
})

export interface QuoteClientOptions {
  baseURL?: string
  fetch?: typeof fetch
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  minIntervalMs?: number
  timeoutMs?: number
}

/** Asks Finnhub for prices, one request at a time and spaced out, with the user's own key. */
export class QuoteClient {
  private readonly baseURL: string
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly minIntervalMs: number
  private readonly timeoutMs: number
  private queue: Promise<void> = Promise.resolve()
  private lastStart = Number.NEGATIVE_INFINITY

  constructor(opts: QuoteClientOptions = {}) {
    this.baseURL = opts.baseURL ?? MARKET.baseURL
    this.fetchImpl = opts.fetch ?? fetch
    this.now = opts.now ?? Date.now
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    this.minIntervalMs = opts.minIntervalMs ?? QUOTE_MIN_INTERVAL_MS
    this.timeoutMs = opts.timeoutMs ?? QUOTE_TIMEOUT_MS
  }

  /** The latest price for one ticker, exactly as Finnhub sent it. */
  quote(ticker: string, key: string): Promise<QuoteRow> {
    if (!isTicker(ticker)) {
      return Promise.reject(new AppError('invalid-input', 'That isn’t a stock ticker.'))
    }
    const run = this.queue.then(() => this.fetchQuote(ticker, key))
    this.queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private async fetchQuote(ticker: string, key: string): Promise<QuoteRow> {
    const wait = this.lastStart + this.minIntervalMs - this.now()
    if (wait > 0) await this.sleep(wait)
    this.lastStart = this.now()

    const url = `${this.baseURL}/quote?symbol=${encodeURIComponent(finnhubSymbol(ticker))}`
    const signal = AbortSignal.timeout(this.timeoutMs) // covers the whole reply, body included
    let res: Response
    let body: string
    try {
      // The key goes in a header, never in the address.
      res = await this.fetchImpl(url, { headers: { 'X-Finnhub-Token': key }, signal })
      body = await res.text()
    } catch {
      throw new AppError(
        'provider-error',
        signal.aborted
          ? 'Finnhub is taking too long to answer. Distill will try again shortly.'
          : 'Distill couldn’t reach Finnhub. Please check your internet connection; Distill will keep trying.'
      )
    }

    if (res.status === 401) {
      throw new AppError(
        'bad-key',
        'Finnhub didn’t accept the key. Please check it in Settings → Stock prices.'
      )
    }
    if (res.status === 429) {
      throw new AppError(
        'rate-limited',
        'Finnhub’s free limit was reached for the moment (the key may also be in use somewhere else). Distill will try again shortly.',
        { retryAt: this.now() + 60_000 }
      )
    }
    if (res.status === 403) {
      return { ticker, quote: null, problem: 'Finnhub’s free plan doesn’t include this stock.' }
    }
    if (!res.ok) {
      throw new AppError(
        'provider-error',
        `Finnhub answered with an error (${res.status}). Distill will try again shortly.`
      )
    }

    let raw: z.infer<typeof RawQuote>
    try {
      raw = RawQuote.parse(parseJsonKeepingNumberText(body))
    } catch {
      throw new AppError(
        'provider-error',
        'Finnhub sent a reply Distill couldn’t read. Distill will try again shortly.'
      )
    }
    const t = raw.t ?? null
    // Finnhub answers a ticker it doesn't know with zeros: price 0 at time 0.
    if (!raw.c || (raw.c === '0' && (t === null || t === '0'))) {
      return { ticker, quote: null, problem: 'Finnhub has no price for this ticker.' }
    }
    return {
      ticker,
      quote: {
        price: raw.c,
        change: raw.d ?? null,
        changePercent: raw.dp ?? null,
        previousClose: raw.pc ?? null,
        open: raw.o ?? null,
        high: raw.h ?? null,
        low: raw.l ?? null,
        time: t !== null && /^\d{1,12}$/.test(t) && t !== '0' ? Number(t) * 1000 : null
      },
      problem: null
    }
  }
}
