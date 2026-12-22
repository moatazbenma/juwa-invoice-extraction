import { useEffect, useState } from 'react'

// Hides the panel of small pages, and fits the invoice to the width.
const VIEWER_OPTIONS = '#navpanes=0&view=FitH'

export function PdfViewer({ file }: { file: string }) {
  const url = `${import.meta.env.BASE_URL}invoices/${encodeURIComponent(file)}`
  const [state, setState] = useState<'loading' | 'ready' | 'unreadable'>('loading')

  useEffect(() => {
    isPdf(url)
      .then((ok) => setState(ok ? 'ready' : 'unreadable'))
      .catch(() => setState('unreadable'))
  }, [url])

  return (
    <section className="pdf" aria-label="Facture d’origine">
      {state === 'loading' && <p>Chargement du PDF…</p>}
      {state === 'unreadable' && <p>Le PDF d’origine ne peut pas être affiché.</p>}
      {state === 'ready' && <iframe src={`${url}${VIEWER_OPTIONS}`} title={`Facture d’origine : ${file}`} />}
    </section>
  )
}

/** An empty or cut file would show an error in the browser's language, so look for the start and end marks. */
async function isPdf(url: string): Promise<boolean> {
  const response = await fetch(url)
  if (!response.ok) return false
  const content = await response.text()
  return content.includes('%PDF-') && content.includes('%%EOF')
}
