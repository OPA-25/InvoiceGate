package com.invoicegate.dto;

import java.time.Instant;

public record ActivityLogDto(
        Long id,
        Long invoiceId,
        String invoiceNumber,
        String actorName,
        String activityType,
        String description,
        Instant createdAt
) {}
