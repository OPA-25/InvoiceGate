package com.invoicegate.config;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;

@Configuration
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    @PostConstruct
    void loadDotEnvFallback() {
        if (gemini.isConfigured()) return;
        for (Path candidate : List.of(Paths.get(".env"), Paths.get("../.env"))) {
            if (Files.isRegularFile(candidate)) {
                try {
                    for (String rawLine : Files.readAllLines(candidate)) {
                        String line = rawLine.trim();
                        if (line.isEmpty() || line.startsWith("#")) continue;
                        int eq = line.indexOf('=');
                        if (eq <= 0) continue;
                        String key = line.substring(0, eq).trim();
                        String val = line.substring(eq + 1).trim();
                        if ((val.startsWith("\"") && val.endsWith("\"")) || (val.startsWith("'") && val.endsWith("'"))) {
                            val = val.substring(1, val.length() - 1).trim();
                        }
                        if ("GEMINI_API_KEY".equals(key) && !val.isEmpty()) {
                            gemini.setApiKey(val);
                        } else if ("GEMINI_MODEL".equals(key) && !val.isEmpty()) {
                            gemini.setModel(val);
                        }
                    }
                    if (gemini.isConfigured()) break;
                } catch (IOException ignored) {}
            }
        }
    }

    private String name = "InvoiceGate";
    private String tagline = "Checks every invoice before money leaves.";
    private Cors cors = new Cors();
    private Storage storage = new Storage();
    private Gemini gemini = new Gemini();
    private Ocr ocr = new Ocr();
    private Verification verification = new Verification();

    public static class Cors {
        private List<String> allowedOrigins = List.of("http://localhost:5173", "http://127.0.0.1:5173");
        public List<String> getAllowedOrigins() { return allowedOrigins; }
        public void setAllowedOrigins(List<String> allowedOrigins) { this.allowedOrigins = allowedOrigins; }
    }

    public static class Storage {
        private String uploadDir = "./data/uploads";
        private long maxFileSizeBytes = 15728640L;
        public String getUploadDir() { return uploadDir; }
        public void setUploadDir(String uploadDir) { this.uploadDir = uploadDir; }
        public long getMaxFileSizeBytes() { return maxFileSizeBytes; }
        public void setMaxFileSizeBytes(long maxFileSizeBytes) { this.maxFileSizeBytes = maxFileSizeBytes; }
    }

    public static class Gemini {
        private String apiKey = "";
        private String model = "gemini-3.5-flash-lite";
        private String endpoint = "https://generativelanguage.googleapis.com/v1beta/models";
        private int timeoutSeconds = 30;
        private boolean demoModeFallback = true;
        public String getApiKey() { return apiKey; }
        public void setApiKey(String apiKey) { this.apiKey = apiKey; }
        public String getModel() { return model; }
        public void setModel(String model) { this.model = model; }
        public String getEndpoint() { return endpoint; }
        public void setEndpoint(String endpoint) { this.endpoint = endpoint; }
        public int getTimeoutSeconds() { return timeoutSeconds; }
        public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }
        public boolean isDemoModeFallback() { return demoModeFallback; }
        public void setDemoModeFallback(boolean demoModeFallback) { this.demoModeFallback = demoModeFallback; }
        public boolean isConfigured() { return apiKey != null && !apiKey.isBlank(); }
    }

    public static class Ocr {
        private boolean enabled = true;
        private String tesseractPath = "tesseract";
        private String language = "eng";
        private int renderDpi = 200;
        public boolean isEnabled() { return enabled; }
        public void setEnabled(boolean enabled) { this.enabled = enabled; }
        public String getTesseractPath() { return tesseractPath; }
        public void setTesseractPath(String tesseractPath) { this.tesseractPath = tesseractPath; }
        public String getLanguage() { return language; }
        public void setLanguage(String language) { this.language = language; }
        public int getRenderDpi() { return renderDpi; }
        public void setRenderDpi(int renderDpi) { this.renderDpi = renderDpi; }
    }

    public static class Verification {
        private BigDecimal amountTolerance = new BigDecimal("0.05");
        private BigDecimal lowConfidenceThreshold = new BigDecimal("0.75");
        private int futureDateWarningDays = 7;
        private int oldDateWarningDays = 365;
        public BigDecimal getAmountTolerance() { return amountTolerance; }
        public void setAmountTolerance(BigDecimal amountTolerance) { this.amountTolerance = amountTolerance; }
        public BigDecimal getLowConfidenceThreshold() { return lowConfidenceThreshold; }
        public void setLowConfidenceThreshold(BigDecimal lowConfidenceThreshold) { this.lowConfidenceThreshold = lowConfidenceThreshold; }
        public int getFutureDateWarningDays() { return futureDateWarningDays; }
        public void setFutureDateWarningDays(int futureDateWarningDays) { this.futureDateWarningDays = futureDateWarningDays; }
        public int getOldDateWarningDays() { return oldDateWarningDays; }
        public void setOldDateWarningDays(int oldDateWarningDays) { this.oldDateWarningDays = oldDateWarningDays; }
    }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getTagline() { return tagline; }
    public void setTagline(String tagline) { this.tagline = tagline; }
    public Cors getCors() { return cors; }
    public void setCors(Cors cors) { this.cors = cors; }
    public Storage getStorage() { return storage; }
    public void setStorage(Storage storage) { this.storage = storage; }
    public Gemini getGemini() { return gemini; }
    public void setGemini(Gemini gemini) { this.gemini = gemini; }
    public Ocr getOcr() { return ocr; }
    public void setOcr(Ocr ocr) { this.ocr = ocr; }
    public Verification getVerification() { return verification; }
    public void setVerification(Verification verification) { this.verification = verification; }
}
