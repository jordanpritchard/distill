// Distill 1.2: Ask as a button and side panel on company pages. Questions go to a local fake AI (so the test
// controls exactly what the AI "chose"); company data comes from the live SEC, and every number in an
// answer is checked against the SEC source text. Needs DISTILL_SEC_EMAIL.
// Run: npx electron-vite build && npx playwright test ask
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expandExponent, stripFormatting } from '../src/shared/format'

const EMAIL = process.env.DISTILL_SEC_EMAIL ?? ''
const SHOTS = join(__dirname, 'screenshots')
const ARCHIVE = /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\/[^/]+$/
const FAKE_KEY = 'fake-ai-key-e2e'
const REVENUE_Q = 'Revenue for the last 5 years'
const INCOME_Q = 'How has net income moved year over year?'

test.skip(!EMAIL, 'Set DISTILL_SEC_EMAIL to run the live end-to-end test.')

/** The plan the fake AI sends back for each question (the AI never sends numbers). */
function planFor(question: string): string {
  const items = /net income/i.test(question) ? ['netIncome'] : ['revenue']
  return JSON.stringify({
    request: 'financial_data',
    items,
    period: 'annual',
    lastN: 5,
    fromYear: null,
    toYear: null,
    formTypes: [],
    cannotAnswerReason: null
  })
}

let app: ElectronApplication
let page: Page
let userData: string
let ai: Server
const aiRequests: { auth: string | undefined; question: string | null }[] = []
const pageErrors: string[] = []

