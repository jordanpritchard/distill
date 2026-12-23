import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** How long downloaded SEC data is reused before Distill asks SEC again. */
export const TTL = {
  tickers: 24 * 60 * 60 * 1000, // company list: 24 hours
  filings: 60 * 60 * 1000, // filing list: 1 hour
  facts: 12 * 60 * 60 * 1000, // financial data: 12 hours
  olderFilings: 30 * 24 * 60 * 60 * 1000 // older filing-history pages: 30 days
} as const

export interface CacheEntry {
  body: string
  fetchedAt: number
}

/**
 * Plain files on disk: `<hash>.json` holds SEC's response text exactly as received,
 * `<hash>.meta` holds the URL and when it was downloaded.
 */
export class DiskCache {
  constructor(private readonly dir: string) {}

  private paths(url: string): { body: string; meta: string } {
    const h = createHash('sha256').update(url).digest('hex').slice(0, 40)
    return { body: join(this.dir, `${h}.json`), meta: join(this.dir, `${h}.meta`) }
  }

  async get(url: string): Promise<CacheEntry | null> {
    const p = this.paths(url)
    try {
      const meta = JSON.parse(await readFile(p.meta, 'utf8')) as { url: string; fetchedAt: number }
      if (meta.url !== url) return null
      const body = await readFile(p.body, 'utf8')
      return { body, fetchedAt: meta.fetchedAt }
    } catch {
      return null
    }
  }

  async put(url: string, body: string, fetchedAt: number): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const p = this.paths(url)
    await writeFile(p.body, body, 'utf8')
    await writeFile(p.meta, JSON.stringify({ url, fetchedAt }), 'utf8')
  }

  async sizeBytes(): Promise<number> {
    let total = 0
    try {
      for (const name of await readdir(this.dir)) total += (await stat(join(this.dir, name))).size
    } catch {
      return 0
    }
    return total
  }

  async clear(): Promise<void> {
    await rm(this.dir, { recursive: true, force: true })
  }
}
