import type { ReviewStatus } from '../review'

const STATUSES: Record<ReviewStatus, { icon: string; label: string; tone: string }> = {
  failed: { icon: '✕', label: 'Échec', tone: 'bad' },
  to_check: { icon: '!', label: 'À vérifier', tone: 'warn' },
  no_gap: { icon: '✓', label: 'Aucun écart détecté', tone: 'good' },
}

export function StatusBadge({ status }: { status: ReviewStatus }) {
  const { icon, label, tone } = STATUSES[status]
  return (
    <span className={`badge ${tone}`}>
      <span aria-hidden="true">{icon}</span> {label}
    </span>
  )
}
