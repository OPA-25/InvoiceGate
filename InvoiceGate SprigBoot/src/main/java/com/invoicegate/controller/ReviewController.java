package com.invoicegate.controller;

import com.invoicegate.dto.InvoiceSummaryDto;
import com.invoicegate.dto.PagedResponse;
import com.invoicegate.service.InvoiceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reviews")
@Tag(name = "Review Queue", description = "Invoices requiring human review or resolution")
public class ReviewController {

    private final InvoiceService invoiceService;

    public ReviewController(InvoiceService invoiceService) {
        this.invoiceService = invoiceService;
    }

    @GetMapping
    @Operation(summary = "Get paginated list of invoices flagged for manual review")
    public PagedResponse<InvoiceSummaryDto> getQueue(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        PagedResponse<InvoiceSummaryDto> result = invoiceService.getReviewQueue(page, size);
        invoiceService.recordGlobalActivity(actor, "REVIEW_QUEUE_VIEWED",
                "Viewed the review queue (page " + page + ", size " + size + ").");
        return result;
    }
}
