package com.invoicegate.controller;

import com.invoicegate.dto.*;
import com.invoicegate.entity.Invoice;
import com.invoicegate.entity.enums.ApprovalStatus;
import com.invoicegate.entity.enums.ExtractionStatus;
import com.invoicegate.entity.enums.VerificationStatus;
import com.invoicegate.service.InvoiceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.core.io.Resource;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/invoices")
@Tag(name = "Invoices", description = "Upload, extract, verify, edit, review, and manage invoices")
public class InvoiceController {

    private final InvoiceService invoiceService;

    public InvoiceController(InvoiceService invoiceService) {
        this.invoiceService = invoiceService;
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload an invoice (PDF, PNG, JPG, JPEG) and optionally run extraction + verification")
    public ResponseEntity<InvoiceDetailDto> upload(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "uploadedBy", required = false, defaultValue = "Accounts Clerk") String uploadedBy,
            @RequestParam(value = "autoExtract", required = false, defaultValue = "true") boolean autoExtract) {
        InvoiceDetailDto created = invoiceService.uploadAndProcess(file, uploadedBy, autoExtract);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    @Operation(summary = "Search, filter, sort, and paginate invoices")
    public PagedResponse<InvoiceSummaryDto> list(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) ApprovalStatus approvalStatus,
            @RequestParam(required = false) ExtractionStatus extractionStatus,
            @RequestParam(required = false) VerificationStatus verificationStatus,
            @RequestParam(required = false) Boolean duplicateOnly,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) Instant uploadedFrom,
            @RequestParam(required = false) Instant uploadedBefore,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        PagedResponse<InvoiceSummaryDto> result = invoiceService.searchInvoices(
                search, approvalStatus, extractionStatus, verificationStatus,
                duplicateOnly, dateFrom, dateTo, uploadedFrom, uploadedBefore, page, size, sortBy, sortDir);
        invoiceService.recordGlobalActivity(actor, "INVOICE_LIST_VIEWED",
                "Viewed the invoice list (page " + page + ", size " + size + ", sort " + sortBy + " " + sortDir + ").");
        return result;
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get full details for a single invoice")
    public InvoiceDetailDto getById(
            @PathVariable Long id,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        return invoiceService.viewDetail(id, actor);
    }

    @GetMapping("/{id}/audit")
    @Operation(summary = "Get the timestamped audit history for an invoice")
    public List<ActivityLogDto> getAuditLog(
            @PathVariable Long id,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        return invoiceService.viewAuditLog(id, actor);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update extracted invoice fields and optionally re-run verification")
    public InvoiceDetailDto update(@PathVariable Long id, @RequestBody UpdateInvoiceRequest request) {
        return invoiceService.updateInvoice(id, request);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete an invoice and its stored file")
    public ResponseEntity<Void> delete(
            @PathVariable Long id,
            @RequestParam(value = "actor", required = false, defaultValue = "Accounts Clerk") String actor) {
        invoiceService.deleteInvoice(id, actor);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/file")
    @Operation(summary = "Stream the original uploaded invoice document for preview or download")
    public ResponseEntity<Resource> getFile(
            @PathVariable Long id,
            @RequestParam(value = "download", required = false, defaultValue = "false") boolean download,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        Invoice inv = invoiceService.findEntity(id);
        Resource resource = invoiceService.loadFile(id);
        invoiceService.recordDocumentAccess(id, actor, download);
        String disposition = download ? "attachment" : "inline";
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(inv.getContentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"" + inv.getOriginalFileName() + "\"")
                .body(resource);
    }

    @PostMapping("/{id}/extract")
    @Operation(summary = "Run or retry document text/OCR + Gemini AI extraction and verification")
    public InvoiceDetailDto extract(
            @PathVariable Long id,
            @RequestParam(value = "actor", required = false, defaultValue = "Accounts Clerk") String actor) {
        return invoiceService.extractAndVerify(id, actor);
    }

    @GetMapping("/{id}/extraction")
    @Operation(summary = "Get extraction metadata and warnings for an invoice")
    public Map<String, Object> getExtraction(
            @PathVariable Long id,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        invoiceService.recordInvoiceActivity(id, actor, "EXTRACTION_METADATA_VIEWED",
                "Viewed extraction metadata and warnings.");
        InvoiceDetailDto d = invoiceService.getDetail(id);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", d.id());
        out.put("extractionStatus", d.extractionStatus());
        out.put("extractionMode", d.extractionMode());
        out.put("extractionConfidence", d.extractionConfidence());
        out.put("fieldConfidence", d.fieldConfidence());
        out.put("missingFields", d.missingFields());
        out.put("warnings", d.extractionWarnings());
        out.put("rawExtractedText", d.rawExtractedText());
        return out;
    }

    @PostMapping("/{id}/verify")
    @Operation(summary = "Re-run deterministic verification rules on an invoice")
    public InvoiceDetailDto verify(
            @PathVariable Long id,
            @RequestParam(value = "actor", required = false, defaultValue = "Accounts Clerk") String actor) {
        return invoiceService.verify(id, actor);
    }

    @GetMapping("/{id}/verification")
    @Operation(summary = "Get verification status and check details for an invoice")
    public List<VerificationResultDto> getVerification(
            @PathVariable Long id,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        invoiceService.recordInvoiceActivity(id, actor, "VERIFICATION_RESULTS_VIEWED",
                "Viewed verification results.");
        return invoiceService.getDetail(id).verificationResults();
    }

    @PostMapping("/{id}/review")
    @Operation(summary = "Flag an invoice for manual review")
    public InvoiceDetailDto requestReview(@PathVariable Long id, @RequestBody ReviewActionRequest request) {
        return invoiceService.requestManualReview(id, request);
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Approve an invoice (requires override reason if critical issues exist)")
    public InvoiceDetailDto approve(@PathVariable Long id, @Valid @RequestBody ReviewActionRequest request) {
        return invoiceService.approve(id, request);
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject an invoice with a mandatory comment")
    public InvoiceDetailDto reject(@PathVariable Long id, @Valid @RequestBody ReviewActionRequest request) {
        return invoiceService.reject(id, request);
    }
}
