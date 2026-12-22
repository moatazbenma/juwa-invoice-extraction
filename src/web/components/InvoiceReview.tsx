import { useState } from 'react'
import type { Invoice } from '../../shared/schema'
import { sortProblemsFirst } from '../review'
import { InvoiceData } from './InvoiceData'
import { InvoiceList } from './InvoiceList'
import { PdfViewer } from './PdfViewer'
import { Summary } from './Summary'

export function InvoiceReview({ invoices }: { invoices: Invoice[] }) {
  const sorted = sortProblemsFirst(invoices)
  const [selectedFile, setSelectedFile] = useState(sorted[0]?.file)
  const selected = sorted.find((invoice) => invoice.file === selectedFile)

  return (
    <div className="review">
      <Summary invoices={invoices} />
      <InvoiceList invoices={sorted} selectedFile={selectedFile} onSelect={setSelectedFile} />
      {selected && (
        <main className="invoice" key={selected.file}>
          <InvoiceData invoice={selected} />
          <PdfViewer file={selected.file} />
        </main>
      )}
    </div>
  )
}
