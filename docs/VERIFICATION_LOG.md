# Verification Log — InvoiceGate

This log documents the test scenarios used to verify InvoiceGate's deterministic verification engine and workflow controls. Fictional supplier data is used throughout.

## Automated Backend Test Scenarios (`VerificationServiceTest.java`)

| # | Test Scenario | Fictional Vendor / Invoice | Expected Result | Actual Result | Notes / How Checked |
|---|---|---|---|---|---|
| 1 | Clean digital invoice | Greenfield Civil Supplies Ltd / `INV-2026-1001` ($1,100.00) | `SAFE_TO_REVIEW` and approval remains `PENDING` (not auto-approved) | Verified by JUnit test | Checked both `verificationStatus` and `approvalStatus`. |
| 2 | Duplicate invoice with messy casing/spacing | `Metro Water Works Pty Ltd` `INV-2026-501` vs `  metro water works  ` `inv 2026 / 501` | `POTENTIAL_DUPLICATE` and 1 `duplicate_matches` row created | Verified by JUnit test | Normalized vendor & invoice number catch variations automatically. |
| 3 | Missing invoice number | Oakridge Electrical / `null` ($220.00) | `VALIDATION_FAILED` and `NEEDS_REVIEW` | Verified by JUnit test | Mandatory field check catches missing invoice number. |
| 4 | Line item & total math mismatch | Civic Fleet Maintenance / `INV-8821` (5 × $80.00 ≠ $500.00; total $620.00 ≠ $550.00) | `VALIDATION_FAILED` with both `LINE_ITEM_MATH` and `FINANCIAL_TOTAL` checks failing | Verified by JUnit test | Deterministic `BigDecimal` checks catch exact mismatch. |
| 5 | Due date earlier than invoice date | Harbor Waste Services / `HWS-442` (invoice `2026-12-20`, due `2026-12-10`) | `VALIDATION_FAILED` with `DATE_VALIDATION` failing | Verified by JUnit test | Catches inverted dates reliably. |
| 6 | Low AI extraction confidence | Ridgeway Stationery / `RS-900` (confidence `0.52`) | `NEEDS_REVIEW` | Verified by JUnit test | Below configured `0.75` threshold triggers manual review. |
| 7 | Approval restriction on critical failures | Broken Math Vendor / `BMV-1` (total $999.00 vs expected $110.00) | Approval rejected with `400 Bad Request` until override reason is provided; succeeds with override recorded | Verified by JUnit test | Verifies `APPROVED_WITH_OVERRIDE` audit record is saved. |
| 8 | Invoice and audit-log views | Civic Water Services / `CWS-410` | Detail and audit-log views record the supplied clerk, action type, and timestamp | Verified by JUnit test | Confirms both view events are present in the invoice activity log. |
| 9 | Tax-inclusive GST line totals | Northstar Office Supplies / `NS-1048` (INR 6,850.00 subtotal + INR 1,233.00 GST = INR 8,083.00 total) | `SAFE_TO_REVIEW`; no line-math or financial-total failures | Verified by JUnit test | Checks 10 × 285 = 3,363, 2 × 1,450 = 3,422, and 5 × 220 = 1,298; gross line totals sum to INR 8,083. The detail-page recalculation uses the pre-tax quantity × unit-price sum as subtotal instead of adding gross line totals and tax twice. |

## Manual Bulk-Upload UI Check

| Test input | Expected Result | Actual Result | How Checked |
|---|---|---|---|
| Temporary ZIP containing 21 PDF entries | Reject batch before any invoice upload request | ZIP rejected with “The ZIP contains 21 files. The limit is 20 files per batch.”; zero invoice upload requests | Browser test against the local Vite app; no invoice records were created. |

The batch upload flow also has a browser entry point on the Invoices page, and the original single-file mode remains selectable. Successful multi-invoice OCR/extraction was not exercised in this check.

## Frontend Invoice-Math Regression Tests

| Test | Expected Result | Actual Result |
|---|---|---|
| Recalculate NS-1048 tax-inclusive GST invoice | Keep subtotal INR 6,850.00 and total INR 8,083.00; do not add GST twice | Passed with `npm test` |
| Edit quantity on a tax-inclusive line with no item tax rate | Recalculate that line using the invoice's inferred 18% GST rate | Passed with `npm test` |
| Recalculate a tax-exclusive line | Sum net line totals into subtotal, then add tax once | Passed with `npm test` |

## Manual Scanned-Invoice Check

| Test invoice | What the tool returned | What it got wrong / how it was checked |
|---|---|---|
| `02_duplicate_scan.jpg` — synthetic Sharma Office Supplies invoice, `INV/2026/0412` | OCR and Gemini extracted the vendor, `2026-12-05` invoice date, three line items, INR 15,375.00 subtotal, INR 2,767.50 tax, and INR 18,142.50 total. Verification marked it `POTENTIAL_DUPLICATE` and `NEEDS_REVIEW`. | Tesseract produced noisy characters around the date label and first item; optional vendor/contact/PO fields were not extracted. Compared the extracted fields with the original preview, recalculated `40 × 280 + 12 × 150 + 25 × 95 = 15,375`, and confirmed subtotal plus tax equals the total. The duplicate check matched `01_clean.pdf`; the approval dialog required an override and was cancelled without approving. |

## Known Limitations Observed
- **OCR dependency:** Scanned PDFs and PNG/JPG invoices require the `tesseract` binary installed on the host machine. When absent, the backend reports a clear warning and preserves the file for manual entry.
- **Demo heuristic mode:** Without `GEMINI_API_KEY`, the local regex fallback does not extract individual line items as reliably as Gemini AI. It explicitly flags the invoice as `DEMO_HEURISTIC` so clerks know to verify every field against the original preview.
- **Line-item tax ambiguity:** Tax-inclusive line totals are recognized when pre-tax quantity × unit-price sums match the invoice subtotal and gross line totals match the invoice total. When a clerk edits such a line without an item tax rate, the UI infers the rate from the invoice tax/subtotal; unusual discount or tax allocation schemes still need human review.
- **Bulk upload is not atomic:** ZIP files are processed sequentially through the existing single-invoice API. A failure on one file does not roll back invoices already processed in the same batch.
