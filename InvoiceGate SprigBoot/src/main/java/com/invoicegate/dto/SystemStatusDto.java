package com.invoicegate.dto;

import java.math.BigDecimal;

public record SystemStatusDto(
        String appName,
        String tagline,
        boolean geminiConfigured,
        String geminiModel,
        boolean demoModeFallback,
        boolean ocrEnabled,
        String tesseractPath,
        BigDecimal amountTolerance,
        BigDecimal lowConfidenceThreshold,
        long maxFileSizeBytes
) {}
