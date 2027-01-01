package com.invoicegate.repository;

import com.invoicegate.entity.InvoiceReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface InvoiceReviewRepository extends JpaRepository<InvoiceReview, Long> {
    List<InvoiceReview> findByInvoiceIdOrderByCreatedAtDesc(Long invoiceId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM InvoiceReview r WHERE r.invoice.id = :invoiceId")
    void deleteByInvoiceId(@Param("invoiceId") Long invoiceId);
}
