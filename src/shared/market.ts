// ─────────────────────────────────────────────────────────────────────────────
//  LIVE PRICES — Finnhub (https://finnhub.io), with the user's own free key.
//  Checked against Finnhub's API documentation on 2026-12-23:
//   - GET https://finnhub.io/api/v1/quote?symbol=AAPL, key in the X-Finnhub-Token header
//     ("All GET request require a token parameter token=apiKey in the URL or a header
//     X-Finnhub-Token : apiKey").
//   - Reply: c current price, d change, dp percent change, h high, l low, o open, pc previous close,
//     t time (Unix seconds). Distill shows these exactly as sent; it never calculates any of them.
//   - Over the limit → HTTP 429. Free plan: 60 calls a minute; Distill stays under 50.
//  Prices are market data, not SEC data: they never get a 📎 and are always labelled "from Finnhub".
// ─────────────────────────────────────────────────────────────────────────────

export const MARKET = {
  name: 'Finnhub',
  baseURL: 'https://finnhub.io/api/v1',
  signupPage: 'https://finnhub.io/register',
  dashboardPage: 'https://finnhub.io/dashboard',
  /** Distill's own ceiling, below Finnhub's free 60 calls a minute. */
  callsPerMinute: 50,
  cost: 'Free — no credit card. Finnhub’s free plan is for personal use and gives real-time prices for US stocks.',
  steps: [
    'Click “Open the website” below. It opens Finnhub’s free sign-up page.',
    'Type your name, your email and a password, accept the terms (the free plan is for personal use), and create the account.',
    'Once you’re signed in, Finnhub’s Dashboard shows your “API Key”. Copy it.',
    'Come back to Distill, paste the key in the box below, and click “Save key”.'
  ]
} as const

/** The most stocks the Live prices list holds (keeps refreshes quick and within the free limit). */
export const MAX_WATCHLIST = 20

const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,9}$/

export function isTicker(s: string): boolean {
  return TICKER.test(s)
}

/** The SEC writes share classes with a dash (BRK-B); Finnhub uses a dot (BRK.B). */
export function finnhubSymbol(ticker: string): string {
  return ticker.replace(/-/g, '.')
}

/** Seconds between refreshes: every 15, or longer for long lists so Distill stays under its limit. */
export function refreshSeconds(count: number): number {
  return Math.max(15, Math.ceil((count * 60) / MARKET.callsPerMinute))
}
