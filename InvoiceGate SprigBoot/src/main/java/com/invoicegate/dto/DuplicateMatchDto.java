package com.invoicegate.dto;

import com.invoicegate.entity.enums.DuplicateResolutionStatus;
import java.math.BigDecimal;
import java.time.Instant;

public record DuplicateMatchDto(
        Long id,
        InvoiceSummaryDto invoice,
        InvoiceSummaryDto matchedInvoice,
        String matchReason,
        BigDecimal confidenceScore,
        DuplicateResolutionStatus resolutionStatus,
        String resolvedBy,
        String resolutionNotes,
        Instant resolvedAt,
        Instant createdAt
) {}
