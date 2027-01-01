package com.invoicegate.service;

import com.invoicegate.config.AppProperties;
import com.invoicegate.exception.BadRequestException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.net.MalformedURLException;
import java.nio.file.*;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
public class FileStorageService {

    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of("pdf", "png", "jpg", "jpeg");

    private final Path uploadRoot;
    private final long maxFileSizeBytes;

    public FileStorageService(AppProperties properties) {
        this.uploadRoot = Paths.get(properties.getStorage().getUploadDir()).toAbsolutePath().normalize();
        this.maxFileSizeBytes = properties.getStorage().getMaxFileSizeBytes();
        try {
            Files.createDirectories(this.uploadRoot);
        } catch (IOException ex) {
            throw new IllegalStateException("Could not initialize upload storage directory", ex);
        }
    }

    public StoredFile store(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Please select a non-empty invoice file to upload.");
        }
        if (file.getSize() > maxFileSizeBytes) {
            throw new BadRequestException("File exceeds maximum allowed size of " + (maxFileSizeBytes / (1024 * 1024)) + " MB.");
        }

        String rawName = file.getOriginalFilename() == null ? "invoice" : file.getOriginalFilename();
        String sanitizedOriginal = Paths.get(rawName).getFileName().toString().replaceAll("[^a-zA-Z0-9._\\- ]", "_");
        String ext = extractExtension(sanitizedOriginal);

        if (!ALLOWED_EXTENSIONS.contains(ext)) {
            throw new BadRequestException("Unsupported file format '." + ext + "'. Allowed formats: PDF, PNG, JPG, JPEG.");
        }

        String detectedContentType;
        byte[] header = new byte[12];
        int headerRead;
        try (InputStream is = file.getInputStream()) {
            headerRead = is.read(header);
        } catch (IOException ex) {
            throw new BadRequestException("Failed to read uploaded file content.");
        }

        detectedContentType = detectAllowedMimeFromMagicBytes(header, headerRead, ext);
        if (detectedContentType == null) {
            throw new BadRequestException("File content does not match a valid PDF, PNG, or JPEG document.");
        }

        String storedFileName = UUID.randomUUID() + "." + ext;
        Path targetPath = uploadRoot.resolve(storedFileName).normalize();
        if (!targetPath.startsWith(uploadRoot)) {
            throw new BadRequestException("Invalid file path detected.");
        }

        String sha256;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            try (InputStream is = file.getInputStream();
                 DigestInputStream dis = new DigestInputStream(is, md)) {
                Files.copy(dis, targetPath, StandardCopyOption.REPLACE_EXISTING);
            }
            sha256 = HexFormat.of().formatHex(md.digest());
        } catch (IOException | NoSuchAlgorithmException ex) {
            throw new IllegalStateException("Failed to store uploaded file safely.", ex);
        }

        return new StoredFile(sanitizedOriginal, storedFileName, detectedContentType, file.getSize(), sha256, targetPath);
    }

    public Path resolvePath(String storedFileName) {
        if (storedFileName == null || storedFileName.isBlank()) {
            throw new BadRequestException("Missing stored file reference.");
        }
        String clean = Paths.get(storedFileName).getFileName().toString();
        Path resolved = uploadRoot.resolve(clean).normalize();
        if (!resolved.startsWith(uploadRoot)) {
            throw new BadRequestException("Invalid file access path.");
        }
        return resolved;
    }

    public Resource loadAsResource(String storedFileName) {
        try {
            Path path = resolvePath(storedFileName);
            Resource resource = new UrlResource(path.toUri());
            if (resource.exists() && resource.isReadable()) {
                return resource;
            }
            throw new BadRequestException("Invoice file is not available on disk.");
        } catch (MalformedURLException ex) {
            throw new BadRequestException("Invalid file URL.");
        }
    }

    public void deleteQuietly(String storedFileName) {
        try {
            Path path = resolvePath(storedFileName);
            Files.deleteIfExists(path);
        } catch (Exception ex) {
            log.warn("Could not delete file {}: {}", storedFileName, ex.getMessage());
        }
    }

    private String extractExtension(String filename) {
        int idx = filename.lastIndexOf('.');
        if (idx < 0 || idx == filename.length() - 1) return "";
        return filename.substring(idx + 1).toLowerCase(Locale.ROOT);
    }

    private String detectAllowedMimeFromMagicBytes(byte[] h, int read, String ext) {
        if (read >= 4 && h[0] == '%' && h[1] == 'P' && h[2] == 'D' && h[3] == 'F') {
            return "application/pdf";
        }
        if (read >= 8
                && (h[0] & 0xFF) == 0x89 && h[1] == 'P' && h[2] == 'N' && h[3] == 'G'
                && h[4] == 0x0D && h[5] == 0x0A && h[6] == 0x1A && h[7] == 0x0A) {
            return "image/png";
        }
        if (read >= 3
                && (h[0] & 0xFF) == 0xFF && (h[1] & 0xFF) == 0xD8 && (h[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        // Reject spoofed/corrupt files
        log.warn("Rejected file with extension '{}' because magic bytes did not match PDF/PNG/JPEG", ext);
        return null;
    }

    public record StoredFile(
            String originalFileName,
            String storedFileName,
            String contentType,
            long fileSize,
            String sha256,
            Path path
    ) {}
}
