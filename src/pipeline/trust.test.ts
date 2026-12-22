import { describe, expect, test } from 'vitest'
import type { CopiedInvoice } from '../shared/schema'
import { isInText, trustInvoice } from './trust'

// Short extracts of the real texts returned by ocr.ts.
const SCAN = `SARL ROULEMENTS & TRANSMISSIONS

FACTURE No. 09-1187
Date : 17/09/2009
Votre commande : tel. du 10/09/2009 (M. Perret)

payé par cheque n 0064... le ??/10

Client :
SAPV10 INDUSTRIE
Service Maintenance`

const MECA = `**ATELIER MÉCA-PRÉCISION**

FACTURE
N° FAC-2026-0342
Émise le 12 juin 2026 · Échéance : 12 juillet 2026

FACTURÉ À
GARNIER Industrie

RÉFÉRENCE COMMANDE
BC-GARNIER-2026-118

| DÉSIGNATION | QTÉ | P.U. H.T. | TOTAL H.T. |
| --- | --- | --- | --- |
| **Vérin hydraulique**<br>Course 400 mm | 4 | 486,00 € | 1 944,00 € |
| Usinage flasque acier S355 sur plan n° 6612-B | 6 | 152,00 € | 912,00 € |`

const BOTANICA = `STUDIO BOTANICA

Facture

**Numéro :** n° 2026-087
**Date :** 03/06/26

Lou Huet — Micro-entreprise

**Date d'échéance :** 03/07/26`

const EMPTY: CopiedInvoice = {
  supplier: null,
  otherSellerName: null,
  date: null,
  invoiceNumber: null,
  totalHT: null,
  tva: null,
  totalTTC: null,
  lines: [],
}

/** Trusts one copied field, and returns its value with the types of its warnings. */
function check(
  name: Exclude<keyof CopiedInvoice, 'lines'>,
  copied: string | null,
  reading1: string,
  reading2 = reading1,
) {
  const result = trustInvoice({ ...EMPTY, [name]: copied }, [reading1, reading2])
  const warnings = result.warnings.filter((warning) => warning.fields.includes(name))
  return { value: result.fields[name].value, warnings: warnings.map((warning) => warning.type) }
}

const accepted = (value: unknown) => ({ value, warnings: [] })
const refused = { value: null, warnings: ['unreliable_value'] }
const kept = (value: unknown) => ({ value, warnings: ['unusual_label'] })

describe('isInText', () => {
  test.each([
    ['1 040€', 'TOTAL HT | 1040€', true],
    ['VERIN hydraulique Course', '**Vérin hydraulique**<br>Course 400 mm', true],
    ['486,00 €', '| 4 | 486,00 € |', true],
    ['40€', '1 040€', false],
    ['040€', '1 040€', false],
    ['1 040', '1 040,50 €', false],
    ['486,00', '1486,00', false],
    ['1187', 'No 09-1187', false],
    ['SAPV10', 'APM 10', false],
    ['', 'text', false],
  ])('%j in %j: %s', (copied, text, expected) => {
    expect(isInText(copied, text)).toBe(expected)
  })
})

describe('evidence', () => {
  test('refuses SAPV10 if the second reading says APM 10', () => {
    const second = SCAN.replace('SAPV10', 'APM 10')
    // Without the "Client" label, only the comparison of the readings can refuse it.
    const remove = (text: string) => text.replace('Client :', '')
    expect(check('supplier', 'SAPV10 INDUSTRIE', remove(SCAN), remove(second))).toEqual(refused)
  })

  test('refuses a value that is in no reading', () => {
    expect(check('totalHT', '380€', '285€')).toEqual(refused)
  })

  test('refuses text with [illisible]', () => {
    expect(check('supplier', 'SARL [illisible]', 'SARL [illisible]')).toEqual(refused)
  })

  test('refuses a format that parse.ts does not know, and keeps the source', () => {
    const result = trustInvoice({ ...EMPTY, totalHT: '1,944.00' }, ['1,944.00', '1,944.00'])
    expect(result.fields.totalHT).toEqual({ value: null, source: '1,944.00' })
    expect(check('totalHT', '1,944.00', '1,944.00')).toEqual(refused)
  })

  test('gives a reason for a missing field', () => {
    expect(check('tva', null, MECA)).toEqual(refused)
  })
})

describe('invoice number label', () => {
  test.each([
    ['09-1187', SCAN],
    ['FAC-2026-0342', MECA],
    ['2026-087', BOTANICA],
    ['4471', 'FACT. 4471'],
    ['4472', 'Fact. n° 4472'],
  ])('accepts %s', (number, text) => {
    expect(check('invoiceNumber', number, text)).toEqual(accepted(number))
  })

  test('ignores a copied "n°"', () => {
    expect(check('invoiceNumber', 'n° 2026-087', BOTANICA)).toEqual(accepted('2026-087'))
  })

  test.each([
    ['cheque', '0064', SCAN],
    ['plan', '6612-B', MECA],
    ['commande', 'BC-GARNIER-2026-118', MECA],
  ])('refuses a number after "%s"', (_label, number, text) => {
    expect(check('invoiceNumber', number, text)).toEqual(refused)
  })

  test.each([
    ['another label', 'Facture\nDevis n° D-12'],
    ['"Facturé à"', 'FACTURÉ À\nD-12'],
    ['"Facture" without n°', 'Facture D-12'],
    ['"Pièce n°", which can be a machine part', 'Pièce n° D-12'],
    ['a "FACT." that is not just before it', 'FACT. du client D-12'],
  ])('keeps the number with a warning after %s', (_case, text) => {
    expect(check('invoiceNumber', 'D-12', text)).toEqual(kept('D-12'))
  })
})

