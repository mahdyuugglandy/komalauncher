package com.koma.boombox.audio;

import com.koma.boombox.utils.SecurityValidator;

/**
 * Immutable-style track descriptor shared between GUI, audio engine, playlist, and relay sync.
 */
public class TrackInfo {
    public String url = "";
    public String title = "Unknown Track";
    public String artist = "Unknown Artist";
    public String artworkUrl = "";
    public long durationMs = 0L;
    public long addedAtMs = 0L;

    public TrackInfo() {}

    public TrackInfo(String url, String title, String artist, String artworkUrl, long durationMs) {
        this.url = url != null ? url : "";
        this.title = SecurityValidator.sanitizeText(title == null || title.isBlank() ? deriveTitleFromUrl(this.url) : title, 96);
        this.artist = SecurityValidator.sanitizeText(artist == null ? "" : artist, 64);
        this.artworkUrl = artworkUrl != null ? artworkUrl.trim() : "";
        this.durationMs = Math.max(0L, durationMs);
        this.addedAtMs = System.currentTimeMillis();
    }

    public static String deriveTitleFromUrl(String url) {
        if (url == null || url.isBlank()) return "Untitled Track";
        String clean = url;
        int q = clean.indexOf('?');
        if (q >= 0) clean = clean.substring(0, q);
        int slash = clean.lastIndexOf('/');
        String name = slash >= 0 && slash < clean.length() - 1 ? clean.substring(slash + 1) : clean;
        try {
            name = java.net.URLDecoder.decode(name, java.nio.charset.StandardCharsets.UTF_8);
        } catch (Exception ignored) {
        }
        int dot = name.lastIndexOf('.');
        if (dot > 0) name = name.substring(0, dot);
        name = name.replace('_', ' ').replace('-', ' ').trim();
        return name.isEmpty() ? "Stream Audio" : SecurityValidator.sanitizeText(name, 64);
    }

    public TrackInfo copy() {
        TrackInfo t = new TrackInfo(url, title, artist, artworkUrl, durationMs);
        t.addedAtMs = addedAtMs;
        return t;
    }
}
