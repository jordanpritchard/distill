import type { AppErrorShape, ErrorCode } from '../shared/types'

/** An error whose message is plain English and safe to show to the user. */
export class AppError extends Error {
  readonly code: ErrorCode
  readonly retryAt?: number
  readonly link?: string

  constructor(code: ErrorCode, message: string, extra: { retryAt?: number; link?: string } = {}) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.retryAt = extra.retryAt
    this.link = extra.link
  }
}

export function toErrorShape(err: unknown): AppErrorShape {
  if (err instanceof AppError) {
    return { code: err.code, message: err.message, retryAt: err.retryAt, link: err.link }
  }
  console.error(err)
  return {
    code: 'provider-error',
    message: 'Something went wrong. Please try again in a moment.'
  }
}
