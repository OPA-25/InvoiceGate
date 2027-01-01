package com.invoicegate.service;

import com.invoicegate.dto.ReviewActionRequest;
import com.invoicegate.repository.ActivityLogRepository;
import com.invoicegate.entity.Invoice;
import com.invoicegate.entity.InvoiceItem;
import com.invoicegate.entity.enums.*;
import com.invoicegate.exception.BadRequestException;
import com.invoicegate.repository.DuplicateMatchRepository;
import com.invoicegate.repository.InvoiceRepository;
import com.invoicegate.util.NormalizationUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class VerificationServiceTest {

    @Autowired
    private VerificationService verificationService;

    @Autowired
    private InvoiceService invoiceService;

    @Autowired
    private InvoiceRepository invoiceRepository;

    @Autowired
    private DuplicateMatchRepository duplicateMatchRepository;

    @Autowired
    private ActivityLogRepository activityLogRepository;

    @BeforeEach
    void cleanDb() {
        duplicateMatchRepository.deleteAll();
        activityLogRepository.deleteAll();
        invoiceRepository.deleteAll();
    }

    @Test
    @DisplayName("1. Clean invoice passes all deterministic checks as SAFE_TO_REVIEW (never auto-approved)")
    void cleanInvoiceIsSafeToReviewNotAutoApproved() {
        Invoice inv = createInvoice("Greenfield Civil Supplies Ltd", "INV-2026-1001",
                LocalDate.now().minusDays(2), LocalDate.now().plusDays(28),
                "USD", "1000.00", "0.00", "100.00", "1100.00", "0.95");
        addLineItem(inv, "Road patching asphalt mix", "10", "100.00", "1000.00");
        inv = invoiceRepository.save(inv);

        VerificationStatus status = verificationService.runVerification(inv);

        assertThat(status).isEqualTo(VerificationStatus.SAFE_TO_REVIEW);
        assertThat(inv.getApprovalStatus()).isEqualTo(ApprovalStatus.PENDING); // NEVER auto-approved
    }

    @Test
    @DisplayName("2. Duplicate invoice detected across case/spacing/suffix differences")
    void duplicateDetectedWithNormalizedVendorAndNumber() {
        Invoice first = createInvoice("Metro Water Works Pty Ltd", "INV-2026-501",
                LocalDate.now().minusDays(10), LocalDate.now().plusDays(20),
                "USD", "500.00", "0.00", "50.00", "550.00", "0.94");
        first = invoiceRepository.save(first);
        verificationService.runVerification(first);

        Invoice second = createInvoice("  metro water works  ", "inv 2026 / 501",
                LocalDate.now().minusDays(10), LocalDate.now().plusDays(20),
                "USD", "500.00", "0.00", "50.00", "550.00", "0.92");
        second = invoiceRepository.save(second);

        VerificationStatus status = verificationService.runVerification(second);

        assertThat(status).isEqualTo(VerificationStatus.POTENTIAL_DUPLICATE);
        assertThat(duplicateMatchRepository.findAll()).hasSize(1);
    }

    @Test
    @DisplayName("3. Missing invoice number triggers VALIDATION_FAILED")
    void missingInvoiceNumberFailsValidation() {
        Invoice inv = createInvoice("Oakridge Electrical", null,
                LocalDate.now().minusDays(3), LocalDate.now().plusDays(14),
                "USD", "200.00", "0.00", "20.00", "220.00", "0.90");
        inv = invoiceRepository.save(inv);

        VerificationStatus status = verificationService.runVerification(inv);

        assertThat(status).isEqualTo(VerificationStatus.VALIDATION_FAILED);
        assertThat(inv.getApprovalStatus()).isEqualTo(ApprovalStatus.NEEDS_REVIEW);
    }

    @Test
    @DisplayName("4. Incorrect line item multiplication and total mismatch fail verification")
    void incorrectLineItemAndTotalFail() {
        Invoice inv = createInvoice("Civic Fleet Maintenance", "INV-8821",
                LocalDate.now().minusDays(5), LocalDate.now().plusDays(25),
                "USD", "500.00", "0.00", "50.00", "620.00", "0.91");
        // 5 * 80 = 400, NOT 500
        addLineItem(inv, "Hydraulic service kit", "5", "80.00", "500.00");
        inv = invoiceRepository.save(inv);

        VerificationStatus status = verificationService.runVerification(inv);

        assertThat(status).isEqualTo(VerificationStatus.VALIDATION_FAILED);
        assertThat(inv.getVerificationResults())
                .anyMatch(r -> "LINE_ITEM_MATH".equals(r.getCheckType()) && r.getStatus() == CheckStatus.FAIL)
                .anyMatch(r -> "FINANCIAL_TOTAL".equals(r.getCheckType()) && r.getStatus() == CheckStatus.FAIL);
    }

    @Test
    @DisplayName("Tax-inclusive GST line totals pass when pre-tax prices and invoice totals reconcile")
    void taxInclusiveGstLineTotalsAreAccepted() {
        Invoice inv = createInvoice("Northstar Office Supplies", "NS-1048",
                LocalDate.now().minusDays(1), LocalDate.now().plusDays(29),
                "INR", "6850.00", "0.00", "1233.00", "8083.00", "0.95");
        addLineItem(inv, "A4 Copier Paper 75 GSM", "10", "285.00", "3363.00");
        addLineItem(inv, "Black Toner Cartridge", "2", "1450.00", "3422.00");
        addLineItem(inv, "Desk Organizer", "5", "220.00", "1298.00");
        inv = invoiceRepository.save(inv);

        VerificationStatus status = verificationService.runVerification(inv);

        assertThat(status).isEqualTo(VerificationStatus.SAFE_TO_REVIEW);
        assertThat(inv.getVerificationResults())
                .noneMatch(r -> ("LINE_ITEM_MATH".equals(r.getCheckType())
                        || "FINANCIAL_TOTAL".equals(r.getCheckType()))
                        && r.getStatus() == CheckStatus.FAIL);
    }

    @Test
    @DisplayName("5. Due date earlier than invoice date fails date validation")
    void dueDateBeforeInvoiceDateFails() {
        Invoice inv = createInvoice("Harbor Waste Services", "HWS-442",
                LocalDate.of(2026, 12, 20), LocalDate.of(2026, 12, 10),
                "USD", "300.00", "0.00", "30.00", "330.00", "0.95");
        inv = invoiceRepository.save(inv);

        VerificationStatus status = verificationService.runVerification(inv);

        assertThat(status).isEqualTo(VerificationStatus.VALIDATION_FAILED);
        assertThat(inv.getVerificationResults())
                .anyMatch(r -> "DATE_VALIDATION".equals(r.getCheckType()) && r.getStatus() == CheckStatus.FAIL);
    }

    @Test
    @DisplayName("Invoice detail and audit-log views record the clerk and timestamp")
    void invoiceViewsAreRecordedInAuditLog() {
        Invoice inv = createInvoice("Civic Water Services", "CWS-410",
                LocalDate.now().minusDays(2), LocalDate.now().plusDays(20),
                "USD", "250.00", "0.00", "25.00", "275.00", "0.95");
        Long id = invoiceRepository.save(inv).getId();

        var detail = invoiceService.viewDetail(id, "Clerk A");
        var audit = invoiceService.viewAuditLog(id, "Reviewer B");

        assertThat(detail.activityLogs())
                .anySatisfy(entry -> {
                    assertThat(entry.activityType()).isEqualTo("INVOICE_VIEWED");
                    assertThat(entry.actorName()).isEqualTo("Clerk A");
                    assertThat(entry.createdAt()).isNotNull();
                });
        assertThat(audit)
                .anySatisfy(entry -> {
                    assertThat(entry.activityType()).isEqualTo("AUDIT_LOG_VIEWED");
                    assertThat(entry.actorName()).isEqualTo("Reviewer B");
                    assertThat(entry.createdAt()).isNotNull();
                });
    }

    @Test
    @DisplayName("6. Low AI confidence flags invoice as NEEDS_REVIEW")
    void lowConfidenceRequiresReview() {
        Invoice inv = createInvoice("Ridgeway Stationery", "RS-900",
                LocalDate.now().minusDays(1), LocalDate.now().plusDays(30),
                "USD", "100.00", "0.00", "10.00", "110.00", "0.52");
        inv = invoiceRepository.save(inv);

        VerificationStatus status = verificationService.runVerification(inv);

        assertThat(status).isEqualTo(VerificationStatus.NEEDS_REVIEW);
        assertThat(inv.getApprovalStatus()).isEqualTo(ApprovalStatus.NEEDS_REVIEW);
    }

    @Test
    @DisplayName("7. Approving an invoice with critical failures requires an explicit override reason")
    void approvalBlockedWithoutOverrideReason() {
        Invoice inv = createInvoice("Broken Math Vendor", "BMV-1",
                LocalDate.now().minusDays(1), LocalDate.now().plusDays(15),
                "USD", "100.00", "0.00", "10.00", "999.00", "0.90");
        inv = invoiceRepository.save(inv);
        verificationService.runVerification(inv);
        Long id = inv.getId();

        assertThatThrownBy(() -> invoiceService.approve(id, new ReviewActionRequest("Clerk A", "Looks fine", "")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("override reason");

        // Now with an explicit override reason, it succeeds and records the override
        var approved = invoiceService.approve(id,
                new ReviewActionRequest("Supervisor B", "Confirmed credit note", "Vendor issued revised invoice credit."));
        assertThat(approved.approvalStatus()).isEqualTo(ApprovalStatus.APPROVED);
        assertThat(approved.reviews()).hasSize(1);
        assertThat(approved.reviews().get(0).action()).isEqualTo("APPROVED_WITH_OVERRIDE");
    }

    private Invoice createInvoice(
            String vendor, String number, LocalDate invDate, LocalDate dueDate,
            String currency, String subtotal, String discount, String tax, String total, String confidence) {
        Invoice inv = new Invoice();
        inv.setVendorName(vendor);
        inv.setVendorNameNormalized(NormalizationUtil.normalizeVendorName(vendor));
        inv.setInvoiceNumber(number);
        inv.setInvoiceNumberNormalized(NormalizationUtil.normalizeInvoiceNumber(number));
        inv.setInvoiceDate(invDate);
        inv.setDueDate(dueDate);
        inv.setCurrency(currency);
        inv.setSubtotal(new BigDecimal(subtotal));
        inv.setDiscount(new BigDecimal(discount));
        inv.setTaxAmount(new BigDecimal(tax));
        inv.setTotalAmount(new BigDecimal(total));
        inv.setAmountDue(new BigDecimal(total));
        inv.setExtractionConfidence(new BigDecimal(confidence));
        inv.setOriginalFileName("test.pdf");
        inv.setStoredFileName("test-uuid.pdf");
        inv.setContentType("application/pdf");
        inv.setFileSize(1024L);
        inv.setExtractionStatus(ExtractionStatus.COMPLETED);
        inv.setApprovalStatus(ApprovalStatus.PENDING);
        return inv;
    }

    private void addLineItem(Invoice inv, String desc, String qty, String price, String total) {
        InvoiceItem item = new InvoiceItem();
        item.setInvoice(inv);
        item.setLineOrder(inv.getItems().size());
        item.setDescription(desc);
        item.setQuantity(new BigDecimal(qty));
        item.setUnitPrice(new BigDecimal(price));
        item.setTotalAmount(new BigDecimal(total));
        inv.getItems().add(item);
    }
}
