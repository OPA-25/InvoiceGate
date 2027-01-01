package com.invoicegate.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record UpdateInvoiceRequest(
        String vendorName,
        String vendorAddress,
        String vendorEmail,
        String vendorPhone,
        String taxRegistrationNumber,
        String invoiceNumber,
        LocalDate invoiceDate,
        LocalDate dueDate,
        String purchaseOrderNumber,
        String currency,
        BigDecimal subtotal,
        BigDecimal discount,
        BigDecimal taxAmount,
        BigDecimal totalAmount,
        BigDecimal amountDue,
        List<InvoiceItemDto> items,
        String changedBy,
        Boolean rerunVerification
) {}
