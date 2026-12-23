import { afterEach, describe, expect, it, vi } from 'vitest'
import { ask } from '../src/main/ai/ask'
import { buildInterpretMessage, parseInterpretation } from '../src/main/ai/interpret'
import { PlanError, validatePlan } from '../src/main/ai/plan'
import { complete } from '../src/main/ai/providers'
import { PROVIDER_BY_ID, PROVIDERS } from '../src/shared/models'
import type { ProviderId } from '../src/shared/types'
import { appearsVerbatim, loadCompany } from './helpers'

const PLAN = {
  request: 'financial_data',
  items: ['revenue'],
  period: 'annual',
  lastN: 5,
  fromYear: null,
  toYear: null,
  formTypes: [],
  cannotAnswerReason: null
}
const PLAN_TEXT = JSON.stringify(PLAN)

interface Captured {
  url: string
  headers: Record<string, string>
  body: Record<string, unknown>
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-should-retry': 'false', ...headers }
  })
}

function successBody(provider: ProviderId, text: string): unknown {
  const spec = PROVIDER_BY_ID.get(provider)!
  switch (spec.api) {
    case 'anthropic':
      return {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: spec.model,
        content: [{ type: 'text', text }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 }
      }
    case 'openai-responses':
      return {
        id: 'resp_1',
        object: 'response',
        created_at: 0,
        status: 'completed',
        model: spec.model,
        output: [
          {
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [{ type: 'output_text', text, annotations: [] }]
          }
        ]
      }
    case 'gemini':
      return {
        candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }]
      }
    default:
      return {
        id: 'c1',
        object: 'chat.completion',
        created: 0,
        model: spec.model,
        choices: [
          { index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }
        ]
      }
  }
}

function fakeServer(respond: (c: Captured) => Response): {
  fetchImpl: typeof fetch
  calls: Captured[]
} {
  const calls: Captured[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init)
    const headers: Record<string, string> = {}
    req.headers.forEach((v, k) => (headers[k] = v))
    const text = await req.text()
    const c = { url: req.url, headers, body: text ? JSON.parse(text) : {} }
    calls.push(c)
    return respond(c)
  }) as typeof fetch
  return { fetchImpl, calls }
}

afterEach(() => vi.unstubAllGlobals())

async function run(provider: ProviderId, respond: (c: Captured) => Response) {
  const spec = PROVIDER_BY_ID.get(provider)!
  const server = fakeServer(respond)
  vi.stubGlobal('fetch', server.fetchImpl) // Gemini's SDK uses the global fetch
  const out = await complete(
    spec,
    {
      apiKey: 'test-key-123',
      azureEndpoint: 'https://myres.openai.azure.com',
      fetchImpl: server.fetchImpl
    },
    { system: 'SYS', user: 'USER', schema: { type: 'object' }, schemaName: 'distill_query_plan' }
  )
  return { out, calls: server.calls, spec }
}

