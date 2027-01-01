package com.invoicegate.controller;

import com.invoicegate.dto.DuplicateMatchDto;
import com.invoicegate.dto.ResolveDuplicateRequest;
import com.invoicegate.entity.enums.DuplicateResolutionStatus;
import com.invoicegate.service.InvoiceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/duplicates")
@Tag(name = "Duplicate Detection", description = "Inspect and resolve potential duplicate invoice pairs")
public class DuplicateController {

    private final InvoiceService invoiceService;

    public DuplicateController(InvoiceService invoiceService) {
        this.invoiceService = invoiceService;
    }

    @GetMapping
    @Operation(summary = "List detected duplicate invoice matches")
    public List<DuplicateMatchDto> list(
            @RequestParam(required = false) DuplicateResolutionStatus status,
            @RequestParam(defaultValue = "Accounts Clerk") String actor) {
        List<DuplicateMatchDto> result = invoiceService.listDuplicates(status);
        invoiceService.recordGlobalActivity(actor, "DUPLICATE_LIST_VIEWED",
                "Viewed duplicate matches" + (status == null ? "." : " with status " + status + "."));
        return result;
    }

    @PostMapping("/{id}/resolve")
    @Operation(summary = "Resolve a duplicate match as CONFIRMED_DUPLICATE or NOT_DUPLICATE")
    public DuplicateMatchDto resolve(
            @PathVariable Long id,
            @Valid @RequestBody ResolveDuplicateRequest request) {
        return invoiceService.resolveDuplicate(id, request);
    }
}
