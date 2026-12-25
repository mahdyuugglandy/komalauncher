package com.koma.boombox.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.koma.boombox.audio.TrackInfo;
import com.koma.boombox.utils.BoomboxLogger;
import com.koma.boombox.utils.SecurityValidator;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Persistent JSON configuration, relay connection settings, playlist, and recently played history.
 * Stored in <mcDir>/config/koma_boombox.json.
 */
public class BoomboxConfig {
    public static final String DEFAULT_RELAY_URL = "wss://koma-boombox-relay.onrender.com";

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final int MAX_RECENT = 20;
    private static final int MAX_PLAYLIST = 100;

    // Relay & connection management settings
    public boolean relayEnabled = true;
    public String relayUrl = DEFAULT_RELAY_URL;
    public int heartbeatIntervalSec = 45;
    public boolean reconnectEnabled = true;
    public int maxReconnectDelaySec = 60;
    public int connectionTimeoutSec = 10;
    public boolean debugLogging = false;

    // Audio & UI settings
    public double maxAudioDistance = 32.0;
    public float defaultVolume = 0.7f;
    public boolean enable3DAudio = true;
    public boolean enableAnimations = true;
    public int maxSimultaneousBoomboxes = 4;
    public boolean enableArtworkCache = true;
    public int maxArtworkCacheItems = 48;
    public List<TrackInfo> playlist = new ArrayList<>();
    public List<TrackInfo> recentlyPlayed = new ArrayList<>();

    private transient File configFile;

    public static BoomboxConfig load(File configDir) {
        if (configDir != null) configDir.mkdirs();
        File file = new File(configDir != null ? configDir : new File("config"), "koma_boombox.json");
        BoomboxConfig cfg = null;
        if (file.isFile()) {
            try (InputStreamReader r = new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8)) {
                cfg = GSON.fromJson(r, BoomboxConfig.class);
            } catch (Exception e) {
                BoomboxLogger.warn("Failed reading config, using defaults: " + e.getMessage());
            }
        }
        if (cfg == null) {
            cfg = new BoomboxConfig();
        }
        cfg.configFile = file;
        cfg.sanitize();
        cfg.save();
        BoomboxLogger.setDebugEnabled(cfg.debugLogging);
        return cfg;
    }

    public static boolean isPlaceholderUrl(String url) {
        if (url == null || url.isBlank()) return false;
        return url.toLowerCase(Locale.ROOT).contains("your-render-service.onrender.com");
    }

    public void sanitize() {
        if (relayUrl == null || relayUrl.isBlank() || isPlaceholderUrl(relayUrl)) {
            relayUrl = DEFAULT_RELAY_URL;
        } else {
            String validated = SecurityValidator.validateRelayUrl(relayUrl);
            relayUrl = validated.isEmpty() ? DEFAULT_RELAY_URL : validated;
        }
        heartbeatIntervalSec = Math.max(30, Math.min(60, heartbeatIntervalSec));
        maxReconnectDelaySec = Math.max(5, Math.min(60, maxReconnectDelaySec));
        connectionTimeoutSec = Math.max(3, Math.min(30, connectionTimeoutSec));

        maxAudioDistance = Math.max(4.0, Math.min(96.0, maxAudioDistance));
        defaultVolume = Math.max(0f, Math.min(1f, defaultVolume));
        maxSimultaneousBoomboxes = Math.max(1, Math.min(12, maxSimultaneousBoomboxes));
        maxArtworkCacheItems = Math.max(0, Math.min(200, maxArtworkCacheItems));
        if (playlist == null) playlist = new ArrayList<>();
        if (recentlyPlayed == null) recentlyPlayed = new ArrayList<>();
        BoomboxLogger.setDebugEnabled(debugLogging);
    }

    public synchronized void addToPlaylist(TrackInfo track) {
        if (track == null || track.url == null || track.url.isBlank()) return;
        playlist.removeIf(t -> t != null && track.url.equals(t.url));
        playlist.add(0, track.copy());
        while (playlist.size() > MAX_PLAYLIST) {
            playlist.remove(playlist.size() - 1);
        }
        save();
    }

    public synchronized void removeFromPlaylist(String url) {
        if (url == null) return;
        playlist.removeIf(t -> t != null && url.equals(t.url));
        save();
    }

    public synchronized void recordRecentlyPlayed(TrackInfo track) {
        if (track == null || track.url == null || track.url.isBlank()) return;
        recentlyPlayed.removeIf(t -> t != null && track.url.equals(t.url));
        TrackInfo entry = track.copy();
        entry.addedAtMs = System.currentTimeMillis();
        recentlyPlayed.add(0, entry);
        while (recentlyPlayed.size() > MAX_RECENT) {
            recentlyPlayed.remove(recentlyPlayed.size() - 1);
        }
        save();
    }

    public synchronized void save() {
        if (configFile == null) return;
        try {
            File parent = configFile.getParentFile();
            if (parent != null) parent.mkdirs();
            File tmp = new File(parent, configFile.getName() + ".tmp");
            try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(tmp), StandardCharsets.UTF_8)) {
                GSON.toJson(this, w);
            }
            try {
                Files.move(tmp.toPath(), configFile.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (Exception fallback) {
                Files.move(tmp.toPath(), configFile.toPath(), StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception e) {
            BoomboxLogger.warn("Failed saving config: " + e.getMessage());
        }
    }
}
