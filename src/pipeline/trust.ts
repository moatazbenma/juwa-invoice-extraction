import type { CopiedInvoice, InvoiceFields, InvoiceLine, Warning } from '../shared/schema'
import { parseAmount, parseDate, parseQuantity, parseUnitPrice } from './parse'

type Readings = [string, string]
type Field<T> = { value: T; source: string } | { value: null; source: string | null }
type Verdict = 'accepted' | 'unknown' | 'refused'

// Labels are compared without accents or capital letters. "facture a" introduces the client.
const REFUSED_LABEL = /\b(?:cheque|commande|plan|echeance)\b/g
const INVOICE_LABEL = /\bfact(?:ure\b|\.)(?! a\b)/g
// "FACT. 4471": this short label needs no "n°", but only just before the number.
const SHORT_INVOICE_LABEL = /\bfact\.\s*:?$/
const NUMBER_SIGN = /\b(?:n°|numero|no\b\.?|n\b)\s*:?\s*/g
const DATE_LABEL =
  /\b(?:date(?: d'emission| (?:de (?:la )?)?facture)?|(?<!\bcommande )(?:emise?(?: le)?|etablie le|emission))\s*:?$/
const CLIENT_LABEL = /\b(?:client|facture a)\s*:?\s*$/
const MAX_LINES_ABOVE = 6
// From this number of values that differ between the two readings, the whole document is in doubt.
const HARD_TO_READ_FROM = 2

/** Keeps a copied value only if there is no reason to doubt it. */
export function trustInvoice(
  copied: CopiedInvoice,
  readings: Readings,
): { fields: InvoiceFields; lines: InvoiceLine[]; warnings: Warning[] } {
  const warnings: Warning[] = []
  const unconfirmed: string[] = []

  function trust<T>(
    path: string,
    label: string,
    copiedText: string | null,
    convert: (text: string) => T | null,
    findProblem: (text: string) => string | null = () => null,
  ): Field<T> {
    const refuse = (source: string | null, reason: string): Field<T> => {
      warnings.push({ type: 'unreliable_value', fields: [path], message: `${label} : ${reason}.` })
      return { value: null, source }
    }

    const source = copiedText?.trim()
    if (!source) return refuse(null, 'valeur non trouvée sur la facture')
    if (simplify(source).includes('illisible')) return refuse(source, 'texte illisible')

    const problem = findProblem(source)
    if (problem) return refuse(source, problem)
    if (!readings.every((reading) => isInText(source, reading))) {
      unconfirmed.push(path)
      return refuse(source, 'valeur non confirmée par les deux lectures du document')
    }

    const value = convert(removeFormatting(source))
    return value === null ? refuse(source, `format non reconnu (${source})`) : { value, source }
  }

  function trustLabelled(
    path: 'date' | 'invoiceNumber',
    label: string,
    copiedText: string | null,
    convert: (text: string) => string | null,
    judge: (before: string) => Verdict,
  ): Field<string> {
    const verdict = judgeLabel(copiedText ?? '', readings, judge)
    const field = trust(path, label, copiedText, convert, () =>
      verdict === 'refused' ? 'valeur écartée, car elle suit un autre libellé (chèque, commande, plan ou échéance)' : null,
    )
    if (field.value !== null && verdict === 'unknown') {
      warnings.push({ type: 'unusual_label', fields: [path], message: `${label} : libellé inhabituel, à vérifier.` })
    }
    return field
  }

  const supplier = trust('supplier', 'Fournisseur', copied.supplier, asText, (name) =>
    isClient(name, readings) ? 'le nom trouvé est celui du client' : null,
  )

  const otherName = copied.otherSellerName
  const isUseful =
    otherName !== null && !isClient(otherName, readings) && !isSameName(otherName, copied.supplier)
  const otherSellerName: Field<string> = isUseful
    ? trust('otherSellerName', 'Autre nom de vendeur', otherName, asText)
    : { value: null, source: null }
  if (otherSellerName.value !== null) {
    warnings.push({
      type: 'other_seller',
      fields: ['supplier', 'otherSellerName'],
      message: `Un autre nom de vendeur figure sur la facture : ${otherSellerName.value}.`,
    })
  }

  const number = copied.invoiceNumber?.replace(/^\s*n[°º]\s*/i, '') ?? null
  const fields: InvoiceFields = {
    supplier,
    otherSellerName,
    date: trustLabelled('date', 'Date', copied.date, parseDate, judgeDateLabel),
    invoiceNumber: trustLabelled('invoiceNumber', 'Numéro de facture', number, asText, judgeNumberLabel),
    totalHT: trust('totalHT', 'Total HT', copied.totalHT, parseAmount),
    tva: trust('tva', 'Montant de TVA', copied.tva, parseAmount),
    totalTTC: trust('totalTTC', 'Total TTC', copied.totalTTC, parseAmount),
  }

  const lines = copied.lines.map((line, index): InvoiceLine => {
    const path = `lines.${index}`
    const of = `de la ligne ${index + 1}`
    return {
      description: trust(`${path}.description`, `Description ${of}`, line.description, asText),
      quantity: trust(`${path}.quantity`, `Quantité ${of}`, line.quantity, parseQuantity),
      unitPrice: trust(`${path}.unitPrice`, `Prix unitaire ${of}`, line.unitPrice, parseUnitPrice),
      lineTotal: trust(`${path}.lineTotal`, `Total ${of}`, line.lineTotal, parseAmount),
    }
  })

  if (unconfirmed.length >= HARD_TO_READ_FROM) {
    warnings.unshift({
      type: 'hard_to_read',
      fields: unconfirmed,
      message: 'Document difficile à lire : vérifiez toutes les valeurs.',
    })
  }

  return { fields, lines, warnings }
}

/** Is the copied text in the page, as whole words and whole numbers? */
export function isInText(copied: string, text: string): boolean {
  return textsBefore(copied, text).length > 0
}

/** Finds each place where the copied text appears, and returns what is written before it. */
function textsBefore(copied: string, text: string): string[] {
  const characters = [...simplify(copied).replace(/\s/g, '')]
  if (characters.length === 0) return []

  const page = simplify(text)
  const pattern = characters.map((c) => c.replace(/[^\p{L}\d]/u, '\\$&')).join('\\s*')
  return [...page.matchAll(new RegExp(pattern, 'g'))]
    .map((match) => ({
      found: match[0],
      before: page.slice(0, match.index),
      after: page.slice(match.index + match[0].length),
    }))
    .filter(({ found, before, after }) => isWhole(found, before, after))
    .map(({ before }) => before)
}

/** False if the text continues before or after: "40€" in "1 040€", or "1187" in "09-1187". */
function isWhole(found: string, before: string, after: string): boolean {
  if (/^\d/.test(found) && /(?:\d[ \t]*|[a-z\d][-/.,_])$/.test(before)) return false
  if (/^[a-z]/.test(found) && /[a-z\d][-/.,_]?$/.test(before)) return false
  if (/\d$/.test(found) && /^(?:[ \t]*\d|[-/.,_][a-z\d])/.test(after)) return false
  if (/[a-z]$/.test(found) && /^[-/.,_]?[a-z\d]/.test(after)) return false
  return true
}

/** In one reading, the best place counts. Between the two readings, the worst one counts. */
function judgeLabel(copied: string, readings: Readings, judge: (before: string) => Verdict): Verdict {
  const verdicts = readings.map((reading): Verdict => {
    const places = textsBefore(copied, reading).map(judge)
    if (places.includes('accepted')) return 'accepted'
    return places.includes('refused') ? 'refused' : 'unknown'
  })
  if (verdicts.includes('refused')) return 'refused'
  return verdicts.includes('unknown') ? 'unknown' : 'accepted'
}

function judgeNumberLabel(before: string): Verdict {
  const { label, linesAbove } = splitLabel(before)
  const words = label.replace(NUMBER_SIGN, '').trim()
  const hasSign = words !== label.trim()

  const judge = (text: string): Verdict => {
    const invoice = lastIndex(text, INVOICE_LABEL)
    const refused = lastIndex(text, REFUSED_LABEL)
    if (refused > invoice) return 'refused'
    const isNumberLabel = hasSign || text.search(NUMBER_SIGN) >= 0 || SHORT_INVOICE_LABEL.test(text)
    return invoice >= 0 && isNumberLabel ? 'accepted' : 'unknown'
  }
  return words ? judge(label) : closestAbove(linesAbove, judge)
}

function judgeDateLabel(before: string): Verdict {
  const { label, linesAbove } = splitLabel(before)
  const judge = (text: string): Verdict => {
    if (DATE_LABEL.test(text)) return 'accepted'
    return lastIndex(text, REFUSED_LABEL) >= 0 ? 'refused' : 'unknown'
  }
  return label ? judge(label) : closestAbove(linesAbove, judge)
}

/** The label is the text just before the value, on the same line and in the same table cell. */
function splitLabel(before: string): { label: string; linesAbove: string[] } {
  const lines = before.split('\n')
  const label = lines.pop()?.split(/ - |[·•|]/).pop() ?? ''
  return { label: label.trim(), linesAbove: lines.map((line) => line.trim()).filter(Boolean) }
}

function closestAbove(lines: string[], judge: (text: string) => Verdict): Verdict {
  const verdicts = lines.slice(-MAX_LINES_ABOVE).reverse().map(judge)
  return verdicts.find((verdict) => verdict !== 'unknown') ?? 'unknown'
}

function isClient(name: string, readings: Readings): boolean {
  if (/\bgarnier\b/.test(simplify(name))) return true
  return readings.some((reading) => textsBefore(name, reading).some((before) => CLIENT_LABEL.test(before)))
}

/** "HydroFluid Composants SAS" and "HYDROFLUID COMPOSANTS" are the same name. */
function isSameName(name: string, supplier: string | null): boolean {
  if (!supplier) return false
  const [a, b] = [name, supplier].map((text) => simplify(text).replace(/\s/g, ''))
  return a !== undefined && b !== undefined && (a.includes(b) || b.includes(a))
}

function lastIndex(text: string, label: RegExp): number {
  return [...text.matchAll(label)].at(-1)?.index ?? -1
}

function asText(text: string): string | null {
  return text || null
}

function removeFormatting(text: string): string {
  return text.replace(/<br\s*\/?>/gi, ' ').replace(/\*\*|^#+ /gm, '').replace(/\s+/g, ' ').trim()
}

/** Removes formatting, accents and capital letters. Keeps line breaks and table separators. */
function simplify(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\*\*|^#+ /gm, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[‐‑–—]/g, '-')
    .replace(/’/g, "'")
    .toLowerCase()
}
