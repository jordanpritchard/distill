import { describe, expect, it } from 'vitest'
import { createChatStore, MAX_TURNS } from '../src/renderer/src/lib/chat'
import type { AppErrorShape, AskResult } from '../src/shared/types'

const AAPL = '0000320193'
const MSFT = '0000789019'

function answer(question: string): AskResult {
  return {
    question,
    plan: null,
    choices: [`Chose data for: ${question}`],
    droppedItems: [],
    droppedOther: 0,
    table: null,
    filings: null,
    message: null,
    interpretation: null,
    interpretationError: null,
    provider: 'Test AI',
    model: 'test-model'
  } as unknown as AskResult
}

/** A store whose AI answers only when the test says so. */
function controlledStore() {
  const pending: {
    cik: string
    question: string
    allow: boolean
    settle: (r: AskResult | Error) => void
  }[] = []
  const store = createChatStore(
    (cik, question, allow) =>
      new Promise<AskResult>((resolve, reject) =>
        pending.push({
          cik,
          question,
          allow,
          settle: (r) => (r instanceof Error ? reject(r) : resolve(r))
        })
      ),
    (e): AppErrorShape => ({ code: 'provider-error', message: (e as Error).message })
  )
  return { store, pending }
}

describe('Ask conversation', () => {
  it('shows a question at once and fills in its answer when it arrives', async () => {
    const { store, pending } = controlledStore()
    let changes = 0
    store.subscribe(() => changes++)
    const done = store.ask(AAPL, '  Revenue for the last 5 years  ', true)
    expect(store.turns(AAPL)).toMatchObject([
      { question: 'Revenue for the last 5 years', state: 'asking' }
    ])
    expect(store.busy(AAPL)).toBe(true)
    expect(pending[0]).toMatchObject({
      cik: AAPL,
      question: 'Revenue for the last 5 years',
      allow: true
    })
    pending[0].settle(answer('Revenue for the last 5 years'))
    await done
    expect(store.turns(AAPL)[0]).toMatchObject({ state: 'done' })
    expect(store.busy(AAPL)).toBe(false)
    expect(changes).toBe(2)
  })

  it('keeps questions in order, newest last, and shows a failed one as an error', async () => {
    const { store, pending } = controlledStore()
    const first = store.ask(AAPL, 'Revenue', false)
    pending[0].settle(answer('Revenue'))
    await first
    const second = store.ask(AAPL, 'Net income', false)
    pending[1].settle(new Error('The AI service is busy.'))
    await second
    expect(store.turns(AAPL).map((t) => [t.question, t.state])).toEqual([
      ['Revenue', 'done'],
      ['Net income', 'error']
    ])
    const failed = store.turns(AAPL)[1]
    expect(failed.state === 'error' && failed.error.message).toBe('The AI service is busy.')
  })

  it('asks one question at a time per company, and ignores empty ones', async () => {
    const { store, pending } = controlledStore()
    void store.ask(AAPL, 'Revenue', false)
    await store.ask(AAPL, 'Net income', false) // still answering the first
    await store.ask(MSFT, '   ', false)
    expect(store.turns(AAPL)).toHaveLength(1)
    expect(store.turns(MSFT)).toHaveLength(0)
    void store.ask(MSFT, 'Revenue', false) // another company can ask meanwhile
    expect(pending.map((p) => p.cik)).toEqual([AAPL, MSFT])
    expect(store.busy(AAPL) && store.busy(MSFT)).toBe(true)
  })

  it('keeps a separate conversation for each company', async () => {
    const { store, pending } = controlledStore()
    const a = store.ask(AAPL, 'Apple revenue', false)
    const m = store.ask(MSFT, 'Microsoft revenue', false)
    pending[1].settle(answer('Microsoft revenue'))
    pending[0].settle(answer('Apple revenue'))
    await Promise.all([a, m])
    expect(store.turns(AAPL).map((t) => t.question)).toEqual(['Apple revenue'])
    expect(store.turns(MSFT).map((t) => t.question)).toEqual(['Microsoft revenue'])
    store.clear(AAPL)
    expect(store.turns(AAPL)).toHaveLength(0)
    expect(store.turns(MSFT)).toHaveLength(1)
  })

  it('drops an answer that arrives after the conversation was cleared', async () => {
    const { store, pending } = controlledStore()
    const late = store.ask(AAPL, 'Revenue', false)
    store.clear(AAPL)
    expect(store.busy(AAPL)).toBe(false)
    pending[0].settle(answer('Revenue'))
    await late
    expect(store.turns(AAPL)).toHaveLength(0)
  })

  it(`keeps at most ${MAX_TURNS} questions per company, dropping the oldest`, async () => {
    const { store, pending } = controlledStore()
    for (let i = 1; i <= MAX_TURNS + 5; i++) {
      const p = store.ask(AAPL, `Question ${i}`, false)
      pending[i - 1].settle(answer(`Question ${i}`))
      await p
    }
    const list = store.turns(AAPL)
    expect(list).toHaveLength(MAX_TURNS)
    expect(list[0].question).toBe('Question 6')
    expect(list.at(-1)!.question).toBe(`Question ${MAX_TURNS + 5}`)
  })

  it('remembers which company has its panel open', () => {
    const { store } = controlledStore()
    let changes = 0
    store.subscribe(() => changes++)
    expect(store.openFor()).toBeNull()
    store.open(AAPL)
    expect(store.openFor()).toBe(AAPL)
    store.open(MSFT)
    expect(store.openFor()).toBe(MSFT)
    store.close()
    store.close() // already closed: nothing changes
    expect(store.openFor()).toBeNull()
    expect(changes).toBe(3)
  })

  it('gives React the same list until something changes', async () => {
    const { store, pending } = controlledStore()
    expect(store.turns(AAPL)).toBe(store.turns(AAPL))
    const p = store.ask(AAPL, 'Revenue', false)
    const before = store.turns(AAPL)
    expect(store.turns(AAPL)).toBe(before)
    pending[0].settle(answer('Revenue'))
    await p
    expect(store.turns(AAPL)).not.toBe(before)
  })
})
