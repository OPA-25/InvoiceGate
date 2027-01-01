package com.invoicegate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.invoicegate.dto.*;
import com.invoicegate.entity.*;
import com.invoicegate.entity.enums.*;
import com.invoicegate.exception.BadRequestException;
import com.invoicegate.exception.ResourceNotFoundException;
import com.invoicegate.repository.*;
import com.invoicegate.util.NormalizationUtil;
import jakarta.persistence.criteria.Predicate;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;

@Service
public class InvoiceService {

    private final InvoiceRepository invoiceRepository;
    private final DuplicateMatchRepository duplicateMatchRepository;
    private final InvoiceReviewRepository invoiceReviewRepository;
    private final InvoiceFieldHistoryRepository fieldHistoryRepository;
    private final ActivityLogRepository activityLogRepository;
    private final FileStorageService fileStorageService;
    private final DocumentTextService documentTextService;
    private final GeminiExtractionService geminiExtractionService;
    private final VerificationService verificationService;
    private final ActivityLogService activityLogService;
    private final InvoiceMapper mapper;
    private final ObjectMapper objectMapper;

    public InvoiceService(
            InvoiceRepository invoiceRepository,
            DuplicateMatchRepository duplicateMatchRepository,
            InvoiceReviewRepository invoiceReviewRepository,
            InvoiceFieldHistoryRepository fieldHistoryRepository,
            ActivityLogRepository activityLogRepository,
            FileStorageService fileStorageService,
            DocumentTextService documentTextService,
            GeminiExtractionService geminiExtractionService,
            VerificationService verificationService,
            ActivityLogService activityLogService,
            InvoiceMapper mapper,
            ObjectMapper objectMapper) {
        this.invoiceRepository = invoiceRepository;
        this.duplicateMatchRepository = duplicateMatchRepository;
        this.invoiceReviewRepository = invoiceReviewRepository;
        this.fieldHistoryRepository = fieldHistoryRepository;
        this.activityLogRepository = activityLogRepository;
        this.fileStorageService = fileStorageService;
        this.documentTextService = documentTextService;
        this.geminiExtractionService = geminiExtractionService;
        this.verificationService = verificationService;
        this.activityLogService = activityLogService;
        this.mapper = mapper;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public InvoiceDetailDto uploadAndProcess(MultipartFile file, String uploadedBy, boolean autoExtract) {
        FileStorageService.StoredFile stored = fileStorageService.store(file);

        Invoice invoice = new Invoice();
        invoice.setOriginalFileName(stored.originalFileName());
        invoice.setStoredFileName(stored.storedFileName());
        invoice.setContentType(stored.contentType());
        invoice.setFileSize(stored.fileSize());
        invoice.setFileSha256(stored.sha256());
        invoice.setUploadedBy((uploadedBy == null || uploadedBy.isBlank()) ? "Accounts Clerk" : uploadedBy.trim());
        invoice.setExtractionStatus(ExtractionStatus.PENDING);
        invoice.setVerificationStatus(VerificationStatus.NOT_VERIFIED);
        invoice.setApprovalStatus(ApprovalStatus.PENDING);

        invoice = invoiceRepository.save(invoice);
        activityLogService.record(invoice, invoice.getUploadedBy(), "INVOICE_UPLOADED",
                "Uploaded invoice file '" + invoice.getOriginalFileName() + "' (" + invoice.getFileSize() + " bytes).");

        if (autoExtract) {
            return extractAndVerify(invoice.getId(), invoice.getUploadedBy());
        }
        return buildDetailDto(invoice);
    }

    @Transactional
    public InvoiceDetailDto extractAndVerify(Long invoiceId, String actor) {
        Invoice invoice = findEntity(invoiceId);
        String actorName = (actor == null || actor.isBlank()) ? "System" : actor.trim();

        invoice.setExtractionStatus(ExtractionStatus.EXTRACTING);
        invoiceRepository.save(invoice);

        try {
            var filePath = fileStorageService.resolvePath(invoice.getStoredFileName());
            DocumentTextService.TextExtractionResult textResult =
                    documentTextService.extractText(filePath, invoice.getContentType());

            List<String> combinedWarnings = new ArrayList<>();
            GeminiExtractionService.ExtractionResult extraction;
            boolean usedVision = false;

            if (!textResult.text().isBlank()) {
                invoice.setRawExtractedText(textResult.text());
                combinedWarnings.addAll(textResult.warnings());
                extraction = geminiExtractionService.extract(textResult.text());
            } else if (geminiExtractionService.isConfigured()) {
                // Use Gemini Vision directly for images or scanned PDFs even without Tesseract OCR
                List<GeminiExtractionService.ImagePart> images = new ArrayList<>();
                if (invoice.getContentType() != null && invoice.getContentType().startsWith("image/")) {
                    images.add(new GeminiExtractionService.ImagePart(
                            invoice.getContentType(), java.nio.file.Files.readAllBytes(filePath)));
                } else if ("application/pdf".equalsIgnoreCase(invoice.getContentType())) {
                    for (byte[] png : documentTextService.renderPdfPagesAsPng(filePath, 3)) {
                        images.add(new GeminiExtractionService.ImagePart("image/png", png));
                    }
                }
                if (!images.isEmpty()) {
                    usedVision = true;
                    extraction = geminiExtractionService.extractFromImages(images);
                    invoice.setRawExtractedText("[Read directly from document image(s) via Gemini Vision]");
                } else {
                    invoice.setRawExtractedText(textResult.text());
                    combinedWarnings.addAll(textResult.warnings());
                    extraction = geminiExtractionService.extract(textResult.text());
                }
            } else {
                invoice.setRawExtractedText(textResult.text());
                combinedWarnings.addAll(textResult.warnings());
                extraction = geminiExtractionService.extract(textResult.text());
            }

            combinedWarnings.addAll(extraction.warnings());
            applyExtractionPayload(invoice, extraction.payload(), extraction.mode(), extraction.rawJson(), combinedWarnings);

            if (textResult.text().isBlank() && !usedVision) {
                invoice.setExtractionStatus(ExtractionStatus.FAILED);
                activityLogService.record(invoice, actorName, "EXTRACTION_FAILED",
                        "No readable text extracted from '" + invoice.getOriginalFileName() + "'. Manual review required.");
            } else {
                invoice.setExtractionStatus(hasAllRequiredFields(invoice) ? ExtractionStatus.COMPLETED : ExtractionStatus.PARTIAL);
                activityLogService.record(invoice, actorName, "EXTRACTION_COMPLETED",
                        "Extraction finished via " + extraction.mode()
                                + (textResult.usedOcr() ? " (with OCR)" : usedVision ? " (Vision)" : "")
                                + " for invoice " + label(invoice.getInvoiceNumber()) + ".");
            }

            invoice = invoiceRepository.save(invoice);
            VerificationStatus vStatus = verificationService.runVerification(invoice);

            if (vStatus == VerificationStatus.POTENTIAL_DUPLICATE) {
                activityLogService.record(invoice, "Verification Engine", "DUPLICATE_DETECTED",
                        "Potential duplicate detected for invoice " + label(invoice.getInvoiceNumber()) + ".");
            } else if (vStatus == VerificationStatus.VALIDATION_FAILED || vStatus == VerificationStatus.NEEDS_REVIEW) {
                activityLogService.record(invoice, "Verification Engine", "SENT_FOR_REVIEW",
                        "Invoice flagged as " + vStatus + " and placed in the Review Queue.");
            }

            return buildDetailDto(invoice);
        } catch (Exception ex) {
            invoice.setExtractionStatus(ExtractionStatus.FAILED);
            invoice.setExtractionWarnings(writeJsonQuietly(List.of("Extraction failed: " + ex.getMessage())));
            invoiceRepository.save(invoice);
            activityLogService.record(invoice, actorName, "EXTRACTION_FAILED",
                    "Extraction failed for '" + invoice.getOriginalFileName() + "': " + ex.getMessage());
            return buildDetailDto(invoice);
        }
    }

    @Transactional
    public InvoiceDetailDto updateInvoice(Long invoiceId, UpdateInvoiceRequest req) {
        Invoice inv = findEntity(invoiceId);
        String changedBy = (req.changedBy() == null || req.changedBy().isBlank()) ? "Accounts Clerk" : req.changedBy().trim();

        trackAndSet(inv, "vendorName", inv.getVendorName(), NormalizationUtil.safeTrim(req.vendorName()), changedBy, inv::setVendorName);
        trackAndSet(inv, "vendorAddress", inv.getVendorAddress(), NormalizationUtil.safeTrim(req.vendorAddress()), changedBy, inv::setVendorAddress);
        trackAndSet(inv, "vendorEmail", inv.getVendorEmail(), NormalizationUtil.safeTrim(req.vendorEmail()), changedBy, inv::setVendorEmail);
        trackAndSet(inv, "vendorPhone", inv.getVendorPhone(), NormalizationUtil.safeTrim(req.vendorPhone()), changedBy, inv::setVendorPhone);
        trackAndSet(inv, "taxRegistrationNumber", inv.getTaxRegistrationNumber(), NormalizationUtil.safeTrim(req.taxRegistrationNumber()), changedBy, inv::setTaxRegistrationNumber);
        trackAndSet(inv, "invoiceNumber", inv.getInvoiceNumber(), NormalizationUtil.safeTrim(req.invoiceNumber()), changedBy, inv::setInvoiceNumber);
        trackAndSetDate(inv, "invoiceDate", inv.getInvoiceDate(), req.invoiceDate(), changedBy, inv::setInvoiceDate);
        trackAndSetDate(inv, "dueDate", inv.getDueDate(), req.dueDate(), changedBy, inv::setDueDate);
        trackAndSet(inv, "purchaseOrderNumber", inv.getPurchaseOrderNumber(), NormalizationUtil.safeTrim(req.purchaseOrderNumber()), changedBy, inv::setPurchaseOrderNumber);
        trackAndSet(inv, "currency", inv.getCurrency(), NormalizationUtil.safeTrim(req.currency()), changedBy, inv::setCurrency);
        trackAndSetDecimal(inv, "subtotal", inv.getSubtotal(), req.subtotal(), changedBy, inv::setSubtotal);
        trackAndSetDecimal(inv, "discount", inv.getDiscount(), req.discount(), changedBy, inv::setDiscount);
        trackAndSetDecimal(inv, "taxAmount", inv.getTaxAmount(), req.taxAmount(), changedBy, inv::setTaxAmount);
        trackAndSetDecimal(inv, "totalAmount", inv.getTotalAmount(), req.totalAmount(), changedBy, inv::setTotalAmount);
        trackAndSetDecimal(inv, "amountDue", inv.getAmountDue(), req.amountDue(), changedBy, inv::setAmountDue);

        inv.setVendorNameNormalized(NormalizationUtil.normalizeVendorName(inv.getVendorName()));
        inv.setInvoiceNumberNormalized(NormalizationUtil.normalizeInvoiceNumber(inv.getInvoiceNumber()));

        if (req.items() != null) {
            String originalItems = lineItemsSnapshot(inv.getItems());
            inv.getItems().clear();
            int order = 0;
            for (InvoiceItemDto dto : req.items()) {
                if (dto.description() == null || dto.description().isBlank()) continue;
                InvoiceItem item = new InvoiceItem();
                item.setInvoice(inv);
                item.setLineOrder(order++);
                item.setDescription(dto.description().trim());
                item.setQuantity(dto.quantity());
                item.setUnitPrice(dto.unitPrice());
                item.setTaxRate(dto.taxRate());
                item.setTaxAmount(dto.taxAmount());
                item.setTotalAmount(dto.totalAmount());
                inv.getItems().add(item);
            }
            String correctedItems = lineItemsSnapshot(inv.getItems());
            if (!Objects.equals(originalItems, correctedItems)) {
                saveHistory(inv, "lineItems", originalItems, correctedItems, changedBy);
            }
        }

        inv.setExtractionStatus(hasAllRequiredFields(inv) ? ExtractionStatus.COMPLETED : ExtractionStatus.PARTIAL);
        inv = invoiceRepository.save(inv);
        activityLogService.record(inv, changedBy, "INVOICE_EDITED",
                "Manual corrections saved for invoice " + label(inv.getInvoiceNumber()) + ".");

        if (req.rerunVerification() == null || req.rerunVerification()) {
            verificationService.runVerification(inv);
        }

        return buildDetailDto(inv);
    }

    @Transactional
    public InvoiceDetailDto verify(Long invoiceId, String actor) {
        Invoice inv = findEntity(invoiceId);
        VerificationStatus status = verificationService.runVerification(inv);
        activityLogService.record(inv, actor, "VERIFICATION_RUN",
                "Verification re-run completed with status: " + status + ".");
        return buildDetailDto(inv);
    }

    @Transactional
    public InvoiceDetailDto approve(Long invoiceId, ReviewActionRequest req) {
        Invoice inv = findEntity(invoiceId);
        boolean hasCriticalIssue = inv.getVerificationStatus() == VerificationStatus.POTENTIAL_DUPLICATE
                || inv.getVerificationStatus() == VerificationStatus.VALIDATION_FAILED
                || inv.getVerificationResults().stream()
                .anyMatch(r -> r.getSeverity() == CheckSeverity.CRITICAL && r.getStatus() == CheckStatus.FAIL);

        if (hasCriticalIssue && (req.overrideReason() == null || req.overrideReason().isBlank())) {
            throw new BadRequestException(
                    "This invoice has unresolved critical verification issues (" + inv.getVerificationStatus()
                            + "). Provide a mandatory override reason to approve it.");
        }

        inv.setApprovalStatus(ApprovalStatus.APPROVED);
        invoiceRepository.save(inv);

        InvoiceReview review = new InvoiceReview();
        review.setInvoice(inv);
        review.setReviewerName(req.resolvedReviewerName());
        review.setAction(hasCriticalIssue ? "APPROVED_WITH_OVERRIDE" : "APPROVED");
        review.setComments(req.comments());
        review.setOverrideReason(req.overrideReason());
        invoiceReviewRepository.save(review);

        activityLogService.record(inv, req.resolvedReviewerName(), "INVOICE_APPROVED",
                (hasCriticalIssue ? "Approved WITH OVERRIDE: " + req.overrideReason() + ". " : "Invoice approved. ")
                        + "Invoice " + label(inv.getInvoiceNumber()) + ".");
        return buildDetailDto(inv);
    }

    @Transactional
    public InvoiceDetailDto reject(Long invoiceId, ReviewActionRequest req) {
        Invoice inv = findEntity(invoiceId);
        if (req.comments() == null || req.comments().isBlank()) {
            throw new BadRequestException("Please provide a reason/comment when rejecting an invoice.");
        }
        inv.setApprovalStatus(ApprovalStatus.REJECTED);
        invoiceRepository.save(inv);

        InvoiceReview review = new InvoiceReview();
        review.setInvoice(inv);
        review.setReviewerName(req.resolvedReviewerName());
        review.setAction("REJECTED");
        review.setComments(req.comments());
        invoiceReviewRepository.save(review);

        activityLogService.record(inv, req.resolvedReviewerName(), "INVOICE_REJECTED",
                "Rejected invoice " + label(inv.getInvoiceNumber()) + ". Reason: " + req.comments().trim());
        return buildDetailDto(inv);
    }

    @Transactional
    public InvoiceDetailDto requestManualReview(Long invoiceId, ReviewActionRequest req) {
        Invoice inv = findEntity(invoiceId);
        inv.setApprovalStatus(ApprovalStatus.NEEDS_REVIEW);
        invoiceRepository.save(inv);

        InvoiceReview review = new InvoiceReview();
        review.setInvoice(inv);
        review.setReviewerName(req.resolvedReviewerName());
        review.setAction("REQUESTED_REVIEW");
        review.setComments(req.comments());
        invoiceReviewRepository.save(review);

        activityLogService.record(inv, req.resolvedReviewerName(), "SENT_FOR_REVIEW",
                "Manual review requested for invoice " + label(inv.getInvoiceNumber()) + ".");
        return buildDetailDto(inv);
    }

    @Transactional(readOnly = true)
    public PagedResponse<InvoiceSummaryDto> searchInvoices(
            String search,
            ApprovalStatus approvalStatus,
            ExtractionStatus extractionStatus,
            VerificationStatus verificationStatus,
            Boolean duplicateOnly,
            LocalDate dateFrom,
            LocalDate dateTo,
            Instant uploadedFrom,
            Instant uploadedBefore,
            int page,
            int size,
            String sortBy,
            String sortDir) {
        String safeSort = switch (sortBy == null ? "createdAt" : sortBy) {
            case "invoiceDate", "totalAmount", "vendorName", "invoiceNumber", "approvalStatus", "verificationStatus" -> sortBy;
            default -> "createdAt";
        };
        Sort.Direction dir = "asc".equalsIgnoreCase(sortDir) ? Sort.Direction.ASC : Sort.Direction.DESC;
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.min(Math.max(1, size), 100), Sort.by(dir, safeSort));

        Specification<Invoice> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(cb.coalesce(root.get("vendorName"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("invoiceNumber"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("originalFileName"), "")), pattern)
                ));
            }
            if (approvalStatus != null) {
                predicates.add(cb.equal(root.get("approvalStatus"), approvalStatus));
            }
            if (extractionStatus != null) {
                predicates.add(cb.equal(root.get("extractionStatus"), extractionStatus));
            }
            if (verificationStatus != null) {
                predicates.add(cb.equal(root.get("verificationStatus"), verificationStatus));
            }
            if (Boolean.TRUE.equals(duplicateOnly)) {
                predicates.add(cb.equal(root.get("verificationStatus"), VerificationStatus.POTENTIAL_DUPLICATE));
            }
            if (dateFrom != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("invoiceDate"), dateFrom));
            }
            if (dateTo != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("invoiceDate"), dateTo));
            }
            if (uploadedFrom != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), uploadedFrom));
            }
            if (uploadedBefore != null) {
                predicates.add(cb.lessThan(root.get("createdAt"), uploadedBefore));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<Invoice> result = invoiceRepository.findAll(spec, pageable);
        List<InvoiceSummaryDto> content = result.getContent().stream().map(mapper::toSummary).toList();
        return new PagedResponse<>(content, result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages(), result.isFirst(), result.isLast());
    }

    @Transactional(readOnly = true)
    public PagedResponse<InvoiceSummaryDto> getReviewQueue(int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.min(Math.max(1, size), 100), Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<Invoice> result = invoiceRepository.findReviewQueue(
                List.of(VerificationStatus.NEEDS_REVIEW, VerificationStatus.POTENTIAL_DUPLICATE, VerificationStatus.VALIDATION_FAILED),
                List.of(ApprovalStatus.NEEDS_REVIEW),
                pageable
        );
        return new PagedResponse<>(
                result.getContent().stream().map(mapper::toSummary).toList(),
                result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages(),
                result.isFirst(), result.isLast()
        );
    }

    @Transactional(readOnly = true)
    public InvoiceDetailDto getDetail(Long id) {
        return buildDetailDto(findEntity(id));
    }

    @Transactional
    public InvoiceDetailDto viewDetail(Long id, String actor) {
        Invoice inv = findEntity(id);
        activityLogService.record(inv, actor, "INVOICE_VIEWED",
                "Viewed invoice details for " + label(inv.getInvoiceNumber()) + ".");
        return buildDetailDto(inv);
    }

    @Transactional
    public List<ActivityLogDto> viewAuditLog(Long id, String actor) {
        Invoice inv = findEntity(id);
        activityLogService.record(inv, actor, "AUDIT_LOG_VIEWED",
                "Viewed the audit log for " + label(inv.getInvoiceNumber()) + ".");
        return activityLogRepository.findByInvoiceIdOrderByCreatedAtDesc(id).stream()
                .map(mapper::toActivityDto)
                .toList();
    }

    @Transactional
    public void recordDocumentAccess(Long id, String actor, boolean download) {
        Invoice inv = findEntity(id);
        String activityType = download ? "DOCUMENT_DOWNLOADED" : "DOCUMENT_PREVIEWED";
        String action = download ? "Downloaded" : "Previewed";
        activityLogService.record(inv, actor, activityType,
                action + " the original file '" + inv.getOriginalFileName() + "'.");
    }

    @Transactional
    public void recordInvoiceActivity(Long id, String actor, String activityType, String description) {
        activityLogService.record(findEntity(id), actor, activityType, description);
    }

    @Transactional
    public void recordGlobalActivity(String actor, String activityType, String description) {
        activityLogService.record(null, actor, activityType, description);
    }

    @Transactional(readOnly = true)
    public Resource loadFile(Long id) {
        Invoice inv = findEntity(id);
        return fileStorageService.loadAsResource(inv.getStoredFileName());
    }

    @Transactional(readOnly = true)
    public Invoice findEntity(Long id) {
        return invoiceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice #" + id + " not found."));
    }

    @Transactional
    public void deleteInvoice(Long id, String actor) {
        Invoice inv = findEntity(id);
        String storedName = inv.getStoredFileName();
        String label = label(inv.getInvoiceNumber());
        activityLogRepository.detachByInvoiceId(id);
        duplicateMatchRepository.deleteByInvoiceIdOrMatchedInvoiceId(id, id);
        invoiceReviewRepository.deleteByInvoiceId(id);
        fieldHistoryRepository.deleteByInvoiceId(id);
        activityLogService.record(null, actor, "INVOICE_DELETED",
                "Deleted invoice #" + id + " (" + label + ", file: " + inv.getOriginalFileName() + ").");
        invoiceRepository.delete(inv);
        invoiceRepository.flush();
        fileStorageService.deleteQuietly(storedName);
    }

    @Transactional(readOnly = true)
    public List<DuplicateMatchDto> listDuplicates(DuplicateResolutionStatus status) {
        List<DuplicateMatch> list = status == null
                ? duplicateMatchRepository.findAllByOrderByCreatedAtDesc()
                : duplicateMatchRepository.findByResolutionStatusOrderByCreatedAtDesc(status);
        return list.stream().map(mapper::toDuplicateDto).toList();
    }

    @Transactional
    public DuplicateMatchDto resolveDuplicate(Long matchId, ResolveDuplicateRequest req) {
        DuplicateMatch dm = duplicateMatchRepository.findById(matchId)
                .orElseThrow(() -> new ResourceNotFoundException("Duplicate match #" + matchId + " not found."));
        String actor = (req.resolvedBy() == null || req.resolvedBy().isBlank()) ? "Accounts Clerk" : req.resolvedBy().trim();

        dm.setResolutionStatus(req.resolutionStatus());
        dm.setResolvedBy(actor);
        dm.setResolutionNotes(req.notes());
        dm.setResolvedAt(Instant.now());
        dm = duplicateMatchRepository.save(dm);

        activityLogService.record(dm.getInvoice(), actor, "DUPLICATE_RESOLVED",
                "Duplicate match #" + matchId + " marked as " + req.resolutionStatus() + ".");

        // Re-verify both invoices so their status reflects the clerk's duplicate decision
        verificationService.runVerification(dm.getInvoice());
        verificationService.runVerification(dm.getMatchedInvoice());

        return mapper.toDuplicateDto(dm);
    }

    private void applyExtractionPayload(
            Invoice invoice,
            ExtractedInvoicePayload p,
            String mode,
            String rawJson,
            List<String> warnings) {
        String extractionActor = "Extraction service (" + mode + ")";
        trackAndSet(invoice, "vendorName", invoice.getVendorName(),
                NormalizationUtil.safeTrim(p.vendorName()), extractionActor, invoice::setVendorName);
        invoice.setVendorNameNormalized(NormalizationUtil.normalizeVendorName(p.vendorName()));
        trackAndSet(invoice, "vendorAddress", invoice.getVendorAddress(),
                NormalizationUtil.safeTrim(p.vendorAddress()), extractionActor, invoice::setVendorAddress);
        trackAndSet(invoice, "vendorEmail", invoice.getVendorEmail(),
                NormalizationUtil.safeTrim(p.vendorEmail()), extractionActor, invoice::setVendorEmail);
        trackAndSet(invoice, "vendorPhone", invoice.getVendorPhone(),
                NormalizationUtil.safeTrim(p.vendorPhone()), extractionActor, invoice::setVendorPhone);
        trackAndSet(invoice, "taxRegistrationNumber", invoice.getTaxRegistrationNumber(),
                NormalizationUtil.safeTrim(p.taxRegistrationNumber()), extractionActor, invoice::setTaxRegistrationNumber);
        trackAndSet(invoice, "invoiceNumber", invoice.getInvoiceNumber(),
                NormalizationUtil.safeTrim(p.invoiceNumber()), extractionActor, invoice::setInvoiceNumber);
        invoice.setInvoiceNumberNormalized(NormalizationUtil.normalizeInvoiceNumber(p.invoiceNumber()));
        trackAndSetDate(invoice, "invoiceDate", invoice.getInvoiceDate(),
                parseDateQuietly(p.invoiceDate()), extractionActor, invoice::setInvoiceDate);
        trackAndSetDate(invoice, "dueDate", invoice.getDueDate(),
                parseDateQuietly(p.dueDate()), extractionActor, invoice::setDueDate);
        trackAndSet(invoice, "purchaseOrderNumber", invoice.getPurchaseOrderNumber(),
                NormalizationUtil.safeTrim(p.purchaseOrderNumber()), extractionActor, invoice::setPurchaseOrderNumber);
        trackAndSet(invoice, "currency", invoice.getCurrency(),
                NormalizationUtil.safeTrim(p.currency()), extractionActor, invoice::setCurrency);
        trackAndSetDecimal(invoice, "subtotal", invoice.getSubtotal(), p.subtotal(), extractionActor, invoice::setSubtotal);
        trackAndSetDecimal(invoice, "discount", invoice.getDiscount(), p.discount(), extractionActor, invoice::setDiscount);
        trackAndSetDecimal(invoice, "taxAmount", invoice.getTaxAmount(), p.taxAmount(), extractionActor, invoice::setTaxAmount);
        trackAndSetDecimal(invoice, "totalAmount", invoice.getTotalAmount(), p.totalAmount(), extractionActor, invoice::setTotalAmount);
        BigDecimal amountDue = p.amountDue() != null ? p.amountDue() : p.totalAmount();
        trackAndSetDecimal(invoice, "amountDue", invoice.getAmountDue(), amountDue, extractionActor, invoice::setAmountDue);
        invoice.setExtractionMode(mode);
        invoice.setRawAiJson(rawJson);
        invoice.setExtractionConfidence(p.overallConfidence());
        invoice.setFieldConfidenceJson(writeJsonQuietly(p.fieldConfidence() == null ? Map.of() : p.fieldConfidence()));
        invoice.setMissingFields(writeJsonQuietly(p.missingFields() == null ? List.of() : p.missingFields()));
        invoice.setExtractionWarnings(writeJsonQuietly(warnings));

        String originalItems = lineItemsSnapshot(invoice.getItems());
        invoice.getItems().clear();
        if (p.items() != null) {
            int order = 0;
            for (ExtractedInvoicePayload.ExtractedLineItem li : p.items()) {
                if (li.description() == null || li.description().isBlank()) continue;
                InvoiceItem item = new InvoiceItem();
                item.setInvoice(invoice);
                item.setLineOrder(order++);
                item.setDescription(li.description().trim());
                item.setQuantity(li.quantity());
                item.setUnitPrice(li.unitPrice());
                item.setTaxRate(li.taxRate());
                item.setTaxAmount(li.taxAmount());
                item.setTotalAmount(li.totalAmount());
                invoice.getItems().add(item);
            }
        }
        String extractedItems = lineItemsSnapshot(invoice.getItems());
        if (!Objects.equals(originalItems, extractedItems)) {
            saveHistory(invoice, "lineItems", originalItems, extractedItems, extractionActor);
        }
    }

    private InvoiceDetailDto buildDetailDto(Invoice inv) {
        List<DuplicateMatch> matches = duplicateMatchRepository.findByInvoiceIdOrMatchedInvoiceId(inv.getId(), inv.getId());
        List<InvoiceReview> reviews = invoiceReviewRepository.findByInvoiceIdOrderByCreatedAtDesc(inv.getId());
        List<InvoiceFieldHistory> history = fieldHistoryRepository.findByInvoiceIdOrderByChangedAtDesc(inv.getId());
        List<ActivityLog> activityLogs = activityLogRepository.findByInvoiceIdOrderByCreatedAtDesc(inv.getId());
        return mapper.toDetail(inv, matches, reviews, history, activityLogs);
    }

    private String lineItemsSnapshot(List<InvoiceItem> items) {
        List<Map<String, Object>> snapshot = new ArrayList<>();
        for (InvoiceItem item : items) {
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("lineOrder", item.getLineOrder());
            values.put("description", item.getDescription());
            values.put("quantity", item.getQuantity());
            values.put("unitPrice", item.getUnitPrice());
            values.put("taxRate", item.getTaxRate());
            values.put("taxAmount", item.getTaxAmount());
            values.put("totalAmount", item.getTotalAmount());
            snapshot.add(values);
        }
        return writeJsonQuietly(snapshot);
    }

    private LocalDate parseDateQuietly(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return LocalDate.parse(s.trim());
        } catch (DateTimeParseException ex) {
            return null;
        }
    }

    private String writeJsonQuietly(Object o) {
        try {
            return objectMapper.writeValueAsString(o);
        } catch (Exception ex) {
            return "[]";
        }
    }

    private boolean hasAllRequiredFields(Invoice inv) {
        return inv.getVendorName() != null && !inv.getVendorName().isBlank()
                && inv.getInvoiceNumber() != null && !inv.getInvoiceNumber().isBlank()
                && inv.getInvoiceDate() != null
                && inv.getTotalAmount() != null
                && inv.getCurrency() != null && !inv.getCurrency().isBlank();
    }

    private String label(String invoiceNumber) {
        return (invoiceNumber == null || invoiceNumber.isBlank()) ? "(no number)" : invoiceNumber;
    }

    private void trackAndSet(Invoice inv, String field, String oldVal, String newVal, String actor, java.util.function.Consumer<String> setter) {
        if (!Objects.equals(oldVal, newVal)) {
            saveHistory(inv, field, oldVal, newVal, actor);
            setter.accept(newVal);
        }
    }

    private void trackAndSetDate(Invoice inv, String field, LocalDate oldVal, LocalDate newVal, String actor, java.util.function.Consumer<LocalDate> setter) {
        if (!Objects.equals(oldVal, newVal)) {
            saveHistory(inv, field, oldVal != null ? oldVal.toString() : null, newVal != null ? newVal.toString() : null, actor);
            setter.accept(newVal);
        }
    }

    private void trackAndSetDecimal(Invoice inv, String field, BigDecimal oldVal, BigDecimal newVal, String actor, java.util.function.Consumer<BigDecimal> setter) {
        boolean same = (oldVal == null && newVal == null) || (oldVal != null && newVal != null && oldVal.compareTo(newVal) == 0);
        if (!same) {
            saveHistory(inv, field, oldVal != null ? oldVal.toPlainString() : null, newVal != null ? newVal.toPlainString() : null, actor);
            setter.accept(newVal);
        }
    }

    private void saveHistory(Invoice inv, String field, String oldVal, String newVal, String actor) {
        InvoiceFieldHistory h = new InvoiceFieldHistory();
        h.setInvoice(inv);
        h.setFieldName(field);
        h.setOriginalValue(oldVal);
        h.setCorrectedValue(newVal);
        h.setChangedBy(actor);
        fieldHistoryRepository.save(h);
    }
}
