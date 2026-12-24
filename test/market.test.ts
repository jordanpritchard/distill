import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseJsonKeepingNumberText } from '../src/main/json'
import { QuoteClient } from '../src/main/market/quotes'
import { cleanWatchlist, SettingsStore, type KeyVault } from '../src/main/settings'
import * as history from '../src/renderer/src/lib/history'
import type { Screen } from '../src/renderer/src/lib/history'
import { finnhubSymbol, isTicker, MAX_WATCHLIST, refreshSeconds } from '../src/shared/market'

const KEY = 'test-finnhub-key-123'

function virtualClock(): { now: () => number; sleep: (ms: number) => Promise<void> } {
  let t = 1_000_000
  return {
    now: () => t,
    sleep: async (ms) => {
      t += ms
    }
  }
}

/** A fake Finnhub: answers each request with the next reply and records what was asked. */
function fakeFinnhub(...replies: (Response | Error)[]) {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> })
    const r = replies.shift() ?? new Response('{}', { status: 200 })
    if (r instanceof Error) throw r
    return r
  }) as unknown as typeof fetch
  return { calls, fetchImpl }
}

const json = (body: string, status = 200): Response => new Response(body, { status })

describe('Live prices: reading Finnhub', () => {
  const client = (fetchImpl: typeof fetch, clock = virtualClock()): QuoteClient =>
    new QuoteClient({
      baseURL: 'https://finnhub.test/api/v1',
      fetch: fetchImpl,
      now: clock.now,
      sleep: clock.sleep
    })

  it('keeps every value exactly as Finnhub wrote it', async () => {
    const f = fakeFinnhub(
      json(
        '{"c":271.4900,"d":-1.2,"dp":-0.4400,"h":273.0,"l":270.11,"o":272.5,"pc":272.69,"t":1766512800}'
      )
    )
    const row = await client(f.fetchImpl).quote('AAPL', KEY)
    expect(row).toEqual({
      ticker: 'AAPL',
      problem: null,
      quote: {
        price: '271.4900',
        change: '-1.2',
        changePercent: '-0.4400',
        high: '273.0',
        low: '270.11',
        open: '272.5',
        previousClose: '272.69',
        time: 1766512800 * 1000
      }
    })
  })

  it('sends the key in a header, never in the address, and asks for BRK.B for BRK-B', async () => {
    const f = fakeFinnhub(json('{"c":1,"t":1}'))
    await client(f.fetchImpl).quote('BRK-B', KEY)
    expect(f.calls[0].url).toBe('https://finnhub.test/api/v1/quote?symbol=BRK.B')
    expect(f.calls[0].url).not.toContain(KEY)
    expect(f.calls[0].headers['X-Finnhub-Token']).toBe(KEY)
  })

  it('shows a missing value as missing, never as a made-up number', async () => {
    const f = fakeFinnhub(json('{"c":10.5,"d":null,"dp":null,"pc":10.5}'))
    const row = await client(f.fetchImpl).quote('XYZ', KEY)
    expect(row.quote).toMatchObject({
      price: '10.5',
      change: null,
      changePercent: null,
      time: null
    })
    expect(row.quote?.open).toBeNull()
  })

  it('reports a ticker Finnhub doesn’t know (all zeros) as having no price', async () => {
    const f = fakeFinnhub(json('{"c":0,"d":null,"dp":null,"h":0,"l":0,"o":0,"pc":0,"t":0}'))
    const row = await client(f.fetchImpl).quote('ZZZZ', KEY)
    expect(row).toEqual({
      ticker: 'ZZZZ',
      quote: null,
      problem: 'Finnhub has no price for this ticker.'
    })
  })

  it('turns Finnhub’s answers into plain-English problems', async () => {
    const f = fakeFinnhub(
      json('{"error":"Invalid API key"}', 401),
      json('{"error":"API limit reached"}', 429),
      json('{"error":"You don\'t have access"}', 403),
      json('oops', 500),
      json('not json at all', 200),
      new TypeError('fetch failed')
    )
    const clock = virtualClock()
    const c = client(f.fetchImpl, clock)
    await expect(c.quote('AAPL', KEY)).rejects.toMatchObject({ code: 'bad-key' })
    const limited = c.quote('AAPL', KEY)
    await expect(limited).rejects.toMatchObject({ code: 'rate-limited' })
    await limited.catch((e) => expect(e.retryAt).toBeGreaterThan(clock.now()))
    expect((await c.quote('SHOP', KEY)).problem).toBe(
      'Finnhub’s free plan doesn’t include this stock.'
    )
    await expect(c.quote('AAPL', KEY)).rejects.toMatchObject({ code: 'provider-error' })
    await expect(c.quote('AAPL', KEY)).rejects.toMatchObject({ code: 'provider-error' })
    await expect(c.quote('AAPL', KEY)).rejects.toMatchObject({
      code: 'provider-error',
      message: expect.stringContaining('internet connection')
    })
  })

  it('gives up on a reply that takes too long', async () => {
    const hang = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))
      )) as unknown as typeof fetch
    const c = new QuoteClient({ baseURL: 'https://finnhub.test', fetch: hang, timeoutMs: 20 })
    await expect(c.quote('AAPL', KEY)).rejects.toMatchObject({
      code: 'provider-error',
      message: expect.stringContaining('taking too long')
    })
  })

  it('refuses anything that isn’t a ticker before contacting Finnhub', async () => {
    const f = fakeFinnhub()
    const c = client(f.fetchImpl)
    for (const bad of ['', 'aapl', 'AAPL MSFT', '../x', 'ABCDEFGHIJK', '?symbol=X']) {
      await expect(c.quote(bad, KEY)).rejects.toMatchObject({ code: 'invalid-input' })
    }
    expect(f.calls).toHaveLength(0)
  })

  it('spaces its requests at least 1.2 seconds apart (50 a minute, under the free 60)', async () => {
    const starts: number[] = []
    const clock = virtualClock()
    const fetchImpl = (async () => {
      starts.push(clock.now())
      return json('{"c":1,"t":1}')
    }) as unknown as typeof fetch
    const c = client(fetchImpl, clock)
    await Promise.all(['A', 'B', 'C', 'D'].map((t) => c.quote(t, KEY)))
    expect(starts).toHaveLength(4)
    for (let i = 1; i < starts.length; i++)
      expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(1200)
  })
})

