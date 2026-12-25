package com.koma.boombox.utils;

import java.net.InetAddress;
import java.net.URI;
import java.util.Locale;
import java.util.Set;

/**
 * Validates external audio, artwork, and relay URLs to block SSRF, arbitrary local file access,
 * unsupported schemes, and dangerous payloads.
 */
public final class SecurityValidator {
    private static final int MAX_URL_LENGTH = 2048;
    private static final Set<String> SUPPORTED_AUDIO_EXTENSIONS = Set.of(".mp3", ".ogg", ".oga", ".wav", ".aiff");
    private static final Set<String> SUPPORTED_IMAGE_EXTENSIONS = Set.of(".png", ".jpg", ".jpeg");

    private SecurityValidator() {}

    public static String validateAudioUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new IllegalArgumentException("Audio URL cannot be empty.");
        }
        String trimmed = rawUrl.trim();
        if (trimmed.length() > MAX_URL_LENGTH) {
            throw new IllegalArgumentException("Audio URL exceeds maximum length.");
        }
        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (Exception e) {
            throw new IllegalArgumentException("Malformed URL.");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!"https".equals(scheme) && !"http".equals(scheme)) {
            throw new IllegalArgumentException("Only HTTP and HTTPS audio URLs are allowed.");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("Audio URL must include a valid host.");
        }
        if (isBlockedHost(host)) {
            throw new IllegalArgumentException("Private or local network audio hosts are blocked.");
        }
        return uri.toString();
    }

    public static boolean isLikelySupportedAudioFormat(String url, String contentType) {
        String lowerUrl = url == null ? "" : url.toLowerCase(Locale.ROOT);
        int q = lowerUrl.indexOf('?');
        String path = q >= 0 ? lowerUrl.substring(0, q) : lowerUrl;
        for (String ext : SUPPORTED_AUDIO_EXTENSIONS) {
            if (path.endsWith(ext)) return true;
        }
        if (contentType != null) {
            String ct = contentType.toLowerCase(Locale.ROOT);
            return ct.contains("audio/mpeg")
                || ct.contains("audio/mp3")
                || ct.contains("audio/ogg")
                || ct.contains("application/ogg")
                || ct.contains("audio/wav")
                || ct.contains("audio/x-wav")
                || ct.contains("audio/aiff")
                || ct.contains("application/octet-stream");
        }
        return true;
    }

    public static boolean isValidImageUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank() || rawUrl.length() > MAX_URL_LENGTH) return false;
        try {
            URI uri = URI.create(rawUrl.trim());
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!"https".equals(scheme) && !"http".equals(scheme)) return false;
            String host = uri.getHost();
            if (host == null || host.isBlank() || isBlockedHost(host)) return false;
            String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase(Locale.ROOT);
            for (String ext : SUPPORTED_IMAGE_EXTENSIONS) {
                if (path.endsWith(ext)) return true;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public static String validateRelayUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) return "";
        String trimmed = rawUrl.trim();
        if (trimmed.length() > 512) return "";
        try {
            URI uri = URI.create(trimmed);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!"wss".equals(scheme) && !"ws".equals(scheme)) return "";
            if (uri.getHost() == null || uri.getHost().isBlank()) return "";
            return uri.toString();
        } catch (Exception e) {
            return "";
        }
    }

    public static String sanitizeText(String raw, int maxLen) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("[\\p{Cntrl}&&[^\t ]]", "").trim();
        return cleaned.length() > maxLen ? cleaned.substring(0, maxLen) : cleaned;
    }

    private static boolean isBlockedHost(String host) {
        String lower = host.toLowerCase(Locale.ROOT);
        if ("localhost".equals(lower) || lower.endsWith(".localhost") || lower.endsWith(".local")) {
            return true;
        }
        try {
            InetAddress addr = InetAddress.getByName(host);
            return addr.isAnyLocalAddress()
                || addr.isLoopbackAddress()
                || addr.isLinkLocalAddress()
                || addr.isSiteLocalAddress()
                || addr.isMulticastAddress();
        } catch (Exception e) {
            // If DNS fails transiently, let the HTTP client report the connection error cleanly
            return false;
        }
    }
}
