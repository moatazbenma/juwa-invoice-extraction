import { describe, expect, test } from 'vitest'
import { invoiceSchema, type InvoiceFields, type InvoiceLine } from '../shared/schema'
import { runChecks } from './checks'
import { parseAmount, parseDate, parseQuantity, parseUnitPrice } from './parse'

// The tests start from the text printed on the invoices.
const amount = (text: string) => ({ value: parseAmount(text), source: text })

function line(description: string, quantity: string, unitPrice: string, lineTotal: string): InvoiceLine {
  return {
    description: { value: description, source: description },
    quantity: { value: parseQuantity(quantity), source: quantity },
    unitPrice: { value: parseUnitPrice(unitPrice), source: unitPrice },
    lineTotal: amount(lineTotal),
  }
}

function fields(totalHT: string, tva: string, totalTTC: string): InvoiceFields {
  return {
    supplier: { value: 'Studio Botanica', source: 'STUDIO BOTANICA' },
    otherSellerName: { value: null, source: null },
    date: { value: parseDate('03/06/26'), source: '03/06/26' },
    invoiceNumber: { value: '2026-087', source: '2026-087' },
    totalHT: amount(totalHT),
    tva: amount(tva),
    totalTTC: amount(totalTTC),
  }
}

const botanicaFields = fields('1 040€', '208€', '1 248€')
const botanicaLines = [
  line('Tonte et débroussaillage (1 200 m²)', '1', '320€', '320€'),
  line('Taille de haies et évacuation', '4', '95€', '285€'),
  line('Plantation massifs (fourniture incluse)', '1', '140€', '140€'),
  line('Traitement phytosanitaire doux', '3', '60€', '180€'),
]

const statuses = (result: ReturnType<typeof runChecks>) => result.checks.map((check) => check.status)

// French number formatting uses non-breaking spaces.
const messages = (result: ReturnType<typeof runChecks>) =>
  result.warnings.map((warning) => warning.message.replace(/\s/g, ' '))

describe('real invoices', () => {
  test('Meca-Precision passes every check', () => {
    const result = runChecks(fields('3 753,00 €', '750,60 €', '4 503,60 €'), [
      line('Vérin hydraulique', '4', '486,00 €', '1 944,00 €'),
      line("Kit joints d'étanchéité", '12', '38,50 €', '462,00 €'),
      line('Usinage flasque', '6', '152,00 €', '912,00 €'),
      line('Contrôle dimensionnel', '1', '290,00 €', '290,00 €'),
      line('Forfait emballage et transport', '1', '145,00 €', '145,00 €'),
    ])
    expect(statuses(result)).toEqual(Array(7).fill('passed'))
    expect(result.warnings).toEqual([])
  })

  test('the 2009 scan passes with 19.6% TVA', () => {
    const result = runChecks(fields('338,95', '66,43', '405,38 EUR'), [
      line('Roulement a billes', '8', '14,60', '116,80'),
      line('Courroie trapezoidale', '6', '9,85', '59,10'),
      line('Graisse lithium', '24', '4,20', '100,80'),
      line('Joint spi', '15', '2,95', '44,25'),
      line('Port et emballage', '1', '18,00', '18,00'),
    ])
    expect(statuses(result)).toEqual(Array(7).fill('passed'))
    expect(result.warnings).toEqual([])
  })

  test('Studio Botanica shows a gap on line 2 and on total HT', () => {
    const result = runChecks(botanicaFields, botanicaLines)
    expect(statuses(result)).toEqual(['passed', 'gap', 'passed', 'passed', 'gap', 'passed'])
    expect(messages(result)).toEqual([
      'Ligne 2 : 4 × 95,00 € = 380,00 €, mais la facture indique 285,00 €.',
      'Le total HT indiqué est de 1 040,00 €, mais la somme des lignes est de 925,00 €. Avec les lignes recalculées, la somme est de 1 020,00 €.',
    ])
    expect(result.warnings[0]?.fields).toEqual(['lines.1.quantity', 'lines.1.unitPrice', 'lines.1.lineTotal'])
  })
})

