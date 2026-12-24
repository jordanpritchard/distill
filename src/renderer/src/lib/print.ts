/**
 * Print or "Save as PDF" from a button. If the button sits inside a part of the page marked
 * data-print-scope (each Ask answer), only that part is printed; otherwise the whole page, as before.
 * The marks only change the printed page, never the screen.
 */
export async function printWithin<T>(from: Element | null, action: () => Promise<T>): Promise<T> {
  const root = document.documentElement
  // Start clean, so a print that never reported back can't affect this one.
  root.removeAttribute('data-print-scope')
  document.querySelectorAll('[data-printing]').forEach((el) => el.removeAttribute('data-printing'))
  const scope = from?.closest('[data-print-scope]')
  if (!scope) return action()
  root.setAttribute('data-print-scope', '')
  scope.setAttribute('data-printing', '')
  try {
    return await action()
  } finally {
    root.removeAttribute('data-print-scope')
    scope.removeAttribute('data-printing')
  }
}
