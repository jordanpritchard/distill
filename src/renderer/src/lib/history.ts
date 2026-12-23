// Distill's Back button works like a web browser's: every page you open and every tab you switch to
// is a step, and Back retraces them. Kept free of React so it can be tested on its own.

export type CompanyTab = 'overview' | 'ask' | 'all' | 'filings'
export type SettingsTab = 'api' | 'prices' | 'sec' | 'data' | 'about'

export type Screen =
  | { view: 'home' }
  | { view: 'company'; cik: string; name: string; tab: CompanyTab }
  | { view: 'settings'; tab: SettingsTab }
  | { view: 'guide' }
  | { view: 'prices' }

export const MAX_HISTORY = 50

export function sameScreen(a: Screen, b: Screen): boolean {
  if (a.view !== b.view) return false
  if (a.view === 'company' && b.view === 'company') return a.cik === b.cik && a.tab === b.tab
  if (a.view === 'settings' && b.view === 'settings') return a.tab === b.tab
  return true
}

/** Opens a screen. Opening the screen you're already on adds no step. */
export function push(stack: Screen[], s: Screen): Screen[] {
  const top = stack[stack.length - 1]
  if (top && sameScreen(top, s)) return stack
  return [...stack, s].slice(-MAX_HISTORY)
}

/** Goes back one step; the first screen stays. */
export function back(stack: Screen[]): Screen[] {
  return stack.length > 1 ? stack.slice(0, -1) : stack
}

export function current(stack: Screen[]): Screen {
  return stack[stack.length - 1] ?? { view: 'home' }
}

/** The company most recently on screen (kept open while you visit other pages), if any. */
export function lastCompany(stack: Screen[]): Extract<Screen, { view: 'company' }> | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    const s = stack[i]
    if (s.view === 'company') return s
  }
  return null
}

/** Leaves the current page with all its tabs ("Done" in Settings), back to the page before it. */
export function leave(stack: Screen[]): Screen[] {
  const view = current(stack).view
  let i = stack.length - 1
  while (i >= 0 && stack[i].view === view) i--
  return i >= 0 ? stack.slice(0, i + 1) : [{ view: 'home' }]
}
