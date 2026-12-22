# Decisions

Goal: read supplier invoices automatically for GARNIER's accountants. They prefer an empty field to a wrong value.

Pipeline: folder of PDFs, then two separate Gemini readings of the page text, then another Gemini call that copies the fields from the first reading (structured output), then Zod validation, then accounting checks, then JSON. One web page shows the results.

## Settled decisions

### 1. How the tool decides that a value is not reliable

**Decision:** four signals, all checked by code.

1. **Evidence:** the value must exist in two separate readings of the PDF. If a word is misread, the two readings often differ.
2. **Format and label:** the date must be valid, and the closest label before the value must fit the field (see decision 11).
3. **[illisible]:** the model writes this word in place of text it cannot read. A field that contains it becomes null + warning.
4. **Accounting:** the amounts must match.

If two values or more differ between the two readings, the whole document is in doubt. The invoice gets one more warning, shown at the top: "Document difficile à lire : vérifiez toutes les valeurs."

**Reason:** each signal catches a different error. On the 2009 scan, `0064` is handwritten on the page, so the evidence check accepts it as an invoice number. The label check rejects it, because it follows "cheque n".

**Rejected:** asking the LLM how confident it is. It can give a high score to a wrong value.

**Known limit:** if both readings make the same mistake on a supplier, date, invoice number or description, the tool may not detect it. Misread amounts are usually caught by the accounting checks. For this reason, the page shows the original PDF next to the data.

### 2. Null or printed value

**Decision:**

- We doubt our reading: null + warning.
- The reading is good, but the amounts do not match: keep the printed value + warning.

**Reason:** a gap does not tell us which amount is wrong. The warning describes the gap without saying who made the mistake, and the accountant checks the PDF.

**Rejected:** emptying every amount involved in a gap. Studio Botanica would lose amounts that were read correctly.

**Known limit:** we cannot be certain that the invoice is wrong and not the OCR. We rely on the two readings and on the other totals. On Botanica, 1 040 + 208 = 1 248, so 1 040 was probably read correctly.

### 3. Studio Botanica (invoice 2)

**Decision:** keep every value as printed and add warnings.

| Element | Shown | Warning |
|---|---|---|
| Hedge trimming line | 95, 4 and 285 | 4 × 95 = 380, but the invoice shows 285 |
| Total HT | 1 040 | Printed lines add up to 925, recalculated lines to 1 020 |
| Total TTC | 1 248 | None: 1 040 + 208 = 1 248 |
| Supplier | Studio Botanica | Another name is printed: Lou Huet |

**Reason:** 285 is exactly 3 × 95, so the quantity could be wrong instead of the line total. The same phone number is printed for both names, so they are probably the same business.

**Rejected:** replacing 285 with 380. That would be an invented value.

**Consequence:** the tool also extracts three things that are not in the requested fields: the printed line total, the TVA amount and any other seller name. With only quantity and unit price, it would find a gap of 20 on the total but could not show which line has the problem. The rule must work for any invoice, with no code specific to Botanica.

### 4. Data schema

**Decision:**

- Each field has a `value` (or null) and a `source`, the exact text from the OCR.
- Each invoice has one list of warnings. Each warning names the fields it concerns.
- Each invoice has a list of accounting checks with their status (see decision 6).
- A null field needs a warning that gives the reason. An accounting warning ("gap" or "not checked") is not enough.
- There are two schemas: one for the LLM answer and one for the final JSON.
- Only the code writes warnings.

**Reason:** one warning can concern several fields, such as the total HT and the lines on Botanica.

**Rejected:** warnings stored inside each field. The HT warning would be duplicated or attached to one arbitrary field.

**Guarantee:** the final Zod schema rejects an invoice that has a null field without a warning for it, and a test covers this rule.

### 5. Parsing amounts and dates

**Decision:** the LLM copies the text and the code converts it. An unknown format gives null + warning. Calculations are done in cents. Dates are read as day/month/year.

**Reason:** the code is predictable and can be tested.

**Rejected:** letting the LLM convert. It knows more formats, but its mistakes are silent.

**Case `03/06/26`:** the result is 3 June 2026, without a warning, because French invoices use day/month/year. The original text stays in `source`. The due date `03/07/26` supports this reading, but that was checked by hand, not by the code.

**Known limit:** a foreign supplier who writes the month first would be misread. This must be written in the README.

**Implementation note:** a unit price can have more than two decimals. Round the result of the multiplication, not the unit price.

