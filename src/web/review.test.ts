import { expect, test } from 'vitest'
import type { Invoice, Warning } from '../shared/schema'
import { getStatus, getWarningPlace, sortProblemsFirst, summarizeCheck } from './review'

const empty = { value: null, source: null }

function invoice(file: string, changes: Partial<Extract<Invoice, { status: 'processed' }>> = {}): Invoice {
  return {
    file,
    status: 'processed',
    fields: {
      supplier: empty,
      otherSellerName: empty,
      date: empty,
      invoiceNumber: empty,
      totalHT: empty,
      tva: empty,
      totalTTC: empty,
    },
    lines: [],
    warnings: [],
    checks: [{ name: 'ht_tva_vs_ttc', status: 'passed', fields: ['totalTTC'] }],
    ...changes,
  }
}

const warning = (...fields: string[]): Warning => ({ type: 'unreliable_value', fields, message: 'x' })
const failed: Invoice = { file: 'failed', status: 'failed', message: 'x' }
const notChecked = invoice('not checked', {
  checks: [{ name: 'lines_vs_ht', status: 'not_checked', fields: ['totalHT'] }],
})

test('a warning or a "not checked" result means "to check"', () => {
  expect(getStatus(invoice('a'))).toBe('no_gap')
  expect(getStatus(invoice('a', { warnings: [warning('date')] }))).toBe('to_check')
  expect(getStatus(notChecked)).toBe('to_check')
  expect(getStatus(failed)).toBe('failed')
})

test('problems come first', () => {
  const sorted = sortProblemsFirst([invoice('ok'), notChecked, failed])
  expect(sorted.map((item) => item.file)).toEqual(['failed', 'not checked', 'ok'])
})

test.each([
  [['lines.1.quantity', 'lines.1.lineTotal'], 1],
  [['lines.0.lineTotal'], 0],
  [['lines.0.lineTotal', 'lines.1.lineTotal', 'totalHT'], 'totalHT'],
  [['lines.0.lineTotal', 'totalHT'], 'totalHT'],
  [['totalHT', 'tva', 'totalTTC'], 'totalTTC'],
  [['supplier', 'otherSellerName'], 'supplier'],
  [['otherSellerName'], 'supplier'],
])('a warning about %j is shown at %s', (fields, place) => {
  expect(getWarningPlace(warning(...fields))).toBe(place)
})

test('a warning about the whole invoice is shown at the top', () => {
  expect(getWarningPlace({ ...warning('totalHT', 'tva'), type: 'hard_to_read' })).toBe('top')
})

test('a check that did not run is never shown as passed', () => {
  expect(summarizeCheck([], 'line_total')).toBe('not_checked')
})
