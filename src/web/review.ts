import type { Check, Invoice, InvoiceFields, Warning } from '../shared/schema'

export type ProcessedInvoice = Extract<Invoice, { status: 'processed' }>
export type ReviewStatus = 'failed' | 'to_check' | 'no_gap'
export type MainField = Exclude<keyof InvoiceFields, 'otherSellerName'>
export type WarningPlace = 'top' | MainField | number

const MAIN_FIELDS: MainField[] = ['supplier', 'invoiceNumber', 'date', 'totalHT', 'tva', 'totalTTC']
const ORDER: ReviewStatus[] = ['failed', 'to_check', 'no_gap']

/** Any warning, gap or "not checked" result means that the accountant must look. */
export function getStatus(invoice: Invoice): ReviewStatus {
  if (invoice.status === 'failed') return 'failed'
  const allPassed = invoice.checks.every((check) => check.status === 'passed')
  return allPassed && invoice.warnings.length === 0 ? 'no_gap' : 'to_check'
}

export function sortProblemsFirst(invoices: Invoice[]): Invoice[] {
  return invoices.toSorted((a, b) => ORDER.indexOf(getStatus(a)) - ORDER.indexOf(getStatus(b)))
}

/** Each warning is shown once: at the top, on its line, or under the last main field it names. */
export function getWarningPlace(warning: Warning): WarningPlace {
  if (warning.type === 'hard_to_read') return 'top'
  const lines = new Set(warning.fields.map((path) => /^lines\.(\d+)\./.exec(path)?.[1]))
  const [line] = lines
  if (lines.size === 1 && line !== undefined) return Number(line)
  return MAIN_FIELDS.findLast((field) => warning.fields.includes(field)) ?? 'supplier'
}

/** The line check has one result per line. The worst one is shown. */
export function summarizeCheck(checks: Check[], name: Check['name']): Check['status'] {
  const statuses = checks.filter((check) => check.name === name).map((check) => check.status)
  if (statuses.includes('gap')) return 'gap'
  return statuses.length === 0 || statuses.includes('not_checked') ? 'not_checked' : 'passed'
}
