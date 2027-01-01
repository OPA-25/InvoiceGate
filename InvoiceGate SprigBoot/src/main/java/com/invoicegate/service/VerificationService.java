package com.invoicegate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.invoicegate.config.AppProperties;
import com.invoicegate.entity.*;
import com.invoicegate.entity.enums.*;
import com.invoicegate.repository.DuplicateMatchRepository;
import com.invoicegate.repository.InvoiceRepository;
import com.invoicegate.repository.VerificationResultRepository;
import com.invoicegate.util.NormalizationUtil;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

@Service
public class VerificationService {

    private final AppProperties properties;
    private final InvoiceRepository invoiceRepository;
    private final VerificationResultRepository verificationResultRepository;
    private final DuplicateMatchRepository duplicateMatchRepository;
    private final ObjectMapper objectMapper;

    public VerificationService(
            AppProperties properties,
            InvoiceRepository invoiceRepository,
            VerificationResultRepository verificationResultRepository,
            DuplicateMatchRepository duplicateMatchRepository,
            ObjectMapper objectMapper) {
        this.properties = properties;
        this.invoiceRepository = invoiceRepository;
        this.verificationResultRepository = verificationResultRepository;
        this.duplicateMatchRepository = duplicateMatchRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * Runs deterministic business-rule checks on the given invoice and persists results.
     * NEVER auto-approves an invoice: SAFE_TO_REVIEW still requires a human clerk decision.
     */
    @Transactional
    public VerificationStatus runVerification(Invoice invoice) {
        // Ensure normalized lookup keys are current
        invoice.setVendorNameNormalized(NormalizationUtil.normalizeVendorName(invoice.getVendorName()));
        invoice.setInvoiceNumberNormalized(NormalizationUtil.normalizeInvoiceNumber(invoice.getInvoiceNumber()));

        // Clear previous check results via orphanRemoval (keep resolved duplicate decisions intact!)
        invoice.getVerificationResults().clear();
        invoiceRepository.saveAndFlush(invoice);

        List<VerificationResult> results = new ArrayList<>();
        BigDecimal tolerance = properties.getVerification().getAmountTolerance();

        // A. Missing required fields
        checkMissingFields(invoice, results);

        // B. Duplicate detection
        boolean hasOpenDuplicate = checkDuplicates(invoice, results, tolerance);

        // C. Line item math validation
        boolean hasLineMathFailure = checkLineItems(invoice, results, tolerance);

        // D. Financial total validation
        boolean hasTotalFailure = checkFinancialTotals(invoice, results, tolerance);

        // E. Date sanity checks
        boolean hasDateFailure = checkDates(invoice, results);

        // F. AI confidence check
        boolean hasLowConfidence = checkConfidence(invoice, results);

        // Persist checks via Invoice's CascadeType.ALL
        for (VerificationResult r : results) {
            r.setInvoice(invoice);
            invoice.getVerificationResults().add(r);
        }

        // Determine overall deterministic verification status
        boolean anyMissingCritical = results.stream()
                .anyMatch(r -> "MISSING_FIELDS".equals(r.getCheckType()) && r.getStatus() == CheckStatus.FAIL);

        VerificationStatus overall;
        if (hasOpenDuplicate) {
            overall = VerificationStatus.POTENTIAL_DUPLICATE;
        } else if (hasLineMathFailure || hasTotalFailure || hasDateFailure || anyMissingCritical) {
            overall = VerificationStatus.VALIDATION_FAILED;
        } else if (hasLowConfidence || results.stream().anyMatch(r -> r.getStatus() == CheckStatus.WARNING)) {
            overall = VerificationStatus.NEEDS_REVIEW;
        } else {
            overall = VerificationStatus.SAFE_TO_REVIEW;
        }

        invoice.setVerificationStatus(overall);

        // Never overwrite an already APPROVED or REJECTED decision during a re-check,
        // otherwise nudge approval status to reflect whether human review is needed.
        if (invoice.getApprovalStatus() != ApprovalStatus.APPROVED
                && invoice.getApprovalStatus() != ApprovalStatus.REJECTED) {
            if (overall == VerificationStatus.SAFE_TO_REVIEW) {
                invoice.setApprovalStatus(ApprovalStatus.PENDING);
            } else {
                invoice.setApprovalStatus(ApprovalStatus.NEEDS_REVIEW);
            }
        }

        invoiceRepository.save(invoice);
        return overall;
    }

    private void checkMissingFields(Invoice inv, List<VerificationResult> results) {
        List<String> missing = new ArrayList<>();
        if (isBlank(inv.getVendorName())) missing.add("Vendor name");
        if (isBlank(inv.getInvoiceNumber())) missing.add("Invoice number");
        if (inv.getInvoiceDate() == null) missing.add("Invoice date");
        if (inv.getTotalAmount() == null) missing.add("Total amount");
        if (isBlank(inv.getCurrency())) missing.add("Currency");

        if (missing.isEmpty()) {
            results.add(buildResult("MISSING_FIELDS", CheckSeverity.INFO, CheckStatus.PASS,
                    "All mandatory fields (vendor, invoice number, date, total amount, currency) are present.",
                    "5 required fields", "5 present"));
        } else {
            results.add(buildResult("MISSING_FIELDS", CheckSeverity.CRITICAL, CheckStatus.FAIL,
                    "Missing required fields: " + String.join(", ", missing) + ".",
                    "All mandatory fields present", "Missing: " + String.join(", ", missing)));
        }
    }

    private boolean checkDuplicates(Invoice inv, List<VerificationResult> results, BigDecimal tolerance) {
        if (inv.getId() == null) return false;

        Map<Long, DuplicateCandidate> candidates = new LinkedHashMap<>();

        // 1. Exact file content match (SHA-256)
        if (!isBlank(inv.getFileSha256())) {
            for (Invoice other : invoiceRepository.findByIdNotAndFileSha256(inv.getId(), inv.getFileSha256())) {
                candidates.put(other.getId(), new DuplicateCandidate(
                        other, "Identical file uploaded (SHA-256 match)", new BigDecimal("0.9900")));
            }
        }

        // 2. Normalized vendor + normalized invoice number
        String vNorm = inv.getVendorNameNormalized();
        String nNorm = inv.getInvoiceNumberNormalized();
        if (!isBlank(vNorm) && !isBlank(nNorm)) {
            for (Invoice other : invoiceRepository.findByIdNotAndVendorNameNormalizedAndInvoiceNumberNormalized(
                    inv.getId(), vNorm, nNorm)) {
                String reason = "Same vendor and invoice number (case/spacing normalized)";
                BigDecimal score = new BigDecimal("0.9500");
                if (inv.getTotalAmount() != null && other.getTotalAmount() != null
                        && NormalizationUtil.withinTolerance(inv.getTotalAmount(), other.getTotalAmount(), tolerance)) {
                    reason += " with matching total amount";
                    score = new BigDecimal("0.9800");
                }
                if (inv.getInvoiceDate() != null && inv.getInvoiceDate().equals(other.getInvoiceDate())) {
                    reason += " and invoice date";
                }
                candidates.putIfAbsent(other.getId(), new DuplicateCandidate(other, reason, score));
            }
        } else if (!isBlank(nNorm)) {
            // 3. Fallback: same normalized invoice number with same amount
            for (Invoice other : invoiceRepository.findByIdNotAndInvoiceNumberNormalized(inv.getId(), nNorm)) {
                if (inv.getTotalAmount() != null && other.getTotalAmount() != null
                        && NormalizationUtil.withinTolerance(inv.getTotalAmount(), other.getTotalAmount(), tolerance)) {
                    candidates.putIfAbsent(other.getId(), new DuplicateCandidate(
                            other, "Matching normalized invoice number and total amount", new BigDecimal("0.8200")));
                }
            }
        }

        boolean openDuplicateFound = false;
        for (DuplicateCandidate c : candidates.values()) {
            Optional<DuplicateMatch> existing = duplicateMatchRepository
                    .findByInvoiceIdAndMatchedInvoiceId(inv.getId(), c.other().getId());
            if (existing.isEmpty()) {
                existing = duplicateMatchRepository
                        .findByInvoiceIdAndMatchedInvoiceId(c.other().getId(), inv.getId());
            }

            DuplicateMatch match;
            if (existing.isPresent()) {
                match = existing.get();
                if (match.getResolutionStatus() == DuplicateResolutionStatus.NOT_DUPLICATE) {
                    continue; // clerk explicitly marked as not duplicate
                }
                if (match.getResolutionStatus() == DuplicateResolutionStatus.OPEN) {
                    openDuplicateFound = true;
                } else if (match.getResolutionStatus() == DuplicateResolutionStatus.CONFIRMED_DUPLICATE) {
                    openDuplicateFound = true;
                }
            } else {
                match = new DuplicateMatch();
                match.setInvoice(inv);
                match.setMatchedInvoice(c.other());
                match.setMatchReason(c.reason());
                match.setConfidenceScore(c.score());
                match.setResolutionStatus(DuplicateResolutionStatus.OPEN);
                duplicateMatchRepository.save(match);
                openDuplicateFound = true;
            }

            results.add(buildResult("DUPLICATE_CHECK", CheckSeverity.CRITICAL, CheckStatus.FAIL,
                    "Potential duplicate of invoice #" + c.other().getId()
                            + " (" + safeLabel(c.other().getInvoiceNumber()) + "): " + c.reason() + ".",
                    "Unique invoice",
                    "Matches #" + c.other().getId() + " (" + c.other().getOriginalFileName() + ")"));
        }

        if (!openDuplicateFound) {
            results.add(buildResult("DUPLICATE_CHECK", CheckSeverity.INFO, CheckStatus.PASS,
                    "No unresolved duplicate invoices found in the database.",
                    "No duplicate", "Unique"));
        }
        return openDuplicateFound;
    }

    private boolean checkLineItems(Invoice inv, List<VerificationResult> results, BigDecimal tolerance) {
        List<InvoiceItem> items = inv.getItems();
        if (items == null || items.isEmpty()) {
            results.add(buildResult("LINE_ITEM_MATH", CheckSeverity.INFO, CheckStatus.SKIPPED,
                    "No individual line items extracted; line-level arithmetic check skipped.",
                    "Line items", "None"));
            return false;
        }

        // Detect whether line totals are tax-inclusive (sum(qty * unitPrice) == subtotal && sum(line.total) == total)
        boolean taxInclusiveLines = isTaxInclusiveInvoice(inv, items, tolerance);

        boolean failed = false;
        for (int i = 0; i < items.size(); i++) {
            InvoiceItem item = items.get(i);
            if (item.getQuantity() == null || item.getUnitPrice() == null || item.getTotalAmount() == null) {
                results.add(buildResult("LINE_ITEM_MATH", CheckSeverity.WARNING, CheckStatus.WARNING,
                        "Line " + (i + 1) + " ('" + truncate(item.getDescription(), 40)
                                + "') is missing quantity, unit price, or line total.",
                        "Qty, unit price & total", "Incomplete line item"));
                continue;
            }
            BigDecimal expected = item.getQuantity().multiply(item.getUnitPrice()).setScale(2, RoundingMode.HALF_UP);
            BigDecimal actual = item.getTotalAmount().setScale(2, RoundingMode.HALF_UP);
            BigDecimal expectedWithTax = item.getTaxAmount() != null
                    ? expected.add(item.getTaxAmount()).setScale(2, RoundingMode.HALF_UP)
                    : expected;
            BigDecimal expectedWithRate = item.getTaxRate() != null
                    ? expected.multiply(BigDecimal.ONE.add(item.getTaxRate().divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP)))
                            .setScale(2, RoundingMode.HALF_UP)
                    : expected;

            boolean matches = NormalizationUtil.withinTolerance(expected, actual, tolerance)
                    || NormalizationUtil.withinTolerance(expectedWithTax, actual, tolerance)
                    || NormalizationUtil.withinTolerance(expectedWithRate, actual, tolerance);

            if (!matches && taxInclusiveLines && inv.getSubtotal() != null && inv.getSubtotal().compareTo(BigDecimal.ZERO) > 0
                    && inv.getTotalAmount() != null) {
                // Proportional tax-inclusive check: expected * (totalAmount / subtotal)
                BigDecimal ratio = inv.getTotalAmount().divide(inv.getSubtotal(), 6, RoundingMode.HALF_UP);
                BigDecimal expectedGross = expected.multiply(ratio).setScale(2, RoundingMode.HALF_UP);
                matches = NormalizationUtil.withinTolerance(expectedGross, actual, new BigDecimal("1.00"));
            }

            if (!matches) {
                failed = true;
                results.add(buildResult("LINE_ITEM_MATH", CheckSeverity.CRITICAL, CheckStatus.FAIL,
                        "Line " + (i + 1) + " ('" + truncate(item.getDescription(), 40)
                                + "'): quantity * unit price does not match extracted line total.",
                        expected.toPlainString(),
                        actual.toPlainString()));
            }
        }

        if (!failed) {
            results.add(buildResult("LINE_ITEM_MATH", CheckSeverity.INFO, CheckStatus.PASS,
                    "All " + items.size() + " extracted line item calculation(s) match within tolerance (+/-" + tolerance + ").",
                    "Consistent line math", "Verified"));
        }
        return failed;
    }

