package com.invoicegate.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@JsonIgnoreProperties(ignoreUnknown = true)
public record ExtractedInvoicePayload(
        String vendorName,
        String vendorAddress,
        String vendorEmail,
        String vendorPhone,
        String taxRegistrationNumber,
        String invoiceNumber,
        String invoiceDate,
        String dueDate,
        String purchaseOrderNumber,
        String currency,
        BigDecimal subtotal,
        BigDecimal discount,
        BigDecimal taxAmount,
        BigDecimal totalAmount,
        BigDecimal amountDue,
        List<ExtractedLineItem> items,
        BigDecimal overallConfidence,
        Map<String, BigDecimal> fieldConfidence,
        List<String> missingFields,
        List<String> warnings
) {
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record ExtractedLineItem(
            String description,
            BigDecimal quantity,
            BigDecimal unitPrice,
            BigDecimal taxRate,
            BigDecimal taxAmount,
            BigDecimal totalAmount
    ) {}
}
