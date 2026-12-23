import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { factsToCsv, filingsToCsv, tableToCsv } from '../src/main/export'
import { isAllowedExternal } from '../src/main/external'
import { KEY_METRICS } from '../src/main/sec/metrics'
import { SettingsStore, type KeyVault } from '../src/main/settings'
import { factPeriod, factPeriodInSentence, periodDiffers } from '../src/shared/labels'
import type { CompanyInfo, Fact, Filing } from '../src/shared/types'
import { loadCompany } from './helpers'

const INFO: CompanyInfo = {
  cik: '0000320193',
  name: 'Apple Inc.',
  tickers: ['AAPL'],
  exchanges: ['Nasdaq'],
  sicDescription: '',
  fiscalYearEnd: '0926',
  stateOfIncorporation: 'CA',
  category: '',
  filesTenK: true
}

/** Minimal CSV reader for the tests (handles quoted fields). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell.replace(/\r$/, ''))
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  return rows
}

describe('CSV export', () => {
  const { model } = loadCompany('aapl')
  const table = model.table('By year', KEY_METRICS, model.annualColumns().slice(-5))

  it('starts with a BOM so Excel reads it as UTF-8, and uses CRLF line ends', () => {
    const csv = tableToCsv(table, INFO)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.includes('\r\n')).toBe(true)
  })

  it('writes every value with its exact digits and its source link', () => {
    const rows = parseCsv(tableToCsv(table, INFO).slice(1))
    const header = rows[0]
    const vi = header.indexOf('Value (as filed)')
    const ui = header.indexOf('Source link')
    const ai = header.indexOf('Accession number')
    let checked = 0
    for (const row of table.rows) {
      for (const cell of row.cells) {
        if (!cell.fact) continue
        const line = rows.find(
          (r) =>
            r[ai] === cell.fact!.accn &&
            r[header.indexOf('XBRL item')] === `${cell.fact!.taxonomy}:${cell.fact!.tag}` &&
            r[header.indexOf('Period end')] === cell.fact!.end
        )
        expect(line, `${cell.fact.tag} ${cell.fact.end}`).toBeTruthy()
        expect(line![vi].replace(/,/g, '')).toBe(cell.fact.val)
        expect(line![ui]).toBe(cell.fact.url)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(30)
  })

  it('neutralises text that a spreadsheet would run as a formula', () => {
    const evil: Filing = {
      accn: '0000320193-26-000001',
      form: '8-K',
      filingDate: '2026-01-02',
      reportDate: '',
      primaryDocument: 'x.htm',
      description: '=HYPERLINK("http://evil.example","click")',
      items: '',
      url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/x.htm',
      indexUrl: ''
    }
    const rows = parseCsv(
      filingsToCsv(
        [evil, { ...evil, description: '+1+cmd' }, { ...evil, description: '@SUM(A1)' }],
        INFO
      ).slice(1)
    )
    const di = rows[0].indexOf('Description')
    for (const r of rows.slice(1)) expect(r[di].startsWith("'")).toBe(true)
  })

  it('keeps negative numbers as numbers (not neutralised) in the value column', () => {
    const f: Fact = { ...table.rows[0].cells.find((c) => c.fact)!.fact!, val: '-1250000' }
    const rows = parseCsv(factsToCsv([f], INFO).slice(1))
    expect(rows[1][rows[0].indexOf('Value (as filed)')]).toBe('-1,250,000')
  })
})

describe('settings and keys', () => {
  let dir = ''
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))

  const vault = (broken = false): KeyVault => ({
    available: async () => true,
    encrypt: async (s) => Buffer.from(`enc:${Buffer.from(s).toString('hex')}`),
    decrypt: async (b) => {
      if (broken) throw new Error('cannot decrypt')
      return Buffer.from(b.toString().slice(4), 'hex').toString()
    }
  })

  it('never writes the API key to disk in plain text', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-settings-'))
    const file = join(dir, 'settings.json')
    const s = new SettingsStore(file, vault())
    await s.setKey('gemini', 'AIzaSyTESTKEY1234567890')
    expect(readFileSync(file, 'utf8')).not.toContain('AIzaSyTESTKEY1234567890')
    expect(await new SettingsStore(file, vault()).getKey('gemini')).toBe('AIzaSyTESTKEY1234567890')
    expect(s.getPublic().providersWithKey).toEqual(['gemini'])
    expect(s.getPublic().activeProvider).toBe('gemini')
    expect(JSON.stringify(s.getPublic())).not.toContain('AIzaSy')
  })

  it('asks for the key again when it cannot be decrypted', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-settings-'))
    const file = join(dir, 'settings.json')
    await new SettingsStore(file, vault()).setKey('anthropic', 'sk-ant-test-1234567890')
    const s = new SettingsStore(file, vault(true))
    expect(await s.getKey('anthropic')).toBeNull()
    expect(s.getPublic().keyNeedsReentry).toEqual(['anthropic'])
    expect(s.getPublic().providersWithKey).toEqual([])
  })

  it('validates the SEC contact and rejects keys with spaces', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-settings-'))
    const s = new SettingsStore(join(dir, 'settings.json'), vault())
    await expect(s.setSecContact('A', 'not-an-email')).rejects.toThrow()
    await s.setSecContact('  Pat   Smith ', ' pat@example.com ')
    expect(s.secName).toBe('Pat Smith')
    expect(s.secEmail).toBe('pat@example.com')
    await expect(s.setKey('openai', 'sk proj with spaces')).rejects.toThrow()
  })

  it('stores accented names in the plain letters the SEC accepts, and refuses other scripts', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-settings-'))
    const s = new SettingsStore(join(dir, 'settings.json'), vault())
    await s.setSecContact('José García', 'jose@example.com')
    expect(s.secName).toBe('Jose Garcia')
    await expect(s.setSecContact('王小明', 'w@example.com')).rejects.toMatchObject({
      code: 'invalid-input'
    })
    expect(s.secName).toBe('Jose Garcia')
  })

  it('keeps a damaged settings file aside instead of silently losing it', () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-settings-'))
    const file = join(dir, 'settings.json')
    writeFileSync(file, '{"secName": "Pat", "keys": {"gem')
    const s = new SettingsStore(file, vault())
    expect(s.secName).toBe('')
    expect(readdirSync(dir).some((f) => f.startsWith('settings.json.damaged-'))).toBe(true)
  })

  it('never leaves a half-written file, even when saves overlap', async () => {
    dir = mkdtempSync(join(tmpdir(), 'distill-settings-'))
    const file = join(dir, 'settings.json')
    const s = new SettingsStore(file, vault())
    await Promise.all([
      s.setSecContact('Pat Smith', 'pat@example.com'),
      s.setKey('gemini', 'AIzaSyTESTKEY1234567890'),
      s.setKey('anthropic', 'sk-ant-test-1234567890')
    ])
    const onDisk = JSON.parse(readFileSync(file, 'utf8'))
    expect(onDisk.secName).toBe('Pat Smith')
    expect(Object.keys(onDisk.keys).sort()).toEqual(['anthropic', 'gemini'])
    expect(readdirSync(dir)).toEqual(['settings.json'])
  })
})

describe('external links', () => {
  it('opens only https links to the allowed hosts', () => {
    expect(isAllowedExternal('https://www.sec.gov/Archives/edgar/data/320193/x.htm')).toBe(true)
    expect(isAllowedExternal('https://aistudio.google.com/apikey')).toBe(true)
    expect(isAllowedExternal('https://distill-tool.com')).toBe(true)
    expect(isAllowedExternal('https://distill-tool.com.evil.example/')).toBe(false)
    expect(isAllowedExternal('http://www.sec.gov/')).toBe(false)
    expect(isAllowedExternal('https://www.sec.gov.evil.example/')).toBe(false)
    expect(isAllowedExternal('https://evil.example/?u=https://www.sec.gov')).toBe(false)
    expect(isAllowedExternal('https://user@www.sec.gov/')).toBe(false)
    expect(isAllowedExternal('file:///etc/passwd')).toBe(false)
    expect(isAllowedExternal('javascript:alert(1)')).toBe(false)
    expect(isAllowedExternal('not a url')).toBe(false)
  })
})

describe('period labels', () => {
  it('names period lengths and keeps month capitals mid-sentence', () => {
    expect(factPeriod({ start: '2024-09-29', end: '2025-09-27' })).toBe('Year ended Sep 27, 2025')
    expect(factPeriod({ start: '2025-06-29', end: '2025-09-27' })).toBe(
      '3 months ended Sep 27, 2025'
    )
    expect(factPeriod({ start: '2024-09-29', end: '2025-03-29' })).toBe(
      '6 months ended Mar 29, 2025'
    )
    expect(factPeriod({ start: null, end: '2025-09-27' })).toBe('As of Sep 27, 2025')
    expect(factPeriod({ start: '2025-01-01', end: '2025-02-15' })).toBe(
      'Jan 1, 2025 to Feb 15, 2025'
    )
    expect(factPeriodInSentence({ start: '2024-09-29', end: '2025-09-27' })).toBe(
      'year ended Sep 27, 2025'
    )
  })

  it('flags a value whose period differs from its column', () => {
    const { model } = loadCompany('aapl')
    const cols = model.quarterColumns()
    const q4 = cols.find((c) => c.form === '10-K')!
    const t = model.table(
      'q',
      KEY_METRICS.filter((m) => m.id === 'revenue'),
      [q4]
    )
    const f = t.rows[0].cells[0].fact!
    // Recent Apple 10-Ks have no 3-month revenue, so the Q4 column shows the full year — and says so.
    if (f.start && f.end === q4.end) {
      const isYear = factPeriod(f).startsWith('Year')
      expect(periodDiffers(f, q4)).toBe(isYear)
    }
  })
})
