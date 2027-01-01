# The Invoice That Almost Got Paid — InvoiceGate

**Tagline:** *Checks every invoice before money leaves.*

## The problem, in my words
A city council's accounts team processes hundreds of supplier invoices every week as digital PDFs and scanned images. Manually retyping them leads to data-entry errors, missed arithmetic mistakes, and costly duplicate payments. **InvoiceGate** helps an accounts clerk upload an invoice, extract structured fields (with OCR fallback for scans and Google Gemini AI on the backend), and run deterministic business-rule checks before a human decides whether to approve, review, or reject the invoice.

## Questions I asked (and the answers), and questions I'd still ask
See [docs/QUESTIONS_AND_ASSUMPTIONS.md](docs/QUESTIONS_AND_ASSUMPTIONS.md) for the full list of questions I would ask the city council accounts department before deploying this to production.

Key open questions:
1. Which invoice currencies and tax regimes (GST, VAT, sales tax, tax-inclusive vs tax-exclusive pricing) apply?
2. Should duplicate detection match across financial years or only within the same supplier vendor ID?
3. What approval limits require a supervisor override vs. clerk sign-off?
4. Do purchase orders (POs) exist in an ERP system that InvoiceGate should validate against (3-way matching)?
5. What are the council's data retention and archival rules for uploaded PDFs and audit logs?

## Assumptions I made
- **Never auto-approve:** `SAFE_TO_REVIEW` strictly means deterministic checks passed; a human clerk still makes the approval decision.
- **Explicit override required:** Invoices with `POTENTIAL_DUPLICATE` or `VALIDATION_FAILED` status cannot be approved without an explicit `overrideReason` stored in `invoice_reviews`.
- **Configurable tolerance:** Financial rounding tolerance defaults to `±0.05` (`AMOUNT_TOLERANCE`).
- **Database:** Local MySQL 8 via XAMPP using database name `InvoiceGate`. Flyway creates and validates all tables automatically on startup.
- **AI key safety & demo mode:** `GEMINI_API_KEY` stays strictly in backend environment variables. When it is not set, the backend explicitly switches to `DEMO_HEURISTIC` extraction mode and displays a warning banner so reviewers always know when real Gemini AI was not used.
- **Audit identity:** The clerk name is carried from the browser and recorded with actions, but is not authenticated. Production use must bind audit events to verified user accounts and enforce server-side authorization.
- **Dependency follow-up:** The current React Router 6.30.6 lockfile has published advisories, including a high-severity issue. The available fixes require a major React Router upgrade, so that migration is left for a separate, tested change.

## What I built and how to run it

### Project Structure
```text
InvoiceGate/
  InvoiceGate React/       # React 18 + Vite + Tailwind CSS + Axios + React Router
  InvoiceGate SprigBoot/   # Spring Boot 3.2 + Java 17 + JPA + Flyway + MySQL 8 + PDFBox
  docs/
    QUESTIONS_AND_ASSUMPTIONS.md
    VERIFICATION_LOG.md
  .env.example
  .gitignore
  README.md
```

### 1. Database Setup (XAMPP MySQL)
1. Start **MySQL** in the XAMPP Control Panel.
2. Create a database named `InvoiceGate` (or let Spring Boot auto-create it via `createDatabaseIfNotExist=true`).
3. Flyway (`src/main/resources/db/migration/V1__init_schema.sql`) automatically creates all tables on startup:
   `users`, `invoices`, `invoice_items`, `verification_results`, `duplicate_matches`, `invoice_reviews`, `invoice_field_history`, `activity_logs`.

### 2. Backend Setup (`InvoiceGate SprigBoot`)
```powershell
cd "D:\My Development\InvoiceGate\InvoiceGate SprigBoot"
# Optional: set Gemini API key for real AI extraction
$env:GEMINI_API_KEY = "your-gemini-api-key"
$env:TESSERACT_PATH = "C:\Program Files\Tesseract-OCR\tesseract.exe"
# Run backend (default port 9090, DB_USERNAME=root, DB_PASSWORD="")
mvn spring-boot:run
```
Swagger / OpenAPI documentation: `http://localhost:9090/swagger-ui.html`

