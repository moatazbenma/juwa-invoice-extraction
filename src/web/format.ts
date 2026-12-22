const LOCALE = 'fr-FR'

/** 104000 -> "1 040,00 €". A unit price can show more than two decimals. */
export function formatCents(cents: number): string {
  const amount = (cents / 100).toLocaleString(LOCALE, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 6,
  })
  return widenSpaces(amount)
}

export function formatQuantity(quantity: number): string {
  return widenSpaces(quantity.toLocaleString(LOCALE))
}

/** French numbers use a very thin space, so "1 040" can look like "1040" on screen. */
export function widenSpaces(text: string): string {
  return text.replaceAll('\u202f', '\u00a0')
}

/** "2026-06-03" -> "03/06/2026" */
export function formatDate(isoDate: string): string {
  return isoDate.split('-').reverse().join('/')
}
