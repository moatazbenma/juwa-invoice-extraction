import { widenSpaces } from '../format'

export function WarningNote({ message }: { message: string }) {
  return (
    <p className="warning">
      <span aria-hidden="true">!</span>
      <span>{widenSpaces(message)}</span>
    </p>
  )
}
