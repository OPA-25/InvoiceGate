package com.invoicegate.service;

import com.invoicegate.config.AppProperties;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Service
public class DocumentTextService {

    private static final Logger log = LoggerFactory.getLogger(DocumentTextService.class);
    private static final int MIN_TEXT_LAYER_CHARS = 30;
    private static final int MAX_OCR_PAGES = 5;

    private final AppProperties properties;

    public DocumentTextService(AppProperties properties) {
        this.properties = properties;
    }

    public TextExtractionResult extractText(Path filePath, String contentType) {
        List<String> warnings = new ArrayList<>();

        if ("application/pdf".equalsIgnoreCase(contentType)) {
            return extractFromPdf(filePath, warnings);
        }

        if (contentType != null && contentType.startsWith("image/")) {
            if (!properties.getOcr().isEnabled()) {
                warnings.add("OCR is disabled in server configuration. Image text could not be extracted automatically.");
                return new TextExtractionResult("", false, false, warnings);
            }
            OcrOutcome ocr = runTesseract(filePath);
            if (!ocr.available()) {
                warnings.add("Tesseract OCR is not installed on this server (" + properties.getOcr().getTesseractPath()
                        + "). Install Tesseract OCR to read scanned PDFs and image invoices, or enter fields manually.");
                return new TextExtractionResult("", true, false, warnings);
            }
            if (ocr.text().isBlank()) {
                warnings.add("OCR ran on the uploaded image but returned no readable text. Manual review is required.");
            }
            return new TextExtractionResult(ocr.text(), true, true, warnings);
        }

        warnings.add("Unsupported content type for text extraction: " + contentType);
        return new TextExtractionResult("", false, false, warnings);
    }

    private TextExtractionResult extractFromPdf(Path filePath, List<String> warnings) {
        try (PDDocument document = PDDocument.load(filePath.toFile())) {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);
            String text = stripper.getText(document);
            String trimmed = text == null ? "" : text.trim();

            if (trimmed.length() >= MIN_TEXT_LAYER_CHARS) {
                return new TextExtractionResult(trimmed, false, true, warnings);
            }

            // Likely scanned PDF with little or no text layer
            warnings.add("PDF appears to be scanned or has very little embedded text.");
            if (!properties.getOcr().isEnabled()) {
                warnings.add("OCR is disabled in configuration; please enable OCR or review manually.");
                return new TextExtractionResult(trimmed, true, false, warnings);
            }

            PDFRenderer renderer = new PDFRenderer(document);
            int pagesToOcr = Math.min(document.getNumberOfPages(), MAX_OCR_PAGES);
            StringBuilder ocrBuilder = new StringBuilder();
            boolean anyAvailable = false;

            for (int page = 0; page < pagesToOcr; page++) {
                Path tempImg = Files.createTempFile("invoicegate-ocr-p" + page + "-", ".png");
                try {
                    BufferedImage image = renderer.renderImageWithDPI(page, properties.getOcr().getRenderDpi(), ImageType.GRAY);
                    ImageIO.write(image, "png", tempImg.toFile());
                    OcrOutcome outcome = runTesseract(tempImg);
                    if (!outcome.available()) {
                        warnings.add("Tesseract OCR binary was not found. Install Tesseract to extract text from scanned PDFs.");
                        break;
                    }
                    anyAvailable = true;
                    if (!outcome.text().isBlank()) {
                        if (ocrBuilder.length() > 0) ocrBuilder.append("\n\n--- PAGE ").append(page + 1).append(" ---\n");
                        ocrBuilder.append(outcome.text().trim());
                    }
                } finally {
                    Files.deleteIfExists(tempImg);
                }
            }

            if (document.getNumberOfPages() > MAX_OCR_PAGES) {
                warnings.add("Only the first " + MAX_OCR_PAGES + " pages were processed with OCR.");
            }

            String combined = ocrBuilder.toString().trim();
            if (combined.isEmpty()) {
                warnings.add("No readable text could be extracted from this scanned PDF. Manual review is required.");
                return new TextExtractionResult(trimmed, true, anyAvailable, warnings);
            }
            return new TextExtractionResult(combined, true, true, warnings);
        } catch (IOException ex) {
            log.warn("Failed to read PDF {}: {}", filePath, ex.getMessage());
            warnings.add("The PDF file appears to be corrupted or password-protected and could not be read automatically.");
            return new TextExtractionResult("", false, false, warnings);
        }
    }

    private OcrOutcome runTesseract(Path imagePath) {
        try {
            ProcessBuilder pb = new ProcessBuilder(
                    properties.getOcr().getTesseractPath(),
                    imagePath.toAbsolutePath().toString(),
                    "stdout",
                    "-l",
                    properties.getOcr().getLanguage(),
                    "--oem",
                    "1",
                    "--psm",
                    "6"
            );
            pb.redirectErrorStream(false);
            Process process = pb.start();
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            boolean finished = process.waitFor(45, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                log.warn("Tesseract OCR timed out for {}", imagePath);
                return new OcrOutcome("", true);
            }
            if (process.exitValue() != 0) {
                String err = new String(process.getErrorStream().readAllBytes(), StandardCharsets.UTF_8);
                log.warn("Tesseract returned non-zero exit ({}): {}", process.exitValue(), err);
                return new OcrOutcome("", true);
            }
            return new OcrOutcome(output.trim(), true);
        } catch (IOException ex) {
            // Binary not installed / not on PATH
            return new OcrOutcome("", false);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return new OcrOutcome("", true);
        }
    }

    public List<byte[]> renderPdfPagesAsPng(Path filePath, int maxPages) {
        List<byte[]> pages = new ArrayList<>();
        try (PDDocument document = PDDocument.load(filePath.toFile())) {
            PDFRenderer renderer = new PDFRenderer(document);
            int count = Math.min(document.getNumberOfPages(), Math.max(1, maxPages));
            for (int page = 0; page < count; page++) {
                BufferedImage image = renderer.renderImageWithDPI(page, properties.getOcr().getRenderDpi(), ImageType.RGB);
                try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                    ImageIO.write(image, "png", baos);
                    pages.add(baos.toByteArray());
                }
            }
        } catch (IOException ex) {
            log.warn("Could not render PDF pages as PNG for {}: {}", filePath, ex.getMessage());
        }
        return pages;
    }

    public record TextExtractionResult(
            String text,
            boolean usedOcr,
            boolean succeeded,
            List<String> warnings
    ) {}

    private record OcrOutcome(String text, boolean available) {}
}
