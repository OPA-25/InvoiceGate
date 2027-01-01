# The Invoice That Almost Got Paid: OPA-25

**Project:** InvoiceGate — *Checks every invoice before money leaves.*  
**Live App:** https://invoicegate-10h5fntdh-opa-25s-projects.vercel.app/  
**Backend API:** https://invoicegate-backend.onrender.com *(hosted on Render free tier; may take ~40 seconds to wake up on the first request)*

---

## The problem, in my words
A city council accounts team gets hundreds of supplier invoices every week as digital PDFs and scanned images. Right now, clerks retype every invoice by hand into the payment system. When people are busy, small mistakes slip through—wrong line totals, missing invoice numbers, or paying the same bill twice.

They don't need a complicated ERP replacement. They need a small, trustworthy tool where a clerk uploads an invoice, sees what the AI read next to the original document, and immediately knows what is safe to approve and what needs a closer human look.

---

## Questions I asked (and the answers), and questions I'd still ask
Since I couldn't interview the council staff directly, I wrote down the questions I would ask before putting this into production in [docs/QUESTIONS_AND_ASSUMPTIONS.md](docs/QUESTIONS_AND_ASSUMPTIONS.md).

Questions I'd still ask the council:
1. **Duplicates across years:** Can a supplier legitimately reuse an invoice number in a new financial year, or should every vendor + invoice number be unique forever?
2. **Tax treatment:** Do your suppliers mostly send tax-exclusive line items (subtotal + tax at the bottom) or tax-inclusive line totals (like GST-inclusive rows)?
3. **Approval limits:** Above what dollar amount does an invoice need a second sign-off from a supervisor?
4. **Purchase orders:** Should invoices without a PO number be blocked, or just flagged with a warning?
5. **Data privacy:** Are there council rules about sending supplier PDFs/text to a cloud AI API like Google Gemini, and how many years must files and audit logs be stored?

---

## Assumptions I made
- **Never auto-approve:** Even if every automated check passes (`Ready to Approve`), a human clerk must always click Approve or Reject.
- **No silent overrides:** If an invoice has a critical failure (like a possible duplicate or a math mismatch), the system blocks approval unless the clerk enters a written override reason, which is saved in the audit log.
- **Money math uses `BigDecimal`:** Never `float` or `double`. I used a small `±0.05` rounding tolerance (`AMOUNT_TOLERANCE`) so tiny rounding differences don't cause false alarms.
- **Both tax styles:** During testing I hit a real GST invoice where line totals included 18% GST while the subtotal was pre-tax. I updated the verification engine to handle both tax-exclusive and tax-inclusive line items.
- **Honest AI fallback:** `GEMINI_API_KEY` stays strictly on the backend. If the key is missing or an API call fails, the app switches to a basic local regex fallback (`DEMO_HEURISTIC`) and shows a clear warning banner so nobody mistakes it for real AI.

---

## What I built and how to run it

**InvoiceGate** is split into a React frontend and a Spring Boot backend backed by MySQL/TiDB:

- **Frontend (`InvoiceGate React`):** React 18, Vite, Tailwind CSS, Axios, React Router, Lucide icons, plus a Light / neutral Dark mode toggle saved in `localStorage`.
- **Backend (`InvoiceGate SprigBoot`):** Java 17, Spring Boot 3.2, Spring Data JPA, Spring Security, Apache PDFBox, Tesseract OCR support, and Google Gemini API (`gemini-3.5-flash-lite`) including direct Gemini Vision support for image invoices and scanned PDFs.
- **Database:** MySQL 8 (XAMPP locally / TiDB Cloud in production) with normalized tables for `invoices`, `invoice_items`, `verification_results`, `duplicate_matches`, `invoice_reviews`, `invoice_field_history`, `activity_logs`, and `users`.

### Main workflows
1. **Upload:** Drag and drop a single PDF/PNG/JPG invoice or a ZIP of up to 20 invoices.
2. **Read & Check:** The backend extracts text (PDFBox, OCR, or Gemini Vision), parses structured fields via Gemini, and runs deterministic Java checks (missing fields, normalized duplicate matching, line-item math, subtotal/discount/tax/total math, dates, and confidence).
3. **Side-by-Side Review:** View the original PDF/image on the left with clickable issue highlights, edit any wrong field on the right, save & re-check, and approve or reject with full audit history.
4. **Needs Attention & Duplicates:** Dedicated queues for flagged invoices and side-by-side duplicate comparisons.

### Run locally
1. Start MySQL (e.g. XAMPP) — `InvoiceGate` database is auto-created if missing.
2. Create a `.env` file in the root folder (copy `.env.example`) and add your `GEMINI_API_KEY`.
3. **Start Backend (`InvoiceGate SprigBoot`):**
   ```powershell
   cd "InvoiceGate SprigBoot"
   mvn spring-boot:run
   ```
   *(Runs on port `9090` locally; Swagger UI is at `http://localhost:9090/swagger-ui.html`.)*
4. **Start Frontend (`InvoiceGate React`):**
   ```powershell
   cd "InvoiceGate React"
   npm install
   npm start
   ```
   Open `http://localhost:5173`.

---

## How I checked it works
- **Automated backend tests:** Wrote 7 JUnit tests in `VerificationServiceTest.java` (using H2 in MySQL mode) covering clean invoices, normalized duplicate matching (`Metro Water Works Pty Ltd` vs `metro water works`), missing invoice numbers, line-item and total math mismatches, inverted dates, low confidence, and mandatory override reasons on approval. All 7 passed (`mvn test`).
- **Real invoice testing:** Tested digital GST PDFs, scanned receipt images (`08_scanned_receipt.png`), missing fields, and duplicate uploads end-to-end against MySQL and TiDB Cloud. Documented test cases and mistakes found in [docs/VERIFICATION_LOG.md](docs/VERIFICATION_LOG.md).

---

## How I used AI tools
I used an AI coding assistant to speed up scaffolding the Spring Boot entities/controllers, React pages, Tailwind dark/light styling, and debugging deployment issues (like MariaDB 10.1 charset truncation, Hibernate orphan-removal flushes, and Render/TiDB TLS setup). I reviewed, tested, and adjusted the business rules myself—especially the deterministic `BigDecimal` verification checks, GST tax-inclusive handling, duplicate normalization, and plain-English UI labels.

---

## What I'd do next with more time
- Add real user login with role-based permissions (so only supervisors can override critical failures).
- Connect to a vendor master list and purchase order (PO) table for 3-way matching.
- Add unit/integration tests for bulk ZIP uploads and Gemini Vision responses.
- Keep an always-warm backend instance (instead of free-tier sleep) and add background job queues for large batches.

---

## Demo: https://drive.google.com/file/d/1qyJO5fAchSFuj6czhZSBdV3WIUirU4G1/view?usp=sharing
