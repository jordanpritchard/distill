import { readFileSync, renameSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { CompanyHit, ProviderId, PublicSettings } from '../shared/types'
import { PROVIDER_BY_ID } from '../shared/models'
import { AppError } from './errors'
import { isEmail, plainName } from './sec/client'

/** Encrypts API keys at rest (Electron safeStorage in the app; a fake in tests). */
export interface KeyVault {
  available(): Promise<boolean>
  encrypt(plain: string): Promise<Buffer>
  decrypt(encrypted: Buffer): Promise<string>
}

interface Stored {
  secName: string
  secEmail: string
  activeProvider: ProviderId | null
  azureEndpoint: string
  recent: CompanyHit[]
  keys: Partial<Record<ProviderId, string>> // base64 of encrypted bytes — never plain text
}

/** Fresh defaults every time (a shared object would let one store's keys leak into another). */
const empty = (): Stored => ({
  secName: '',
  secEmail: '',
  activeProvider: null,
  azureEndpoint: '',
  recent: [],
  keys: {}
})

export class SettingsStore {
  private data: Stored = empty()
  private readonly needsReentry = new Set<ProviderId>()
  private saving: Promise<void> = Promise.resolve()

  constructor(
    private readonly file: string,
    private readonly vault: KeyVault
  ) {
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      return // first run
    }
    try {
      const saved = JSON.parse(text) as Partial<Stored>
      if (!saved || typeof saved !== 'object') throw new Error('not an object')
      this.data = { ...empty(), ...saved, keys: { ...(saved.keys ?? {}) } }
    } catch {
      // Unreadable: start fresh, but keep the damaged file instead of overwriting it.
      try {
        renameSync(file, `${file}.damaged-${Date.now()}`)
      } catch {
        // nothing more to do
      }
    }
  }

  /**
   * Writes a temporary file and renames it over the old one, so an interrupted save can never
   * leave half a settings file. Saves run one at a time.
   */
  private save(): Promise<void> {
    const run = this.saving.then(async () => {
      await mkdir(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      await writeFile(tmp, JSON.stringify(this.data, null, 2), 'utf8')
      await rename(tmp, this.file)
    })
    this.saving = run.catch(() => undefined)
    return run
  }

  get secName(): string {
    return this.data.secName
  }
  get secEmail(): string {
    return this.data.secEmail
  }
  get azureEndpoint(): string {
    return this.data.azureEndpoint
  }
  get activeProvider(): ProviderId | null {
    return this.data.activeProvider
  }

  getPublic(): PublicSettings {
    return {
      secName: this.data.secName,
      secEmail: this.data.secEmail,
      activeProvider: this.data.activeProvider,
      providersWithKey: (Object.keys(this.data.keys) as ProviderId[]).filter(
        (p) => !this.needsReentry.has(p)
      ),
      azureEndpoint: this.data.azureEndpoint,
      recent: this.data.recent,
      keyNeedsReentry: [...this.needsReentry]
    }
  }

  async setSecContact(name: string, email: string): Promise<void> {
    const typed = name.trim().replace(/\s+/g, ' ')
    const n = plainName(typed)
    const e = email.trim()
    if (typed.length < 2 || typed.length > 100)
      throw new AppError('invalid-input', 'Please enter your name.')
    if (!n) {
      throw new AppError(
        'invalid-input',
        'The SEC’s systems only accept plain English letters here. Please type your name in English letters (A to Z).'
      )
    }
    if (!isEmail(e) || e.length > 200)
      throw new AppError(
        'invalid-input',
        'Please enter a valid email address, using plain English letters.'
      )
    this.data.secName = n
    this.data.secEmail = e
    await this.save()
  }

  async setKey(provider: ProviderId, key: string, azureEndpoint?: string): Promise<void> {
    if (!PROVIDER_BY_ID.has(provider)) throw new AppError('invalid-input', 'Unknown AI provider.')
    const k = key.trim()
    if (k.length < 8 || k.length > 1000 || /\s/.test(k)) {
      throw new AppError(
        'invalid-input',
        'That doesn’t look like an API key. Please copy it again.'
      )
    }
    if (!(await this.vault.available())) {
      throw new AppError(
        'invalid-input',
        'This computer has no secure place to store the key, so Distill can’t save it.'
      )
    }
    this.data.keys[provider] = (await this.vault.encrypt(k)).toString('base64')
    this.needsReentry.delete(provider)
    this.data.activeProvider = provider
    if (provider === 'azure' && azureEndpoint !== undefined)
      this.data.azureEndpoint = azureEndpoint.trim()
    await this.save()
  }

  async removeKey(provider: ProviderId): Promise<void> {
    delete this.data.keys[provider]
    this.needsReentry.delete(provider)
    if (this.data.activeProvider === provider) this.data.activeProvider = null
    await this.save()
  }

  async setActiveProvider(provider: ProviderId): Promise<void> {
    if (!PROVIDER_BY_ID.has(provider)) throw new AppError('invalid-input', 'Unknown AI provider.')
    this.data.activeProvider = provider
    await this.save()
  }

  /** The decrypted key, or null. If it can't be decrypted (e.g. after an update), asks for re-entry. */
  async getKey(provider: ProviderId): Promise<string | null> {
    const enc = this.data.keys[provider]
    if (!enc) return null
    try {
      return await this.vault.decrypt(Buffer.from(enc, 'base64'))
    } catch {
      this.needsReentry.add(provider)
      return null
    }
  }

  async addRecent(hit: CompanyHit): Promise<void> {
    this.data.recent = [hit, ...this.data.recent.filter((r) => r.cik !== hit.cik)].slice(0, 8)
    await this.save()
  }
}
