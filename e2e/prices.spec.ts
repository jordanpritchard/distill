// Distill 1.1: the Back button, Live prices (against a local fake Finnhub, so every value on screen
// can be checked against exactly what was sent), the blue top bar, and "no sideways scrolling" at
// three window widths. Needs DISTILL_SEC_EMAIL (company search and data come from the live SEC).
// Run: npx electron-vite build && npx playwright test prices
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const EMAIL = process.env.DISTILL_SEC_EMAIL ?? ''
const SHOTS = join(__dirname, 'screenshots')
const FAKE_KEY = 'fake-finnhub-key-e2e'

test.skip(!EMAIL, 'Set DISTILL_SEC_EMAIL to run the live end-to-end test.')

// What the fake Finnhub answers, written the way Finnhub writes it.
const NOW = Math.floor(Date.now() / 1000)
const REPLIES: Record<string, string> = {
  AAPL: `{"c":271.4900,"d":-1.2,"dp":-0.4400,"h":273.0,"l":270.11,"o":272.5,"pc":272.69,"t":${NOW}}`,
  'BRK.B': `{"c":512.3,"d":3.1,"dp":0.6087,"h":515,"l":508.25,"o":509,"pc":509.2,"t":${NOW}}`
}
const UNKNOWN = '{"c":0,"d":null,"dp":null,"h":0,"l":0,"o":0,"pc":0,"t":0}'

let app: ElectronApplication
let page: Page
let userData: string
let finnhub: Server
const requests: { url: string; token: string | undefined }[] = []
const pageErrors: string[] = []

test.beforeAll(async () => {
  finnhub = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    requests.push({ url: req.url ?? '', token: req.headers['x-finnhub-token'] as string })
    if (req.headers['x-finnhub-token'] !== FAKE_KEY) {
      res.writeHead(401).end('{"error":"Invalid API key"}')
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(REPLIES[url.searchParams.get('symbol') ?? ''] ?? UNKNOWN)
  })
  await new Promise<void>((r) => finnhub.listen(0, '127.0.0.1', r))
  const port = (finnhub.address() as AddressInfo).port

  userData = mkdtempSync(join(tmpdir(), 'distill-e2e-prices-'))
  app = await electron.launch({
    args: [join(__dirname, '..')],
    env: {
      ...process.env,
      DISTILL_USER_DATA: userData,
      DISTILL_TEST_MARKET_URL: `http://127.0.0.1:${port}/api/v1`
    } as Record<string, string>
  })
  await app.evaluate(({ shell }) => {
    shell.openExternal = async () => {} // never open a real browser from the test
  })
  page = await app.firstWindow()
  page.on('pageerror', (e) => pageErrors.push(e.stack ?? e.message))
  page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()))
  await page.setViewportSize({ width: 1480, height: 960 })
})

test.afterAll(async () => {
  await app?.close()
  finnhub?.close()
  if (userData) rmSync(userData, { recursive: true, force: true })
})

const back = (): Promise<void> => page.getByRole('button', { name: 'Back', exact: true }).click()
const selectedTab = (name: string) => expect(page.getByRole('tab', { name, exact: true }))

/** The page must never scroll sideways, and the prices table must fit without its own scrollbar. */
async function noSideways(label: string): Promise<void> {
  const m = await page.evaluate(() => {
    const d = document.documentElement
    const prices = document.querySelector<HTMLElement>('.table-scroll.prices')
    const cols = Array.from(document.querySelectorAll<HTMLElement>('.prices thead th'))
      .filter((th) => th.offsetParent)
      .map((th) => `${th.textContent}=${Math.round(th.getBoundingClientRect().width)}`)
    // Every row must have as many visible columns as the header (none sticking out).
    const width = (tr: Element): number =>
      Array.from(tr.children)
        .filter((c) => getComputedStyle(c).display !== 'none')
        .reduce((n, c) => n + (c as HTMLTableCellElement).colSpan, 0)
    const rowWidths = Array.from(document.querySelectorAll('.prices tr')).map(width)
    return {
      cols,
      rowWidths,
      page: [d.scrollWidth, d.clientWidth],
      prices: prices ? [prices.scrollWidth, prices.clientWidth] : null
    }
  })
  expect(m.page[0], `${label}: page is ${m.page[0]}px wide in ${m.page[1]}px`).toBeLessThanOrEqual(
    m.page[1]
  )
  expect(new Set(m.rowWidths).size, `${label}: rows ${m.rowWidths}`).toBeLessThanOrEqual(1)
  if (m.prices)
    expect(m.prices[0], `${label}: prices table (${m.cols.join(', ')})`).toBeLessThanOrEqual(
      m.prices[1]
    )
}

