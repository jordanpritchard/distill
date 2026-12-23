import type { AppErrorShape, Result } from '../../../shared/types'

export const api = window.distill

/** An error from the main process, already in plain English. */
export class UiError extends Error {
  constructor(readonly shape: AppErrorShape) {
    super(shape.message)
  }
}

/** Unwraps a main-process Result: returns the value or throws a UiError. */
export async function run<T>(p: Promise<Result<T>>): Promise<T> {
  const r = await p
  if (!r.ok) throw new UiError(r.error)
  return r.value
}

export function errorShape(e: unknown): AppErrorShape {
  if (e instanceof UiError) return e.shape
  return { code: 'provider-error', message: 'Something went wrong. Please try again.' }
}

/** "3:42 PM" today, otherwise "Dec 20, 3:42 PM". For download times only (never for reported values). */
export function downloadedAt(ms: number): string {
  const d = new Date(ms)
  const sameDay = d.toDateString() === new Date().toDateString()
  return sameDay
    ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      })
}
