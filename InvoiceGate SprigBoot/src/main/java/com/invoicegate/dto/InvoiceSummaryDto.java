package com.invoicegate.dto;

import com.invoicegate.entity.enums.ApprovalStatus;
import com.invoicegate.entity.enums.ExtractionStatus;
import com.invoicegate.entity.enums.VerificationStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record InvoiceSummaryDto(
        Long id,
        String vendorName,
        String invoiceNumber,
        LocalDate invoiceDate,
        LocalDate dueDate,
        String currency,
        BigDecimal totalAmount,
        String originalFileName,
        String extractionMode,
        BigDecimal extractionConfidence,
        ExtractionStatus extractionStatus,
        VerificationStatus verificationStatus,
        ApprovalStatus approvalStatus,
        List<String> issueLabels,
        Instant createdAt,
        Instant updatedAt
) {}