test('Back button, Live prices with a key, values exactly as sent, no sideways scrolling', async () => {
  // First run
  await page.getByLabel('Your name').fill('Distill Test')
  await page.getByLabel('Your email').fill(EMAIL)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(page.getByRole('heading', { name: 'Look up a company' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeDisabled()
  await page.screenshot({ path: join(SHOTS, '11-topbar-home.png') })

  // Live prices without a key → set-up button → Settings › Stock prices
  await page.getByRole('button', { name: 'Live prices', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Live prices', exact: true })).toHaveAttribute(
    'aria-current',
    'page'
  )
  await page.screenshot({ path: join(SHOTS, '12-prices-no-key.png') })
  await page.getByRole('button', { name: 'Set up live prices (free)' }).click()
  await selectedTab('Stock prices').toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('heading', { name: 'Stock prices' })).toBeVisible()

  // A wrong key is refused with a plain message; the right one works
  await page.getByPlaceholder('Paste the key here').fill('wrong-key')
  await page.getByRole('button', { name: 'Save key' }).click()
  await expect(page.getByText('Finnhub didn’t accept the key')).toBeVisible()
  await page.getByPlaceholder('A key is saved. Paste a new one to replace it.').fill(FAKE_KEY)
  await page.getByRole('button', { name: 'Save key' }).click()
  await expect(page.getByText('✓ The key works.')).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '13-settings-stock-prices.png'), fullPage: true })
  await page.getByRole('button', { name: 'Open Live prices' }).click()

  // Add Apple, Berkshire (two kinds of stock → choose BRK-B) and Alphabet's GOOG (no price)
  const add = page.getByPlaceholder('Add a stock: company name or ticker')
  await add.fill('AAPL')
  await page.getByRole('option', { name: /Apple Inc/ }).click()
  await add.fill('BRK-B')
  await page
    .getByRole('option', { name: /BERKSHIRE HATHAWAY/i })
    .first()
    .click()
  await page.getByRole('button', { name: 'BRK-B', exact: true }).click()
  await add.fill('GOOG')
  await page.getByRole('option', { name: /Alphabet/ }).click()
  await page.getByRole('button', { name: 'GOOG', exact: true }).click()

  const row = (t: string) => page.locator('.prices tbody tr', { hasText: t })
  const cells = async (t: string) => (await row(t).locator('td').allTextContents()).slice(1, 7)
  await expect(row('AAPL').locator('td.price')).toHaveText('$271.4900')
  expect(await cells('AAPL')).toEqual([
    '$271.4900',
    '▼ −1.2',
    '▼ −0.4400%',
    '$272.69',
    '$272.5',
    '$270.11 – $273.0'
  ])
  await expect(row('BRK-B').locator('td.price')).toHaveText('$512.3')
  expect(await cells('BRK-B')).toEqual([
    '$512.3',
    '▲ +3.1',
    '▲ +0.6087%',
    '$509.2',
    '$509',
    '$508.25 – $515'
  ])
  await expect(row('GOOG')).toContainText('Finnhub has no price for this ticker.')
  await expect(page.getByText('Prices from Finnhub — not from SEC filings.')).toBeVisible()
  await expect(page.getByText(/^Updated \d/)).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '14-prices.png') })

  // The key travelled only in the header; Berkshire's class B was asked for as BRK.B
  const ok = requests.filter((r) => r.token === FAKE_KEY)
  expect(ok.length).toBeGreaterThan(3)
  for (const r of requests) expect(r.url).not.toContain(FAKE_KEY)
  expect(requests.some((r) => r.url === '/api/v1/quote?symbol=BRK.B')).toBe(true)

  // A name opens that company; then Back retraces tabs and pages, like a web browser
  await row('AAPL').getByRole('button', { name: 'Apple Inc.' }).click()
  await expect(page.locator('[data-card="revenue"] [data-fact]').first()).toBeVisible()
  await page.getByRole('tab', { name: 'All reported data' }).click()
  await page.getByRole('tab', { name: 'Filings' }).click()
  await back()
  await selectedTab('All reported data').toHaveAttribute('aria-selected', 'true')
  await back()
  await selectedTab('Overview').toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Meta+BracketLeft') // ⌘[ on a Mac
  await expect(page.getByRole('heading', { name: 'Live prices', exact: true })).toBeVisible()
  await page.evaluate(() =>
    window.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true }))
  ) // a mouse's back button
  await selectedTab('Stock prices').toHaveAttribute('aria-selected', 'true')
  await page.locator('body').click({ position: { x: 5, y: 300 } }) // focus off the text boxes
  await page.keyboard.press('Alt+ArrowLeft') // Windows' shortcut
  await expect(page.getByRole('heading', { name: 'Live prices', exact: true })).toBeVisible()
  await back()
  await expect(page.getByRole('heading', { name: 'Look up a company' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeDisabled()

  // Settings: tabs are steps too, but "Done" leaves Settings at once
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('tab', { name: 'Stock prices' }).click()
  await page.getByRole('tab', { name: 'About' }).click()
  await expect(page.getByText('Automatic updates work in the installed copy')).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '16-about-updates.png') })
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Look up a company' })).toBeVisible()
  await expect(page.locator('.update-bar')).toHaveCount(0) // no update in a development copy

  // No sideways scrolling on any page or tab, from the smallest window up
  for (const width of [960, 1200, 1480]) {
    await page.setViewportSize({ width, height: 800 })
    await page.getByRole('button', { name: 'Distill — home' }).click()
    await noSideways(`${width} home`)
    await page
      .getByRole('button', { name: /Apple Inc/ })
      .first()
      .click()
    for (const tab of ['Overview', 'All reported data', 'Filings']) {
      await page.getByRole('tab', { name: tab, exact: true }).click()
      await page.waitForTimeout(300)
      await noSideways(`${width} company ${tab}`)
    }
    await page.getByRole('button', { name: 'Live prices', exact: true }).click()
    await expect(row('AAPL').locator('td.price')).toHaveText('$271.4900')
    await noSideways(`${width} live prices`)
    if (width === 960) await page.screenshot({ path: join(SHOTS, '15-prices-960.png') })
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    for (const tab of ['API Key', 'Stock prices', 'SEC Access', 'Data & Cache', 'About']) {
      await page.getByRole('tab', { name: tab, exact: true }).click()
      await noSideways(`${width} settings ${tab}`)
    }
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    await expect(page.locator('.guide h1').first()).toBeVisible()
    await noSideways(`${width} guide`)
    if (width === 960) await page.screenshot({ path: join(SHOTS, '17-guide-960.png') })
  }

  // Remove a stock; the list is saved
  await page.getByRole('button', { name: 'Live prices', exact: true }).click()
  await row('GOOG').getByRole('button', { name: 'Remove GOOG from the list' }).click()
  await expect(row('GOOG')).toHaveCount(0)
  await page.getByRole('button', { name: 'Distill — home' }).click()
  await page.getByRole('button', { name: 'Live prices', exact: true }).click()
  await expect(row('AAPL')).toHaveCount(1)
  await expect(row('GOOG')).toHaveCount(0)

  // Recently viewed: each company can be removed with its ✕, and stays removed
  await page.getByRole('button', { name: 'Distill — home' }).click()
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '18-home-recent.png') })
  await page.getByRole('button', { name: 'Remove Apple Inc. from Recently viewed' }).click()
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Live prices', exact: true }).click()
  await page.getByRole('button', { name: 'Distill — home' }).click()
  await expect(page.getByRole('heading', { name: 'Look up a company' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toHaveCount(0)

  // Nothing went wrong behind the scenes
  expect(pageErrors).toEqual([])
})
