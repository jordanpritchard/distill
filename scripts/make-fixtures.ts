// Downloads real SEC data for test fixtures, through Distill's own rate-limited client.
// Usage: DISTILL_SEC_UA="Your Name you@example.com" npx tsx scripts/make-fixtures.ts
// Fixtures are trimmed to the key-metric tags (SEC data is public domain).

import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DiskCache } from '../src/main/sec/cache'
import { SecClient } from '../src/main/sec/client'
import { parseJsonLossless } from '../src/main/sec/facts'
import { companyFactsUrl, submissionsUrl } from '../src/main/sec/links'
import { KEY_METRICS } from '../src/main/sec/metrics'

const COMPANIES: Record<string, string> = { aapl: '320193', msft: '789019', jpm: '19617' }
const EXTRA_TAGS = ['us-gaap:GrossProfit', 'us-gaap:ResearchAndDevelopmentExpense']

async function main(): Promise<void> {
  const ua = process.env.DISTILL_SEC_UA
  if (!ua) throw new Error('Set DISTILL_SEC_UA="Name email"')
  const client = new SecClient({
    cache: new DiskCache(join(tmpdir(), 'distill-fixture-cache')),
    userAgent: () => `Distill-dev ${ua}`
  })
  const keep = new Set([...KEY_METRICS.flatMap((m) => m.tags), ...EXTRA_TAGS])
  const out = join(__dirname, '..', 'test', 'fixtures')
  await mkdir(out, { recursive: true })
  for (const [name, cik] of Object.entries(COMPANIES)) {
    const subs = await client.get(submissionsUrl(cik), 0)
    const facts = await client.get(companyFactsUrl(cik), 0)
    const data = parseJsonLossless(facts.value) as {
      facts: Record<string, Record<string, unknown>>
    }
    for (const [tax, concepts] of Object.entries(data.facts)) {
      for (const tag of Object.keys(concepts)) {
        if (tax !== 'dei' && !keep.has(`${tax}:${tag}`)) delete concepts[tag]
      }
      if (Object.keys(concepts).length === 0) delete data.facts[tax]
    }
    // write numbers back exactly as SEC sent them
    const text = JSON.stringify(data).replace(/"val":"(-?[0-9.eE+-]+)"/g, '"val":$1')
    await writeFile(join(out, `${name}-facts.json`), text)
    await writeFile(join(out, `${name}-submissions.json`), subs.value)
    console.log(`${name}: facts ${text.length} bytes, submissions ${subs.value.length} bytes`)
  }
  const gaps = client.sentAt.slice(1).map((t, i) => t - client.sentAt[i])
  console.log(
    `requests: ${client.sentAt.length}, smallest gap between requests: ${Math.min(...gaps)} ms`
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