test.beforeAll(async () => {
  // A fake OpenAI-style chat service (DeepSeek's API shape).
  ai = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const messages = (JSON.parse(body || '{}').messages ?? []) as { content: string }[]
      const user = messages.at(-1)?.content ?? ''
      const question = /"""([\s\S]*)"""/.exec(user)?.[1] ?? null
      aiRequests.push({ auth: req.headers.authorization, question })
      if (req.headers.authorization !== `Bearer ${FAKE_KEY}`) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end('{"error":{"message":"Authentication Fails","type":"authentication_error"}}')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          id: 'chatcmpl-e2e',
          object: 'chat.completion',
          created: 1,
          model: 'fake',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: question ? planFor(question) : 'OK' },
              finish_reason: 'stop'
            }
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
        })
      )
    })
  })
  await new Promise<void>((r) => ai.listen(0, '127.0.0.1', r))
  const port = (ai.address() as AddressInfo).port

  userData = mkdtempSync(join(tmpdir(), 'distill-e2e-ask-'))
  app = await electron.launch({
    args: [join(__dirname, '..')],
    env: {
      ...process.env,
      DISTILL_USER_DATA: userData,
      DISTILL_TEST_AI_URL: `http://127.0.0.1:${port}`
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
  ai?.close()
  if (userData) rmSync(userData, { recursive: true, force: true })
})

const back = (): Promise<void> => page.getByRole('button', { name: 'Back', exact: true }).click()
const bubble = (company: string): Locator =>
  page.getByRole('button', { name: `Ask a question about ${company}` })
const panel = (company: string): Locator =>
  page.getByRole('dialog', { name: `Ask about ${company}` })
const turns = (company: string): Locator => panel(company).locator('.chat-turn')

async function openCompany(search: string, name: RegExp): Promise<void> {
  await page.locator('input[aria-label="Search for a company"]:visible').first().fill(search)
  await page.getByRole('option', { name }).first().click()
  await expect(page.locator('[data-card="revenue"] [data-fact]').first()).toBeVisible()
}

/** Every number in the panel is the SEC source text, with only formatting added; 📎 links go to the SEC. */
async function checkVerbatim(where: Locator): Promise<number> {
  const facts = await where
    .locator('[data-fact]:visible')
    .evaluateAll((els) =>
      els.map((e) => ({ shown: e.textContent ?? '', source: e.getAttribute('data-fact') ?? '' }))
    )
  for (const f of facts)
    expect(stripFormatting(f.shown), `shown "${f.shown}"`).toBe(expandExponent(f.source))
  for (const u of await where
    .locator('.clip:visible')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-url') ?? '')))
    expect(u).toMatch(ARCHIVE)
  return facts.length
}

/** Neither the page nor the panel may scroll sideways (wide tables scroll inside their own box). */
async function noSideways(label: string): Promise<void> {
  const m = await page.evaluate(() => {
    const d = document.documentElement
    const box = (sel: string): number[] | null => {
      const el = document.querySelector<HTMLElement>(sel)
      return el && el.getClientRects().length ? [el.scrollWidth, el.clientWidth] : null
    }
    return {
      page: [d.scrollWidth, d.clientWidth],
      panel: box('.chat-panel:not([hidden])'),
      thread: box('.chat-panel:not([hidden]) .chat-thread')
    }
  })
  expect(m.page[0], `${label}: page ${m.page}`).toBeLessThanOrEqual(m.page[1])
  expect(m.panel, `${label}: panel is open`).not.toBeNull()
  expect(m.panel![0], `${label}: panel ${m.panel}`).toBeLessThanOrEqual(m.panel![1])
  expect(m.thread![0], `${label}: thread ${m.thread}`).toBeLessThanOrEqual(m.thread![1])
}

test('Ask bubble: panel, conversation, Back, print one answer, no sideways scrolling', async () => {
  // First run
  await page.getByLabel('Your name').fill('Distill Test')
  await page.getByLabel('Your email').fill(EMAIL)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(page.getByRole('heading', { name: 'Look up a company' })).toBeVisible()

  // A company page has the bubble, and no Ask tab any more
  await openCompany('AAPL', /Apple Inc/)
  await expect(page.getByRole('tab')).toHaveText(['Overview', 'All reported data', 'Filings'])
  await expect(bubble('Apple Inc.')).toBeVisible()
  await expect(panel('Apple Inc.')).toBeHidden()
  await page.screenshot({ animations: 'disabled', path: join(SHOTS, '19-ask-bubble.png') })

  // Without a key: the panel explains, and its button goes to Settings › API Key
  await bubble('Apple Inc.').click()
  await expect(panel('Apple Inc.')).toBeVisible()
  await expect(panel('Apple Inc.').getByRole('textbox')).toBeFocused()
  await expect(panel('Apple Inc.').getByText('Add an AI key to ask questions')).toBeVisible()
  await expect(panel('Apple Inc.').getByRole('button', { name: REVENUE_Q })).toBeDisabled()
  await page.screenshot({ animations: 'disabled', path: join(SHOTS, '20-ask-no-key.png') })
  await panel('Apple Inc.').getByRole('button', { name: 'Open Settings → API Key' }).click()
  await expect(page.getByRole('heading', { name: 'API Key', exact: true })).toBeVisible()

  // Back returns to the company with the panel still open; Back again closes the panel first,
  // and only then goes back a page
  await back()
  await expect(panel('Apple Inc.')).toBeVisible()
  await back()
  await expect(panel('Apple Inc.')).toBeHidden()
  await expect(bubble('Apple Inc.')).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Apple Inc.', level: 1 })).toBeVisible()
  await back()
  await expect(page.getByRole('heading', { name: 'Look up a company' })).toBeVisible()

  // Add a key (the fake AI answers the key check too)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.locator('.provider', { hasText: 'DeepSeek' }).click()
  await page.getByPlaceholder('Paste the key here').fill(FAKE_KEY)
  await page.getByRole('button', { name: 'Save key' }).click()
  await expect(page.getByText('✓ The key works.')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await openCompany('AAPL', /Apple Inc/)

  // First question, from an example button: the question shows at once, then the answer
  await bubble('Apple Inc.').click()
  await panel('Apple Inc.').getByRole('button', { name: REVENUE_Q }).click()
  await expect(turns('Apple Inc.')).toHaveCount(1)
  await expect(turns('Apple Inc.').first().locator('.chat-q')).toContainText(REVENUE_Q)
  const first = turns('Apple Inc.').first()
  await expect(first.locator('table.data [data-fact]').first()).toBeVisible()
  await expect(first.getByText('⚑ What the AI chose')).toBeVisible()
  expect(await checkVerbatim(first)).toBeGreaterThanOrEqual(3)

  // Second question, typed: it's added below; each question is sent to the AI on its own
  const box = panel('Apple Inc.').getByRole('textbox')
  await box.fill(INCOME_Q)
  await box.press('Enter')
  await expect(box).toHaveValue('')
  await expect(turns('Apple Inc.')).toHaveCount(2)
  const second = turns('Apple Inc.').nth(1)
  await expect(second.locator('table.data [data-fact]').first()).toBeVisible()
  expect(await checkVerbatim(second)).toBeGreaterThanOrEqual(3)
  await expect(turns('Apple Inc.').locator('.chat-q')).toHaveText([
    `You asked: ${REVENUE_Q}`,
    `You asked: ${INCOME_Q}`
  ])
  // The newest question sits at the top of the panel, its answer below it
  const top = async (l: Locator): Promise<number> => (await l.boundingBox())!.y
  const gap =
    (await top(second.locator('.chat-q'))) -
    (await top(panel('Apple Inc.').locator('.chat-thread')))
  expect(gap, 'newest question is at the top of the panel').toBeLessThan(30)
  const asked = aiRequests.filter((r) => r.question)
  expect(asked.map((r) => r.question)).toEqual([REVENUE_Q, INCOME_Q])
  for (const r of aiRequests) expect(r.auth).toBe(`Bearer ${FAKE_KEY}`)
  await page.screenshot({ animations: 'disabled', path: join(SHOTS, '21-ask-thread-1480.png') })

  // Print on an answer prints just that answer (the print itself is stubbed: no printer needed)
  await app.evaluate(({ ipcMain }) => {
    const g = globalThis as unknown as { releasePrint?: () => void }
    ipcMain.removeHandler('distill:print')
    ipcMain.handle(
      'distill:print',
      () =>
        new Promise((resolve) => {
          g.releasePrint = () => resolve({ ok: true, value: true })
        })
    )
  })
  await second.getByRole('button', { name: 'Print', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-print-scope', '')
  await expect(second).toHaveAttribute('data-printing', '')
  await expect(first).not.toHaveAttribute('data-printing', '')
  await page.emulateMedia({ media: 'print' })
  await expect(second).toBeVisible()
  await expect(first).toBeHidden()
  await expect(page.locator('[data-card="revenue"]')).toBeHidden()
  await expect(
    second.getByText(/^Distill — Apple Inc\., numbers exactly as filed with the SEC\. Printed/)
  ).toBeVisible()
  const pdf = await app.evaluate(async ({ BrowserWindow }) =>
    Buffer.from(
      await BrowserWindow.getAllWindows()[0].webContents.printToPDF({
        printBackground: true,
        landscape: true
      })
    ).toString('base64')
  )
  writeFileSync(join(SHOTS, '22-ask-print-one-answer.pdf'), Buffer.from(pdf, 'base64'))
  await page.emulateMedia({ media: null })
  await app.evaluate(() => (globalThis as unknown as { releasePrint: () => void }).releasePrint())
  await expect(page.locator('html')).not.toHaveAttribute('data-print-scope', '')
  await expect(second).not.toHaveAttribute('data-printing', '')

  // Printing a company-page table still prints the page, without the panel
  await page.emulateMedia({ media: 'print' })
  await expect(panel('Apple Inc.')).toBeHidden()
  await expect(page.locator('[data-card="revenue"]')).toBeVisible()
  await page.emulateMedia({ media: null })

  // No sideways scrolling with the panel open and answers showing, from the smallest window up
  for (const width of [960, 1200, 1480]) {
    await page.setViewportSize({ width, height: width === 960 ? 640 : 900 })
    await page.waitForTimeout(300)
    await noSideways(`${width} panel open`)
    if (width === 960)
      await page.screenshot({ animations: 'disabled', path: join(SHOTS, '23-ask-thread-960.png') })
  }
  await page.setViewportSize({ width: 1480, height: 960 })

  // Esc and ✕ close the panel; reopening shows the same conversation
  await box.focus()
  await page.keyboard.press('Escape')
  await expect(panel('Apple Inc.')).toBeHidden()
  await expect(bubble('Apple Inc.')).toBeFocused()
  await bubble('Apple Inc.').click()
  await expect(turns('Apple Inc.')).toHaveCount(2)
  await panel('Apple Inc.').getByRole('button', { name: 'Close Ask' }).click()
  await expect(panel('Apple Inc.')).toBeHidden()

  // Another company has its own (empty) conversation; coming back keeps Apple's
  await openCompany('MSFT', /MICROSOFT/i)
  await bubble('MICROSOFT CORP').click()
  await expect(turns('MICROSOFT CORP')).toHaveCount(0)
  await expect(panel('MICROSOFT CORP').getByRole('button', { name: REVENUE_Q })).toBeEnabled()
  await page.screenshot({ animations: 'disabled', path: join(SHOTS, '24-ask-empty.png') })
  await back() // closes Microsoft's panel
  await back() // back to Apple
  await expect(bubble('Apple Inc.')).toBeVisible()
  await bubble('Apple Inc.').click()
  await expect(turns('Apple Inc.')).toHaveCount(2)

  // Clear empties it
  await panel('Apple Inc.').getByRole('button', { name: 'Clear conversation' }).click()
  await expect(turns('Apple Inc.')).toHaveCount(0)
  await expect(panel('Apple Inc.').getByRole('button', { name: REVENUE_Q })).toBeVisible()

  // Nothing went wrong behind the scenes
  expect(pageErrors).toEqual([])
})
