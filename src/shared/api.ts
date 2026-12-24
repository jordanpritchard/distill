// The contract between the window (renderer) and the main process.
// The preload script implements it; the window sees it as `window.distill`.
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
  UpdateStatus,
  WatchItem
} from './types'

export type MenuAction = 'print' | 'pdf' | 'guide'

export interface DistillApi {
  getSettings(): Promise<Result<PublicSettings>>
  saveSecContact(name: string, email: string): Promise<Result<PublicSettings>>
  saveApiKey(
    provider: ProviderId,
    key: string,
    azureEndpoint?: string
  ): Promise<Result<PublicSettings>>
  removeApiKey(provider: ProviderId): Promise<Result<PublicSettings>>
  setActiveProvider(provider: ProviderId): Promise<Result<PublicSettings>>
  testApiKey(provider: ProviderId): Promise<Result<true>>
  saveMarketKey(key: string): Promise<Result<PublicSettings>>
  removeMarketKey(): Promise<Result<PublicSettings>>
  testMarketKey(): Promise<Result<true>>
  getQuote(ticker: string): Promise<Result<QuoteRow>>
  setWatchlist(items: WatchItem[]): Promise<Result<PublicSettings>>
  removeRecent(cik: string): Promise<Result<PublicSettings>>
  searchCompanies(q: string): Promise<Result<CompanyHit[]>>
  loadCompany(cik: string, refresh?: boolean): Promise<Result<CompanyData>>
  getFilings(cik: string, more?: boolean): Promise<Result<FilingsPage>>
  getHistory(cik: string, key: string): Promise<Result<Fact[]>>
  ask(cik: string, question: string, allowInterpretation: boolean): Promise<Result<AskResult>>
  exportTable(cik: string, table: Table, suggestedName: string): Promise<Result<string | null>>
  exportHistory(cik: string, key: string, suggestedName: string): Promise<Result<string | null>>
  exportFilings(cik: string, suggestedName: string): Promise<Result<string | null>>
  openExternal(url: string): Promise<Result<boolean>>
  copyText(text: string): Promise<Result<boolean>>
  print(): Promise<Result<boolean>>
  savePdf(suggestedName: string): Promise<Result<string | null>>
  cacheInfo(): Promise<Result<{ bytes: number; pausedUntil: number }>>
  clearCache(): Promise<Result<boolean>>
  getGuide(): Promise<Result<string>>
  appInfo(): Promise<Result<{ version: string }>>
  updateStatus(): Promise<Result<UpdateStatus>>
  checkForUpdates(): Promise<Result<UpdateStatus>>
  restartToUpdate(): Promise<Result<boolean>>
  onMenu(cb: (action: MenuAction) => void): () => void
  /** Called whenever the automatic update moves on (checking, downloading, ready…). */
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void
}