describe('Live prices: helpers', () => {
  it('reads numbers as their exact text', () => {
    expect(parseJsonKeepingNumberText('{"a":0.10,"b":12345678901234567890,"c":"x"}')).toEqual({
      a: '0.10',
      b: '12345678901234567890',
      c: 'x'
    })
    expect(parseJsonKeepingNumberText('{"val":1.50,"n":2}', (k) => k === 'val')).toEqual({
      val: '1.50',
      n: 2
    })
  })

  it('knows tickers and Finnhub’s spelling of share classes', () => {
    expect(['AAPL', 'BRK-B', 'BF.A', 'GOOG'].every(isTicker)).toBe(true)
    expect(['', 'aapl', '-AB', 'A B'].some(isTicker)).toBe(false)
    expect(finnhubSymbol('BRK-B')).toBe('BRK.B')
    expect(finnhubSymbol('AAPL')).toBe('AAPL')
  })

  it('refreshes every 15 seconds, more slowly for long lists, never above 50 calls a minute', () => {
    expect(refreshSeconds(1)).toBe(15)
    expect(refreshSeconds(12)).toBe(15)
    expect(refreshSeconds(MAX_WATCHLIST)).toBe(24)
    for (let n = 1; n <= MAX_WATCHLIST; n++)
      expect((n * 60) / refreshSeconds(n)).toBeLessThanOrEqual(50)
  })
})

