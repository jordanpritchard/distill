// The window's only bridge to the main process: one narrow function per action.
// No Node.js, no ipcRenderer, no file system is exposed.
import { contextBridge, ipcRenderer } from 'electron'
import type { DistillApi } from '../shared/api'
import type { UpdateStatus } from '../shared/types'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (channel: string, ...args: unknown[]): Promise<any> =>
  ipcRenderer.invoke(channel, ...args)

const api: DistillApi = {
  getSettings: () => call('distill:getSettings'),
  saveSecContact: (name: string, email: string) => call('distill:saveSecContact', name, email),
  saveApiKey: (provider, key: string, azureEndpoint?: string) =>
    call('distill:saveApiKey', provider, key, azureEndpoint),
  removeApiKey: (provider) => call('distill:removeApiKey', provider),
  setActiveProvider: (provider) => call('distill:setActiveProvider', provider),
  testApiKey: (provider) => call('distill:testApiKey', provider),
  saveMarketKey: (key: string) => call('distill:saveMarketKey', key),
  removeMarketKey: () => call('distill:removeMarketKey'),
  testMarketKey: () => call('distill:testMarketKey'),
  getQuote: (ticker: string) => call('distill:getQuote', ticker),
  setWatchlist: (items) => call('distill:setWatchlist', items),
  removeRecent: (cik: string) => call('distill:removeRecent', cik),
  searchCompanies: (q: string) => call('distill:searchCompanies', q),
  loadCompany: (cik: string, refresh = false) => call('distill:loadCompany', cik, refresh),
  getFilings: (cik: string, more = false) => call('distill:getFilings', cik, more),
  getHistory: (cik: string, key: string) => call('distill:getHistory', cik, key),
  ask: (cik: string, question: string, allowInterpretation: boolean) =>
    call('distill:ask', cik, question, allowInterpretation),
  exportTable: (cik: string, table, suggestedName: string) =>
    call('distill:exportTable', cik, table, suggestedName),
  exportHistory: (cik: string, key: string, suggestedName: string) =>
    call('distill:exportHistory', cik, key, suggestedName),
  exportFilings: (cik: string, suggestedName: string) =>
    call('distill:exportFilings', cik, suggestedName),
  openExternal: (url: string) => call('distill:openExternal', url),
  copyText: (text: string) => call('distill:copyText', text),
  print: () => call('distill:print'),
  savePdf: (suggestedName: string) => call('distill:savePdf', suggestedName),
  cacheInfo: () => call('distill:cacheInfo'),
  clearCache: () => call('distill:clearCache'),
  getGuide: () => call('distill:getGuide'),
  appInfo: () => call('distill:appInfo'),
  updateStatus: () => call('distill:updateStatus'),
  checkForUpdates: () => call('distill:checkForUpdates'),
  restartToUpdate: () => call('distill:restartToUpdate'),
  onMenu: (cb: (action: 'print' | 'pdf' | 'guide') => void): (() => void) => {
    const handlers: [string, () => void][] = [
      ['distill:menu-print', () => cb('print')],
      ['distill:menu-pdf', () => cb('pdf')],
      ['distill:menu-guide', () => cb('guide')]
    ]
    handlers.forEach(([ch, h]) => ipcRenderer.on(ch, h))
    return () => handlers.forEach(([ch, h]) => ipcRenderer.removeListener(ch, h))
  },
  onUpdateStatus: (cb: (status: UpdateStatus) => void): (() => void) => {
    const h = (_e: unknown, status: UpdateStatus): void => cb(status)
    ipcRenderer.on('distill:update-status', h)
    return () => ipcRenderer.removeListener('distill:update-status', h)
  }
}

contextBridge.exposeInMainWorld('distill', api)
