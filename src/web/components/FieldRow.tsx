import type { Warning } from '../../shared/schema'
import { FieldValue, type Field } from './FieldValue'
import { WarningNote } from './WarningNote'

type Props<T> = {
  label: string
  field: Field<T>
  format: (value: T) => string
  warnings: Warning[]
}

export function FieldRow<T>({ label, field, format, warnings }: Props<T>) {
  return (
    <div className="field">
      <dt>{label}</dt>
      <dd>
        <FieldValue field={field} format={format} />
        {/* The text of a refused value is not shown: it could be copied by mistake. */}
        {field.value !== null && <small>Lu sur la facture : {field.source}</small>}
      </dd>
      {warnings.map((warning) => (
        <dd className="field-warning" key={warning.message}>
          <WarningNote message={warning.message} />
        </dd>
      ))}
    </div>
  )
}