describe('each provider gets the hard-coded model and a structured-output request', () => {
  it('Claude', async () => {
    const { out, calls } = await run('anthropic', () => json(successBody('anthropic', PLAN_TEXT)))
    expect(out).toBe(PLAN_TEXT)
    const c = calls[0]
    expect(c.url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/)
    expect(c.headers['authorization']).toBe('Bearer test-key-123') // SDK 1.x sends API keys as a bearer token
    expect(c.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01')
    expect(c.body.model).toBe('claude-opus-5-5')
    expect(c.body.fallbacks).toEqual([{ model: 'claude-opus-4-8' }])
    expect(c.body.output_config).toEqual({
      effort: 'medium',
      format: { type: 'json_schema', schema: { type: 'object' } }
    })
    expect(c.body.system).toBe('SYS')
  })

  it.each([
    ['openai', 'https://api.openai.com/v1/responses', 'gpt-6.2-sol'],
    ['xai', 'https://api.grok.com/v1/responses', 'grok-4.7'],
    ['azure', 'https://myres.openai.azure.com/openai/v1/responses', 'gpt-6.2-sol']
  ] as const)('%s (Responses API, strict JSON schema)', async (id, url, model) => {
    const { out, calls } = await run(id, () => json(successBody(id, PLAN_TEXT)))
    expect(out).toBe(PLAN_TEXT)
    const c = calls[0]
    expect(c.url).toBe(url)
    expect(c.headers['authorization']).toBe('Bearer test-key-123')
    if (id === 'azure') expect(c.headers['api-key']).toBe('test-key-123')
    expect(c.body.model).toBe(model)
    expect(c.body.text).toEqual({
      format: {
        type: 'json_schema',
        name: 'distill_query_plan',
        schema: { type: 'object' },
        strict: true
      }
    })
  })

  it('Mistral (chat, json_schema)', async () => {
    const { calls } = await run('mistral', () => json(successBody('mistral', PLAN_TEXT)))
    expect(calls[0].url).toBe('https://api.mistral.ai/v1/chat/completions')
    expect(calls[0].body.model).toBe('mistral-large-4-0')
    expect(calls[0].body.response_format).toMatchObject({
      type: 'json_schema',
      json_schema: { strict: true }
    })
  })

  it('DeepSeek (chat, json_object with the schema in the prompt)', async () => {
    const { calls } = await run('deepseek', () => json(successBody('deepseek', PLAN_TEXT)))
    expect(calls[0].url).toBe('https://api.deepseek.com/chat/completions')
    expect(calls[0].body.model).toBe('deepseek-v4-pro')
    expect(calls[0].body.response_format).toEqual({ type: 'json_object' })
    const sys = (calls[0].body.messages as { content: string }[])[0].content
    expect(sys).toContain('json')
    expect(sys).toContain('{"type":"object"}')
  })

  it('Gemini (responseJsonSchema)', async () => {
    const { out, calls } = await run('gemini', () => json(successBody('gemini', PLAN_TEXT)))
    expect(out).toBe(PLAN_TEXT)
    expect(calls[0].url).toContain('generativelanguage.googleapis.com')
    expect(calls[0].url).toContain('models/gemini-helium:generateContent')
    expect(calls[0].headers['x-goog-api-key']).toBe('test-key-123')
    const gen = calls[0].body.generationConfig as Record<string, unknown>
    expect(gen.responseMimeType).toBe('application/json')
    expect(gen.responseJsonSchema).toEqual({ type: 'object' })
  })

  it('every provider in the list has a model and a key page', () => {
    for (const p of PROVIDERS) {
      expect(p.model).toMatch(/^[a-z0-9.-]+$/)
      expect(p.keyPage).toMatch(/^https:\/\//)
      expect(p.steps.length).toBeGreaterThan(2)
    }
  })
})

describe('provider errors become plain-English messages', () => {
  it.each([
    ['anthropic', 401, {}, 'bad-key'],
    ['anthropic', 402, {}, 'out-of-credits'],
    [
      'anthropic',
      400,
      { error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } },
      'out-of-credits'
    ],
    ['anthropic', 404, {}, 'model-retired'],
    ['openai', 429, { error: { code: 'insufficient_quota', message: 'quota' } }, 'out-of-credits'],
    [
      'openai',
      429,
      { error: { code: 'rate_limit_exceeded', message: 'slow down' } },
      'rate-limited'
    ],
    ['openai', 401, { error: { message: 'bad key' } }, 'bad-key'],
    ['mistral', 402, { message: 'no credit' }, 'out-of-credits'],
    ['deepseek', 402, { error: { message: 'Insufficient Balance' } }, 'out-of-credits'],
    [
      'gemini',
      429,
      {
        error: {
          code: 429,
          message: 'You exceeded your current quota',
          status: 'RESOURCE_EXHAUSTED'
        }
      },
      'rate-limited'
    ],
    [
      'gemini',
      429,
      {
        error: {
          code: 429,
          message: 'Quota exceeded for metric: GenerateRequestsPerDayPerProjectPerModel-FreeTier',
          status: 'RESOURCE_EXHAUSTED'
        }
      },
      'out-of-credits'
    ],
    [
      'gemini',
      402,
      { error: { code: 402, message: 'Prepay credits depleted', status: 'FAILED_PRECONDITION' } },
      'out-of-credits'
    ],
    [
      'openai',
      403,
      {
        error: {
          code: 'unsupported_country_region_territory',
          message: 'Country, region, or territory not supported'
        }
      },
      'provider-error'
    ],
    [
      'xai',
      403,
      {
        code: 'forbidden',
        error: 'Your team does not have any credits yet. Purchase credits to use the API.'
      },
      'out-of-credits'
    ],
    ['xai', 403, { error: 'Incorrect API key provided' }, 'bad-key'],
    [
      'azure',
      404,
      {
        error: {
          code: 'DeploymentNotFound',
          message: 'The API deployment for this resource does not exist.'
        }
      },
      'invalid-input'
    ],
    [
      'anthropic',
      429,
      {
        type: 'error',
        error: { type: 'rate_limit_error', message: 'This request would exceed your rate limit' }
      },
      'rate-limited'
    ],
    [
      'gemini',
      400,
      { error: { code: 400, message: 'API key not valid', status: 'INVALID_ARGUMENT' } },
      'bad-key'
    ]
  ] as const)('%s %i -> %s', async (id, status, body, code) => {
    await expect(run(id, () => json(body, status))).rejects.toMatchObject({ code })
  })
})

describe('plan validation (hostile or sloppy AI output)', () => {
  const { model } = loadCompany('aapl')
  const has = (k: string) => model.hasConcept(k)

  it('accepts a good plan, also inside a code fence', () => {
    expect(validatePlan(PLAN_TEXT, has).plan.items).toEqual(['revenue'])
    expect(validatePlan('```json\n' + PLAN_TEXT + '\n```', has).plan.items).toEqual(['revenue'])
  })
  it('drops items the company does not report, keeps the rest', () => {
    const r = validatePlan(
      JSON.stringify({ ...PLAN, items: ['revenue', 'us-gaap:MadeUpThing', '../../etc'] }),
      has
    )
    expect(r.plan.items).toEqual(['revenue'])
    expect(r.dropped).toEqual(['us-gaap:MadeUpThing', '../../etc'])
  })
  it('rejects a plan with no real items, extra fields, or free text', () => {
    expect(() => validatePlan(JSON.stringify({ ...PLAN, items: ['us-gaap:Nope'] }), has)).toThrow(
      PlanError
    )
    expect(() =>
      validatePlan(JSON.stringify({ ...PLAN, answer: 'Revenue was $416B' }), has)
    ).toThrow(PlanError)
    expect(() => validatePlan('Revenue was 416 billion', has)).toThrow(PlanError)
    expect(() => validatePlan(JSON.stringify({ ...PLAN, lastN: 5000 }), has)).toThrow(PlanError)
  })
})

describe('ask() end to end with a fake Claude', () => {
  const company = loadCompany('aapl')
  const spec = PROVIDER_BY_ID.get('anthropic')!
  const base = {
    spec,
    model: company.model,
    info: {
      cik: '0000320193',
      name: 'Apple Inc.',
      tickers: ['AAPL'],
      exchanges: ['Nasdaq'],
      sicDescription: '',
      fiscalYearEnd: '0926',
      stateOfIncorporation: '',
      category: '',
      filesTenK: true
    },
    filings: [],
    question: 'How has revenue moved year over year?',
    allowInterpretation: false,
    today: '2026-12-21'
  }

  it('returns verbatim values for the last 5 years; no AI text reaches the screen', async () => {
    const server = fakeServer(() => json(successBody('anthropic', PLAN_TEXT)))
    const r = await ask({ ...base, ctx: { apiKey: 'k', fetchImpl: server.fetchImpl } })
    expect(r.table?.columns).toHaveLength(5)
    expect(r.table?.rows[0].id).toBe('revenue')
    for (const cell of r.table!.rows[0].cells) {
      expect(cell.fact).not.toBeNull()
      expect(appearsVerbatim(company.factsText, cell.fact!)).toBe(true)
    }
    expect(r.message).toBeNull()
    expect(r.interpretation).toBeNull()
    // the prompt carried the company's item list and the question, and nothing from filings' text
    const userMsg = (server.calls[0].body.messages as { content: string }[])[0].content
    expect(userMsg).toContain('us-gaap:NetIncomeLoss')
    expect(userMsg).toContain('How has revenue moved year over year?')
  })

  it('retries once when the AI returns something invalid, then succeeds', async () => {
    let n = 0
    const server = fakeServer(() =>
      json(successBody('anthropic', n++ === 0 ? 'not json' : PLAN_TEXT))
    )
    const r = await ask({ ...base, ctx: { apiKey: 'k', fetchImpl: server.fetchImpl } })
    expect(server.calls).toHaveLength(2)
    expect(r.table?.rows).toHaveLength(1)
    const second = (server.calls[1].body.messages as { content: string }[])[0].content
    expect(second).toContain('previous plan had a problem')
  })

  it('gives up with a plain message after two invalid replies', async () => {
    const server = fakeServer(() => json(successBody('anthropic', '{"oops":1}')))
    await expect(
      ask({ ...base, ctx: { apiKey: 'k', fetchImpl: server.fetchImpl } })
    ).rejects.toMatchObject({
      code: 'bad-ai-output'
    })
  })

  it('cannot_answer shows Distill’s own message', async () => {
    const plan = {
      ...PLAN,
      request: 'cannot_answer',
      items: [],
      cannotAnswerReason: 'not_in_sec_data'
    }
    const server = fakeServer(() => json(successBody('anthropic', JSON.stringify(plan))))
    const r = await ask({ ...base, ctx: { apiKey: 'k', fetchImpl: server.fetchImpl } })
    expect(r.table).toBeNull()
    expect(r.message).toContain('not part of SEC filing data')
  })

  it('interpretation: placeholders become verbatim values; typed digits are flagged', async () => {
    let n = 0
    const server = fakeServer(() =>
      json(
        successBody(
          'anthropic',
          n++ === 0
            ? PLAN_TEXT
            : 'Revenue went from {{f1}} in {{p1}} to {{f5}} in {{p5}}, roughly 15% higher.'
        )
      )
    )
    const r = await ask({
      ...base,
      allowInterpretation: true,
      ctx: { apiKey: 'k', fetchImpl: server.fetchImpl }
    })
    const parts = r.interpretation!
    const factParts = parts.filter((p) => p.type === 'fact')
    expect(factParts).toHaveLength(2)
    factParts.forEach((p) => expect(appearsVerbatim(company.factsText, p.fact!)).toBe(true))
    expect(parts.filter((p) => p.type === 'unverified').map((p) => p.text)).toEqual(['15%'])
  })
})

describe('parseInterpretation', () => {
  it('treats unknown placeholders as unverified', () => {
    const { model } = loadCompany('aapl')
    const t = model.table('x', [], model.annualColumns().slice(-2))
    const { facts, periods } = buildInterpretMessage('q', t)
    const parts = parseInterpretation('See {{f99}} and 2025.', facts, periods)
    expect(parts.filter((p) => p.type === 'unverified').map((p) => p.text)).toEqual([
      '{{f99}}',
      '2025'
    ])
  })

  it('flags numbers in other scripts and numbers written as words', () => {
    const { model } = loadCompany('aapl')
    const t = model.table('x', [], model.annualColumns().slice(-2))
    const { facts, periods } = buildInterpretMessage('q', t)
    const text =
      'Sales were up ２５％, about ½ more, then doubled to three billion; ٣٤ units, 12 % margin, a twofold rise. Someone said so.'
    const flagged = parseInterpretation(text, facts, periods)
      .filter((p) => p.type === 'unverified')
      .map((p) => p.text)
    expect(flagged).toEqual(['２５％', '½', 'doubled', 'three', 'billion', '٣٤', '12 %', 'twofold'])
    // Plain prose without quantities is left alone.
    const plain = parseInterpretation(
      'Revenue was higher in {{p2}} than in {{p1}}.',
      facts,
      periods
    )
    expect(plain.some((p) => p.type === 'unverified')).toBe(false)
  })
})
