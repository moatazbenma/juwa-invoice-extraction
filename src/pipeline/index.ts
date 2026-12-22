import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { invoiceSchema, type Invoice } from '../shared/schema'
import { runChecks } from './checks'
import { extractFields } from './extract'
import { readPdfTwice, SetupError } from './ocr'
import { trustInvoice } from './trust'

const PUBLIC_FOLDER = 'public'
const PUBLIC_PDF_FOLDER = path.join(PUBLIC_FOLDER, 'invoices')
const FAILED_MESSAGE = "Cette facture n'a pas pu être lue. Merci de la saisir à la main."

async function main(): Promise<void> {
  const folder = process.argv[2] ?? 'invoices'
  if (!process.env.GEMINI_API_KEY) {
    throw new SetupError('GEMINI_API_KEY is missing. Copy .env.example to .env and add your key.')
  }
  const files = await listPdfs(folder)

  const invoices: Invoice[] = []
  for (const [index, file] of files.entries()) {
    const invoice = await processInvoice(folder, file)
    console.log(`[${index + 1}/${files.length}] ${file}: ${describe(invoice)}`)
    invoices.push(invoice)
  }

  await saveResults(folder, invoices)
  const failed = invoices.filter((invoice) => invoice.status === 'failed').length
  console.log(`Done: ${invoices.length - failed} processed, ${failed} failed. Results: public/results.json`)
}

async function listPdfs(folder: string): Promise<string[]> {
  if (path.resolve(folder) === path.resolve(PUBLIC_PDF_FOLDER)) {
    throw new SetupError(`"${folder}" is replaced at each run. Choose another folder.`)
  }
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => {
    throw new SetupError(`The folder "${folder}" cannot be read. Check that it exists.`)
  })
  const files = entries
    .filter((entry) => entry.isFile() && /\.pdf$/i.test(entry.name))
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith('._')) // created by macOS, not real PDFs
    .sort()
  if (files.length === 0) throw new SetupError(`There is no PDF in the folder "${folder}".`)
  return files
}

/** One failed invoice must not stop the others. Only a setup problem stops the run. */
async function processInvoice(folder: string, file: string): Promise<Invoice> {
  try {
    const pdfPath = path.join(folder, file)
    await checkIsPdf(pdfPath)

    const readings = await readPdfTwice(pdfPath)
    const copied = await extractFields(readings[0])
    const { fields, lines, warnings } = trustInvoice(copied, readings)
    const accounting = runChecks(fields, lines)

    return invoiceSchema.parse({
      file,
      status: 'processed',
      fields,
      lines,
      warnings: [...warnings, ...accounting.warnings],
      checks: accounting.checks,
    })
  } catch (error) {
    if (error instanceof SetupError) throw error
    console.error(`  Error in ${file}: ${error instanceof Error ? error.message : String(error)}`)
    return { file, status: 'failed', message: FAILED_MESSAGE }
  }
}

/** Every PDF starts with "%PDF-". This finds empty and fake files without calling Gemini. */
async function checkIsPdf(pdfPath: string): Promise<void> {
  const content = await readFile(pdfPath)
  if (content.length === 0) throw new Error('the file is empty')
  if (!content.subarray(0, 1024).includes('%PDF-')) throw new Error('the file is not a PDF')
}

function describe(invoice: Invoice): string {
  if (invoice.status === 'failed') return 'FAILED'
  const count = invoice.warnings.length
  return count === 0 ? 'OK, no warning' : `OK, ${count} warning${count > 1 ? 's' : ''} to check`
}

/** Called once, at the end: a stopped run keeps the last good results. */
async function saveResults(folder: string, invoices: Invoice[]): Promise<void> {
  await rm(PUBLIC_PDF_FOLDER, { recursive: true, force: true })
  await mkdir(PUBLIC_PDF_FOLDER, { recursive: true })
  for (const { file } of invoices) {
    await copyFile(path.join(folder, file), path.join(PUBLIC_PDF_FOLDER, file))
  }

  // Write a temporary file first, so results.json is never half written.
  const resultsPath = path.join(PUBLIC_FOLDER, 'results.json')
  await writeFile(`${resultsPath}.tmp`, JSON.stringify(invoices, null, 2))
  await rename(`${resultsPath}.tmp`, resultsPath)
}

main().catch((error: unknown) => {
  if (error instanceof SetupError) console.error(`Stopped: ${error.message}`)
  else console.error('Stopped by an unexpected error:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
