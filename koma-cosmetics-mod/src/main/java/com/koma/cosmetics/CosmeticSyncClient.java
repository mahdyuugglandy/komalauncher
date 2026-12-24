package com.koma.cosmetics;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;
import net.minecraft.client.entity.AbstractClientPlayer;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.util.ResourceLocation;

import javax.imageio.ImageIO;
import javax.imageio.spi.IIORegistry;
import javax.imageio.spi.ImageReaderSpi;
import java.awt.image.BufferedImage;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;

/**
 * Synchronizes KOMA Store & KOMA Clothes cosmetics in Minecraft 1.8.9 Forge.
 *
 * Compatible with Java 8 and Gson 2.2.4 (bundled with MC 1.8.9).
 * Priority order for resolving a player's cosmetics:
 * 1. Local launcher cache: <koma.data.dir>/koma-cosmetics/<uuid>.json
 * 2. Direct Appwrite `cosmetics_profiles` sync (works in multiplayer without a backend server)
 * 3. Optional backend game session API (/api/game/sync) if -Dkoma.game.ticket is supplied
 */
public class CosmeticSyncClient {
    private static final String DEFAULT_API_BASE = "https://mahdyuugglandy.github.io/komalauncher";
    private static final String DEFAULT_APPWRITE_ENDPOINT = "https://sgp.cloud.appwrite.io/v1";
    private static final String DEFAULT_APPWRITE_PROJECT = "6b27c21f000868e9a7bc";
    private static final String DEFAULT_APPWRITE_DB = "6b27c2cb0008f0845006";
    private static final String COSMETICS_COLLECTION = "cosmetics_profiles";

    private static final long LOCAL_RELOAD_MS = 2_000L;
    private static final long REMOTE_CACHE_TTL_MS = 10_000L;
    private static final long SYNC_INTERVAL_MS = 12_000L;
    private static final long HEARTBEAT_INTERVAL_MS = 60_000L;
    private static final long MISSING_ASSET_RETRY_MS = 5_000L;
    private static final long MANIFEST_CHECK_MS = 3_000L;

    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<String, CacheEntry>();
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();
    private final Map<String, ResourceLocation> capeTextureCache = new ConcurrentHashMap<String, ResourceLocation>();
    private final Map<String, Boolean> capeIsAtlasMap = new ConcurrentHashMap<String, Boolean>();
    private final Map<String, Long> missingCapeRetryAt = new ConcurrentHashMap<String, Long>();
    private final Map<String, String> manifestFileNames = new ConcurrentHashMap<String, String>();

    private final ExecutorService executor = Executors.newFixedThreadPool(2, new ThreadFactory() {
        @Override
        public Thread newThread(Runnable r) {
            Thread t = new Thread(r, "koma-cosmetics-189-io");
            t.setDaemon(true);
            return t;
        }
    });

    private final File cacheDir;
    private final File launcherCosmeticsDir;
    private final File launcherAssetsDir;
    private final String apiBase;
    private final String appwriteEndpoint;
    private final String appwriteProject;
    private final String appwriteDatabase;
    private final String configuredPlayerUuid;
    private final JsonParser jsonParser = new JsonParser();

    private volatile String sessionToken = null;
    private volatile String syncVersion = "";
    private volatile String currentServerKey = "lobby";
    private volatile long lastSyncMs = 0L;
    private volatile long lastHeartbeatMs = 0L;
    private volatile long lastManifestCheckMs = 0L;
    private volatile long manifestLastModified = -1L;
    private volatile boolean exchangeAttempted = false;

    private static class CacheEntry {
        final CosmeticProfile profile;
        final long fetchedAt;
        final long localFileModified;

        CacheEntry(CosmeticProfile profile, long fetchedAt, long localFileModified) {
            this.profile = profile;
            this.fetchedAt = fetchedAt;
            this.localFileModified = localFileModified;
        }
    }

