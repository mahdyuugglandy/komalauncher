package com.koma.cosmetics;

import net.minecraft.client.Minecraft;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Loads cosmetic profiles keyed by player UUID from:
 * 1) Local KOMA Launcher cache (<dataRoot>/koma-cosmetics/<uuid>.json) for instant offline play
 * 2) Existing Appwrite database (`cosmetics_profiles`) asynchronously for multiplayer visibility
 */
public class CosmeticSyncClient {
    private static final String APPWRITE_ENDPOINT = "https://sgp.cloud.appwrite.io/v1";
    private static final String APPWRITE_PROJECT_ID = "6b27c21f000868e9a7bc";
    private static final String APPWRITE_DATABASE_ID = "6b27c2cb0008f0845006";
    private static final String COSMETICS_COLLECTION = "cosmetics_profiles";
    private static final long CACHE_TTL_MS = 5 * 60 * 1000L; // 5 min TTL to prevent repeated downloads

    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<String, CacheEntry>();
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();
    private final ExecutorService executor = Executors.newFixedThreadPool(2);
    private final File cacheDir;
    private final File launcherCosmeticsDir;

    private static class CacheEntry {
        final CosmeticProfile profile;
        final long fetchedAt;

        CacheEntry(CosmeticProfile profile, long fetchedAt) {
            this.profile = profile;
            this.fetchedAt = fetchedAt;
        }
    }

    public CosmeticSyncClient() {
        File mcDir = Minecraft.getMinecraft().mcDataDir;
        this.cacheDir = new File(mcDir, "koma-cosmetics-cache");
        if (!this.cacheDir.exists()) {
            this.cacheDir.mkdirs();
        }
        // Standard KOMA Launcher shared folder (<dataRoot>/koma-cosmetics/)
        File appData = resolveKomaDataRoot();
        this.launcherCosmeticsDir = new File(appData, "koma-cosmetics");
    }

    private File resolveKomaDataRoot() {
        String custom = System.getProperty("koma.data.dir");
        if (custom != null && !custom.isEmpty()) {
            return new File(custom);
        }
        String appData = System.getenv("APPDATA");
        if (appData != null && !appData.isEmpty()) {
            return new File(appData, "KOMA-Launcher");
        }
        return new File(System.getProperty("user.home"), ".koma-launcher");
    }

    public CosmeticProfile getProfile(UUID playerUuid) {
        if (playerUuid == null) return null;
        final String key = playerUuid.toString().toLowerCase();
        long now = System.currentTimeMillis();

        CacheEntry existing = cache.get(key);
        if (existing != null && (now - existing.fetchedAt) < CACHE_TTL_MS) {
            return existing.profile;
        }

        if (inFlight.add(key)) {
            executor.submit(new Runnable() {
                @Override
                public void run() {
                    try {
                        CosmeticProfile resolved = loadLocalFile(new File(launcherCosmeticsDir, key + ".json"));
                        CosmeticProfile remote = fetchFromAppwrite(key);
                        if (remote != null) {
                            resolved = remote;
                            saveDiskCache(key, remote);
                        } else if (resolved == null) {
                            resolved = loadLocalFile(new File(cacheDir, key + ".json"));
                        }
                        if (resolved != null) {
                            cache.put(key, new CacheEntry(resolved, System.currentTimeMillis()));
                        } else {
                            // Cache negative lookup briefly so we don't spam Appwrite for non-KOMA players
                            cache.put(key, new CacheEntry(null, System.currentTimeMillis()));
                        }
                    } finally {
                        inFlight.remove(key);
                    }
                }
            });
        }
        return existing != null ? existing.profile : null;
    }

    private CosmeticProfile loadLocalFile(File file) {
        if (file == null || !file.isFile()) return null;
        BufferedReader reader = null;
        try {
            reader = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
            return KomaCosmeticsMod.GSON.fromJson(sb.toString(), CosmeticProfile.class);
        } catch (Exception ignored) {
            return null;
        } finally {
            try { if (reader != null) reader.close(); } catch (Exception ignored) {}
        }
    }

    private void saveDiskCache(String uuid, CosmeticProfile profile) {
        OutputStreamWriter writer = null;
        try {
            File out = new File(cacheDir, uuid + ".json");
            writer = new OutputStreamWriter(new FileOutputStream(out), StandardCharsets.UTF_8);
            writer.write(KomaCosmeticsMod.GSON.toJson(profile));
        } catch (Exception ignored) {
        } finally {
            try { if (writer != null) writer.close(); } catch (Exception ignored) {}
        }
    }

    private CosmeticProfile fetchFromAppwrite(String uuid) {
        String docId = uuid.replaceAll("[^a-z0-9]", "");
        if (docId.length() > 36) docId = docId.substring(0, 36);
        String urlStr = APPWRITE_ENDPOINT + "/databases/" + APPWRITE_DATABASE_ID
                + "/collections/" + COSMETICS_COLLECTION + "/documents/" + docId;
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(3500);
            conn.setReadTimeout(3500);
            conn.setRequestProperty("X-Appwrite-Project", APPWRITE_PROJECT_ID);
            conn.setRequestProperty("Accept", "application/json");
            if (conn.getResponseCode() != 200) {
                return null;
            }
            BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
            reader.close();
            CosmeticProfile.AppwriteDocWrapper doc = KomaCosmeticsMod.GSON.fromJson(
                    sb.toString(), CosmeticProfile.AppwriteDocWrapper.class);
            if (doc == null) return null;
            CosmeticProfile profile = new CosmeticProfile();
            profile.playerUuid = doc.playerUuid != null ? doc.playerUuid : uuid;
            profile.username = doc.username != null ? doc.username : "";
            profile.skinModel = doc.skinModel != null ? doc.skinModel : "Classic";
            profile.capeId = doc.capeId != null ? doc.capeId : "";
            profile.capeColor = doc.capeColor != null && !doc.capeColor.isEmpty() ? doc.capeColor : "#1E1033";
            profile.updatedAt = doc.updatedAt != null ? doc.updatedAt : "";
            if (doc.equippedJson != null && !doc.equippedJson.isEmpty()) {
                Map<String, CosmeticProfile.EquippedSlot> eq = KomaCosmeticsMod.GSON.fromJson(
                        doc.equippedJson, KomaCosmeticsMod.EQUIPPED_MAP_TYPE);
                if (eq != null) {
                    profile.equipped = eq;
                }
            }
            return profile;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
