import type { Invoice } from '../../shared/schema'
import { formatCents, formatDate } from '../format'
import { getStatus, getWarningPlace, type ProcessedInvoice, type WarningPlace } from '../review'
import { ChecksList } from './ChecksList'
import { FieldRow } from './FieldRow'
import { LinesTable } from './LinesTable'
import { StatusBadge } from './StatusBadge'
import { WarningNote } from './WarningNote'

export function InvoiceData({ invoice }: { invoice: Invoice }) {
  return (
    <section className="data" aria-label="Données de la facture" tabIndex={0}>
      <StatusBadge status={getStatus(invoice)} />
      {invoice.status === 'failed' ? (
        <p className="failed-message">{invoice.message}</p>
      ) : (
        <ProcessedData invoice={invoice} />
      )}
    </section>
  )
}

function ProcessedData({ invoice }: { invoice: ProcessedInvoice }) {
  const { fields, lines, warnings, checks } = invoice
  const warningsAt = (place: WarningPlace) =>
    warnings.filter((warning) => getWarningPlace(warning) === place)

  return (
    <>
      {warningsAt('top').map((warning) => (
        <div className="invoice-warning" key={warning.message}>
          <WarningNote message={warning.message} />
        </div>
      ))}
      <dl className="fields">
        <FieldRow label="Fournisseur" field={fields.supplier} format={String} warnings={warningsAt('supplier')} />
        <FieldRow label="Numéro de facture" field={fields.invoiceNumber} format={String} warnings={warningsAt('invoiceNumber')} />
        <FieldRow label="Date" field={fields.date} format={formatDate} warnings={warningsAt('date')} />
      </dl>
      <LinesTable lines={lines} warningsAt={warningsAt} />
      <dl className="fields amounts">
        <FieldRow label="Total HT" field={fields.totalHT} format={formatCents} warnings={warningsAt('totalHT')} />
        <FieldRow label="TVA" field={fields.tva} format={formatCents} warnings={warningsAt('tva')} />
        <FieldRow label="Total TTC" field={fields.totalTTC} format={formatCents} warnings={warningsAt('totalTTC')} />
      </dl>
      <ChecksList checks={checks} />
    </>
  )
}
