import { useEffect, useState } from 'react'
import { z } from 'zod'
import { invoiceSchema, type Invoice } from '../shared/schema'

export type Results =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; invoices: Invoice[] }

export function useResults(): Results {
  const [results, setResults] = useState<Results>({ status: 'loading' })

  useEffect(() => {
    loadInvoices()
      .then((invoices) => setResults({ status: 'ready', invoices }))
      .catch((error: unknown) => {
        console.error('results.json is missing or invalid', error)
        setResults({ status: 'error' })
      })
  }, [])

  return results
}

async function loadInvoices(): Promise<Invoice[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}results.json`, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return z.array(invoiceSchema).parse(await response.json())
}
