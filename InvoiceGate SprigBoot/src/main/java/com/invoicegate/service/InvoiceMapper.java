package com.invoicegate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.invoicegate.dto.*;
import com.invoicegate.entity.*;
import com.invoicegate.entity.enums.CheckStatus;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.*;

@Component
public class InvoiceMapper {

    private final ObjectMapper objectMapper;

    public InvoiceMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public InvoiceSummaryDto toSummary(Invoice inv) {
        List<String> issues = new ArrayList<>();
        if (inv.getVerificationResults() != null) {
            for (VerificationResult vr : inv.getVerificationResults()) {
                if (vr.getStatus() == CheckStatus.FAIL || vr.getStatus() == CheckStatus.WARNING) {
                    issues.add(humanizeCheckType(vr.getCheckType()));
                }
            }
        }
        return new InvoiceSummaryDto(
                inv.getId(),
                inv.getVendorName(),
                inv.getInvoiceNumber(),
                inv.getInvoiceDate(),
                inv.getDueDate(),
                inv.getCurrency(),
                inv.getTotalAmount(),
                inv.getOriginalFileName(),
                inv.getExtractionMode(),
                inv.getExtractionConfidence(),
                inv.getExtractionStatus(),
                inv.getVerificationStatus(),
                inv.getApprovalStatus(),
                issues.stream().distinct().toList(),
                inv.getCreatedAt(),
                inv.getUpdatedAt()
        );
    }

    public InvoiceDetailDto toDetail(
            Invoice inv,
            List<DuplicateMatch> matches,
            List<InvoiceReview> reviews,
            List<InvoiceFieldHistory> history,
            List<ActivityLog> activityLogs) {
        List<InvoiceItemDto> items = inv.getItems() == null ? List.of() : inv.getItems().stream()
                .map(i -> new InvoiceItemDto(
                        i.getId(),
                        i.getLineOrder(),
                        i.getDescription(),
                        i.getQuantity(),
                        i.getUnitPrice(),
                        i.getTaxRate(),
                        i.getTaxAmount(),
                        i.getTotalAmount()
                )).toList();

        List<VerificationResultDto> vResults = inv.getVerificationResults() == null ? List.of() :
                inv.getVerificationResults().stream()
                        .map(v -> new VerificationResultDto(
                                v.getId(),
                                v.getCheckType(),
                                v.getSeverity(),
                                v.getStatus(),
                                v.getMessage(),
                                v.getExpectedValue(),
                                v.getActualValue(),
                                v.getCreatedAt()
                        )).toList();

        List<DuplicateMatchDto> matchDtos = matches == null ? List.of() :
                matches.stream().map(this::toDuplicateDto).toList();

        List<InvoiceReviewDto> reviewDtos = reviews == null ? List.of() :
                reviews.stream().map(r -> new InvoiceReviewDto(
                        r.getId(),
                        r.getReviewerName(),
                        r.getAction(),
                        r.getComments(),
                        r.getOverrideReason(),
                        r.getCreatedAt()
                )).toList();

        List<FieldHistoryDto> historyDtos = history == null ? List.of() :
                history.stream().map(h -> new FieldHistoryDto(
                        h.getId(),
                        h.getFieldName(),
                        h.getOriginalValue(),
                        h.getCorrectedValue(),
                        h.getChangedBy(),
                        h.getChangedAt()
                )).toList();

        List<ActivityLogDto> activityDtos = activityLogs == null ? List.of() :
                activityLogs.stream().map(this::toActivityDto).toList();

        return new InvoiceDetailDto(
                inv.getId(),
                inv.getVendorName(),
                inv.getVendorAddress(),
                inv.getVendorEmail(),
                inv.getVendorPhone(),
                inv.getTaxRegistrationNumber(),
                inv.getInvoiceNumber(),
                inv.getInvoiceDate(),
                inv.getDueDate(),
                inv.getPurchaseOrderNumber(),
                inv.getCurrency(),
                inv.getSubtotal(),
                inv.getDiscount(),
                inv.getTaxAmount(),
                inv.getTotalAmount(),
                inv.getAmountDue(),
                inv.getOriginalFileName(),
                inv.getContentType(),
                inv.getFileSize(),
                "/api/invoices/" + inv.getId() + "/file",
                inv.getRawExtractedText(),
                inv.getExtractionMode(),
                inv.getExtractionConfidence(),
                parseStringList(inv.getExtractionWarnings()),
                parseStringList(inv.getMissingFields()),
                parseConfidenceMap(inv.getFieldConfidenceJson()),
                inv.getExtractionStatus(),
                inv.getVerificationStatus(),
                inv.getApprovalStatus(),
                inv.getUploadedBy(),
                inv.getCreatedAt(),
                inv.getUpdatedAt(),
                items,
                vResults,
                matchDtos,
                reviewDtos,
                historyDtos,
                activityDtos
        );
    }

    public DuplicateMatchDto toDuplicateDto(DuplicateMatch dm) {
        return new DuplicateMatchDto(
                dm.getId(),
                toSummary(dm.getInvoice()),
                toSummary(dm.getMatchedInvoice()),
                dm.getMatchReason(),
                dm.getConfidenceScore(),
                dm.getResolutionStatus(),
                dm.getResolvedBy(),
                dm.getResolutionNotes(),
                dm.getResolvedAt(),
                dm.getCreatedAt()
        );
    }

    public ActivityLogDto toActivityDto(ActivityLog log) {
        return new ActivityLogDto(
                log.getId(),
                log.getInvoice() != null ? log.getInvoice().getId() : null,
                log.getInvoice() != null ? log.getInvoice().getInvoiceNumber() : null,
                log.getActorName(),
                log.getActivityType(),
                log.getDescription(),
                log.getCreatedAt()
        );
    }

    private List<String> parseStringList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of(json);
        }
    }

    private Map<String, BigDecimal> parseConfidenceMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private String humanizeCheckType(String checkType) {
        return switch (checkType) {
            case "DUPLICATE_CHECK" -> "Potential duplicate";
            case "MISSING_FIELDS" -> "Missing required fields";
            case "LINE_ITEM_MATH" -> "Line item mismatch";
            case "FINANCIAL_TOTAL" -> "Incorrect total";
            case "DATE_VALIDATION" -> "Invalid invoice date";
            case "AI_CONFIDENCE" -> "Low AI confidence";
            default -> checkType;
        };
    }
}