    private boolean isTaxInclusiveInvoice(Invoice inv, List<InvoiceItem> items, BigDecimal tolerance) {
        if (inv.getSubtotal() == null || inv.getTotalAmount() == null) return false;
        boolean allComplete = items.stream()
                .allMatch(i -> i.getQuantity() != null && i.getUnitPrice() != null && i.getTotalAmount() != null);
        if (!allComplete) return false;
        BigDecimal preTaxSum = items.stream()
                .map(i -> i.getQuantity().multiply(i.getUnitPrice()))
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal grossSum = items.stream()
                .map(InvoiceItem::getTotalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        return NormalizationUtil.withinTolerance(preTaxSum, inv.getSubtotal().setScale(2, RoundingMode.HALF_UP), tolerance)
                && NormalizationUtil.withinTolerance(grossSum, inv.getTotalAmount().setScale(2, RoundingMode.HALF_UP), tolerance);
    }

    private boolean checkFinancialTotals(Invoice inv, List<VerificationResult> results, BigDecimal tolerance) {
        boolean failed = false;
        List<InvoiceItem> items = inv.getItems();

        // Check sum of line items vs subtotal (supporting both tax-exclusive and tax-inclusive line totals)
        if (items != null && !items.isEmpty() && inv.getSubtotal() != null) {
            boolean allHaveTotals = items.stream().allMatch(i -> i.getTotalAmount() != null);
            if (allHaveTotals) {
                BigDecimal sum = items.stream()
                        .map(InvoiceItem::getTotalAmount)
                        .reduce(BigDecimal.ZERO, BigDecimal::add)
                        .setScale(2, RoundingMode.HALF_UP);
                BigDecimal subtotal = inv.getSubtotal().setScale(2, RoundingMode.HALF_UP);
                boolean taxInclusive = isTaxInclusiveInvoice(inv, items, tolerance);
                if (!taxInclusive && !NormalizationUtil.withinTolerance(sum, subtotal, tolerance)) {
                    failed = true;
                    results.add(buildResult("FINANCIAL_TOTAL", CheckSeverity.CRITICAL, CheckStatus.FAIL,
                            "Sum of line items does not match extracted subtotal (verify whether prices are tax-inclusive).",
                            sum.toPlainString(),
                            subtotal.toPlainString()));
                }
            }
        }

        // Check Subtotal - Discount + Tax == Total
        if (inv.getSubtotal() != null && inv.getTotalAmount() != null) {
            BigDecimal discount = inv.getDiscount() != null ? inv.getDiscount() : BigDecimal.ZERO;
            BigDecimal tax = inv.getTaxAmount() != null ? inv.getTaxAmount() : BigDecimal.ZERO;
            BigDecimal expectedTotal = inv.getSubtotal()
                    .subtract(discount)
                    .add(tax)
                    .setScale(2, RoundingMode.HALF_UP);
            BigDecimal actualTotal = inv.getTotalAmount().setScale(2, RoundingMode.HALF_UP);

            if (!NormalizationUtil.withinTolerance(expectedTotal, actualTotal, tolerance)) {
                failed = true;
                results.add(buildResult("FINANCIAL_TOTAL", CheckSeverity.CRITICAL, CheckStatus.FAIL,
                        "Subtotal - Discount + Tax does not equal Total Amount (within +/-" + tolerance + " tolerance).",
                        expectedTotal.toPlainString(),
                        actualTotal.toPlainString()));
            } else {
                results.add(buildResult("FINANCIAL_TOTAL", CheckSeverity.INFO, CheckStatus.PASS,
                        "Total amount matches Subtotal - Discount + Tax within tolerance (+/-" + tolerance + ").",
                        expectedTotal.toPlainString(),
                        actualTotal.toPlainString()));
            }
        } else if (inv.getTotalAmount() != null) {
            results.add(buildResult("FINANCIAL_TOTAL", CheckSeverity.WARNING, CheckStatus.WARNING,
                    "Subtotal is missing, so Total = Subtotal - Discount + Tax could not be independently verified.",
                    "Subtotal + tax breakdown", "Only total present (" + inv.getTotalAmount() + ")"));
        }

        return failed;
    }

    private boolean checkDates(Invoice inv, List<VerificationResult> results) {
        boolean failed = false;
        LocalDate today = LocalDate.now();
        int futureLimit = properties.getVerification().getFutureDateWarningDays();
        int oldLimit = properties.getVerification().getOldDateWarningDays();

        if (inv.getInvoiceDate() != null && inv.getDueDate() != null
                && inv.getDueDate().isBefore(inv.getInvoiceDate())) {
            failed = true;
            results.add(buildResult("DATE_VALIDATION", CheckSeverity.CRITICAL, CheckStatus.FAIL,
                    "Due date is earlier than the invoice date.",
                    "Due date >= " + inv.getInvoiceDate(),
                    inv.getDueDate().toString()));
        }

        if (inv.getInvoiceDate() != null) {
            if (inv.getInvoiceDate().isAfter(today.plusDays(futureLimit))) {
                results.add(buildResult("DATE_VALIDATION", CheckSeverity.WARNING, CheckStatus.WARNING,
                        "Invoice date is more than " + futureLimit + " days in the future.",
                        "<= " + today.plusDays(futureLimit),
                        inv.getInvoiceDate().toString()));
            } else if (inv.getInvoiceDate().isBefore(today.minusDays(oldLimit))) {
                results.add(buildResult("DATE_VALIDATION", CheckSeverity.WARNING, CheckStatus.WARNING,
                        "Invoice date is more than " + oldLimit + " days old. Verify this is not a stale invoice.",
                        ">= " + today.minusDays(oldLimit),
                        inv.getInvoiceDate().toString()));
            }
        }

        if (!failed && inv.getInvoiceDate() != null && results.stream().noneMatch(r -> "DATE_VALIDATION".equals(r.getCheckType()))) {
            results.add(buildResult("DATE_VALIDATION", CheckSeverity.INFO, CheckStatus.PASS,
                    "Invoice and due dates look consistent.",
                    "Valid dates", inv.getInvoiceDate().toString()));
        }
        return failed;
    }

    private boolean checkConfidence(Invoice inv, List<VerificationResult> results) {
        BigDecimal threshold = properties.getVerification().getLowConfidenceThreshold();
        List<String> lowFields = new ArrayList<>();

        if (inv.getFieldConfidenceJson() != null && !inv.getFieldConfidenceJson().isBlank()) {
            try {
                Map<String, BigDecimal> map = objectMapper.readValue(
                        inv.getFieldConfidenceJson(), new TypeReference<>() {});
                for (Map.Entry<String, BigDecimal> entry : map.entrySet()) {
                    BigDecimal score = entry.getValue();
                    if (score == null) continue;
                    // Ignore 0% confidence on optional dueDate when no due date was on the invoice
                    if ("dueDate".equals(entry.getKey()) && inv.getDueDate() == null
                            && score.compareTo(BigDecimal.ZERO) == 0) {
                        continue;
                    }
                    if (score.compareTo(threshold) < 0) {
                        lowFields.add(entry.getKey() + " (" + score.multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.HALF_UP) + "%)");
                    }
                }
            } catch (Exception ignored) {}
        }

        boolean overallLow = inv.getExtractionConfidence() != null
                && inv.getExtractionConfidence().compareTo(threshold) < 0;

        if (overallLow || !lowFields.isEmpty()) {
            String msg = lowFields.isEmpty()
                    ? "AI reading confidence is below " + threshold.multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.HALF_UP) + "%. Please double-check the fields against the document."
                    : "AI was unsure about: " + String.join(", ", lowFields) + ". Please double-check them against the document on the left.";
            results.add(buildResult("AI_CONFIDENCE", CheckSeverity.WARNING, CheckStatus.WARNING,
                    msg, ">= " + threshold, inv.getExtractionConfidence() != null ? inv.getExtractionConfidence().toPlainString() : "N/A"));
            return true;
        }

        results.add(buildResult("AI_CONFIDENCE", CheckSeverity.INFO, CheckStatus.PASS,
                "AI reading confidence looks good (always confirm visually before approving).",
                ">= " + threshold, inv.getExtractionConfidence() != null ? inv.getExtractionConfidence().toPlainString() : "Manual"));
        return false;
    }

    private VerificationResult buildResult(
            String type, CheckSeverity severity, CheckStatus status,
            String message, String expected, String actual) {
        VerificationResult vr = new VerificationResult();
        vr.setCheckType(type);
        vr.setSeverity(severity);
        vr.setStatus(status);
        vr.setMessage(message);
        vr.setExpectedValue(expected);
        vr.setActualValue(actual);
        return vr;
    }

    private boolean isBlank(String s) { return s == null || s.isBlank(); }

    private String safeLabel(String s) { return isBlank(s) ? "no invoice #" : s; }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max - 3) + "...";
    }

    private record DuplicateCandidate(Invoice other, String reason, BigDecimal score) {}
}
