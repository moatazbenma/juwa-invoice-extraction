import type { Invoice } from '../../shared/schema'
import { getStatus } from '../review'
import { StatusBadge } from './StatusBadge'

type Props = {
  invoices: Invoice[]
  selectedFile: string | undefined
  onSelect: (file: string) => void
}

export function InvoiceList({ invoices, selectedFile, onSelect }: Props) {
  return (
    <nav className="list" aria-label="Factures">
      <ul>
        {invoices.map((invoice) => (
          <li key={invoice.file}>
            <button
              type="button"
              aria-current={invoice.file === selectedFile}
              onClick={() => onSelect(invoice.file)}
            >
              <strong>{getSupplier(invoice)}</strong>
              <span className="file">{invoice.file}</span>
              <StatusBadge status={getStatus(invoice)} />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function getSupplier(invoice: Invoice): string {
  const supplier = invoice.status === 'processed' ? invoice.fields.supplier.value : null
  return supplier ?? 'Fournisseur non lu'
}
