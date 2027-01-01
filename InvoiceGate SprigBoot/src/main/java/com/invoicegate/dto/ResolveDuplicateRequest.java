package com.invoicegate.dto;

import com.invoicegate.entity.enums.DuplicateResolutionStatus;
import jakarta.validation.constraints.NotNull;

public record ResolveDuplicateRequest(
        @NotNull DuplicateResolutionStatus resolutionStatus,
        String resolvedBy,
        String notes
) {}
