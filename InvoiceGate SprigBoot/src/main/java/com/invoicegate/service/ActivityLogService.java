package com.invoicegate.service;

import com.invoicegate.entity.ActivityLog;
import com.invoicegate.entity.Invoice;
import com.invoicegate.repository.ActivityLogRepository;
import org.springframework.stereotype.Service;

@Service
public class ActivityLogService {

    private final ActivityLogRepository repository;

    public ActivityLogService(ActivityLogRepository repository) {
        this.repository = repository;
    }

    public void record(Invoice invoice, String actorName, String activityType, String description) {
        ActivityLog log = new ActivityLog();
        log.setInvoice(invoice);
        log.setActorName((actorName == null || actorName.isBlank()) ? "System" : actorName.trim());
        log.setActivityType(activityType);
        log.setDescription(description);
        repository.save(log);
    }
}
