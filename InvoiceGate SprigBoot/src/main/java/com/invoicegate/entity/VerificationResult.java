package com.invoicegate.entity;

import com.invoicegate.entity.enums.CheckSeverity;
import com.invoicegate.entity.enums.CheckStatus;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "verification_results")
public class VerificationResult {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "invoice_id", nullable = false)
    private Invoice invoice;

    @Column(name = "check_type", nullable = false, length = 60)
    private String checkType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CheckSeverity severity = CheckSeverity.INFO;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private CheckStatus status;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String message;

    @Column(name = "expected_value")
    private String expectedValue;

    @Column(name = "actual_value")
    private String actualValue;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Invoice getInvoice() { return invoice; }
    public void setInvoice(Invoice invoice) { this.invoice = invoice; }
    public String getCheckType() { return checkType; }
    public void setCheckType(String checkType) { this.checkType = checkType; }
    public CheckSeverity getSeverity() { return severity; }
    public void setSeverity(CheckSeverity severity) { this.severity = severity; }
    public CheckStatus getStatus() { return status; }
    public void setStatus(CheckStatus status) { this.status = status; }
    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
    public String getExpectedValue() { return expectedValue; }
    public void setExpectedValue(String expectedValue) { this.expectedValue = expectedValue; }
    public String getActualValue() { return actualValue; }
    public void setActualValue(String actualValue) { this.actualValue = actualValue; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
