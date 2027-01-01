package com.invoicegate.dto;

import com.invoicegate.entity.enums.CheckSeverity;
import com.invoicegate.entity.enums.CheckStatus;
import java.time.Instant;

public record VerificationResultDto(
        Long id,
        String checkType,
        CheckSeverity severity,
        CheckStatus status,
        String message,
        String expectedValue,
        String actualValue,
        Instant createdAt
) {}
