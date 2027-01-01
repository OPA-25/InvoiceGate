package com.invoicegate.repository;

import com.invoicegate.entity.ActivityLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface ActivityLogRepository extends JpaRepository<ActivityLog, Long> {
    List<ActivityLog> findTop25ByOrderByCreatedAtDesc();
    List<ActivityLog> findByInvoiceIdOrderByCreatedAtDesc(Long invoiceId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE ActivityLog a SET a.invoice = null WHERE a.invoice.id = :invoiceId")
    void detachByInvoiceId(@Param("invoiceId") Long invoiceId);
}
