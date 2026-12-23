import { describe, expect, it } from 'vitest'
import { expandExponent, formatDate, formatValue, stripFormatting } from '../src/shared/format'

describe('formatValue (string-only, verbatim)', () => {
  const cases: [string, string, string][] = [
    ['416161000000', 'USD', '$416,161,000,000'],
    ['6.13', 'USD/shares', '$6.13 per share'],
    ['0.10', 'pure', '0.10'],
    ['-0.5', 'USD', '−$0.5'],
    ['-12345', 'USD', '−$12,345'],
    ['1.0E-4', 'pure', '0.00010'],
    ['2.5E3', 'pure', '2,500'],
    ['12345678901234567890', 'USD', '$12,345,678,901,234,567,890'],
    ['9007199254740993', 'shares', '9,007,199,254,740,993 shares'],
    ['1234567', 'EUR', 'EUR 1,234,567'],
    ['1.5', 'EUR/shares', 'EUR 1.5 per share'],
    ['15115823000', 'shares', '15,115,823,000 shares'],
    ['999', 'USD', '$999'],
    ['0', 'USD', '$0'],
    ['42', 'employee', '42 employee']
  ]
  it.each(cases)('%s %s -> %s', (val, unit, expected) => {
    expect(formatValue(val, unit).text).toBe(expected)
  })

  it.each(cases)('stripping the formatting of %s gives back the source digits', (val, unit) => {
    const expected = expandExponent(val).replace(/^\+/, '')
    const stripped = stripFormatting(formatValue(val, unit).text).replace(/ [a-z]+$/, '')
    expect(stripped).toBe(expected)
  })

  it('never rounds or trims fractional digits', () => {
    expect(formatValue('0.123456789012345678901234', 'pure').text).toBe(
      '0.123456789012345678901234'
    )
    expect(formatValue('6.10', 'USD/shares').text).toBe('$6.10 per share')
  })
})

describe('expandExponent', () => {
  it('moves the decimal point without arithmetic', () => {
    expect(expandExponent('1.0E-4')).toBe('0.00010')
    expect(expandExponent('-3.2e2')).toBe('-320')
    expect(expandExponent('5E0')).toBe('5')
    expect(expandExponent('123.45')).toBe('123.45')
  })
})

describe('formatDate', () => {
  it('formats from text, no time-zone shift', () => {
    expect(formatDate('2025-09-27')).toBe('Sep 27, 2025')
    expect(formatDate('2026-01-01')).toBe('Jan 1, 2026')
    expect(formatDate('2025-12-31')).toBe('Dec 31, 2025')
    expect(formatDate('not a date')).toBe('not a date')
  })
})
