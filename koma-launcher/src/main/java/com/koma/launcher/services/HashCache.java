package com.koma.launcher.services;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.koma.launcher.utils.FileUtils;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Persistent local SHA-256 cache keyed by normalized relative path, file size, and lastModifiedMillis.
 * Prevents re-hashing unchanged files on every startup while guaranteeing immediate re-verification
 * whenever a file changes size or timestamp.
 */
public final class HashCache {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static final class CacheEntry {
        public long size;
        public long lastModifiedMillis;
        public String sha256;

        public CacheEntry() {
        }

        public CacheEntry(long size, long lastModifiedMillis, String sha256) {
            this.size = size;
            this.lastModifiedMillis = lastModifiedMillis;
            this.sha256 = sha256;
        }
    }

    private final Path cacheFile;
    private final Map<String, CacheEntry> entries = new ConcurrentHashMap<>();
    private volatile boolean dirty = false;

    public HashCache(Path cacheFile) {
        this.cacheFile = cacheFile;
        load();
    }

    private void load() {
        try {
            if (!Files.isRegularFile(cacheFile)) return;
            String raw = Files.readString(cacheFile);
            Map<String, CacheEntry> parsed = JsonUtils.mapper().readValue(
                raw,
                new TypeReference<LinkedHashMap<String, CacheEntry>>() {}
            );
            if (parsed != null) {
                entries.putAll(parsed);
            }
        } catch (Exception ignored) {
            entries.clear();
        }
    }

    public String getOrComputeSha256(String relativeKey, Path file, boolean forceRehash) throws IOException {
        if (!Files.isRegularFile(file)) {
            throw new IOException("File missing: " + file);
        }
        String key = relativeKey.replace('\\', '/').trim();
        long size = Files.size(file);
        long mtime = Files.getLastModifiedTime(file).toMillis();

        if (!forceRehash) {
            CacheEntry cached = entries.get(key);
            if (cached != null
                && cached.size == size
                && cached.lastModifiedMillis == mtime
                && cached.sha256 != null
                && !cached.sha256.isBlank()) {
                return cached.sha256;
            }
        }

        String digest = HashUtils.sha256(file).toLowerCase(Locale.ROOT);
        entries.put(key, new CacheEntry(size, mtime, digest));
        dirty = true;
        return digest;
    }

    public void put(String relativeKey, Path file, String sha256) {
        try {
            if (!Files.isRegularFile(file)) return;
            long size = Files.size(file);
            long mtime = Files.getLastModifiedTime(file).toMillis();
            entries.put(relativeKey.replace('\\', '/').trim(), new CacheEntry(size, mtime, sha256.toLowerCase(Locale.ROOT)));
            dirty = true;
        } catch (IOException ignored) {
        }
    }

    public void remove(String relativeKey) {
        if (entries.remove(relativeKey.replace('\\', '/').trim()) != null) {
            dirty = true;
        }
    }

    public void saveIfDirty() {
        if (!dirty) return;
        try {
            Map<String, CacheEntry> snapshot = new LinkedHashMap<>(entries);
            FileUtils.writeStringAtomic(cacheFile, JsonUtils.toJson(snapshot));
            dirty = false;
        } catch (IOException ignored) {
        }
    }
}
