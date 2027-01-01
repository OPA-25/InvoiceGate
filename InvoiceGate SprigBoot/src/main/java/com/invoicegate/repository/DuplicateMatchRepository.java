package com.invoicegate.repository;

import com.invoicegate.entity.DuplicateMatch;
import com.invoicegate.entity.enums.DuplicateResolutionStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface DuplicateMatchRepository extends JpaRepository<DuplicateMatch, Long> {
    List<DuplicateMatch> findAllByOrderByCreatedAtDesc();
    List<DuplicateMatch> findByResolutionStatusOrderByCreatedAtDesc(DuplicateResolutionStatus status);
    List<DuplicateMatch> findByInvoiceIdOrMatchedInvoiceId(Long invoiceId, Long matchedInvoiceId);
    Optional<DuplicateMatch> findByInvoiceIdAndMatchedInvoiceId(Long invoiceId, Long matchedInvoiceId);
    long countByResolutionStatus(DuplicateResolutionStatus status);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM DuplicateMatch d WHERE d.invoice.id = :invoiceId")
    void deleteByInvoiceId(@Param("invoiceId") Long invoiceId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM DuplicateMatch d WHERE d.invoice.id = :invoiceId OR d.matchedInvoice.id = :matchedInvoiceId")
    void deleteByInvoiceIdOrMatchedInvoiceId(@Param("invoiceId") Long invoiceId, @Param("matchedInvoiceId") Long matchedInvoiceId);
}