Scanned PDFs and image invoices need Tesseract OCR. On Windows, install it with:
```powershell
winget install --id UB-Mannheim.TesseractOCR --exact
& "C:\Program Files\Tesseract-OCR\tesseract.exe" --version
```
Restart the backend after installing Tesseract. If it is not on `PATH`, set `TESSERACT_PATH` to the full `tesseract.exe` path as shown below.

### 3. Frontend Setup (`InvoiceGate React`)
```powershell
cd "D:\My Development\InvoiceGate\InvoiceGate React"
npm install
npm run dev
```
Start the backend before the frontend. Open `http://localhost:5173`; the Vite dev server proxies `/api` requests to `http://localhost:9090`.

### Invoice uploads
- Upload one PDF/image as before, or choose **Bulk ZIP** from the Invoices page or Upload Invoice page.
- A ZIP batch accepts up to 20 files (PDF, PNG, JPG, or JPEG), with a 100 MB archive limit and a 15 MB per-invoice limit. Unsupported files are skipped and listed.
- Each supported file is uploaded and analyzed sequentially. Results appear as collapsed, color-coded rows; expanding a row shows the source preview, extracted fields, line items, warnings, and verification checks. Green means automated checks passed but still requires clerk review; amber/red results need attention.
- The batch runs in the browser and submits each invoice through the existing single-invoice API. A partial batch can therefore contain successful invoices and individual upload failures.
- Invoice detail pages include a timestamped activity log for upload, extraction, manual changes, reviews, detail/audit views, and document preview/downloads, alongside the field-change history.

### Environment Variables
See `.env.example` for all supported variables:
- `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
- `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `DEMO_MODE_FALLBACK` (default `true`)
- `OCR_ENABLED` (default `true`), `TESSERACT_PATH` (default `tesseract`)
- `AMOUNT_TOLERANCE` (default `0.05`), `LOW_CONFIDENCE_THRESHOLD` (default `0.75`)
- `UPLOAD_DIR` (default `./data/uploads`), `MAX_FILE_SIZE_BYTES` (default `15728640`)

## How I checked it works
- Automated backend tests in `src/test/java/com/invoicegate/service/VerificationServiceTest.java` cover 9 verification scenarios using H2 in MySQL compatibility mode, including tax-inclusive GST arithmetic and invoice/audit-log views recording actor and timestamp. The full backend suite currently passes 12 tests.
- Run `npm test` from `InvoiceGate React` to exercise the tax-inclusive and tax-exclusive invoice calculation regressions; `npm run build` validates the production frontend bundle.
- Manual verification scenarios and outcomes are documented honestly in [docs/VERIFICATION_LOG.md](docs/VERIFICATION_LOG.md).

## How I used AI tools
AI assistance was used during architecture planning, boilerplate generation (Spring Boot entities/DTOs/controllers and React pages), and test scaffolding. All core business rules—especially deterministic `BigDecimal` financial validation, normalized duplicate matching, override enforcement, and pure neutral dark/light UI styling—were explicitly specified and verified.

## What I'd do next with more time
- Full user authentication (JWT + role-based CLERK vs SUPERVISOR permissions so only supervisors can override critical failures).
- ERP purchase order (PO) integration for 3-way matching.
- Vendor master directory with canonical vendor IDs and historical pricing anomaly detection.
- Direct Gemini multimodal PDF/image extraction (bypassing intermediate OCR errors on skewed scans).
- Containerized deployment (Docker Compose + free-tier hosting).

## Demo
The app is not publicly deployed. A short read-only screen recording, `invoicegate-review-workflow.webm`, is supplied separately for the challenge submission.
