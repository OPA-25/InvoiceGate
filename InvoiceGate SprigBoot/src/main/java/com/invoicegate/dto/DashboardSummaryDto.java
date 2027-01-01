package com.invoicegate.dto;

import java.util.Map;

public record DashboardSummaryDto(
        long totalInvoices,
        long successfullyExtracted,
        long pendingReview,
        long approved,
        long rejected,
        long potentialDuplicates,
        long openDuplicateMatches,
        long validationFailed,
        Map<String, Long> statusBreakdown,
        Map<String, Long> verificationBreakdown
) {}