    public CosmeticSyncClient() {
        File mcDir = Minecraft.getMinecraft().mcDataDir;
        this.cacheDir = new File(mcDir, "koma-cosmetics-cache");
        if (!this.cacheDir.exists()) {
            this.cacheDir.mkdirs();
        }
        File appData = resolveKomaDataRoot();
        this.launcherCosmeticsDir = new File(appData, "koma-cosmetics");
        this.launcherAssetsDir = new File(this.launcherCosmeticsDir, "assets");

        String configuredBase = propOrEnv("koma.api.base", "KOMA_API_BASE", DEFAULT_API_BASE);
        this.apiBase = configuredBase.replaceAll("/+$", "");
        this.appwriteEndpoint = propOrDefault("koma.appwrite.endpoint", DEFAULT_APPWRITE_ENDPOINT).replaceAll("/+$", "");
        this.appwriteProject = propOrDefault("koma.appwrite.project", DEFAULT_APPWRITE_PROJECT);
        this.appwriteDatabase = propOrDefault("koma.appwrite.database", DEFAULT_APPWRITE_DB);
        this.configuredPlayerUuid = normalizeUuid(System.getProperty("koma.player.uuid"));

        reloadManifestIfNeeded(true);
    }

    private static String propOrDefault(String key, String fallback) {
        String v = System.getProperty(key);
        return (v != null && v.trim().length() > 0) ? v.trim() : fallback;
    }

    private static String propOrEnv(String propKey, String envKey, String fallback) {
        String v = System.getProperty(propKey);
        if (v == null || v.trim().length() == 0) {
            v = System.getenv(envKey);
        }
        return (v != null && v.trim().length() > 0) ? v.trim() : fallback;
    }

    private File resolveKomaDataRoot() {
        String custom = System.getProperty("koma.data.dir");
        if (custom != null && custom.trim().length() > 0) {
            return new File(custom.trim());
        }
        String appData = System.getenv("APPDATA");
        if (appData != null && appData.trim().length() > 0) {
            return new File(appData, "KOMA-Launcher");
        }
        return new File(System.getProperty("user.home"), ".koma-launcher");
    }

    private static String normalizeUuid(String raw) {
        if (raw == null) return "";
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        if (clean.length() == 32 && clean.indexOf('-') < 0) {
            clean = clean.substring(0, 8) + "-" + clean.substring(8, 12) + "-"
                    + clean.substring(12, 16) + "-" + clean.substring(16, 20) + "-" + clean.substring(20);
        }
        try {
            return UUID.fromString(clean).toString().toLowerCase(Locale.ROOT);
        } catch (Exception ignored) {
            return "";
        }
    }

    public String resolvePlayerKey(AbstractClientPlayer player) {
        if (player == null) return "";
        Minecraft mc = Minecraft.getMinecraft();
        if (configuredPlayerUuid.length() > 0 && mc.thePlayer != null && player.getUniqueID().equals(mc.thePlayer.getUniqueID())) {
            return configuredPlayerUuid;
        }
        UUID uuid = player.getUniqueID();
        return uuid != null ? uuid.toString().toLowerCase(Locale.ROOT) : "";
    }

