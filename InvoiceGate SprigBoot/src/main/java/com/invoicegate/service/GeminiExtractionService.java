package com.invoicegate.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.invoicegate.config.AppProperties;
import com.invoicegate.dto.ExtractedInvoicePayload;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class GeminiExtractionService {

    private static final Logger log = LoggerFactory.getLogger(GeminiExtractionService.class);
    private static final int MAX_TRANSIENT_RETRIES = 2;

    private static final String EXTRACTION_PROMPT = """
            You are an expert accounts-payable invoice extraction assistant for a city council.
            Extract structured invoice information strictly from the invoice text below.
            Do NOT guess or invent values that are not present; return null for missing fields.
            Dates MUST be formatted as YYYY-MM-DD. For numeric dates, use explicit locale evidence such as INR together with GST/GSTIN or an Indian vendor name/address to interpret DD-MM-YYYY; otherwise return null when the order is ambiguous. Do not warn about a date order already resolved by clear locale evidence.
            Numbers MUST be plain JSON numbers (no currency symbols or commas).

            Return ONLY valid JSON matching this exact structure:
            {
              "vendorName": string | null,
              "vendorAddress": string | null,
              "vendorEmail": string | null,
              "vendorPhone": string | null,
              "taxRegistrationNumber": string | null,
              "invoiceNumber": string | null,
              "invoiceDate": "YYYY-MM-DD" | null,
              "dueDate": "YYYY-MM-DD" | null,
              "purchaseOrderNumber": string | null,
              "currency": "USD" | "INR" | "GBP" | "EUR" | string | null,
              "subtotal": number | null,
              "discount": number | null,
              "taxAmount": number | null,
              "totalAmount": number | null,
              "amountDue": number | null,
              "items": [
                {
                  "description": string,
                  "quantity": number | null,
                  "unitPrice": number | null,
                  "taxRate": number | null,
                  "taxAmount": number | null,
                  "totalAmount": number | null
                }
              ],
              "overallConfidence": number (0.0 to 1.0),
              "fieldConfidence": {
                "vendorName": number,
                "invoiceNumber": number,
                "invoiceDate": number,
                "dueDate": number,
                "totalAmount": number,
                "currency": number
              },
              "missingFields": [string],
              "warnings": [string]
            }

            INVOICE TEXT:
            """;

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public GeminiExtractionService(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public ExtractionResult extract(String rawText) {
        if (rawText == null || rawText.trim().isEmpty()) {
            ExtractedInvoicePayload empty = new ExtractedInvoicePayload(
                    null, null, null, null, null,
                    null, null, null, null, null,
                    null, null, null, null, null,
                    List.of(), BigDecimal.ZERO, Map.of(),
                    List.of("vendorName", "invoiceNumber", "invoiceDate", "totalAmount", "currency"),
                    List.of("No readable text was found in the uploaded document. Manual entry or OCR setup is required.")
            );
            return new ExtractionResult(empty, "NONE", "{}", false,
                    List.of("Document contained no readable text. Manual review is required."));
        }

        if (properties.getGemini().isConfigured()) {
            try {
                return callGeminiApi(rawText);
            } catch (Exception ex) {
                log.error("Gemini API extraction failed: {}", ex.getMessage());
                if (!properties.getGemini().isDemoModeFallback()) {
                    throw new IllegalStateException("Gemini AI extraction failed: " + ex.getMessage(), ex);
                }
                ExtractionResult fallback = runHeuristicFallback(rawText);
                List<String> warnings = new ArrayList<>(fallback.warnings());
                warnings.add(0, "Gemini API call failed (" + ex.getMessage() + "). Used local heuristic fallback instead - verify all fields carefully.");
                return new ExtractionResult(fallback.payload(), "DEMO_HEURISTIC", fallback.rawJson(), false, warnings);
            }
        }

        // Explicit demo/heuristic mode when GEMINI_API_KEY is not configured
        ExtractionResult heuristic = runHeuristicFallback(rawText);
        List<String> warnings = new ArrayList<>(heuristic.warnings());
        warnings.add(0, "GEMINI_API_KEY is not configured. Running in local heuristic mode (not real Gemini AI). Set GEMINI_API_KEY for full AI extraction.");
        return new ExtractionResult(heuristic.payload(), "DEMO_HEURISTIC", heuristic.rawJson(), false, warnings);
    }

    public boolean isConfigured() {
        return properties.getGemini().isConfigured();
    }

    public ExtractionResult extractFromImages(List<ImagePart> images) {
        if (images == null || images.isEmpty() || !properties.getGemini().isConfigured()) {
            return extract("");
        }
        try {
            List<Map<String, Object>> parts = new ArrayList<>();
            parts.add(Map.of("text", EXTRACTION_PROMPT + "(Read directly from the attached invoice image(s).)"));
            for (ImagePart img : images) {
                String b64 = Base64.getEncoder().encodeToString(img.bytes());
                parts.add(Map.of(
                        "inlineData", Map.of(
                                "mimeType", img.mimeType(),
                                "data", b64
                        )
                ));
            }
            return sendPartsToGemini(parts, "", "GEMINI_VISION");
        } catch (Exception ex) {
            log.error("Gemini Vision extraction failed: {}", ex.getMessage());
            ExtractedInvoicePayload empty = new ExtractedInvoicePayload(
                    null, null, null, null, null,
                    null, null, null, null, null,
                    null, null, null, null, null,
                    List.of(), BigDecimal.ZERO, Map.of(),
                    List.of("vendorName", "invoiceNumber", "invoiceDate", "totalAmount", "currency"),
                    List.of("Gemini Vision failed (" + ex.getMessage() + "). Please enter the fields manually.")
            );
            return new ExtractionResult(empty, "NONE", "{}", false, empty.warnings());
        }
    }

    private ExtractionResult callGeminiApi(String rawText) throws Exception {
        List<Map<String, Object>> parts = List.of(Map.of("text", EXTRACTION_PROMPT + rawText));
        return sendPartsToGemini(parts, rawText, "GEMINI_AI");
    }

    private ExtractionResult sendPartsToGemini(List<Map<String, Object>> parts, String rawText, String modeLabel) throws Exception {
        String model = properties.getGemini().getModel();
        String endpoint = properties.getGemini().getEndpoint().replaceAll("/+$", "");
        String url = endpoint + "/" + model + ":generateContent?key=" + properties.getGemini().getApiKey();

        Map<String, Object> body = Map.of(
                "contents", List.of(Map.of("parts", parts)),
                "generationConfig", Map.of(
                        "temperature", 0.1,
                        "responseMimeType", "application/json"
                )
        );

        String requestJson = objectMapper.writeValueAsString(body);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(properties.getGemini().getTimeoutSeconds()))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(requestJson))
                .build();

        HttpResponse<String> response;
        for (int attempt = 0; ; attempt++) {
            response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                break;
            }
            if (!isTransientStatus(response.statusCode()) || attempt >= MAX_TRANSIENT_RETRIES) {
                throw apiError(response);
            }

            long delayMillis = retryDelayMillis(response, attempt);
            log.warn("Gemini returned HTTP {}. Retrying request ({}/{}).",
                    response.statusCode(), attempt + 1, MAX_TRANSIENT_RETRIES);
            try {
                Thread.sleep(delayMillis);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw ex;
            }
        }

        JsonNode root = objectMapper.readTree(response.body());
        JsonNode textNode = root.path("candidates").path(0).path("content").path("parts").path(0).path("text");
        if (textNode.isMissingNode() || textNode.asText().isBlank()) {
            throw new IllegalStateException("Gemini returned an empty candidate response.");
        }

        String jsonText = stripCodeFences(textNode.asText().trim());
        ExtractedInvoicePayload payload = objectMapper.readValue(jsonText, ExtractedInvoicePayload.class);
        List<String> warnings = payload.warnings() == null ? new ArrayList<>() : new ArrayList<>(payload.warnings());
        warnings.removeIf(warning -> isResolvedIndianDateFormatWarning(warning, rawText, payload));
        return new ExtractionResult(payload, modeLabel, jsonText, true, warnings);
    }

    private boolean isResolvedIndianDateFormatWarning(
            String warning,
            String rawText,
            ExtractedInvoicePayload payload) {
        if (warning == null
                || !warning.toLowerCase(Locale.ROOT).contains("day and month format inferred from standard uk/indian layout (dd-mm-yyyy)")
                || !"INR".equalsIgnoreCase(payload.currency())
                || rawText == null) {
            return false;
        }

        String normalizedText = rawText.toLowerCase(Locale.ROOT);
        boolean hasIndianLocaleEvidence = normalizedText.contains("gst")
                || normalizedText.contains("pvt ltd")
                || normalizedText.contains("private limited")
                || normalizedText.contains("india");
        boolean hasNumericInvoiceDate = Pattern.compile(
                "(?i)\\b(?:invoice\\s+date|due\\s+date)\\s*:?\\s*\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}\\b")
                .matcher(rawText)
                .find();
        return hasIndianLocaleEvidence && hasNumericInvoiceDate;
    }

    private boolean isTransientStatus(int statusCode) {
        return statusCode == 408 || statusCode == 429 || statusCode == 500
                || statusCode == 502 || statusCode == 503 || statusCode == 504;
    }

    private long retryDelayMillis(HttpResponse<String> response, int attempt) {
        long backoffMillis = Math.min(500L << attempt, 5_000L);
        return response.headers().firstValue("Retry-After")
                .map(value -> {
                    try {
                        long retryAfterSeconds = Long.parseLong(value.trim());
                        return Math.min(Math.max(retryAfterSeconds, 0), 5) * 1_000L;
                    } catch (NumberFormatException ignored) {
                        return backoffMillis;
                    }
                })
                .orElse(backoffMillis);
    }

    private IllegalStateException apiError(HttpResponse<String> response) {
        String apiMsg = "";
        try {
            JsonNode errNode = objectMapper.readTree(response.body()).path("error").path("message");
            if (!errNode.isMissingNode() && !errNode.asText().isBlank()) {
                apiMsg = ": " + errNode.asText();
            }
        } catch (Exception ignored) {}
        return new IllegalStateException("Gemini returned HTTP " + response.statusCode() + apiMsg);
    }

    /**
     * Explicit local regex-based fallback used ONLY when GEMINI_API_KEY is absent or fails
     * and demo fallback is enabled. Clearly tagged as DEMO_HEURISTIC so reviewers always know.
     */
    private ExtractionResult runHeuristicFallback(String text) {
        String vendorName = matchFirst(text,
                "(?im)^(?:vendor|supplier|from|bill\\s*from)\\s*[:\\-]\\s*(.+)$",
                "(?im)^([A-Z][A-Za-z0-9&.,'\\- ]{2,60}(?:Ltd|LLC|Inc|Corp|Pty|Services|Solutions|Group|Council|Supplies)\\.?)$");
        if (vendorName == null) {
            for (String line : text.split("\\R")) {
                String trimmed = line.trim();
                if (trimmed.length() >= 3 && trimmed.length() <= 70
                        && !trimmed.toLowerCase(Locale.ROOT).contains("invoice")
                        && !trimmed.toLowerCase(Locale.ROOT).contains("bill to")
                        && !trimmed.matches(".*\\d{4}-\\d{2}-\\d{2}.*")) {
                    vendorName = trimmed;
                    break;
                }
            }
        }

        String invoiceNumber = matchFirst(text,
                "(?im)(?:invoice\\s*(?:no\\.?|number|#)|inv\\s*(?:no\\.?|#)|bill\\s*(?:no\\.?|#))\\s*[:\\-]?\\s*([A-Z0-9][A-Z0-9\\-_/]{2,30})");
        String poNumber = matchFirst(text,
                "(?im)(?:purchase\\s*order|p\\.?o\\.?\\s*(?:no\\.?|number|#))\\s*[:\\-]?\\s*([A-Z0-9][A-Z0-9\\-_/]{2,30})");
        String datePattern = "([0-9]{4}[-/.][0-9]{2}[-/.][0-9]{2}|[0-9]{1,2}[-/.][0-9]{1,2}[-/.][0-9]{4}|[0-9]{1,2}[\\s\\-][A-Za-z]{3,9}[\\s\\-,]+[0-9]{4}|[A-Za-z]{3,9}\\s+[0-9]{1,2},?\\s+[0-9]{4})";
        String invoiceDate = matchDate(text,
                "(?im)(?:invoice\\s*date|date\\s*of\\s*issue|issue\\s*date|bill\\s*date|dated|date)\\s*[:\\-]?\\s*" + datePattern);
        String dueDate = matchDate(text,
                "(?im)(?:due\\s*date|payment\\s*due|pay\\s*by)\\s*[:\\-]?\\s*" + datePattern);
        String email = matchFirst(text, "([a-zA-Z0-9._%+\\-]+@[a-zA-Z0-9.\\-]+\\.[a-zA-Z]{2,})");
        String phone = matchFirst(text, "(?im)(?:phone|tel|mobile)\\s*[:\\-]?\\s*([+0-9][0-9\\-() ]{6,20})");
        String taxId = matchFirst(text, "(?im)(?:gst(?:in)?|vat|abn|tax\\s*id|ein)\\s*(?:no\\.?|number|#)?\\s*[:\\-]?\\s*([A-Z0-9\\-]{5,24})");

        String currencyPrefix = "(?:\\([A-Z]{3}\\)\\s*)?(?:[:\\-]\\s*)?(?:USD|INR|GBP|EUR|AUD|CAD|Rs\\.?|\\$|£|€|₹)?\\s*";
        String currency = detectCurrency(text);
        BigDecimal subtotal = matchAmount(text, "(?im)(?:sub\\s*total|subtotal)\\s*" + currencyPrefix + "([0-9,]+(?:\\.[0-9]{1,2})?)");
        BigDecimal discount = matchAmount(text, "(?im)(?:discount)\\s*" + currencyPrefix + "\\-?([0-9,]+(?:\\.[0-9]{1,2})?)");
        BigDecimal taxAmount = matchAmount(text, "(?im)(?:tax\\s*amount|gst|vat|sales\\s*tax|tax)\\s*(?:\\([0-9.]+%\\))?\\s*" + currencyPrefix + "([0-9,]+(?:\\.[0-9]{1,2})?)");
        BigDecimal totalAmount = matchAmount(text, "(?im)(?:grand\\s*total|net\\s*total|total\\s*payable|amount\\s*payable|total\\s*due|amount\\s*due|total\\s*amount|total)\\s*" + currencyPrefix + "([0-9,]+(?:\\.[0-9]{1,2})?)");
        BigDecimal amountDue = matchAmount(text, "(?im)(?:amount\\s*due|balance\\s*due|amount\\s*payable)\\s*" + currencyPrefix + "([0-9,]+(?:\\.[0-9]{1,2})?)");
        if (amountDue == null) amountDue = totalAmount;

        List<String> missing = new ArrayList<>();
        Map<String, BigDecimal> fieldConf = new LinkedHashMap<>();
        fieldConf.put("vendorName", vendorName != null ? new BigDecimal("0.68") : BigDecimal.ZERO);
        fieldConf.put("invoiceNumber", invoiceNumber != null ? new BigDecimal("0.72") : BigDecimal.ZERO);
        fieldConf.put("invoiceDate", invoiceDate != null ? new BigDecimal("0.70") : BigDecimal.ZERO);
        fieldConf.put("dueDate", dueDate != null ? new BigDecimal("0.65") : BigDecimal.ZERO);
        fieldConf.put("totalAmount", totalAmount != null ? new BigDecimal("0.70") : BigDecimal.ZERO);
        fieldConf.put("currency", currency != null ? new BigDecimal("0.74") : BigDecimal.ZERO);

        if (vendorName == null) missing.add("vendorName");
        if (invoiceNumber == null) missing.add("invoiceNumber");
        if (invoiceDate == null) missing.add("invoiceDate");
        if (totalAmount == null) missing.add("totalAmount");
        if (currency == null) missing.add("currency");

        int present = 5 - missing.size();
        BigDecimal overall = BigDecimal.valueOf(present)
                .divide(BigDecimal.valueOf(5), 4, RoundingMode.HALF_UP)
                .multiply(new BigDecimal("0.74"))
                .setScale(4, RoundingMode.HALF_UP);

        List<String> warnings = new ArrayList<>();
        if (!missing.isEmpty()) {
            warnings.add("Missing fields detected during local extraction: " + String.join(", ", missing));
        }

        ExtractedInvoicePayload payload = new ExtractedInvoicePayload(
                clean(vendorName), null, clean(email), clean(phone), clean(taxId),
                clean(invoiceNumber), invoiceDate, dueDate, clean(poNumber), currency,
                subtotal, discount, taxAmount, totalAmount, amountDue,
                List.of(), overall, fieldConf, missing, warnings
        );

        String rawJson;
        try {
            rawJson = objectMapper.writeValueAsString(payload);
        } catch (Exception ex) {
            rawJson = "{}";
        }

        return new ExtractionResult(payload, "DEMO_HEURISTIC", rawJson, false, warnings);
    }

    private String detectCurrency(String text) {
        if (text.contains("₹") || Pattern.compile("\\b(?:INR|Rs\\.?|Rupees)\\b", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "INR";
        if (text.contains("£") || Pattern.compile("\\bGBP\\b", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "GBP";
        if (text.contains("€") || Pattern.compile("\\bEUR\\b", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "EUR";
        if (Pattern.compile("\\bAUD\\b", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "AUD";
        if (Pattern.compile("\\bCAD\\b", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "CAD";
        if (text.contains("$") || Pattern.compile("\\bUSD\\b", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "USD";
        return null;
    }

    private String matchFirst(String text, String... regexes) {
        for (String regex : regexes) {
            Matcher m = Pattern.compile(regex).matcher(text);
            if (m.find() && m.group(1) != null && !m.group(1).isBlank()) {
                return m.group(1).trim();
            }
        }
        return null;
    }

    private String matchDate(String text, String regex) {
        String raw = matchFirst(text, regex);
        if (raw == null) return null;
        String cleaned = raw.trim().replaceAll("\\s+", " ");
        if (cleaned.matches("\\d{4}[-/.]\\d{2}[-/.]\\d{2}")) {
            return cleaned.replace('/', '-').replace('.', '-');
        }
        String[] parts = cleaned.split("[-/.]");
        if (parts.length == 3 && parts[2].length() == 4) {
            String d = parts[0].length() == 1 ? "0" + parts[0] : parts[0];
            String m = parts[1].length() == 1 ? "0" + parts[1] : parts[1];
            return parts[2] + "-" + m + "-" + d;
        }
        // Handle "30 Dec 2026" or "Dec 30, 2026"
        List<java.time.format.DateTimeFormatter> formatters = List.of(
                java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH),
                java.time.format.DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH),
                java.time.format.DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.ENGLISH),
                java.time.format.DateTimeFormatter.ofPattern("MMMM d, yyyy", Locale.ENGLISH),
                java.time.format.DateTimeFormatter.ofPattern("MMM d yyyy", Locale.ENGLISH),
                java.time.format.DateTimeFormatter.ofPattern("MMMM d yyyy", Locale.ENGLISH),
                java.time.format.DateTimeFormatter.ofPattern("d-MMM-yyyy", Locale.ENGLISH)
        );
        for (var fmt : formatters) {
            try {
                return java.time.LocalDate.parse(cleaned, fmt).toString();
            } catch (Exception ignored) {}
        }
        return null;
    }

    private BigDecimal matchAmount(String text, String regex) {
        String raw = matchFirst(text, regex);
        if (raw == null) return null;
        try {
            return new BigDecimal(raw.replace(",", "").trim()).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private String clean(String value) {
        if (value == null) return null;
        String t = value.trim();
        return t.isEmpty() ? null : t;
    }

    private String stripCodeFences(String text) {
        if (text.startsWith("```")) {
            return text.replaceAll("^```(?:json)?\\s*", "").replaceAll("\\s*```$", "").trim();
        }
        return text;
    }

    public record ImagePart(String mimeType, byte[] bytes) {}

    public record ExtractionResult(
            ExtractedInvoicePayload payload,
            String mode,
            String rawJson,
            boolean usedRealAi,
            List<String> warnings
    ) {}
}
