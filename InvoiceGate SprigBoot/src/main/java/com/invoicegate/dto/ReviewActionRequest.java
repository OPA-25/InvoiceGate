package com.invoicegate.dto;

import jakarta.validation.constraints.NotBlank;

public record ReviewActionRequest(
        String reviewerName,
        String comments,
        String overrideReason
) {
    public String resolvedReviewerName() {
        return (reviewerName == null || reviewerName.isBlank()) ? "Accounts Clerk" : reviewerName.trim();
    }
}
