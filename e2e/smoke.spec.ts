// End-to-end check of the real app against live SEC data.
// Needs DISTILL_SEC_EMAIL (the SEC requires a contact in every request). Run: npm run test:e2e
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expandExponent, stripFormatting } from '../src/shared/format'

const EMAIL = process.env.DISTILL_SEC_EMAIL ?? ''
const SHOTS = join(__dirname, 'screenshots')
const ARCHIVE = /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\/[^/]+$/

test.skip(!EMAIL, 'Set DISTILL_SEC_EMAIL to run the live end-to-end test.')

let app: ElectronApplication
let page: Page
let userData: string

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'distill-e2e-'))
  app = await electron.launch({
    args: [join(__dirname, '..')],
    env: { ...process.env, DISTILL_USER_DATA: userData } as Record<string, string>
  })
  // Record links instead of opening a browser.
  await app.evaluate(({ shell }) => {
    const g = globalThis as unknown as { opened: string[] }
    g.opened = []
    shell.openExternal = async (url: string) => {
      g.opened.push(url)
    }
  })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1480, height: 960 })
})

test.afterAll(async () => {
  await app?.close()
  rmSync(userData, { recursive: true, force: true })
})

/** Every number on screen must be the SEC source text, with only formatting added. */
async function checkVerbatim(p: Page): Promise<number> {
  const facts = await p
    .locator('[data-fact]:visible')
    .evaluateAll((els) =>
      els.map((e) => ({ shown: e.textContent ?? '', source: e.getAttribute('data-fact') ?? '' }))
    )
  for (const f of facts)
    expect(stripFormatting(f.shown), `shown "${f.shown}"`).toBe(expandExponent(f.source))
  return facts.length
}

test('first run, search, dashboard, filings, all data, settings, guide', async () => {
  // 1. First run: SEC contact is required
  await expect(page.getByRole('heading', { name: 'Welcome to Distill' })).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '01-setup.png') })
  await page.getByLabel('Your name').fill('Distill Test')
  await page.getByLabel('Your email').fill(EMAIL)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Add an AI key (optional)' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'API Key', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Skip for now' }).click()

  // 2. Search by ticker
  await expect(page.getByRole('heading', { name: 'Look up a company' })).toBeVisible()
  await page.getByLabel('Search for a company').first().fill('AAPL')
  const option = page.getByRole('option', { name: /Apple Inc/ })
  await expect(option).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '02-search.png') })
  await option.click()

  // 3. Overview: cards + 5-year table, every number verbatim, every 📎 an SEC archive link
  await expect(page.locator('[data-card="revenue"] [data-fact]').first()).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '03-overview.png'), fullPage: true })
  const n = await checkVerbatim(page)
  expect(n).toBeGreaterThan(40)
  const urls = await page
    .locator('.clip:visible')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-url') ?? ''))
  expect(urls.length).toBeGreaterThan(40)
  for (const u of urls) expect(u).toMatch(ARCHIVE)

  // 📎 opens exactly its URL
  const firstClip = page.locator('[data-card="revenue"] .clip').first()
  const want = await firstClip.getAttribute('data-url')
  await firstClip.click()
  await expect
    .poll(() => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened.at(-1)))
    .toBe(want)
  await page.locator('.toast').click() // dismiss the note so it doesn't cover later screenshots

  // ⚑ dialog explains a flag
  await page.locator('table.data .icon-btn.flag').first().click()
  await expect(page.locator('dialog[open]')).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '04-flag.png') })
  await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click()

  // Quarters
  await page.getByRole('button', { name: 'Last 8 quarters' }).click()
  await expect(page.locator('table.data th', { hasText: 'Quarter ended' }).first()).toBeVisible()
  await checkVerbatim(page)
  await page.screenshot({ path: join(SHOTS, '05-quarters.png'), fullPage: true })

  // 4. Ask (the "Ask a question" button) without a key → clear guidance
  await page.getByRole('button', { name: 'Ask a question about Apple Inc.' }).click()
  await expect(page.getByText('Add an AI key to ask questions')).toBeVisible()
  await page.screenshot({ animations: 'disabled', path: join(SHOTS, '06-ask-no-key.png') })
  await page.getByRole('button', { name: 'Close Ask' }).click()

  // 5. All reported data → one item's full history
  await page.getByRole('tab', { name: 'All reported data' }).click()
  await page.getByLabel('Search reported items').fill('NetIncomeLoss')
  await page.locator('.concept-list button').first().click()
  await expect(page.locator('table.data [data-fact]:visible').first()).toBeVisible()
  expect(await checkVerbatim(page)).toBeGreaterThan(10)
  for (const u of await page
    .locator('.clip:visible')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-url') ?? '')))
    expect(u).toMatch(ARCHIVE)
  await page.screenshot({ path: join(SHOTS, '07-history.png') })

  // 6. Filings
  await page.getByRole('tab', { name: 'Filings' }).click()
  await expect(page.locator('table.data tbody tr:visible').first()).toBeVisible()
  await page.getByRole('button', { name: 'Annual & quarterly reports' }).click()
  await expect(page.locator('.form-code:visible', { hasText: '10-K' }).first()).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '08-filings.png') })

  // 7. Settings → API Key tab
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('tab', { name: 'API Key' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('Looking for Copilot?')).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '09-settings-api-key.png'), fullPage: true })
  await page.getByRole('tab', { name: 'Data & Cache' }).click()
  await expect(page.getByText('Saved data on this computer')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('tab', { name: 'Filings' })).toHaveAttribute('aria-selected', 'true')

  // 8. Help → guide
  await page.getByRole('button', { name: 'Help' }).click()
  await expect(page.locator('.guide h1').first()).toBeVisible()
  await page.screenshot({ path: join(SHOTS, '10-guide.png') })

  // 9. Distill never navigates away from its own page (a dropped file or a stray link can't
  //    replace it), and the page keeps its bridge to Distill.
  const before = page.url()
  for (const target of ['file:///etc/hosts', 'https://example.com/']) {
    await page.evaluate((u) => {
      window.location.href = u
    }, target)
    await page.waitForTimeout(500)
    expect(page.url()).toBe(before)
  }
  // (Checked inside the page: Playwright's own locators keep waiting for the cancelled navigation.)
  expect(
    await page.evaluate(() => ({
      bridge: typeof (window as unknown as { distill: { getSettings: unknown } }).distill
        .getSettings,
      guide: !!document.querySelector('.guide h1')
    }))
  ).toEqual({ bridge: 'function', guide: true })
})
