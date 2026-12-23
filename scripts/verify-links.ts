// LIVE CHECK: every 📎 link Distill shows for the test companies opens (HTTP 200 from sec.gov).
// Covers every displayed value's source document and the 25 most recent filings per company.
// Requests are sent one at a time, at most 5 per second, with the SEC contact header.
// Run: DISTILL_SEC_EMAIL=you@example.com npm run verify:links
import { COMPANIES, contact, displayedFacts, makeServices } from './verify-common'

const GAP_MS = 220 // under 5 requests per second
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function status(url: string, ua: string): Promise<number> {
  const res = await fetch(url, {
    headers: { 'User-Agent': ua, 'Accept-Encoding': 'gzip, deflate' }
  })
  await res.body?.cancel()
  return res.status
}

async function main(): Promise<void> {
  const ua = contact()
  const { companies } = makeServices()
  const urls = new Map<string, string>() // url -> where it is shown
  for (const c of COMPANIES) {
    const data = await companies.load(c.cik)
    for (const f of displayedFacts(data)) urls.set(f.url, `${c.name} value ${f.tag} ${f.end}`)
    const page = await companies.filings(c.cik, false)
    for (const f of page.filings.slice(0, 25))
      urls.set(f.url, `${c.name} filing ${f.form} ${f.filingDate}`)
  }
  console.log(
    `Checking ${urls.size} unique links (about ${Math.ceil((urls.size * GAP_MS) / 1000)} seconds)…`
  )
  let bad = 0
  for (const [url, where] of urls) {
    if (!/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\//.test(url)) {
      bad++
      console.log(`  ✗ not an SEC archive link: ${url} (${where})`)
      continue
    }
    const s = await status(url, ua)
    if (s === 403 || s === 429) {
      console.error(
        `SEC asked us to slow down (HTTP ${s}). Stopping; wait 10 minutes before trying again.`
      )
      process.exit(1)
    }
    if (s !== 200) {
      bad++
      console.log(`  ✗ HTTP ${s}: ${url} (${where})`)
    }
    await sleep(GAP_MS)
  }
  console.log(`\n${urls.size - bad} of ${urls.size} links return HTTP 200.`)
  if (bad > 0 || urls.size === 0) process.exit(1)
  console.log('PASS: every link works.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
