package com.invoicegate.dto;

import java.math.BigDecimal;

public record InvoiceItemDto(
        Long id,
        Integer lineOrder,
        String description,
        BigDecimal quantity,
        BigDecimal unitPrice,
        BigDecimal taxRate,
        BigDecimal taxAmount,
        BigDecimal totalAmount
) {}
