import { InvoiceReview } from './components/InvoiceReview'
import { PageMessage } from './components/PageMessage'
import { useResults } from './useResults'

export function App() {
  const results = useResults()

  if (results.status === 'loading') return <PageMessage title="Chargement des factures…" />
  if (results.status === 'error') {
    return (
      <PageMessage
        title="Les factures ne peuvent pas être affichées."
        detail="Le fichier des résultats est absent ou abîmé. Demandez à la personne qui gère l’outil de relancer la lecture des factures."
        isError
      />
    )
  }
  if (results.invoices.length === 0) {
    return (
      <PageMessage
        title="Aucune facture à afficher."
        detail="Les factures apparaîtront ici après leur lecture."
      />
    )
  }
  return <InvoiceReview invoices={results.invoices} />
}