### 6. Accounting checks

**Decision:** three checks.

| Check | Tolerance |
|---|---|
| Quantity × unit price vs printed line total | 1 cent |
| Sum of printed line totals vs total HT | 1 cent per line |
| Total HT + printed TVA vs total TTC | 1 cent |

Each check has one of three statuses: passed, gap or not checked. If an amount is missing, the status is "not checked" and the accountant sees why. Null is never treated as 0.

**Reason:** suppliers round differently, and false warnings would make the accountant stop reading them. Using the printed TVA means that no rate is fixed in the code. The 2009 invoice uses 19.6%.

**Rejected:** a fixed 20% TVA rate, and an exact match with no tolerance.

**Known limit:** the tolerance can hide a real error of a few cents.

### 7. Errors and retries

**Decision:**

| Error | Action |
|---|---|
| Network, rate limit (429), server error (5xx) | SDK retry with increasing waits, for up to about 1 minute |
| Invalid LLM answer | One more try, then the invoice fails |
| Damaged, empty or fake PDF | No retry, the invoice fails |
| Missing or wrong API key, no API budget (402), missing or empty folder | Stop the whole run with a clear message |

- Set the request timeout to 60 seconds.
- Google answers 400 for a wrong key and for a damaged PDF. The code reads the reason in the answer (`API_KEY_INVALID`) to tell them apart.
- `results.json` is written only at the end, so a stopped run keeps the last good results.
- Process invoices one by one.
- A failed invoice stays in the JSON and appears on the page: "Cette facture n'a pas pu être lue. Merci de la saisir à la main." The technical detail goes in the console.

**Reason:** retry only the errors that can go away. A wrong API key or a missing API budget is a setup problem that affects every invoice. It is not one failed invoice, so stopping does not break the rule that one failure must not stop the others.

**Rejected:** a custom retry loop. It gives an exact number of attempts, but adds code to test.

**Known limits:**

- If the daily free quota is used up, waiting does not help. Each invoice waits about one minute, then fails.
- If the network is down for the whole run, every invoice fails and these results replace the previous ones.

### 8. Interface

**Decision:**

- In the first 5 seconds, the accountant sees how many invoices need attention, and a list with one status per invoice: "À vérifier", "Aucun écart détecté" or "Échec". Problems come first.
- Opening an invoice shows the original PDF next to the extracted fields. Warnings appear beside the fields they concern.
- An empty field says "Non lu, à saisir", so it does not look like a display bug.
- An invoice with a "not checked" result has the status "À vérifier".
- All text is in French, with no technical terms. The page has loading and error states.

**Reason:** the accountant first needs to know where to look. "Aucun écart détecté" is more honest than "Correct", because some reading errors cannot be detected.

**Rejected:** one large table with every field. It hides the problems.

### 9. Stack

**Decision:** Vite + React + TypeScript. Vitest runs the tests and tsx runs the script. The script writes the JSON, and the page reads it as a static file.

**Reason:** the page only displays results, so it needs no server. The API key stays in the script and never reaches the browser. The results are committed in `public/`, so the page opens without an API key.

**Rejected:** Next.js. Its server features would help if the accountant uploaded PDFs from the page, but that is out of scope.

### 10. What to cut first

Cut in this order:

1. Visual polish.
2. Sorting and filters in the list.
3. Showing the source text on the page. It stays in the JSON.

Never cut: null + warning, the three checks, isolation of failed invoices, the PDF next to the data, the README, and the tests for parsing and checks.

### 11. Evidence and label rules

**Decision:**

- **Comparing texts:** ignore spaces, accents and capital letters. Match whole numbers only, so `40€` does not match inside `1 040€`.
- **Labels:** the closest label before the value wins.

| Field | Label | Result |
|---|---|---|
| Invoice number | "facture" with n°, no or numéro, even on two lines, or "FACT." just before the number | Accepted |
| Invoice number | chèque, commande, plan, échéance | Null + warning |
| Invoice number | Any other label | Value + warning |
| Invoice date | "date", "date d'émission", "émission", "émise le", "établie le" | Accepted |
| Invoice date | chèque, commande, plan, échéance | Null + warning |
| Invoice date | Any other label | Value + warning |

- **Client:** "FACTURÉ À" introduces the client and is not an invoice number label. A supplier called GARNIER, or a name just after "Client" or "Facturé à", is the client: null + warning.
- **No TVA on the invoice:** the HT + TVA vs TTC check is "not checked".

