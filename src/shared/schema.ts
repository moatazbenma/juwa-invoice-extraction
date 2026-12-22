import { z } from 'zod'

// Schema 1: the answer of the LLM. Only copied text, never a converted value.
const copiedText = z.string().nullable()

export const copiedInvoiceSchema = z.object({
  supplier: copiedText,
  otherSellerName: copiedText,
  date: copiedText,
  invoiceNumber: copiedText,
  totalHT: copiedText,
  tva: copiedText,
  totalTTC: copiedText,
  lines: z.array(
    z.object({
      description: copiedText,
      quantity: copiedText,
      unitPrice: copiedText,
      lineTotal: copiedText,
    }),
  ),
})

export type CopiedInvoice = z.infer<typeof copiedInvoiceSchema>

// Schema 2: the final JSON.
// A value always comes with the text it was copied from. An empty value may have no source.
function field<T extends z.ZodType>(value: T) {
  return z.union([
    z.object({ value, source: z.string().min(1) }),
    z.object({ value: z.null(), source: z.string().nullable() }),
  ])
}

const text = z.string().min(1)
const cents = z.int()

const fieldsSchema = z.object({
  supplier: field(text),
  otherSellerName: field(text),
  date: field(z.iso.date()),
  invoiceNumber: field(text),
  totalHT: field(cents),
  tva: field(cents),
  totalTTC: field(cents),
})

const lineSchema = z.object({
  description: field(text),
  quantity: field(z.number()),
  unitPrice: field(z.number()), // in cents, can contain a part of a cent
  lineTotal: field(cents),
})

const checkNameSchema = z.enum(['line_total', 'lines_vs_ht', 'ht_tva_vs_ttc'])

// Fields are named by their path: "totalHT", or "lines.1.quantity" for the second line.
const checkSchema = z.object({
  name: checkNameSchema,
  status: z.enum(['passed', 'gap', 'not_checked']),
  fields: z.array(z.string()).min(1),
})

const warningSchema = z.object({
  type: z.enum([
    'hard_to_read', // about the whole invoice
    'unreliable_value',
    'unusual_label',
    'other_seller',
    ...checkNameSchema.options,
  ]),
  fields: z.array(z.string()).min(1),
  message: text,
})

const processedInvoiceSchema = z
  .object({
    file: text,
    status: z.literal('processed'),
    fields: fieldsSchema,
    lines: z.array(lineSchema),
    warnings: z.array(warningSchema),
    checks: z.array(checkSchema),
  })
  .superRefine((invoice, context) => {
    // An accounting warning says that a value is missing, not why. Only this type gives the reason.
    const reasons = invoice.warnings.filter((warning) => warning.type === 'unreliable_value')
    const explained = new Set(reasons.flatMap((warning) => warning.fields))
    for (const path of emptyFields(invoice.fields, invoice.lines)) {
      if (!explained.has(path)) {
        context.addIssue({ code: 'custom', message: `"${path}" is null but no warning gives the reason` })
      }
    }
  })

const failedInvoiceSchema = z.object({
  file: text,
  status: z.literal('failed'),
  message: text,
})

export const invoiceSchema = z.discriminatedUnion('status', [
  processedInvoiceSchema,
  failedInvoiceSchema,
])

export type InvoiceFields = z.infer<typeof fieldsSchema>
export type InvoiceLine = z.infer<typeof lineSchema>
export type Check = z.infer<typeof checkSchema>
export type Warning = z.infer<typeof warningSchema>
export type Invoice = z.infer<typeof invoiceSchema>

function emptyFields(fields: InvoiceFields, lines: InvoiceLine[]): string[] {
  const { otherSellerName: _optional, ...required } = fields
  return [
    ...emptyPaths(required),
    ...lines.flatMap((line, index) => emptyPaths(line, `lines.${index}.`)),
  ]
}

function emptyPaths(fields: Record<string, { value: unknown }>, prefix = ''): string[] {
  return Object.entries(fields)
    .filter(([, field]) => field.value === null)
    .map(([name]) => prefix + name)
}
