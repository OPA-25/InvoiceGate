package com.invoicegate.dto;

import java.time.Instant;

public record InvoiceReviewDto(
        Long id,
        String reviewerName,
        String action,
        String comments,
        String overrideReason,
        Instant createdAt
) {}
