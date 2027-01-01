package com.invoicegate.repository;

import com.invoicegate.entity.Invoice;
import com.invoicegate.entity.enums.ApprovalStatus;
import com.invoicegate.entity.enums.ExtractionStatus;
import com.invoicegate.entity.enums.VerificationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface InvoiceRepository extends JpaRepository<Invoice, Long>, JpaSpecificationExecutor<Invoice> {

    long countByExtractionStatus(ExtractionStatus status);
    long countByApprovalStatus(ApprovalStatus status);
    long countByVerificationStatus(VerificationStatus status);

    List<Invoice> findTop10ByOrderByCreatedAtDesc();

    List<Invoice> findByIdNotAndVendorNameNormalizedAndInvoiceNumberNormalized(
            Long id, String vendorNameNormalized, String invoiceNumberNormalized);

    List<Invoice> findByIdNotAndInvoiceNumberNormalized(Long id, String invoiceNumberNormalized);

    List<Invoice> findByIdNotAndFileSha256(Long id, String fileSha256);

    @Query("""
            SELECT i FROM Invoice i
            WHERE i.approvalStatus NOT IN (com.invoicegate.entity.enums.ApprovalStatus.APPROVED,
                                           com.invoicegate.entity.enums.ApprovalStatus.REJECTED)
              AND (i.verificationStatus IN :verificationStatuses OR i.approvalStatus IN :approvalStatuses)
            """)
    Page<Invoice> findReviewQueue(
            @Param("verificationStatuses") List<VerificationStatus> verificationStatuses,
            @Param("approvalStatuses") List<ApprovalStatus> approvalStatuses,
            Pageable pageable);
}
