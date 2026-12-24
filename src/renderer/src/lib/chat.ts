// The Ask conversations: one thread per company, kept until Distill quits.
// It lives outside the company page (which restarts for every company), so a conversation survives
// switching companies, and an answer that arrives after you've moved on is still kept.
// Every question is answered on its own: nothing from earlier turns is sent to the AI.

import type { AppErrorShape, AskResult } from '../../../shared/types'

export const MAX_TURNS = 30

export type Turn =
  | { id: number; question: string; state: 'asking' }
  | { id: number; question: string; state: 'done'; result: AskResult }
  | { id: number; question: string; state: 'error'; error: AppErrorShape }

export interface ChatStore {
  turns(cik: string): readonly Turn[]
  busy(cik: string): boolean
  /** The company whose chat panel is open, if any. */
  openFor(): string | null
  open(cik: string): void
  close(): void
  clear(cik: string): void
  /** Adds the question to the conversation and fills in the answer when it arrives. */
  ask(cik: string, question: string, allowInterpretation: boolean): Promise<void>
  subscribe(listener: () => void): () => void
}

const NONE: readonly Turn[] = []

export function createChatStore(
  askFn: (cik: string, question: string, allowInterpretation: boolean) => Promise<AskResult>,
  toError: (e: unknown) => AppErrorShape
): ChatStore {
  const threads = new Map<string, readonly Turn[]>()
  const listeners = new Set<() => void>()
  let openFor: string | null = null
  let nextId = 1

  const emit = (): void => listeners.forEach((l) => l())
  const turns = (cik: string): readonly Turn[] => threads.get(cik) ?? NONE
  const busy = (cik: string): boolean => turns(cik).some((t) => t.state === 'asking')
  const set = (cik: string, list: readonly Turn[]): void => {
    threads.set(cik, list)
    emit()
  }
  /** Fills in an answer, unless the conversation was cleared in the meantime. */
  const settle = (cik: string, turn: Turn): void => {
    const list = turns(cik)
    if (list.some((t) => t.id === turn.id))
      set(
        cik,
        list.map((t) => (t.id === turn.id ? turn : t))
      )
  }

  return {
    turns,
    busy,
    openFor: () => openFor,
    open(cik: string): void {
      openFor = cik
      emit()
    },
    close(): void {
      if (openFor === null) return
      openFor = null
      emit()
    },
    clear(cik: string): void {
      if (turns(cik).length) set(cik, NONE)
    },
    async ask(cik: string, question: string, allowInterpretation: boolean): Promise<void> {
      const q = question.trim()
      if (!q || busy(cik)) return
      const id = nextId++
      set(cik, [...turns(cik), { id, question: q, state: 'asking' as const }].slice(-MAX_TURNS))
      try {
        const result = await askFn(cik, q, allowInterpretation)
        settle(cik, { id, question: q, state: 'done', result })
      } catch (e) {
        settle(cik, { id, question: q, state: 'error', error: toError(e) })
      }
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}
