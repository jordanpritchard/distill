type Reviver = (
  this: unknown,
  key: string,
  value: unknown,
  context?: { source?: string }
) => unknown

/**
 * JSON.parse that returns the chosen numbers as the exact characters that were sent ("0.10" stays
 * "0.10", and integers beyond 2^53 keep every digit), so Distill can show them without ever turning
 * them into binary floating-point numbers. Uses JSON.parse source-text access (V8 / Node 21+).
 */
export function parseJsonKeepingNumberText(
  text: string,
  keep: (key: string) => boolean = () => true
): unknown {
  const reviver: Reviver = function (key, value, context) {
    if (typeof value === 'number' && keep(key)) {
      if (context?.source === undefined) {
        throw new Error('This runtime cannot read numbers losslessly; refusing to continue.')
      }
      return context.source
    }
    return value
  }
  return JSON.parse(text, reviver as Parameters<typeof JSON.parse>[1])
}
