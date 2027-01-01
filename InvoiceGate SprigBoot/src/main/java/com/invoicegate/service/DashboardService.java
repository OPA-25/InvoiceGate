package com.invoicegate.service;

import com.invoicegate.dto.ActivityLogDto;
import com.invoicegate.dto.DashboardSummaryDto;
import com.invoicegate.dto.InvoiceSummaryDto;
import com.invoicegate.entity.enums.ApprovalStatus;
import com.invoicegate.entity.enums.DuplicateResolutionStatus;
import com.invoicegate.entity.enums.ExtractionStatus;
import com.invoicegate.entity.enums.VerificationStatus;
import com.invoicegate.repository.ActivityLogRepository;
import com.invoicegate.repository.DuplicateMatchRepository;
import com.invoicegate.repository.InvoiceRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class DashboardService {

    private final InvoiceRepository invoiceRepository;
    private final DuplicateMatchRepository duplicateMatchRepository;
    private final ActivityLogRepository activityLogRepository;
    private final InvoiceMapper mapper;

    public DashboardService(
            InvoiceRepository invoiceRepository,
            DuplicateMatchRepository duplicateMatchRepository,
            ActivityLogRepository activityLogRepository,
            InvoiceMapper mapper) {
        this.invoiceRepository = invoiceRepository;
        this.duplicateMatchRepository = duplicateMatchRepository;
        this.activityLogRepository = activityLogRepository;
        this.mapper = mapper;
    }

    @Transactional(readOnly = true)
    public DashboardSummaryDto getSummary() {
        long total = invoiceRepository.count();
        long extracted = invoiceRepository.countByExtractionStatus(ExtractionStatus.COMPLETED)
                + invoiceRepository.countByExtractionStatus(ExtractionStatus.PARTIAL);
        long pendingReview = invoiceRepository.countByApprovalStatus(ApprovalStatus.NEEDS_REVIEW)
                + invoiceRepository.countByApprovalStatus(ApprovalStatus.PENDING);
        long approved = invoiceRepository.countByApprovalStatus(ApprovalStatus.APPROVED);
        long rejected = invoiceRepository.countByApprovalStatus(ApprovalStatus.REJECTED);
        long potentialDuplicates = invoiceRepository.countByVerificationStatus(VerificationStatus.POTENTIAL_DUPLICATE);
        long openDuplicateMatches = duplicateMatchRepository.countByResolutionStatus(DuplicateResolutionStatus.OPEN);
        long validationFailed = invoiceRepository.countByVerificationStatus(VerificationStatus.VALIDATION_FAILED);

        Map<String, Long> statusBreakdown = new LinkedHashMap<>();
        statusBreakdown.put("Pending", invoiceRepository.countByApprovalStatus(ApprovalStatus.PENDING));
        statusBreakdown.put("Needs Review", invoiceRepository.countByApprovalStatus(ApprovalStatus.NEEDS_REVIEW));
        statusBreakdown.put("Approved", approved);
        statusBreakdown.put("Rejected", rejected);

        Map<String, Long> verificationBreakdown = new LinkedHashMap<>();
        verificationBreakdown.put("Safe to Review", invoiceRepository.countByVerificationStatus(VerificationStatus.SAFE_TO_REVIEW));
        verificationBreakdown.put("Needs Review", invoiceRepository.countByVerificationStatus(VerificationStatus.NEEDS_REVIEW));
        verificationBreakdown.put("Potential Duplicate", potentialDuplicates);
        verificationBreakdown.put("Validation Failed", validationFailed);
        verificationBreakdown.put("Not Verified", invoiceRepository.countByVerificationStatus(VerificationStatus.NOT_VERIFIED));

        return new DashboardSummaryDto(
                total, extracted, pendingReview, approved, rejected,
                potentialDuplicates, openDuplicateMatches, validationFailed,
                statusBreakdown, verificationBreakdown
        );
    }

    @Transactional(readOnly = true)
    public List<InvoiceSummaryDto> getRecentInvoices() {
        return invoiceRepository.findTop10ByOrderByCreatedAtDesc()
                .stream()
                .map(mapper::toSummary)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ActivityLogDto> getRecentActivity() {
        return activityLogRepository.findTop25ByOrderByCreatedAtDesc()
                .stream()
                .map(mapper::toActivityDto)
                .toList();
    }
}
