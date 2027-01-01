package com.invoicegate.util;

import java.math.BigDecimal;
import java.util.Locale;

public final class NormalizationUtil {

    private NormalizationUtil() {}

    public static String normalizeVendorName(String value) {
        if (value == null) return null;
        String cleaned = value.trim()
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9\\s]", " ")
                .replaceAll("\\b(pty|ltd|limited|inc|incorporated|llc|llp|corp|corporation|co|pvt)\\b", " ")
                .replaceAll("\\s+", " ")
                .trim();
        return cleaned.isEmpty() ? null : cleaned;
    }

    public static String normalizeInvoiceNumber(String value) {
        if (value == null) return null;
        String cleaned = value.trim()
                .toUpperCase(Locale.ROOT)
                .replaceAll("[\\s\\-_/]", "");
        return cleaned.isEmpty() ? null : cleaned;
    }

    public static String safeTrim(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    public static boolean withinTolerance(BigDecimal a, BigDecimal b, BigDecimal tolerance) {
        if (a == null || b == null) return false;
        return a.subtract(b).abs().compareTo(tolerance) <= 0;
    }
}
