// Display formatting for reported values. STRING OPERATIONS ONLY: no value is ever converted to a
// JavaScript number, rounded, scaled or recalculated. The only changes are thousands separators,
// a currency symbol / unit words, and a typographic minus sign.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MINUS = '−'

/** "2025-09-27" -> "Sep 27, 2025" (no Date object, so no time-zone shift). */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  const month = MONTHS[parseInt(m[2], 10) - 1]
  if (!month) return iso
  return `${month} ${parseInt(m[3], 10)}, ${m[1]}`
}

/** "1.0E-4" -> "0.00010", "2.5E3" -> "2500" by moving the decimal point in the text. */
export function expandExponent(text: string): string {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?[eE]([+-]?\d+)$/.exec(text.trim())
  if (!m) return text.trim()
  const sign = m[1] === '-' ? '-' : ''
  const intDigits = m[2] || ''
  const fracDigits = m[3] || ''
  const shift = parseInt(m[4], 10) // exponent: how far the point moves (an index, not a value)
  const digits = intDigits + fracDigits
  let point = intDigits.length + shift
  let all = digits
  if (point <= 0) {
    all = '0'.repeat(1 - point) + all
    point = 1
  } else if (point > all.length) {
    all = all + '0'.repeat(point - all.length)
  }
  let int = all.slice(0, point).replace(/^0+(?=\d)/, '')
  const frac = all.slice(point)
  if (int === '') int = '0'
  return sign + (frac ? `${int}.${frac}` : int)
}

function groupThousands(intDigits: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** Plain number text with separators: "-416161000000" -> "−416,161,000,000"; fractions kept as-is. */
export function formatNumberText(val: string): string {
  const t = expandExponent(val)
  const neg = t.startsWith('-')
  const body = t.replace(/^[+-]/, '')
  const [int, frac] = body.split('.')
  const grouped = groupThousands(int) + (frac !== undefined ? `.${frac}` : '')
  return (neg ? MINUS : '') + grouped
}

export interface FormattedValue {
  text: string // what the user sees, e.g. "$416,161,000,000" or "$6.13 per share" (= main + suffix)
  main: string // the number with its sign and currency, e.g. "$6.13"
  suffix: string // unit words after the number, e.g. " per share" ("" when none)
  plain: string // the number with separators only, e.g. "416,161,000,000"
}

export function formatValue(val: string, unit: string): FormattedValue {
  const plain = formatNumberText(val)
  const neg = plain.startsWith(MINUS)
  const abs = neg ? plain.slice(1) : plain
  const sign = neg ? MINUS : ''
  const [num, den] = unit.split('/')
  const money = (code: string, n: string): string => (code === 'USD' ? `$${n}` : `${code} ${n}`)
  const isCurrency = /^[A-Z]{3}$/.test(num) && num !== 'PURE'
  let main = plain
  let suffix = ''
  if (unit === 'pure') main = plain
  else if (unit === 'shares') suffix = ' shares'
  else if (isCurrency && den === 'shares') {
    main = `${sign}${money(num, abs)}`
    suffix = ' per share'
  } else if (isCurrency && !den) main = `${sign}${money(num, abs)}`
  else suffix = ` ${unit}`
  return { text: main + suffix, main, suffix, plain }
}

/** Reverses display formatting (used by tests and the verbatim checks). */
export function stripFormatting(text: string): string {
  return text
    .replace(/ per share$/, '')
    .replace(/ shares$/, '')
    .replace(/^(−?)\$/, '$1')
    .replace(/^(−?)[A-Z]{3} /, '$1')
    .replace(/−/g, '-')
    .replace(/,/g, '')
    .trim()
}

/** Human description of a unit, for table headers and tooltips. */
export function unitDescription(unit: string): string {
  if (unit === 'USD') return 'US dollars'
  if (unit === 'USD/shares') return 'US dollars per share'
  if (unit === 'shares') return 'number of shares'
  if (unit === 'pure') return 'a plain number or ratio, exactly as stored'
  return unit
}
