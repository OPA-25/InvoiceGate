package com.invoicegate.controller;

import com.invoicegate.dto.ActivityLogDto;
import com.invoicegate.dto.DashboardSummaryDto;
import com.invoicegate.dto.InvoiceSummaryDto;
import com.invoicegate.service.DashboardService;
import com.invoicegate.service.InvoiceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/dashboard")
@Tag(name = "Dashboard", description = "Live invoice metrics and recent activity")
public class DashboardController {

    private final DashboardService dashboardService;
    private final InvoiceService invoiceService;

    public DashboardController(DashboardService dashboardService, InvoiceService invoiceService) {
        this.dashboardService = dashboardService;
        this.invoiceService = invoiceService;
    }

    @GetMapping("/summary")
    @Operation(summary = "Get aggregated invoice dashboard metrics")
    public DashboardSummaryDto getSummary(
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        DashboardSummaryDto summary = dashboardService.getSummary();
        invoiceService.recordGlobalActivity(actor, "DASHBOARD_VIEWED", "Viewed the dashboard overview.");
        return summary;
    }

    @GetMapping("/recent-invoices")
    @Operation(summary = "Get the 10 most recently uploaded invoices")
    public List<InvoiceSummaryDto> getRecentInvoices() {
        return dashboardService.getRecentInvoices();
    }

    @GetMapping("/activity")
    @Operation(summary = "Get recent system and clerk activity events")
    public List<ActivityLogDto> getActivity() {
        return dashboardService.getRecentActivity();
    }
}
