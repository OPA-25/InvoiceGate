package com.invoicegate.controller;

import com.invoicegate.config.AppProperties;
import com.invoicegate.dto.SystemStatusDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@Tag(name = "System", description = "Safe non-secret runtime configuration status")
public class SystemController {

    private final AppProperties properties;

    public SystemController(AppProperties properties) {
        this.properties = properties;
    }

    @GetMapping("/")
    @Operation(summary = "Root health check")
    public Map<String, String> root() {
        return Map.of(
                "app", properties.getName(),
                "tagline", properties.getTagline(),
                "status", "UP",
                "docs", "/swagger-ui.html"
        );
    }

    @GetMapping("/api/system/status")
    @Operation(summary = "Get safe configuration status for Settings page (never returns secrets)")
    public SystemStatusDto status() {
        return new SystemStatusDto(
                properties.getName(),
                properties.getTagline(),
                properties.getGemini().isConfigured(),
                properties.getGemini().getModel(),
                properties.getGemini().isDemoModeFallback(),
                properties.getOcr().isEnabled(),
                properties.getOcr().getTesseractPath(),
                properties.getVerification().getAmountTolerance(),
                properties.getVerification().getLowConfidenceThreshold(),
                properties.getStorage().getMaxFileSizeBytes()
        );
    }
}
