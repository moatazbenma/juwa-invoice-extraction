import { Fragment } from 'react'
import type { InvoiceLine, Warning } from '../../shared/schema'
import { formatCents, formatQuantity } from '../format'
import { FieldValue } from './FieldValue'
import { WarningNote } from './WarningNote'

type Props = { lines: InvoiceLine[]; warningsAt: (line: number) => Warning[] }

export function LinesTable({ lines, warningsAt }: Props) {
  if (lines.length === 0) return <p className="empty">Aucune ligne lue, à saisir</p>

  return (
    <table>
      <caption>Lignes de la facture</caption>
      <thead>
        <tr>
          <th scope="col">Description</th>
          <th scope="col" className="number">Quantité</th>
          <th scope="col" className="number">Prix unitaire</th>
          <th scope="col" className="number">Total</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => {
          const warnings = warningsAt(index)
          return (
            <Fragment key={index}>
              <tr className={warnings.length > 0 ? 'has-warning' : undefined}>
                <td><FieldValue field={line.description} format={String} /></td>
                <td className="number"><FieldValue field={line.quantity} format={formatQuantity} /></td>
                <td className="number"><FieldValue field={line.unitPrice} format={formatCents} /></td>
                <td className="number"><FieldValue field={line.lineTotal} format={formatCents} /></td>
              </tr>
              {warnings.length > 0 && (
                <tr className="line-warnings">
                  <td colSpan={4}>
                    {warnings.map((warning) => (
                      <WarningNote key={warning.message} message={warning.message} />
                    ))}
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}
