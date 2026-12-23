import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DiskCache } from '../src/main/sec/cache'
import { PAUSE_MS, SecClient, buildUserAgent } from '../src/main/sec/client'
import { AppError } from '../src/main/errors'

function virtualClock(): {
  now: () => number
  sleep: (ms: number) => Promise<void>
  advance: (ms: number) => void
} {
  let t = 1_000_000
  return {
    now: () => t,
    sleep: async (ms) => {
      t += ms
    },
    advance: (ms) => {
      t += ms
    }
  }
}

function okResponse(body = '{}'): Response {
  return new Response(body, { status: 200 })
}

function makeClient(
  fetchImpl: typeof fetch,
  clock = virtualClock(),
  ua: string | null = 'Distill/1.0 Test t@e.com'
) {
  const cache = new DiskCache(mkdtempSync(join(tmpdir(), 'distill-test-')))
  const client = new SecClient({
    cache,
    userAgent: () => ua,
    fetchImpl,
    now: clock.now,
    sleep: clock.sleep
  })
  return { client, cache, clock }
}

describe('SecClient rate limit', () => {
  it('never sends more than 5 requests in any 1-second window, one at a time', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const fetchImpl = (async () => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await Promise.resolve()
      inFlight--
      return okResponse()
    }) as unknown as typeof fetch
    const { client } = makeClient(fetchImpl)
    await Promise.all(
      Array.from({ length: 30 }, (_, i) => client.get(`https://data.sec.gov/x${i}.json`, 0))
    )
    expect(client.sentAt).toHaveLength(30)
    expect(maxInFlight).toBe(1)
    for (let i = 1; i < client.sentAt.length; i++) {
      expect(client.sentAt[i] - client.sentAt[i - 1]).toBeGreaterThanOrEqual(200)
    }
    for (let i = 5; i < client.sentAt.length; i++) {
      expect(client.sentAt[i] - client.sentAt[i - 5]).toBeGreaterThanOrEqual(1000)
    }
  })

  it('sends the declared User-Agent', async () => {
    let seen = ''
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      seen = (init.headers as Record<string, string>)['User-Agent']
      return okResponse()
    }) as unknown as typeof fetch
    const { client } = makeClient(fetchImpl)
    await client.get('https://data.sec.gov/a.json', 0)
    expect(seen).toBe('Distill/1.0 Test t@e.com')
  })

  it('refuses to send anything without a name and email', async () => {
    const { client } = makeClient(
      (async () => okResponse()) as unknown as typeof fetch,
      virtualClock(),
      null
    )
    await expect(client.get('https://data.sec.gov/a.json', 0)).rejects.toMatchObject({
      code: 'no-sec-contact'
    })
    expect(client.sentAt).toHaveLength(0)
  })

  it('only talks to sec.gov', async () => {
    const { client } = makeClient((async () => okResponse()) as unknown as typeof fetch)
    await expect(client.get('https://example.com/a.json', 0)).rejects.toBeInstanceOf(AppError)
    await expect(client.get('http://www.sec.gov/a.json', 0)).rejects.toBeInstanceOf(AppError)
  })
})

describe('SecClient pause after 403/429', () => {
  it.each([403, 429])('stops all requests for 10 minutes after %i', async (status) => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      return calls === 1 ? new Response('', { status }) : okResponse()
    }) as unknown as typeof fetch
    const clock = virtualClock()
    const { client } = makeClient(fetchImpl, clock)
    await expect(client.get('https://data.sec.gov/a.json', 0)).rejects.toMatchObject({
      code: 'sec-paused'
    })
    await expect(client.get('https://data.sec.gov/b.json', 0)).rejects.toMatchObject({
      code: 'sec-paused'
    })
    expect(calls).toBe(1)
    clock.advance(9 * 60 * 1000)
    await expect(client.get('https://data.sec.gov/b.json', 0)).rejects.toMatchObject({
      code: 'sec-paused'
    })
    clock.advance(61 * 1000)
    await expect(client.get('https://data.sec.gov/b.json', 0)).resolves.toMatchObject({
      stale: false
    })
    expect(calls).toBe(2)
  })
})

describe('SecClient remembered pause', () => {
  it('keeps honouring a pause from an earlier session, and reports new pauses', async () => {
    const clock = virtualClock()
    const cache = new DiskCache(mkdtempSync(join(tmpdir(), 'distill-test-')))
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      return new Response('', { status: 429 })
    }) as unknown as typeof fetch
    const saved: number[] = []
    const opts = {
      cache,
      userAgent: () => 'Distill/1.0 Test t@e.com',
      fetchImpl,
      now: clock.now,
      sleep: clock.sleep
    }
    const restarted = new SecClient({ ...opts, pausedUntil: clock.now() + 5 * 60_000 })
    await expect(restarted.get('https://data.sec.gov/a.json', 0)).rejects.toMatchObject({
      code: 'sec-paused'
    })
    expect(calls).toBe(0) // nothing was sent during the remembered pause

    const fresh = new SecClient({ ...opts, onPause: (u) => saved.push(u) })
    await expect(fresh.get('https://data.sec.gov/a.json', 0)).rejects.toMatchObject({
      code: 'sec-paused'
    })
    expect(saved).toEqual([clock.now() + PAUSE_MS])

    // A remembered pause longer than one pause period is ignored (e.g. clock changed).
    const odd = new SecClient({ ...opts, pausedUntil: clock.now() + 24 * 60 * 60_000 })
    expect(odd.pausedUntilMs).toBe(0)
  })
})

