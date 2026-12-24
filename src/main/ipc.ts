import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  shell,
  type IpcMainInvokeEvent
} from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  AskResult,
  CompanyData,
  CompanyHit,
  Fact,
  FilingsPage,
  ProviderId,
  PublicSettings,
  QuoteRow,
  Result,
  Table,
  UpdateStatus
} from '../shared/types'
import { PROVIDER_BY_ID } from '../shared/models'
import { ask } from './ai/ask'
import { complete } from './ai/providers'
import type { CompanyService } from './company'
import { AppError, toErrorShape } from './errors'
import { factsToCsv, filingsToCsv, tableToCsv } from './export'
import { isAllowedExternal } from './external'
import type { QuoteClient } from './market/quotes'
import type { DiskCache } from './sec/cache'
import type { SecClient } from './sec/client'
import type { SettingsStore } from './settings'
import type { Updates } from './updater'

export { isAllowedExternal }

export function openExternalSafely(url: string): void {
  if (isAllowedExternal(url)) void shell.openExternal(url)
}

function today(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export interface Services {
  window: () => BrowserWindow | null
  settings: SettingsStore
  companies: CompanyService
  sec: SecClient
  cache: DiskCache
  quotes: QuoteClient
  updates: Updates
  /** Tests only: sends AI requests to a local fake AI. */
  testAiFetch?: typeof fetch
}

export function registerIpc(s: Services): void {
  // Every call must come from the top frame of Distill's own window. (Navigation away from
  // Distill's page is blocked in index.ts, so that frame can only be showing Distill.)
  const fromOwnWindow = (event: IpcMainInvokeEvent): boolean => {
    const win = s.window()
    const frame = event.senderFrame
    if (!win || !frame || event.sender.id !== win.webContents.id) return false
    const main = win.webContents.mainFrame
    return frame.processId === main.processId && frame.routingId === main.routingId
  }
  const handle = <A extends unknown[], T>(
    channel: string,
    fn: (...args: A) => Promise<T> | T
  ): void => {
    ipcMain.handle(
      channel,
      async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<Result<T>> => {
        if (!fromOwnWindow(event)) {
          return { ok: false, error: { code: 'invalid-input', message: 'Not allowed.' } }
        }
        try {
          return { ok: true, value: await fn(...(args as A)) }
        } catch (err) {
          return { ok: false, error: toErrorShape(err) }
        }
      }
    )
  }

  const str = (v: unknown, max = 2000): string => {
    if (typeof v !== 'string' || v.length > max)
      throw new AppError('invalid-input', 'Invalid input.')
    return v
  }
  const provider = (v: unknown): ProviderId => {
    if (typeof v !== 'string' || !PROVIDER_BY_ID.has(v as ProviderId))
      throw new AppError('invalid-input', 'Unknown AI provider.')
    return v as ProviderId
  }

  handle('distill:getSettings', (): PublicSettings => s.settings.getPublic())
  handle('distill:saveSecContact', async (name: unknown, email: unknown) => {
    await s.settings.setSecContact(str(name, 200), str(email, 200))
    return s.settings.getPublic()
  })
  handle('distill:saveApiKey', async (p: unknown, key: unknown, endpoint: unknown) => {
    await s.settings.setKey(
      provider(p),
      str(key, 1000),
      endpoint === undefined ? undefined : str(endpoint, 300)
    )
    return s.settings.getPublic()
  })
  handle('distill:removeApiKey', async (p: unknown) => {
    await s.settings.removeKey(provider(p))
    return s.settings.getPublic()
  })
  handle('distill:setActiveProvider', async (p: unknown) => {
    await s.settings.setActiveProvider(provider(p))
    return s.settings.getPublic()
  })
  handle('distill:testApiKey', async (p: unknown): Promise<true> => {
    const id = provider(p)
    const key = await s.settings.getKey(id)
    if (!key) throw new AppError('no-api-key', 'No key saved for this provider yet.')
    await complete(
      PROVIDER_BY_ID.get(id)!,
      { apiKey: key, azureEndpoint: s.settings.azureEndpoint, fetchImpl: s.testAiFetch },
      {
        system: 'Reply with the single word OK.',
        user: 'Connection test from Distill.',
        maxOutputTokens: 2000
      }
    )
    return true
  })

  // ── Live prices (Finnhub, the user's own key) ──
  const marketKey = async (): Promise<string> => {
    const key = await s.settings.getMarketKey()
    if (!key) {
      throw new AppError(
        'no-api-key',
        'To see live prices, add a free Finnhub key in Settings → Stock prices.'
      )
    }
    return key
  }
  handle('distill:saveMarketKey', async (key: unknown) => {
    await s.settings.setMarketKey(str(key, 1000))
    return s.settings.getPublic()
  })
  handle('distill:removeMarketKey', async () => {
    await s.settings.removeMarketKey()
    return s.settings.getPublic()
  })
  handle('distill:testMarketKey', async (): Promise<true> => {
    await s.quotes.quote('AAPL', await marketKey())
    return true
  })
  handle('distill:getQuote', async (ticker: unknown): Promise<QuoteRow> =>
    s.quotes.quote(str(ticker, 10), await marketKey())
  )
  handle('distill:setWatchlist', async (items: unknown) => {
    await s.settings.setWatchlist(items)
    return s.settings.getPublic()
  })

  handle('distill:removeRecent', async (cik: unknown) => {
    await s.settings.removeRecent(str(cik, 10))
    return s.settings.getPublic()
  })
  handle('distill:searchCompanies', (q: unknown): Promise<CompanyHit[]> =>
    s.companies.search(str(q, 100))
  )
  handle('distill:loadCompany', async (cik: unknown, refresh: unknown): Promise<CompanyData> => {
    const data = await s.companies.load(str(cik, 10), refresh === true)
    await s.settings.addRecent({
      cik: data.info.cik,
      name: data.info.name,
      tickers: data.info.tickers,
      exchange: data.info.exchanges[0] ?? ''
    })
    return data
  })
  handle('distill:getFilings', (cik: unknown, more: unknown): Promise<FilingsPage> =>
    s.companies.filings(str(cik, 10), more === true)
  )
  handle('distill:getHistory', (cik: unknown, key: unknown): Promise<Fact[]> =>
    s.companies.history(str(cik, 10), str(key, 300))
  )

  handle(
    'distill:ask',
    async (cik: unknown, question: unknown, allowInterpretation: unknown): Promise<AskResult> => {
      const c = await s.companies.get(str(cik, 10))
      const id = s.settings.activeProvider
      const key = id ? await s.settings.getKey(id) : null
      if (!id || !key) {
        throw new AppError(
          'no-api-key',
          'To ask questions, add an AI key in Settings → API Key. Everything else in Distill works without one.'
        )
      }
      return ask({
        spec: PROVIDER_BY_ID.get(id)!,
        ctx: { apiKey: key, azureEndpoint: s.settings.azureEndpoint, fetchImpl: s.testAiFetch },
        model: c.model,
        info: c.info,
        filings: c.filings,
        question: str(question, 1000),
        allowInterpretation: allowInterpretation === true,
        today: today()
      })
    }
  )

  handle(
    'distill:exportTable',
    async (cik: unknown, table: unknown, suggested: unknown): Promise<string | null> => {
      const c = await s.companies.get(str(cik, 10))
      const t = table as Table
      if (!t || !Array.isArray(t.rows) || !Array.isArray(t.columns))
        throw new AppError('invalid-input', 'Nothing to export.')
      return saveCsv(s, tableToCsv(t, c.info), str(suggested, 200))
    }
  )
  handle(
    'distill:exportHistory',
    async (cik: unknown, key: unknown, suggested: unknown): Promise<string | null> => {
      const c = await s.companies.get(str(cik, 10))
      const facts = await s.companies.history(str(cik, 10), str(key, 300))
      return saveCsv(s, factsToCsv(facts, c.info), str(suggested, 200))
    }
  )
  handle(
    'distill:exportFilings',
    async (cik: unknown, suggested: unknown): Promise<string | null> => {
      const c = await s.companies.get(str(cik, 10))
      return saveCsv(s, filingsToCsv(c.filings, c.info), str(suggested, 200))
    }
  )

  handle('distill:openExternal', (url: unknown): boolean => {
    const u = str(url, 2000)
    if (!isAllowedExternal(u))
      throw new AppError(
        'invalid-input',
        'Distill only opens sec.gov, AI-provider and Finnhub pages.'
      )
    void shell.openExternal(u)
    return true
  })
  handle('distill:copyText', (text: unknown): boolean => {
    clipboard.writeText(str(text, 500))
    return true
  })
  // Resolves once printing has finished or been cancelled, so the window can put the page back.
  handle(
    'distill:print',
    () =>
      new Promise<boolean>((resolve) => {
        const win = s.window()
        if (!win) return resolve(false)
        win.webContents.print({ printBackground: true }, (ok) => resolve(ok))
      })
  )
  handle('distill:savePdf', async (suggested: unknown): Promise<string | null> => {
    const win = s.window()
    if (!win) return null
    const r = await dialog.showSaveDialog(win, {
      defaultPath: join(app.getPath('documents'), safeName(str(suggested, 200), 'pdf')),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (r.canceled || !r.filePath) return null
    const pdf = await win.webContents.printToPDF({ printBackground: true, landscape: true })
    await writeFile(r.filePath, pdf)
    return r.filePath
  })
  handle('distill:cacheInfo', async () => ({
    bytes: await s.cache.sizeBytes(),
    pausedUntil: s.sec.pausedUntilMs
  }))
  handle('distill:clearCache', async () => {
    await s.cache.clear()
    return true
  })
  handle('distill:getGuide', async (): Promise<string> =>
    readFile(join(app.getAppPath(), 'README.md'), 'utf8')
  )
  handle('distill:appInfo', () => ({ version: app.getVersion() }))
  handle('distill:updateStatus', (): UpdateStatus => s.updates.current)
  handle('distill:checkForUpdates', (): Promise<UpdateStatus> => s.updates.check())
  handle('distill:restartToUpdate', (): boolean => {
    s.updates.restartNow()
    return true
  })
}

function safeName(name: string, ext: string): string {
  const base =
    name
      .replace(/[^A-Za-z0-9 ._-]/g, '')
      .trim()
      .slice(0, 100) || 'Distill export'
  return `${base}.${ext}`
}

async function saveCsv(s: Services, csv: string, suggested: string): Promise<string | null> {
  const win = s.window()
  if (!win) return null
  const r = await dialog.showSaveDialog(win, {
    defaultPath: join(app.getPath('documents'), safeName(suggested, 'csv')),
    filters: [{ name: 'CSV (opens in Excel)', extensions: ['csv'] }]
  })
  if (r.canceled || !r.filePath) return null
  await writeFile(r.filePath, csv, 'utf8')
  return r.filePath
}
