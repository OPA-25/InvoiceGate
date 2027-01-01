package com.invoicegate.repository;

import com.invoicegate.entity.VerificationResult;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface VerificationResultRepository extends JpaRepository<VerificationResult, Long> {
    List<VerificationResult> findByInvoiceIdOrderByIdAsc(Long invoiceId);
    void deleteByInvoiceId(Long invoiceId);
}