describe('SecClient cache', () => {
  it('reuses saved data within the TTL and refetches after it', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      return okResponse(`{"n":${calls}}`)
    }) as unknown as typeof fetch
    const clock = virtualClock()
    const { client } = makeClient(fetchImpl, clock)
    const url = 'https://data.sec.gov/a.json'
    expect((await client.get(url, 60_000)).value).toBe('{"n":1}')
    clock.advance(30_000)
    expect((await client.get(url, 60_000)).value).toBe('{"n":1}')
    expect(calls).toBe(1)
    clock.advance(31_000)
    expect((await client.get(url, 60_000)).value).toBe('{"n":2}')
    expect(calls).toBe(2)
  })

  it('shows saved data (marked stale) when the SEC cannot be reached', async () => {
    let fail = false
    const fetchImpl = (async () => {
      if (fail) throw new TypeError('fetch failed')
      return okResponse('{"saved":true}')
    }) as unknown as typeof fetch
    const clock = virtualClock()
    const { client } = makeClient(fetchImpl, clock)
    const url = 'https://data.sec.gov/a.json'
    await client.get(url, 1000)
    fail = true
    clock.advance(5000)
    const r = await client.get(url, 1000)
    expect(r).toMatchObject({ value: '{"saved":true}', stale: true })
  })

  it('does not serve stale data for a 404', async () => {
    const { client } = makeClient(
      (async () => new Response('', { status: 404 })) as unknown as typeof fetch
    )
    await expect(client.get('https://data.sec.gov/missing.json', 0)).rejects.toMatchObject({
      code: 'not-found'
    })
  })

  it('never saves a reply that cannot be read, so a bad download does not stick', async () => {
    const replies = ['<html>Service unavailable</html>', '{"n":1}']
    let calls = 0
    const fetchImpl = (async () => okResponse(replies[calls++])) as unknown as typeof fetch
    const { client } = makeClient(fetchImpl)
    const url = 'https://data.sec.gov/a.json'
    const parse = (b: string): unknown => JSON.parse(b)
    await expect(client.get(url, 60_000, { parse })).rejects.toMatchObject({
      code: 'sec-unreachable'
    })
    // The next try downloads again (nothing was saved) and gets the good copy.
    expect((await client.get(url, 60_000, { parse })).value).toEqual({ n: 1 })
    expect(calls).toBe(2)
  })

  it('shares one download between identical requests made at the same time', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      await new Promise((r) => setTimeout(r, 50)) // a download takes a moment
      return okResponse('{"n":1}')
    }) as unknown as typeof fetch
    const { client } = makeClient(fetchImpl)
    const url = 'https://data.sec.gov/big.json'
    const [a, b] = await Promise.all([client.get(url, 60_000), client.get(url, 60_000)])
    expect(a.value).toBe('{"n":1}')
    expect(b.value).toBe('{"n":1}')
    expect(calls).toBe(1)
  })
})

describe('SecClient time limit', () => {
  it('gives up on a download that never finishes, with a plain message', async () => {
    const fetchImpl = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))
      })) as unknown as typeof fetch
    const cache = new DiskCache(mkdtempSync(join(tmpdir(), 'distill-test-')))
    const client = new SecClient({
      cache,
      userAgent: () => 'Distill/1.0 Test t@e.com',
      fetchImpl,
      timeoutMs: 50
    })
    await expect(client.get('https://data.sec.gov/slow.json', 0)).rejects.toMatchObject({
      code: 'sec-unreachable',
      message: expect.stringContaining('taking too long')
    })
  })
})

describe('buildUserAgent', () => {
  it('needs a name and a valid email', () => {
    expect(buildUserAgent('1.0.0', 'Jane  Smith', 'jane@example.com')).toBe(
      'Distill/1.0.0 Jane Smith jane@example.com'
    )
    expect(buildUserAgent('1.0.0', '', 'jane@example.com')).toBeNull()
    expect(buildUserAgent('1.0.0', 'Jane', 'not-an-email')).toBeNull()
  })

  it('always produces a header Node can send (plain ASCII)', () => {
    expect(buildUserAgent('1.0.0', 'José Ñúñez', 'jn@example.com')).toBe(
      'Distill/1.0.0 Jose Nunez jn@example.com'
    )
    expect(buildUserAgent('1.0.0', 'Jürgen Groß', 'jg@example.de')).toBe(
      'Distill/1.0.0 Jurgen Gross jg@example.de'
    )
    expect(buildUserAgent('1.0.0', '王小明', 'w@example.com')).toBeNull()
    expect(buildUserAgent('1.0.0', 'Ann', 'ann@exämple.com')).toBeNull()
    expect(buildUserAgent('1.0.0', 'Ann', 'a@b@c.com')).toBeNull()
    // macOS often types a curly apostrophe; it becomes a plain one.
    const ua = buildUserAgent('1.0.0', 'Zoë O’Brien–Smith', 'z@example.com')!
    expect(ua).toBe("Distill/1.0.0 Zoe O'Brien-Smith z@example.com")
    expect(() => new Headers({ 'User-Agent': ua })).not.toThrow()
  })
})
