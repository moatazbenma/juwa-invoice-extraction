const MONTHS = [
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
]

// Digits, alone or in groups of three separated by a space, then optional decimals after a comma.
const FRENCH_NUMBER = /^(\d+|\d{1,3}(?: \d{3})+)(?:,(\d+))?$/

/** "1 944,00 €" -> 194400 whole cents. More than two decimals -> null. */
export function parseAmount(text: string): number | null {
  const number = splitFrenchNumber(removeCurrency(text))
  return number === null || number.decimals.length > 2 ? null : toCents(number)
}

/** "0,125 €" -> 12.5 cents. A unit price can contain a part of a cent, so it is not rounded. */
export function parseUnitPrice(text: string): number | null {
  const number = splitFrenchNumber(removeCurrency(text))
  return number === null ? null : toCents(number)
}

/** "1,5" -> 1.5 */
export function parseQuantity(text: string): number | null {
  const number = splitFrenchNumber(cleanSpaces(text))
  return number === null ? null : Number(`${number.whole}.${number.decimals}`)
}

/** "03/06/26" or "3 juin 2026" -> "2026-06-03". Always day, month, year. */
export function parseDate(text: string): string | null {
  const clean = cleanSpaces(text).toLowerCase()

  const numeric = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(clean)
  if (numeric) {
    const [, day, month, year = ''] = numeric
    return toIsoDate(Number(day), Number(month), Number(year.length === 2 ? `20${year}` : year))
  }

  const written = /^(\d{1,2}|1er) (\p{L}+) (\d{4})$/u.exec(clean)
  if (written) {
    const [, day = '', month = '', year] = written
    return toIsoDate(parseInt(day, 10), MONTHS.indexOf(removeAccents(month)) + 1, Number(year))
  }

  return null
}

type FrenchNumber = { whole: string; decimals: string }

function splitFrenchNumber(text: string): FrenchNumber | null {
  const match = FRENCH_NUMBER.exec(text)
  if (!match) return null
  const [, whole = '', decimals = ''] = match
  return { whole: whole.replaceAll(' ', ''), decimals }
}

// Move the comma two places in the text, to avoid decimal errors such as 1.15 * 100.
function toCents({ whole, decimals }: FrenchNumber): number {
  const padded = decimals.padEnd(2, '0')
  return Number(`${whole}${padded.slice(0, 2)}.${padded.slice(2)}`)
}

function removeCurrency(text: string): string {
  return cleanSpaces(text).replace(/ ?(€|EUR)$/, '')
}

function toIsoDate(day: number, month: number, year: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  // JavaScript turns 31 February into 3 March, so check that nothing moved.
  const isReal =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  return isReal ? date.toISOString().slice(0, 10) : null
}

function removeAccents(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '')
}

// \s also matches non-breaking spaces.
function cleanSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}
