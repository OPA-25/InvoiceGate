package com.invoicegate.repository;

import com.invoicegate.entity.InvoiceFieldHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface InvoiceFieldHistoryRepository extends JpaRepository<InvoiceFieldHistory, Long> {
    List<InvoiceFieldHistory> findByInvoiceIdOrderByChangedAtDesc(Long invoiceId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM InvoiceFieldHistory h WHERE h.invoice.id = :invoiceId")
    void deleteByInvoiceId(@Param("invoiceId") Long invoiceId);
}
