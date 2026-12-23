import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'

const FIRST_CHECK_MS = 10_000
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

/**
 * Automatic updates from Distill's GitHub releases (the feed is written into the app by
 * electron-builder's `publish` setting). A new version downloads in the background and installs
 * when Distill quits, or right away with "Restart now". On a Mac, macOS only accepts an update
 * signed with the same Developer ID as the installed app.
 */
export class Updates {
  private status: UpdateStatus = { state: 'idle' }

  constructor(private readonly notify: (s: UpdateStatus) => void) {}

  get current(): UpdateStatus {
    return this.status
  }

  private set(s: UpdateStatus): void {
    this.status = s
    this.notify(s)
  }

  start(): void {
    if (!app.isPackaged) {
      this.set({ state: 'unavailable' })
      return
    }
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.allowPrerelease = false
    autoUpdater.on('checking-for-update', () => this.set({ state: 'checking' }))
    autoUpdater.on('update-not-available', () => this.set({ state: 'none', checkedAt: Date.now() }))
    autoUpdater.on('update-available', (info) =>
      this.set({ state: 'downloading', version: info.version })
    )
    autoUpdater.on('update-downloaded', (info) =>
      this.set({ state: 'ready', version: info.version })
    )
    // An error can also come after "ready": on a Mac the update is announced as downloaded a few
    // seconds before macOS has finished preparing it (that can fail, e.g. on a full disk). Then
    // there is nothing to install, so the banner goes away and the next check tries again.
    autoUpdater.on('error', (err) => {
      console.error('Update failed:', err)
      this.set({
        state: 'error',
        message:
          'Distill couldn’t download or install the update just now. It will try again later. (On a Mac, Distill needs to be in your Applications folder to update itself.)'
      })
    })
    setTimeout(() => void this.check(), FIRST_CHECK_MS)
    setInterval(() => void this.check(), CHECK_EVERY_MS)
  }

  async check(): Promise<UpdateStatus> {
    // Nothing to do while a download is under way or one is already waiting to install.
    const busy = this.status.state === 'downloading' || this.status.state === 'ready'
    if (!app.isPackaged || busy) return this.status
    try {
      await autoUpdater.checkForUpdates()
    } catch {
      // reported through the 'error' event
    }
    return this.status
  }

  restartNow(): void {
    if (this.status.state === 'ready') autoUpdater.quitAndInstall()
  }
}
