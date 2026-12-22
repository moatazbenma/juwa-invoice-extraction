import type { Check } from '../../shared/schema'
import { summarizeCheck } from '../review'

const CHECKS: { name: Check['name']; label: string }[] = [
  { name: 'line_total', label: 'Quantité × prix unitaire = total de chaque ligne' },
  { name: 'lines_vs_ht', label: 'Somme des lignes = total HT' },
  { name: 'ht_tva_vs_ttc', label: 'Total HT + TVA = total TTC' },
]

const RESULTS: Record<Check['status'], { icon: string; label: string; tone: string }> = {
  passed: { icon: '✓', label: 'Correspond', tone: 'good' },
  gap: { icon: '!', label: 'Écart', tone: 'warn' },
  not_checked: { icon: '?', label: 'Non vérifié', tone: 'neutral' },
}

export function ChecksList({ checks }: { checks: Check[] }) {
  return (
    <section className="checks">
      <h2>Contrôles des montants</h2>
      <ul>
        {CHECKS.map(({ name, label }) => {
          const result = RESULTS[summarizeCheck(checks, name)]
          return (
            <li key={name}>
              <span>{label}</span>
              <span className={`badge ${result.tone}`}>
                <span aria-hidden="true">{result.icon}</span> {result.label}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