describe('Live prices: the key and the list', () => {
  let dir = ''
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))
  const vault = (broken = false): KeyVault => ({
    available: async () => true,
    encrypt: async (s) => Buffer.from(`enc:${Buffer.from(s).toString('hex')}`),
    decrypt: async (b) => {
      if (broken) throw new Error('cannot decrypt')
      return Buffer.from(b.toString().slice(4), 'hex').toString()
    }
  })

  it('stores the Finnhub key encrypted, never shows it to the window, and removes it', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-market-'))
    const file = join(dir, 'settings.json')
    const s = new SettingsStore(file, vault())
    await s.setMarketKey(KEY)
    expect(readFileSync(file, 'utf8')).not.toContain(KEY)
    expect(await new SettingsStore(file, vault()).getMarketKey()).toBe(KEY)
    expect(s.getPublic().hasMarketKey).toBe(true)
    expect(JSON.stringify(s.getPublic())).not.toContain(KEY)
    await s.removeMarketKey()
    expect(s.getPublic().hasMarketKey).toBe(false)
    expect(await new SettingsStore(file, vault()).getMarketKey()).toBeNull()
  })

  it('asks for the Finnhub key again when it cannot be decrypted', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-market-'))
    const file = join(dir, 'settings.json')
    await new SettingsStore(file, vault()).setMarketKey(KEY)
    const s = new SettingsStore(file, vault(true))
    expect(await s.getMarketKey()).toBeNull()
    expect(s.getPublic()).toMatchObject({ hasMarketKey: false, marketKeyNeedsReentry: true })
  })

  it('keeps the list clean: real tickers, no duplicates, at most 20', async () => {
    const item = (ticker: string) => ({ ticker, name: `${ticker} Inc.`, cik: '0000320193' })
    expect(
      cleanWatchlist([
        item('AAPL'),
        item('AAPL'),
        item('bad ticker'),
        { ticker: 'MSFT', name: 'x', cik: 'not-a-cik' },
        null,
        item('BRK-B')
      ])
    ).toEqual([item('AAPL'), item('BRK-B')])
    expect(cleanWatchlist('nonsense')).toEqual([])

    dir = mkdtempSync(join(tmpdir(), 'distill-market-'))
    const file = join(dir, 'settings.json')
    const s = new SettingsStore(file, vault())
    await s.setWatchlist([item('MSFT'), item('AAPL')])
    expect(new SettingsStore(file, vault()).getPublic().watchlist).toEqual([
      item('MSFT'),
      item('AAPL')
    ])
    const tooMany = Array.from({ length: MAX_WATCHLIST + 1 }, (_, i) => item(`T${i}`))
    await expect(s.setWatchlist(tooMany)).rejects.toMatchObject({ code: 'invalid-input' })
    expect(s.getPublic().watchlist).toHaveLength(2)
  })
})

describe('Recently viewed', () => {
  let dir = ''
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))
  it('removes one company with its ✕ and keeps the others, also after a restart', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-recent-'))
    const file = join(dir, 'settings.json')
    const vault: KeyVault = {
      available: async () => true,
      encrypt: async (x) => Buffer.from(x),
      decrypt: async (b) => b.toString()
    }
    const s = new SettingsStore(file, vault)
    const hit = (cik: string, name: string) => ({ cik, name, tickers: [], exchange: '' })
    await s.addRecent(hit('0000320193', 'Apple Inc.'))
    await s.addRecent(hit('0000789019', 'MICROSOFT CORP'))
    await s.removeRecent('0000320193')
    expect(new SettingsStore(file, vault).getPublic().recent.map((r) => r.name)).toEqual([
      'MICROSOFT CORP'
    ])
  })
})

describe('Back button history', () => {
  const home: Screen = { view: 'home' }
  const aapl = (tab: 'overview' | 'ask' | 'all' | 'filings'): Screen => ({
    view: 'company',
    cik: '0000320193',
    name: 'Apple Inc.',
    tab
  })

  it('steps back through pages and tabs like a web browser', () => {
    let s: Screen[] = [home]
    for (const next of [
      aapl('overview'),
      aapl('ask'),
      aapl('filings'),
      { view: 'prices' } as Screen
    ])
      s = history.push(s, next)
    expect(history.current(s)).toEqual({ view: 'prices' })
    s = history.back(s)
    expect(history.current(s)).toEqual(aapl('filings'))
    s = history.back(history.back(s))
    expect(history.current(s)).toEqual(aapl('overview'))
    s = history.back(s)
    expect(history.current(s)).toEqual(home)
    expect(history.back(s)).toBe(s) // nothing before the first page
  })

  it('adds no step for the page you are already on, and keeps at most 50 steps', () => {
    const s = history.push([home], aapl('ask'))
    expect(history.push(s, aapl('ask'))).toBe(s)
    let long: Screen[] = [home]
    for (let i = 0; i < 80; i++) long = history.push(long, i % 2 ? home : { view: 'guide' })
    expect(long).toHaveLength(history.MAX_HISTORY)
  })

  it('"Done" leaves Settings with all its tabs at once', () => {
    let s: Screen[] = [home, aapl('ask')]
    for (const tab of ['api', 'prices', 'about'] as const)
      s = history.push(s, { view: 'settings', tab })
    expect(history.current(history.leave(s))).toEqual(aapl('ask'))
    expect(history.leave([{ view: 'settings', tab: 'api' }])).toEqual([home])
  })

  it('remembers the last company shown, to keep it open behind other pages', () => {
    const s = [home, aapl('all'), { view: 'settings', tab: 'api' } as Screen]
    expect(history.lastCompany(s)).toEqual(aapl('all'))
    expect(history.lastCompany([home])).toBeNull()
  })
})
