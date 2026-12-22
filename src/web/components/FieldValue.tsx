export type Field<T> = { value: T | null; source: string | null }

type Props<T> = { field: Field<T>; format: (value: T) => string }

export function FieldValue<T>({ field, format }: Props<T>) {
  if (field.value === null) return <span className="empty">Non lu, à saisir</span>
  return <span className="value">{format(field.value)}</span>
}