describe('missing amounts', () => {
  test('a null line total gives "not checked" for the line and the sum', () => {
    const lines = [line('A', '1', '10,00', '10,00'), line('B', '1', '20,00', 'illisible')]
    const result = runChecks(fields('30,00', '6,00', '36,00'), lines)
    expect(statuses(result)).toEqual(['passed', 'not_checked', 'not_checked', 'passed'])
    expect(messages(result)).toEqual([
      'Ligne 2 : calcul non vérifié. Valeur manquante : total de la ligne 2.',
      'Somme des lignes non vérifiée. Valeur manquante : total de la ligne 2.',
    ])
  })

  test('a null TVA gives "not checked" for the TTC', () => {
    const result = runChecks(fields('10,00', '', '10,00'), [line('A', '1', '10,00', '10,00')])
    expect(statuses(result)).toEqual(['passed', 'passed', 'not_checked'])
    expect(messages(result)).toEqual(['Total TTC non vérifié. Valeur manquante : montant de TVA.'])
  })

  test('an invoice without lines is not compared with 0', () => {
    const result = runChecks(fields('10,00', '2,00', '12,00'), [])
    expect(statuses(result)).toEqual(['not_checked', 'passed'])
  })

  test('the recalculated sum is not shown if one line cannot be recalculated', () => {
    const lines = [line('A', '2', '10,00', '10,00'), line('B', '?', '20,00', '20,00')]
    const result = runChecks(fields('50,00', '10,00', '60,00'), lines)
    expect(statuses(result)).toEqual(['gap', 'not_checked', 'gap', 'passed'])
    expect(messages(result)[2]).toBe(
      'Le total HT indiqué est de 50,00 €, mais la somme des lignes est de 30,00 €.',
    )
  })
})

describe('tolerance', () => {
  test.each([
    ['10,01', 'passed'],
    ['10,02', 'gap'],
  ])('line: 1 × 10,00 vs %s is %s', (lineTotal, status) => {
    const result = runChecks(fields(lineTotal, '0,00', lineTotal), [line('A', '1', '10,00', lineTotal)])
    expect(statuses(result)[0]).toBe(status)
  })

  test.each([
    ['20,02', 'passed'],
    ['20,03', 'gap'],
  ])('sum of 2 lines: 20,00 vs %s is %s', (totalHT, status) => {
    const lines = [line('A', '1', '10,00', '10,00'), line('B', '1', '10,00', '10,00')]
    expect(statuses(runChecks(fields(totalHT, '0,00', totalHT), lines))[2]).toBe(status)
  })

  test.each([
    ['12,01', 'passed'],
    ['12,02', 'gap'],
  ])('TTC: 10,00 + 2,00 vs %s is %s', (totalTTC, status) => {
    const result = runChecks(fields('10,00', '2,00', totalTTC), [line('A', '1', '10,00', '10,00')])
    expect(statuses(result)[2]).toBe(status)
  })

  test('multiplies before rounding', () => {
    const result = runChecks(fields('125,00', '25,00', '150,00'), [line('A', '1 000', '0,125 €', '125,00')])
    expect(statuses(result)[0]).toBe('passed')
  })
})

describe('schema', () => {
  const botanica = {
    file: 'facture_2_studio_botanica.pdf',
    status: 'processed',
    fields: botanicaFields,
    lines: botanicaLines,
    ...runChecks(botanicaFields, botanicaLines),
  }
  const unreadable = { value: null, source: null }
  const warningFor = (field: string) => ({
    type: 'unreliable_value',
    fields: [field],
    message: 'Valeur non lue, à saisir.',
  })

  test('accepts Botanica, with no other seller name and no warning for it', () => {
    expect(invoiceSchema.safeParse(botanica).success).toBe(true)
  })

  test('rejects a null field without a warning, and accepts it with one', () => {
    const invoice = { ...botanica, fields: { ...botanicaFields, invoiceNumber: unreadable } }
    expect(invoiceSchema.safeParse(invoice).success).toBe(false)

    const warnings = [...botanica.warnings, warningFor('invoiceNumber')]
    expect(invoiceSchema.safeParse({ ...invoice, warnings }).success).toBe(true)
  })

  test('rejects a null in a line if the warning names another line', () => {
    const lines = botanicaLines.map((l, i) => (i === 0 ? { ...l, description: unreadable } : l))
    const withWarning = (field: string) => ({
      ...botanica,
      lines,
      warnings: [...botanica.warnings, warningFor(field)],
    })
    expect(invoiceSchema.safeParse(withWarning('lines.2.description')).success).toBe(false)
    expect(invoiceSchema.safeParse(withWarning('lines.0.description')).success).toBe(true)
  })

  test('rejects a null explained only by an accounting warning', () => {
    const fieldsWithoutTva = { ...botanicaFields, tva: unreadable }
    const result = runChecks(fieldsWithoutTva, botanicaLines)
    expect(result.warnings.some((warning) => warning.fields.includes('tva'))).toBe(true)

    const invoice = { ...botanica, ...result, fields: fieldsWithoutTva }
    expect(invoiceSchema.safeParse(invoice).success).toBe(false)

    const warnings = [...result.warnings, warningFor('tva')]
    expect(invoiceSchema.safeParse({ ...invoice, warnings }).success).toBe(true)
  })

  test('rejects a value without its source', () => {
    const invoice = { ...botanica, fields: { ...botanicaFields, supplier: { value: 'X', source: null } } }
    expect(invoiceSchema.safeParse(invoice).success).toBe(false)
  })

  test('accepts a failed invoice with only a file and a message', () => {
    const failed = { file: 'a.pdf', status: 'failed', message: "Cette facture n'a pas pu être lue." }
    expect(invoiceSchema.safeParse(failed).success).toBe(true)
  })
})
