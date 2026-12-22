import type { Check, InvoiceFields, InvoiceLine, Warning } from '../shared/schema'

// Tolerances, in cents.
const LINE_TOLERANCE = 1
const SUM_TOLERANCE_PER_LINE = 1
const TTC_TOLERANCE = 1

type CheckResult = { check: Check; warning: Warning | null }
type Amount = { label: string; value: number | null }

export function runChecks(
  fields: InvoiceFields,
  lines: InvoiceLine[],
): { checks: Check[]; warnings: Warning[] } {
  const lineResults = lines.map(checkLine)
  const lineHasGap = lineResults.some(({ check }) => check.status === 'gap')

  const results = [...lineResults, checkSum(fields, lines, lineHasGap), checkTTC(fields)]
  return {
    checks: results.map((result) => result.check),
    warnings: results.flatMap((result) => result.warning ?? []),
  }
}

function checkLine(line: InvoiceLine, index: number): CheckResult {
  const name = 'line_total'
  const paths = ['quantity', 'unitPrice', 'lineTotal'].map((field) => `lines.${index}.${field}`)
  const number = index + 1
  const quantity = line.quantity.value
  const unitPrice = line.unitPrice.value
  const lineTotal = line.lineTotal.value

  if (quantity === null || unitPrice === null || lineTotal === null) {
    return notChecked(name, paths, `Ligne ${number} : calcul non vérifié.`, [
      { label: `quantité de la ligne ${number}`, value: quantity },
      { label: `prix unitaire de la ligne ${number}`, value: unitPrice },
      { label: `total de la ligne ${number}`, value: lineTotal },
    ])
  }

  const expected = Math.round(quantity * unitPrice)
  if (isClose(expected, lineTotal, LINE_TOLERANCE)) return passed(name, paths)
  return gap(
    name,
    paths,
    `Ligne ${number} : ${quantity.toLocaleString('fr-FR')} × ${euros(unitPrice)} = ${euros(expected)}, mais la facture indique ${euros(lineTotal)}.`,
  )
}

function checkSum(fields: InvoiceFields, lines: InvoiceLine[], lineHasGap: boolean): CheckResult {
  const name = 'lines_vs_ht'
  if (lines.length === 0) {
    return notChecked(name, ['lines', 'totalHT'], 'Somme des lignes non vérifiée.', [
      { label: 'lignes de la facture', value: null },
    ])
  }

  const paths = [...lines.map((_, index) => `lines.${index}.lineTotal`), 'totalHT']
  const totalHT = fields.totalHT.value
  const sum = sumOrNull(lines.map((line) => line.lineTotal.value))

  if (sum === null || totalHT === null) {
    return notChecked(name, paths, 'Somme des lignes non vérifiée.', [
      ...lines.map((line, i) => ({ label: `total de la ligne ${i + 1}`, value: line.lineTotal.value })),
      { label: 'total HT', value: totalHT },
    ])
  }

  if (isClose(sum, totalHT, SUM_TOLERANCE_PER_LINE * lines.length)) return passed(name, paths)

  const message = `Le total HT indiqué est de ${euros(totalHT)}, mais la somme des lignes est de ${euros(sum)}.`
  const recalculated = lineHasGap ? sumOrNull(lines.map(recalculate)) : null
  if (recalculated === null) return gap(name, paths, message)
  return gap(
    name,
    paths,
    `${message} Avec les lignes recalculées, la somme est de ${euros(recalculated)}.`,
  )
}

function checkTTC(fields: InvoiceFields): CheckResult {
  const name = 'ht_tva_vs_ttc'
  const paths = ['totalHT', 'tva', 'totalTTC']
  const totalHT = fields.totalHT.value
  const tva = fields.tva.value
  const totalTTC = fields.totalTTC.value

  if (totalHT === null || tva === null || totalTTC === null) {
    return notChecked(name, paths, 'Total TTC non vérifié.', [
      { label: 'total HT', value: totalHT },
      { label: 'montant de TVA', value: tva },
      { label: 'total TTC', value: totalTTC },
    ])
  }

  if (isClose(totalHT + tva, totalTTC, TTC_TOLERANCE)) return passed(name, paths)
  return gap(
    name,
    paths,
    `Total HT + TVA = ${euros(totalHT + tva)}, mais le total TTC indiqué est de ${euros(totalTTC)}.`,
  )
}

function passed(name: Check['name'], fields: string[]): CheckResult {
  return { check: { name, status: 'passed', fields }, warning: null }
}

function gap(name: Check['name'], fields: string[], message: string): CheckResult {
  return { check: { name, status: 'gap', fields }, warning: { type: name, fields, message } }
}

function notChecked(
  name: Check['name'],
  fields: string[],
  intro: string,
  amounts: Amount[],
): CheckResult {
  const missing = amounts.filter(({ value }) => value === null).map(({ label }) => label)
  const title = missing.length > 1 ? 'Valeurs manquantes' : 'Valeur manquante'
  const message = `${intro} ${title} : ${missing.join(', ')}.`
  return { check: { name, status: 'not_checked', fields }, warning: { type: name, fields, message } }
}

function recalculate({ quantity, unitPrice }: InvoiceLine): number | null {
  if (quantity.value === null || unitPrice.value === null) return null
  return Math.round(quantity.value * unitPrice.value)
}

/** One missing amount makes the whole sum unknown: null is never counted as 0. */
function sumOrNull(amounts: (number | null)[]): number | null {
  let sum = 0
  for (const amount of amounts) {
    if (amount === null) return null
    sum += amount
  }
  return sum
}

function isClose(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance
}

function euros(cents: number): string {
  return (cents / 100).toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 6,
  })
}
