// Checks the PACKAGED app (after `npm run build:mac`). The packaged app's security fuses block the
// Node inspector that Playwright's Electron mode needs, so this drives the window over Chromium's
// remote-debugging port instead. Run:
//   DISTILL_SEC_EMAIL=you@example.com DISTILL_PACKAGED_APP=dist/mac/Distill.app/Contents/MacOS/Distill npx playwright test packaged
import { chromium, expect, test } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expandExponent, stripFormatting } from '../src/shared/format'

const EMAIL = process.env.DISTILL_SEC_EMAIL ?? ''
const APP = process.env.DISTILL_PACKAGED_APP ?? ''
const PORT = 9333

test.skip(
  !EMAIL || !APP,
  'Set DISTILL_SEC_EMAIL and DISTILL_PACKAGED_APP to check the packaged app.'
)

let proc: ChildProcess
let userData: string

test.afterAll(() => {
  proc?.kill()
  if (userData) rmSync(userData, { recursive: true, force: true })
})

test('packaged app: first run → Apple dashboard, numbers verbatim', async () => {
  userData = mkdtempSync(join(tmpdir(), 'distill-pkg-'))
  proc = spawn(APP, [`--remote-debugging-port=${PORT}`], {
    env: { ...process.env, DISTILL_USER_DATA: userData },
    stdio: 'ignore'
  })
  await expect
    .poll(
      async () =>
        fetch(`http://127.0.0.1:${PORT}/json/version`).then(
          (r) => r.ok,
          () => false
        ),
      { timeout: 30_000 }
    )
    .toBe(true)
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`)
  await expect.poll(() => browser.contexts()[0]?.pages().length ?? 0).toBeGreaterThan(0)
  const page = browser.contexts()[0].pages()[0]

  await expect(page.getByRole('heading', { name: 'Welcome to Distill' })).toBeVisible()
  await page.getByLabel('Your name').fill('Distill Test')
  await page.getByLabel('Your email').fill(EMAIL)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await page.getByLabel('Search for a company').first().fill('AAPL')
  await page.getByRole('option', { name: /Apple Inc/ }).click()
  await expect(page.locator('[data-card="revenue"] [data-fact]').first()).toBeVisible()

  const facts = await page
    .locator('[data-fact]:visible')
    .evaluateAll((els) =>
      els.map((e) => ({ shown: e.textContent ?? '', source: e.getAttribute('data-fact') ?? '' }))
    )
  expect(facts.length).toBeGreaterThan(40)
  for (const f of facts) expect(stripFormatting(f.shown)).toBe(expandExponent(f.source))

  // The guide is bundled inside the app
  await page.getByRole('button', { name: 'Help' }).click()
  await expect(page.locator('.guide h1').first()).toHaveText('Distill')
  await page.screenshot({ path: join(__dirname, 'screenshots', 'packaged-guide.png') })
  await browser.close()
})