describe('invoice date label', () => {
  test.each([
    ['17/09/2009', '2009-09-17', SCAN],
    ['12 juin 2026', '2026-06-12', MECA],
    ['03/06/26', '2026-06-03', BOTANICA],
    ['28 mai 2026', '2026-05-28', "Date d'émission : 28 mai 2026 — Échéance : 30 jours"],
    ['14 octobre 2026', '2026-10-14', 'Établie le : 14 octobre 2026'],
    ['22/10/2026', '2026-10-22', 'Émission : 22/10/2026'],
  ])('accepts %s', (copied, value, text) => {
    expect(check('date', copied, text)).toEqual(accepted(value))
  })

  test.each([
    ['due date on Meca', '12 juillet 2026', MECA],
    ['due date on Botanica', '03/07/26', BOTANICA],
    ['order date on the scan', '10/09/2009', SCAN],
    ['order date after "établie le"', '02/10/2026', 'Commande établie le 02/10/2026'],
    ['order date after "émission"', '02/10/2026', 'Commande émission : 02/10/2026'],
  ])('refuses the %s', (_case, copied, text) => {
    expect(check('date', copied, text)).toEqual(refused)
  })

  test('keeps the date with a warning after an unknown label', () => {
    expect(check('date', '12/06/2026', 'Date de livraison : 12/06/2026')).toEqual(kept('2026-06-12'))
  })
})

describe('seller names', () => {
  test('accepts the supplier', () => {
    expect(check('supplier', 'ATELIER MÉCA-PRÉCISION', MECA)).toEqual(accepted('ATELIER MÉCA-PRÉCISION'))
  })

  test.each([
    ['GARNIER', 'GARNIER Industrie', MECA],
    ['a misread client after "Client"', 'SAPV10 INDUSTRIE', SCAN],
    ['any name after "Facturé à"', 'Dupont SA', 'FACTURÉ À\nDupont SA'],
  ])('refuses %s as supplier', (_case, name, text) => {
    expect(check('supplier', name, text)).toEqual(refused)
  })

  test('keeps Lou Huet as another name and warns about it', () => {
    const copied = { ...EMPTY, supplier: 'STUDIO BOTANICA', otherSellerName: 'Lou Huet' }
    const result = trustInvoice(copied, [BOTANICA, BOTANICA])
    expect(result.fields.supplier.value).toBe('STUDIO BOTANICA')
    expect(result.fields.otherSellerName.value).toBe('Lou Huet')
    expect(result.warnings).toContainEqual({
      type: 'other_seller',
      fields: ['supplier', 'otherSellerName'],
      message: 'Un autre nom de vendeur figure sur la facture : Lou Huet.',
    })
  })

  test.each([
    ['the client', 'GARNIER Industrie'],
    ['the supplier with its legal form', 'ATELIER MÉCA-PRÉCISION SAS'],
  ])('ignores another name that is %s', (_case, otherSellerName) => {
    const text = `${MECA}\nAtelier Méca-Précision SAS`
    const copied = { ...EMPTY, supplier: 'ATELIER MÉCA-PRÉCISION', otherSellerName }
    const result = trustInvoice(copied, [text, text])
    expect(result.fields.otherSellerName.value).toBeNull()
    expect(result.warnings.some((warning) => warning.fields.includes('otherSellerName'))).toBe(false)
  })
})

describe('document that is hard to read', () => {
  const copied = { ...EMPTY, totalHT: '857,20', tva: '85,72', totalTTC: '1 003,92' }
  const reading = 'Total HT 857,20\nTVA 85,72\nTTC 1 003,92'
  const invoiceWarnings = (second: string) =>
    trustInvoice(copied, [reading, second]).warnings.filter(({ type }) => type === 'hard_to_read')

  test('warns once about the whole invoice if two values differ between the readings', () => {
    expect(invoiceWarnings('Total HT 911,20\nTVA 91,12\nTTC 1 003,92')).toEqual([
      {
        type: 'hard_to_read',
        fields: ['totalHT', 'tva'],
        message: 'Document difficile à lire : vérifiez toutes les valeurs.',
      },
    ])
  })

  test('does not warn about the whole invoice for one different value', () => {
    expect(invoiceWarnings('Total HT 911,20\nTVA 85,72\nTTC 1 003,92')).toEqual([])
  })

  test('does not count values that are missing from the invoice', () => {
    const { warnings } = trustInvoice(EMPTY, [reading, reading])
    expect(warnings.map(({ type }) => type)).not.toContain('hard_to_read')
  })
})

test('names the line of a refused value', () => {
  const line = { description: 'Vérin hydraulique', quantity: '4', unitPrice: '486,00 €', lineTotal: '1 999,00 €' }
  const result = trustInvoice({ ...EMPTY, lines: [line] }, [MECA, MECA])
  expect(result.lines[0]?.unitPrice).toEqual({ value: 48600, source: '486,00 €' })
  expect(result.lines[0]?.lineTotal.value).toBeNull()
  expect(result.warnings).toContainEqual({
    type: 'unreliable_value',
    fields: ['lines.0.lineTotal'],
    message: 'Total de la ligne 1 : valeur non confirmée par les deux lectures du document.',
  })
})
