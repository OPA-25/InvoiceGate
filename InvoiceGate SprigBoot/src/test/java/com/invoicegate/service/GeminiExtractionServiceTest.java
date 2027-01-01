package com.invoicegate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.invoicegate.config.AppProperties;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class GeminiExtractionServiceTest {

    @Test
    void retriesTemporaryServiceUnavailableAndUsesSuccessfulGeminiResponse() throws IOException {
        AtomicInteger requests = new AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.createContext("/v1beta/models/gemini-3.5-flash-lite:generateContent", exchange -> {
            int requestNumber = requests.incrementAndGet();
            String body;
            int status;
            if (requestNumber == 1) {
                exchange.getResponseHeaders().set("Retry-After", "0");
                body = "{\"error\":{\"message\":\"temporarily unavailable\"}}";
                status = 503;
            } else {
                body = """
                        {"candidates":[{"content":{"parts":[{"text":"{\\"vendorName\\":\\"Test Supplier\\",\\"currency\\":\\"USD\\",\\"totalAmount\\":123.45,\\"missingFields\\":[],\\"warnings\\":[]}"}]}}]}
                        """;
                status = 200;
            }
            byte[] response = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, response.length);
            try (var output = exchange.getResponseBody()) {
                output.write(response);
            }
        });
        server.start();

        try {
            AppProperties properties = new AppProperties();
            properties.getGemini().setApiKey("test-key");
            properties.getGemini().setEndpoint("http://localhost:" + server.getAddress().getPort() + "/v1beta/models");
            properties.getGemini().setDemoModeFallback(false);

            GeminiExtractionService service = new GeminiExtractionService(properties, new ObjectMapper());
            var result = service.extract("Invoice total USD 123.45");

            assertThat(requests).hasValue(2);
            assertThat(result.usedRealAi()).isTrue();
            assertThat(result.payload().vendorName()).isEqualTo("Test Supplier");
            assertThat(result.payload().totalAmount()).isEqualByComparingTo("123.45");
        } finally {
            server.stop(0);
        }
    }

    @Test
    void omitsIndianDateInferenceWarningWhenInvoiceLocaleIsClear() throws IOException {
        String warning = "Invoice date day and month format inferred from standard UK/Indian layout (DD-MM-YYYY).";
        String payload = """
                {"vendorName":"Sharma Office Supplies Pvt Ltd","invoiceDate":"2026-12-05","currency":"INR","warnings":["%s"]}
                """.formatted(warning);

        var result = extractWithResponse(
                "Sharma Office Supplies Pvt Ltd GSTIN: 27AA. Invoice Date: 05-12-2026. Total INR 18142.50",
                payload);

        assertThat(result.payload().invoiceDate()).isEqualTo("2026-12-05");
        assertThat(result.warnings()).doesNotContain(warning);
    }

    @Test
    void keepsDateInferenceWarningWithoutIndianLocaleEvidence() throws IOException {
        String warning = "Invoice date day and month format inferred from standard UK/Indian layout (DD-MM-YYYY).";
        String payload = """
                {"vendorName":"Example Supplier","invoiceDate":"2026-12-05","currency":"USD","warnings":["%s"]}
                """.formatted(warning);

        var result = extractWithResponse("Example Supplier Invoice Date: 05-12-2026 Total USD 100.00", payload);

        assertThat(result.warnings()).contains(warning);
    }

    private GeminiExtractionService.ExtractionResult extractWithResponse(String invoiceText, String payload)
            throws IOException {
        ObjectMapper objectMapper = new ObjectMapper();
        HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.createContext("/v1beta/models/gemini-3.5-flash-lite:generateContent", exchange -> {
            String body = objectMapper.writeValueAsString(Map.of(
                    "candidates", List.of(Map.of(
                            "content", Map.of("parts", List.of(Map.of("text", payload)))))));
            byte[] response = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var output = exchange.getResponseBody()) {
                output.write(response);
            }
        });
        server.start();

        try {
            AppProperties properties = new AppProperties();
            properties.getGemini().setApiKey("test-key");
            properties.getGemini().setEndpoint("http://localhost:" + server.getAddress().getPort() + "/v1beta/models");
            properties.getGemini().setDemoModeFallback(false);
            return new GeminiExtractionService(properties, objectMapper).extract(invoiceText);
        } finally {
            server.stop(0);
        }
    }
}
