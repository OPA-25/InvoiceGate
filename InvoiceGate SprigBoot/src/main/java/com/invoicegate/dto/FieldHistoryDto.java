package com.invoicegate.dto;

import java.time.Instant;

public record FieldHistoryDto(
        Long id,
        String fieldName,
        String originalValue,
        String correctedValue,
        String changedBy,
        Instant changedAt
) {}