**Reason:** a value can be printed on the page and still belong to another field. The 2009 scan prints an order date, `10/09/2009`, and Meca-Precision prints a due date, `12 juillet 2026`.

**Labels left out on purpose:**

- "Pièce n°": it can also introduce a machine part number.
- "Lyon, le": "le" alone can also introduce another date, such as a payment date.

These values are kept with a warning.

**Known limit:** the label lists come from seven invoices, three of them invented.

### 12. AI provider: Google Gemini

**Decision:** the model is `gemini-3.5-flash-lite`, on the free tier. All AI code stays in `ocr.ts` and `extract.ts`.

**Reason:** the first plan used Mistral, but its free plan no longer includes the API. JUWA agreed to the use of any model. On 22 December, `gemini-3.8-flash` was overloaded (503) and `gemini-3.6-flash` often took more than 60 seconds. `gemini-3.5-flash-lite` read the four invoices.

**Consequences:**

- Gemini gives no score per word. Two separate readings of each PDF replace the OCR score, and [illisible] is an extra signal (see decision 1).
- Only the image of each page is sent to the model, not the text layer inside the PDF, which can be corrupted.
- Reading the page and copying the fields stay separate, so the code can check every copied field against the page text.

**Rejected:** one call from the PDF directly to the fields. There would be no page text to check the fields against.

**Known limits:**

- **Two readings can make the same mistake.** They use the same model, so they are not fully independent. They also cost one more call per invoice.
- **The [illisible] signal is weak.** The 2009 scan was read four times. The client name, covered by handwriting, was wrong every time ("SAPV10", "APM 10", "APY 10", "GAP10") and never marked [illisible]. The handwritten "??/10" became "22/10" twice. The invoice number and date were correct every time.
- On the free tier, Google can use the content to improve its products. Real invoices need a paid plan.

## Out of scope

- Login and database.
- Uploading invoices from the page.
- Editing or correcting values on the page.
- Export to accounting software.
- Automatic correction of an invoice.
- Foreign date and amount formats.
- Comparing several AI providers.

## OCR test results

Tested on 22 December with `gemini-3.5-flash-lite`.

| Question | Result |
|---|---|
| Invoice 4: do broken characters appear? | Not with this model. They are printed on the page in very small white text. `gemini-3.6-flash` copied them as an extra block, next to the correct text. |
| 2009 scan: are `09-1187` and `17/09/2009` correct? | Yes, and separate from the handwriting. |
| Invoice 2: is `285€` copied without correction? | Yes. |
| Are quantities and prices separate? | Yes, every table keeps its separators. |

## Extraction test results

The four invoices were processed twice on 22 December, with new readings each time. All 100 expected values (fields and lines) were the same as on the PDFs, both times.

- The only warnings were the expected ones on Studio Botanica: the other seller name, the 285 line and the total HT.
- On the 2009 scan, the client name was misread in every reading, and the two readings never agreed ("GPY10" and "APM 10", then "APY 10" and "GPY10"). The client name is not an extracted field.
- Four invoices are a small sample. The code was written with these invoices in view, so a new layout can give worse results.

## Unseen invoice test results

Three invented invoices, with new layouts and labels, were read three times on 22 December with new readings each time. A fourth file is a much worse copy of the scan, made to find the limit. It was read twice. The results below are from after the changes that came out of this test (the warning for the whole document and three new labels).

| Invoice | Result |
|---|---|
| Two pages, 5.5% TVA, 14 lines, a running total carried to page 2 | All 62 values correct. The running total is not taken as a line. |
| 10% discount, no invoice number, a quote number and a client code as traps | All values correct. The number stays empty. The discount creates a gap warning on the total HT. |
| Tilted scan, one line total under a stain | All values correct. The hidden amount stays empty, and the tool does not calculate it. |
| Almost unreadable scan | 6 wrong values shown each time. 3 or 4 of them have no warning of their own. The warning for the whole document is shown at the top both times. |

**What this shows:**

- **Same mistake in both readings:** on the worst scan, a unit price of 6,45 and a line total of 116,10 were both read as 8,45 and 152,10. They match each other (18 × 8,45 = 152,10), so the line check passed. An accounting check does not prove that a line was read correctly.
- **A known label removes a warning:** the scan's date, 22/10/2026, was read as 02/10/2024 in both readings. Before "Émission" was accepted, it had an "unusual label" warning by chance. Now only the warning for the whole document covers it.
