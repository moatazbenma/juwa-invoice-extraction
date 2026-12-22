import type { Invoice } from '../../shared/schema'
import { getStatus } from '../review'

export function Summary({ invoices }: { invoices: Invoice[] }) {
  const problems = invoices.filter((invoice) => getStatus(invoice) !== 'no_gap').length
  const failed = invoices.filter((invoice) => invoice.status === 'failed').length
  const count = problems === 0 ? 'Aucune facture' : `${problems} facture${problems > 1 ? 's' : ''}`

  return (
    <header className="summary">
      <h1>
        {count} à vérifier sur {invoices.length}
      </h1>
      {failed > 0 && <p>dont {failed} en échec, à saisir à la main</p>}
    </header>
  )
}
