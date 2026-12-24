import {
  app,
  BrowserWindow,
  Menu,
  safeStorage,
  screen,
  session,
  shell,
  type MenuItemConstructorOptions
} from 'electron'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CompanyService } from './company'
import { isAllowedExternal, openExternalSafely, registerIpc } from './ipc'
import { DiskCache } from './sec/cache'
import { SecClient, buildUserAgent } from './sec/client'
import { QuoteClient } from './market/quotes'
import { SettingsStore } from './settings'
import { Updates } from './updater'

// Tests may point Distill at a throw-away data folder.
if (process.env.DISTILL_USER_DATA) app.setPath('userData', process.env.DISTILL_USER_DATA)

// One Distill at a time, so two windows can never double the request rate to the SEC.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.enableSandbox()
  start()
}

function start(): void {
  let mainWindow: BrowserWindow | null = null
  const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      openExternalSafely(url)
      return { action: 'deny' }
    })
    // Distill is a single page and never navigates. Blocking every navigation also stops a file
    // dragged onto the window from replacing Distill (allowed sec.gov links open in the browser).
    contents.on('will-navigate', (e, url) => {
      e.preventDefault()
      openExternalSafely(url)
    })
    contents.on('will-attach-webview', (e) => e.preventDefault())
  })

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
    session.defaultSession.setPermissionCheckHandler(() => false)

    const userData = app.getPath('userData')
    const settings = new SettingsStore(join(userData, 'settings.json'), {
      available: () => safeStorage.isAsyncEncryptionAvailable(),
      encrypt: (s) => safeStorage.encryptStringAsync(s),
      decrypt: async (b) => (await safeStorage.decryptStringAsync(b)).result
    })
    const cache = new DiskCache(join(userData, 'sec-cache'))
    const pauseFile = join(userData, 'sec-pause.json')
    const sec = new SecClient({
      cache,
      userAgent: () => buildUserAgent(app.getVersion(), settings.secName, settings.secEmail),
      pausedUntil: readPause(pauseFile),
      onPause: (until) =>
        void writeFile(pauseFile, JSON.stringify({ until })).catch(() => undefined)
    })
    const companies = new CompanyService(sec)
    // Tests may point Live prices at a local fake Finnhub; never in the installed app.
    const testMarketUrl = !app.isPackaged ? process.env.DISTILL_TEST_MARKET_URL : undefined
    const quotes = new QuoteClient(testMarketUrl ? { baseURL: testMarketUrl } : {})
    const updates = new Updates((status) =>
      mainWindow?.webContents.send('distill:update-status', status)
    )
    // Tests may send Ask's AI requests to a local fake AI; never in the installed app.
    const testAiUrl = !app.isPackaged ? process.env.DISTILL_TEST_AI_URL : undefined
    const testAiFetch: typeof fetch | undefined = testAiUrl
      ? (input, init) => {
          const u = new URL(input instanceof Request ? input.url : String(input))
          return fetch(new URL(u.pathname + u.search, testAiUrl), init)
        }
      : undefined
    registerIpc({
      window: () => mainWindow,
      settings,
      companies,
      sec,
      cache,
      quotes,
      updates,
      testAiFetch
    })

    const createWindow = (): void => {
      const area = screen.getPrimaryDisplay().workAreaSize
      mainWindow = new BrowserWindow({
        width: Math.min(1480, area.width),
        height: Math.min(980, area.height),
        minWidth: 960,
        minHeight: 640,
        show: false,
        title: 'Distill',
        backgroundColor: '#ffffff',
        webPreferences: {
          preload: join(__dirname, '../preload/index.js'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
          spellcheck: false
        }
      })
      mainWindow.on('ready-to-show', () => mainWindow?.show())
      mainWindow.on('closed', () => (mainWindow = null))
      if (isDev) void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL!)
      else void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
    }

    Menu.setApplicationMenu(buildMenu(isDev, () => mainWindow))
    createWindow()
    updates.start()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

/** A pause the SEC asked for in an earlier session (0 if none). */
function readPause(file: string): number {
  try {
    const until = (JSON.parse(readFileSync(file, 'utf8')) as { until?: unknown }).until
    return typeof until === 'number' ? until : 0
  } catch {
    return 0
  }
}

function buildMenu(isDev: boolean, win: () => BrowserWindow | null): Menu {
  const send = (channel: string) => () => win()?.webContents.send(channel)
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: send('distill:menu-print') },
        {
          label: 'Save as PDF…',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: send('distill:menu-pdf')
        },
        { type: 'separator' },
        process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
        { role: 'zoomIn', accelerator: 'CmdOrCtrl+Plus', visible: false },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(isDev ? [{ role: 'reload' as const }, { role: 'toggleDevTools' as const }] : [])
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Distill guide', click: send('distill:menu-guide') },
        {
          label: 'SEC access policy',
          click: () => {
            const url =
              'https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data'
            if (isAllowedExternal(url)) void shell.openExternal(url)
          }
        }
      ]
    }
  ]
  return Menu.buildFromTemplate(template)
}
