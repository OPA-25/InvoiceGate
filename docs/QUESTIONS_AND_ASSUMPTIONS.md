# Questions & Assumptions — InvoiceGate

## Questions I Would Ask the City Council Accounts Team

1. **Duplicate definition & vendor identity:**
   - Do you maintain a vendor master table with unique vendor IDs, or do invoices arrive with slightly different supplier names (e.g., "Metro Water Works" vs "Metro Water Works Pty Ltd")?
   - Can a legitimate supplier reuse an invoice number across different financial years?

2. **Tax & pricing rules:**
   - Are supplier line items typically tax-exclusive or tax-inclusive?
   - Which tax regimes apply (GST, VAT, sales tax, zero-rated items, reverse charge)?

3. **Approval authority & controls:**
   - What dollar threshold requires a second-person / supervisor approval?
   - Who is permitted to override a `POTENTIAL_DUPLICATE` or `VALIDATION_FAILED` warning?

4. **Purchase order (PO) matching:**
   - Should invoices without a PO number be flagged automatically?
   - Is there an ERP or procurement system we should integrate with for 3-way matching (PO, goods receipt, invoice)?

5. **Document quality & volume:**
   - Roughly what percentage of weekly invoices are scanned images vs digital PDFs?
   - Are multi-page invoices with dozens of line items common?

6. **Security, privacy, and retention:**
   - How long must original invoice PDFs and audit logs be retained for public-sector audits?
   - Are there restrictions on sending supplier invoice text to external cloud AI APIs (e.g., Google Gemini)?

---

## Assumptions Made for the MVP

| Area | Assumption |
|---|---|
| Human in the loop | `SAFE_TO_REVIEW` never auto-approves. A clerk must always approve or reject. |
| Override safety | Approving an invoice with unresolved critical issues (`POTENTIAL_DUPLICATE` or `VALIDATION_FAILED`) requires a mandatory written `overrideReason`. |
| Duplicate matching | Matches on SHA-256 identical file content, normalized vendor name + normalized invoice number (ignoring case, punctuation, spacing, and suffixes like Ltd/Inc/Pty), or invoice number + matching total. |
| Rounding tolerance | Default tolerance of `±0.05` (`AMOUNT_TOLERANCE`) for line-item and total checks. |
| Monetary precision | All financial calculations use Java `BigDecimal` — never `float` or `double`. |
| AI fallback | If `GEMINI_API_KEY` is not configured or an API call fails, the system clearly runs in `DEMO_HEURISTIC` mode and shows a warning banner rather than pretending real AI ran. |
| OCR fallback | Uses Apache PDFBox for digital PDFs and invokes local `tesseract` CLI for scanned PDFs/images when installed, reporting clear guidance if Tesseract is missing. |
| Database | Local MySQL 8 via XAMPP using database name `InvoiceGate` (`root` user, empty password by default, configurable via environment variables). |
