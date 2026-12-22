type Props = { title: string; detail?: string; isError?: boolean }

export function PageMessage({ title, detail, isError = false }: Props) {
  return (
    <main className="page-message" role={isError ? 'alert' : 'status'}>
      <h1>{title}</h1>
      {detail && <p>{detail}</p>}
    </main>
  )
}
