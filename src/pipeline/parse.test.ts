import { describe, expect, test } from 'vitest'
import { parseAmount, parseDate, parseQuantity, parseUnitPrice } from './parse'

describe('parseAmount', () => {
  test.each([
    ['1 944,00 €', 194400],
    ['1 040€', 104000],
    ['14,60', 1460],
    ['405,38 EUR', 40538],
    ['1\u00a0944,00\u00a0€', 194400],
    ['1\u202f944,00\u202f€', 194400],
  ])('converts %j to %d cents', (text, cents) => {
    expect(parseAmount(text)).toBe(cents)
  })

  test.each(['1,944.00', '1.944,00', '14.60', '1 94,00', '0,125 €', '1,940 €', '1,000', '??', 'abc', '', '€'])(
    'returns null for %j',
    (text) => {
      expect(parseAmount(text)).toBeNull()
    },
  )
})

describe('parseUnitPrice', () => {
  test.each([
    ['486,00 €', 48600],
    ['95€', 9500],
    ['0,125 €', 12.5],
    ['0,0345 €', 3.45],
  ])('converts %j to %d cents without rounding', (text, cents) => {
    expect(parseUnitPrice(text)).toBe(cents)
  })

  test.each(['1,944.00', 'abc', ''])('returns null for %j', (text) => {
    expect(parseUnitPrice(text)).toBeNull()
  })
})

describe('parseQuantity', () => {
  test.each([
    ['4', 4],
    ['1,5', 1.5],
    ['1 200', 1200],
  ])('converts %j to %d', (text, quantity) => {
    expect(parseQuantity(text)).toBe(quantity)
  })

  test.each(['4 €', '4 h', '1.5', 'abc', ''])('returns null for %j', (text) => {
    expect(parseQuantity(text)).toBeNull()
  })
})

describe('parseDate', () => {
  test.each([
    ['12 juin 2026', '2026-06-12'],
    ['28 mai 2026', '2026-05-28'],
    ['03/06/26', '2026-06-03'],
    ['17/09/2009', '2009-09-17'],
    ['1er août 2026', '2026-08-01'],
    ['12\u00a0Décembre\u00a02026', '2026-12-12'],
    ['29/02/2024', '2024-02-29'],
  ])('converts %j to %s', (text, date) => {
    expect(parseDate(text)).toBe(date)
  })

  test.each(['31/02/2026', '29/02/2026', '06/25/26', '12 june 2026', '??/10', 'abc', '', '1,944.00'])(
    'returns null for %j',
    (text) => {
      expect(parseDate(text)).toBeNull()
    },
  )
})