    public void setServerKey(String serverKey) {
        if (serverKey == null || serverKey.trim().length() == 0) {
            this.currentServerKey = "singleplayer";
        } else {
            this.currentServerKey = serverKey.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9.:/_-]", "");
        }
        this.syncVersion = "";
        this.lastSyncMs = 0L;
        triggerSyncIfDue(true);
    }

    public void ensureGameSession(final String playerUuid, final String playerName) {
        if (exchangeAttempted || sessionToken != null || playerUuid == null || playerUuid.length() == 0) {
            return;
        }
        String rawTicket = propOrEnv("koma.game.ticket", "KOMA_GAME_TICKET", "");
        if (rawTicket.length() == 0) {
            exchangeAttempted = true;
            return;
        }
        final String ticket = rawTicket.trim();
        try {
            System.clearProperty("koma.game.ticket");
        } catch (Exception ignored) {
        }
        exchangeAttempted = true;

        executor.submit(new Runnable() {
            @Override
            public void run() {
                exchangeTicket(ticket, playerUuid, playerName);
            }
        });
    }

    public void onClientTick() {
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.thePlayer != null) {
            String key = resolvePlayerKey(mc.thePlayer);
            if (key.length() > 0 && !exchangeAttempted) {
                ensureGameSession(key, mc.thePlayer.getName());
            }
        }
        if (sessionToken == null) return;
        long now = System.currentTimeMillis();
        if ((now - lastHeartbeatMs) >= HEARTBEAT_INTERVAL_MS) {
            lastHeartbeatMs = now;
            final String uuid = mc.thePlayer != null ? resolvePlayerKey(mc.thePlayer) : "";
            final String name = mc.thePlayer != null ? mc.thePlayer.getName() : "";
            executor.submit(new Runnable() {
                @Override
                public void run() {
                    sendHeartbeat(uuid, name);
                }
            });
        }
        triggerSyncIfDue(false);
    }

    public void triggerSyncIfDue(boolean force) {
        if (sessionToken == null) return;
        long now = System.currentTimeMillis();
        if (!force && (now - lastSyncMs) < SYNC_INTERVAL_MS) {
            return;
        }
        lastSyncMs = now;
        executor.submit(new Runnable() {
            @Override
            public void run() {
                syncMultiplayerProfiles();
            }
        });
    }

    public CosmeticProfile getProfile(AbstractClientPlayer player) {
        String key = resolvePlayerKey(player);
        return getProfileByKey(key);
    }

    public CosmeticProfile getProfile(UUID playerUuid) {
        if (playerUuid == null) return null;
        return getProfileByKey(playerUuid.toString().toLowerCase(Locale.ROOT));
    }

    private CosmeticProfile getProfileByKey(final String key) {
        if (key == null || key.length() == 0) return null;
        long now = System.currentTimeMillis();
        final boolean isLocal = configuredPlayerUuid.length() > 0 && key.equals(configuredPlayerUuid);

        CacheEntry existing = cache.get(key);
        long ttl = isLocal ? LOCAL_RELOAD_MS : REMOTE_CACHE_TTL_MS;
        if (existing != null && (now - existing.fetchedAt) < ttl) {
            return existing.profile;
        }

        // Fast-path check for launcher-written local JSON file
        File localFile = new File(launcherCosmeticsDir, key + ".json");
        if (localFile.isFile()) {
            long mod = localFile.lastModified();
            if (existing == null || existing.localFileModified != mod) {
                CosmeticProfile loaded = loadLocalFile(localFile);
                if (loaded != null) {
                    applyCapeSlotFromEquipped(loaded);
                    cache.put(key, new CacheEntry(loaded, now, mod));
                    return loaded;
                }
            }
        }

        if (inFlight.add(key)) {
            executor.submit(new Runnable() {
                @Override
                public void run() {
                    try {
                        CosmeticProfile resolved = existingProfileOrDisk(key);
                        long localMod = 0L;
                        File lf = new File(launcherCosmeticsDir, key + ".json");
                        if (lf.isFile()) {
                            localMod = lf.lastModified();
                            CosmeticProfile local = loadLocalFile(lf);
                            if (local != null) {
                                applyCapeSlotFromEquipped(local);
                                resolved = local;
                            }
                        }

                        CosmeticProfile remote = sessionToken != null ? fetchPlayerFromSession(key) : null;
                        if (remote == null) {
                            remote = fetchFromAppwrite(key);
                        }
                        if (remote != null) {
                            applyCapeSlotFromEquipped(remote);
                            // Keep newer local edits when timestamps are available
                            boolean keepLocal = isLocal && resolved != null
                                    && resolved.updatedAt != null && resolved.updatedAt.length() > 0
                                    && remote.updatedAt != null && resolved.updatedAt.compareTo(remote.updatedAt) > 0;
                            if (!keepLocal) {
                                resolved = remote;
                                saveDiskCache(key, remote);
                            }
                        }
                        cache.put(key, new CacheEntry(resolved, System.currentTimeMillis(), localMod));
                    } finally {
                        inFlight.remove(key);
                    }
                }
            });
        }
        return existing != null ? existing.profile : null;
    }

    private CosmeticProfile existingProfileOrDisk(String key) {
        CacheEntry entry = cache.get(key);
        if (entry != null && entry.profile != null) {
            return entry.profile;
        }
        CosmeticProfile disk = loadLocalFile(new File(cacheDir, key + ".json"));
        if (disk != null) {
            applyCapeSlotFromEquipped(disk);
        }
        return disk;
    }

    public ResourceLocation getOrLoadCapeTexture(String capeId) {
        if (capeId == null || capeId.trim().length() == 0) return null;
        String cleanA = sanitizeLauncherAssetId(capeId);
        ResourceLocation cached = capeTextureCache.get(cleanA);
        if (cached != null) return cached;

        long now = System.currentTimeMillis();
        Long retryAt = missingCapeRetryAt.get(cleanA);
        if (retryAt != null && now < retryAt.longValue()) {
            return null;
        }

        reloadManifestIfNeeded(false);
        File pngFile = findCapePngFile(capeId);
        if (pngFile == null || !pngFile.isFile()) {
            missingCapeRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            return null;
        }

        FileInputStream fis = null;
        try {
            fis = new FileInputStream(pngFile);
            BufferedImage img = ImageIO.read(fis);
            if (img == null) {
                System.err.println("[KOMA Cosmetics] Could not decode cape image: " + pngFile.getAbsolutePath());
                missingCapeRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
                return null;
            }
            int w = img.getWidth();
            int h = img.getHeight();
            boolean isAtlas = w > 0 && h > 0 && Math.abs((w / (float) h) - 2.0f) < 0.08f;
            DynamicTexture texture = new DynamicTexture(img);
            String regKey = ("koma_cape_" + cleanA).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
            ResourceLocation loc = Minecraft.getMinecraft().getTextureManager().getDynamicTextureLocation(regKey, texture);
            capeTextureCache.put(cleanA, loc);
            capeIsAtlasMap.put(cleanA, Boolean.valueOf(isAtlas));
            missingCapeRetryAt.remove(cleanA);
            return loc;
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed loading cape PNG " + pngFile.getName() + ": " + e.getMessage());
            missingCapeRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            return null;
        } finally {
            try { if (fis != null) fis.close(); } catch (Exception ignored) {}
        }
    }

    public boolean isStandardCapeAtlas(String capeId) {
        if (capeId == null || capeId.trim().length() == 0) return false;
        Boolean v = capeIsAtlasMap.get(sanitizeLauncherAssetId(capeId));
        return v != null && v.booleanValue();
    }

    private static volatile boolean webpSpiChecked = false;

    private static void ensureWebpSpiRegistered() {
        if (webpSpiChecked) return;
        webpSpiChecked = true;
        try {
            Class<?> spiClass = Class.forName("com.twelvemonkeys.imageio.plugins.webp.WebPImageReaderSpi");
            Object spi = spiClass.getDeclaredConstructor().newInstance();
            if (spi instanceof ImageReaderSpi) {
                IIORegistry.getDefaultInstance().registerServiceProvider((ImageReaderSpi) spi);
            }
        } catch (Throwable ignored) {
        }
    }

    private File decodeWebpCapeToPng(File webpFile, File pngOut) {
        try {
            ensureWebpSpiRegistered();
            BufferedImage img = ImageIO.read(webpFile);
            if (img == null) return null;
            File tmp = new File(pngOut.getParentFile(), pngOut.getName() + ".tmp");
            if (ImageIO.write(img, "png", tmp) && tmp.isFile() && tmp.length() > 0L) {
                if (pngOut.exists()) pngOut.delete();
                if (tmp.renameTo(pngOut)) return pngOut;
            }
            if (tmp.exists()) tmp.delete();
        } catch (Throwable ignored) {
        }
        return null;
    }

    private File findCapePngFile(String rawId) {
        String c1 = sanitizeLauncherAssetId(rawId);
        String c2 = sanitizeLegacyId(rawId);
        String fromManifestRaw = manifestFileNames.get(rawId);
        String fromManifestClean = manifestFileNames.get(c1);
        String[] candidates = new String[]{
                fromManifestRaw != null ? fromManifestRaw : "",
                fromManifestClean != null ? fromManifestClean : "",
                c1 + ".png",
                c2 + ".png",
                rawId + ".png"
        };
        for (int i = 0; i < candidates.length; i++) {
            String name = candidates[i];
            if (name == null || name.trim().length() == 0) continue;
            String lower = name.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".webp")) {
                File sibling = new File(launcherAssetsDir, name.substring(0, name.length() - 5) + ".png");
                if (sibling.isFile() && sibling.length() > 0L) return sibling;
                File webp = new File(launcherAssetsDir, name);
                if (webp.isFile() && webp.length() > 0L) {
                    File decoded = decodeWebpCapeToPng(webp, sibling);
                    if (decoded != null) return decoded;
                }
                continue;
            }
            if (!lower.endsWith(".png")) continue;
            File f = new File(launcherAssetsDir, name);
            if (f.isFile() && f.length() > 0L) return f;
        }
        String[] webpCandidates = new String[]{c1 + ".webp", c2 + ".webp", rawId + ".webp"};
        for (int i = 0; i < webpCandidates.length; i++) {
            File wf = new File(launcherAssetsDir, webpCandidates[i]);
            if (wf.isFile() && wf.length() > 0L) {
                File decoded = decodeWebpCapeToPng(wf, new File(launcherAssetsDir, c1 + ".png"));
                if (decoded != null) return decoded;
            }
        }
        return null;
    }

    private void reloadManifestIfNeeded(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && (now - lastManifestCheckMs) < MANIFEST_CHECK_MS) {
            return;
        }
        lastManifestCheckMs = now;
        File mf = new File(launcherAssetsDir, "manifest.json");
        if (!mf.isFile()) return;
        long mod = mf.lastModified();
        if (!force && mod == manifestLastModified) return;

        InputStreamReader reader = null;
        try {
            reader = new InputStreamReader(new FileInputStream(mf), StandardCharsets.UTF_8);
            JsonElement parsed = jsonParser.parse(reader);
            if (!parsed.isJsonObject()) return;
            JsonObject root = parsed.getAsJsonObject();
            manifestFileNames.clear();
            for (Map.Entry<String, JsonElement> entry : root.entrySet()) {
                if (entry.getValue() == null || !entry.getValue().isJsonObject()) continue;
                JsonObject val = entry.getValue().getAsJsonObject();
                if (val.has("fileName") && !val.get("fileName").isJsonNull()) {
                    String fn = val.get("fileName").getAsString();
                    if (fn != null && fn.trim().length() > 0) {
                        manifestFileNames.put(entry.getKey(), fn.trim());
                    }
                }
            }
            manifestLastModified = mod;
            missingCapeRetryAt.clear();
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed reading manifest.json: " + e.getMessage());
        } finally {
            try { if (reader != null) reader.close(); } catch (Exception ignored) {}
        }
    }

    public void shutdown() {
        final String token = sessionToken;
        sessionToken = null;
        if (token != null) {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apiBase + "/api/game/session/end");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(2500);
                conn.setReadTimeout(2500);
                conn.setRequestProperty("X-Koma-Game-Session", token);
                conn.getResponseCode();
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        executor.shutdownNow();
    }

    private CosmeticProfile fetchFromAppwrite(String playerUuid) {
        String docId = uuidToDocId(playerUuid);
        if (docId.length() == 0 || appwriteEndpoint.length() == 0 || appwriteProject.length() == 0) {
            return null;
        }
        HttpURLConnection conn = null;
        try {
            String urlStr = appwriteEndpoint + "/databases/" + appwriteDatabase
                    + "/collections/" + COSMETICS_COLLECTION + "/documents/" + docId;
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4500);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("X-Appwrite-Project", appwriteProject);
            int code = conn.getResponseCode();
            if (code != 200) {
                return null;
            }
            JsonElement parsed = jsonParser.parse(readResponse(conn));
            if (!parsed.isJsonObject()) return null;
            JsonObject doc = parsed.getAsJsonObject();

            CosmeticProfile p = new CosmeticProfile();
            p.playerUuid = jsonStr(doc, "playerUuid", playerUuid).toLowerCase(Locale.ROOT);
            p.username = jsonStr(doc, "username", "");
            p.skinModel = jsonStr(doc, "skinModel", "Classic");
            p.capeId = jsonStr(doc, "capeId", "");
            p.capeColor = jsonStr(doc, "capeColor", "#1E1033");
            p.updatedAt = jsonStr(doc, "updatedAt", "");
            String eqRaw = jsonStr(doc, "equippedJson", "{}");
            try {
                JsonElement eqParsed = jsonParser.parse(eqRaw);
                if (eqParsed.isJsonObject()) {
                    JsonObject eqObj = eqParsed.getAsJsonObject();
                    for (Map.Entry<String, JsonElement> entry : eqObj.entrySet()) {
                        if (entry.getValue() == null || !entry.getValue().isJsonObject()) continue;
                        CosmeticProfile.EquippedSlot slot = KomaCosmeticsMod.GSON.fromJson(
                                entry.getValue(), CosmeticProfile.EquippedSlot.class);
                        if (slot != null && slot.resolveId().length() > 0) {
                            p.equipped.put(entry.getKey(), slot);
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            return p;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void exchangeTicket(String ticket, String playerUuid, String playerName) {
        HttpURLConnection conn = null;
        try {
            JsonObject payload = new JsonObject();
            payload.addProperty("ticket", ticket);
            payload.addProperty("playerUuid", playerUuid);
            payload.addProperty("playerName", playerName != null ? playerName : "");
            payload.addProperty("serverKey", currentServerKey);

            conn = openJsonPost(apiBase + "/api/game/session/exchange", payload.toString(), null);
            if (conn.getResponseCode() != 200) {
                return;
            }
            String body = readResponse(conn);
            CosmeticProfile.ExchangeResponse res = KomaCosmeticsMod.GSON.fromJson(body, CosmeticProfile.ExchangeResponse.class);
            if (res != null && res.ok && res.sessionToken != null && res.sessionToken.length() > 0) {
                this.sessionToken = res.sessionToken;
                this.lastHeartbeatMs = System.currentTimeMillis();

                CosmeticProfile self = new CosmeticProfile();
                self.userId = res.userId != null ? res.userId : "";
                self.komaUsername = res.username != null ? res.username : "";
                self.playerUuid = res.playerUuid != null ? res.playerUuid.toLowerCase(Locale.ROOT) : playerUuid.toLowerCase(Locale.ROOT);
                self.username = res.playerName != null ? res.playerName : playerName;
                self.profileVersion = res.profileVersion;
                if (res.equipped != null) self.equipped = res.equipped;
                applyCapeSlotFromEquipped(self);
                cache.put(self.playerUuid, new CacheEntry(self, System.currentTimeMillis(), 0L));
                saveDiskCache(self.playerUuid, self);

                syncMultiplayerProfiles();
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void sendHeartbeat(String playerUuid, String playerName) {
        String token = sessionToken;
        if (token == null) return;
        HttpURLConnection conn = null;
        try {
            JsonObject payload = new JsonObject();
            if (playerUuid != null && playerUuid.length() > 0) payload.addProperty("playerUuid", playerUuid);
            if (playerName != null && playerName.length() > 0) payload.addProperty("playerName", playerName);
            payload.addProperty("serverKey", currentServerKey);
            conn = openJsonPost(apiBase + "/api/game/session/heartbeat", payload.toString(), token);
            if (conn.getResponseCode() == 401) {
                sessionToken = null;
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void syncMultiplayerProfiles() {
        String token = sessionToken;
        if (token == null) return;
        HttpURLConnection conn = null;
        try {
            String qs = "serverKey=" + URLEncoder.encode(currentServerKey, "UTF-8");
            if (syncVersion != null && syncVersion.length() > 0) {
                qs += "&since=" + URLEncoder.encode(syncVersion, "UTF-8");
            }
            URL url = new URL(apiBase + "/api/game/sync?" + qs);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4000);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("X-Koma-Game-Session", token);

            int code = conn.getResponseCode();
            if (code == 401) {
                sessionToken = null;
                return;
            }
            if (code != 200) return;

            String body = readResponse(conn);
            CosmeticProfile.SyncResponse res = KomaCosmeticsMod.GSON.fromJson(body, CosmeticProfile.SyncResponse.class);
            if (res == null || !res.ok) return;
            if (res.syncVersion != null) {
                this.syncVersion = res.syncVersion;
            }
            if (res.unchanged || res.players == null) return;

            long now = System.currentTimeMillis();
            for (CosmeticProfile.SyncPlayer p : res.players) {
                if (p == null || p.playerUuid == null || p.playerUuid.length() == 0) continue;
                String key = p.playerUuid.toLowerCase(Locale.ROOT);
                CosmeticProfile profile = new CosmeticProfile();
                profile.userId = p.userId != null ? p.userId : "";
                profile.komaUsername = p.komaUsername != null ? p.komaUsername : "";
                profile.playerUuid = key;
                profile.username = p.playerName != null ? p.playerName : "";
                profile.identityMode = p.identityMode != null ? p.identityMode : "koma_session_uuid";
                profile.profileVersion = p.profileVersion;
                profile.updatedAt = p.updatedAt != null ? p.updatedAt : "";
                if (p.equipped != null) profile.equipped = p.equipped;
                applyCapeSlotFromEquipped(profile);
                cache.put(key, new CacheEntry(profile, now, 0L));
                saveDiskCache(key, profile);
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private CosmeticProfile fetchPlayerFromSession(String uuid) {
        String token = sessionToken;
        if (token == null) return null;
        HttpURLConnection conn = null;
        try {
            URL url = new URL(apiBase + "/api/game/players/" + URLEncoder.encode(uuid, "UTF-8") + "/cosmetics");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(3500);
            conn.setReadTimeout(3500);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("X-Koma-Game-Session", token);
            if (conn.getResponseCode() != 200) return null;
            CosmeticProfile.SyncPlayer p = KomaCosmeticsMod.GSON.fromJson(
                    readResponse(conn), CosmeticProfile.SyncPlayer.class);
            if (p == null || p.playerUuid == null || p.playerUuid.length() == 0) return null;
            CosmeticProfile profile = new CosmeticProfile();
            profile.playerUuid = p.playerUuid.toLowerCase(Locale.ROOT);
            profile.userId = p.userId != null ? p.userId : "";
            profile.username = p.playerName != null ? p.playerName : "";
            profile.komaUsername = p.komaUsername != null ? p.komaUsername : "";
            profile.profileVersion = p.profileVersion;
            if (p.equipped != null) profile.equipped = p.equipped;
            applyCapeSlotFromEquipped(profile);
            return profile;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void applyCapeSlotFromEquipped(CosmeticProfile profile) {
        if (profile == null || profile.equipped == null) return;
        CosmeticProfile.EquippedSlot capeSlot = profile.equipped.get("capes");
        if (capeSlot != null && capeSlot.resolveId().length() > 0) {
            if (profile.capeId == null || profile.capeId.length() == 0) {
                profile.capeId = capeSlot.resolveId();
            }
            if ((profile.capeColor == null || profile.capeColor.length() == 0)
                    && capeSlot.primaryColor != null && capeSlot.primaryColor.length() > 0) {
                profile.capeColor = capeSlot.primaryColor;
            }
        }
    }

    private HttpURLConnection openJsonPost(String urlStr, String jsonBody, String gameSessionToken) throws Exception {
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(4000);
        conn.setReadTimeout(4000);
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/json");
        conn.setRequestProperty("Accept", "application/json");
        if (gameSessionToken != null && gameSessionToken.length() > 0) {
            conn.setRequestProperty("X-Koma-Game-Session", gameSessionToken);
        }
        OutputStream os = conn.getOutputStream();
        os.write(jsonBody.getBytes(StandardCharsets.UTF_8));
        os.flush();
        os.close();
        return conn;
    }

    private String readResponse(HttpURLConnection conn) throws Exception {
        BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = reader.readLine()) != null) {
            sb.append(line);
        }
        reader.close();
        return sb.toString();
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

    private static String jsonStr(JsonObject obj, String key, String fallback) {
        if (obj == null || !obj.has(key) || obj.get(key).isJsonNull()) return fallback;
        try {
            return obj.get(key).getAsString();
        } catch (Exception e) {
            return fallback;
        }
    }

    private static String uuidToDocId(String uuid) {
        if (uuid == null) return "";
        String clean = uuid.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        return clean.length() > 36 ? clean.substring(0, 36) : clean;
    }

    private static String sanitizeLauncherAssetId(String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim().replaceAll("[^a-zA-Z0-9_-]", "_");
        return cleaned.length() > 96 ? cleaned.substring(0, 96) : cleaned;
    }

    private static String sanitizeLegacyId(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9._-]", "");
    }
}
