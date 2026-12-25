package com.koma.cosmetics;

import com.google.gson.JsonArray;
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
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.ByteArrayInputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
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
 *
 * Also downloads and caches missing cape textures (PNG/WebP), custom mcjson 3D models,
 * and per-face model PNG/WebP textures from the public catalog and Appwrite profile URLs.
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
    private static final long MAX_ASSET_BYTES = 8L * 1024L * 1024L;

    public static final class CatalogItem {
        public final String id;
        public final String name;
        public final String slot;
        public final String attachment;
        public final String primaryColor;
        public final String secondaryColor;
        public final String accentColor;
        public final String modelUrl;
        public final String imageUrl;
        public final String modelFormat;
        public final boolean animated;
        public final Map<String, String> modelTextures;

        public CatalogItem(
                String id, String name, String slot, String attachment,
                String primaryColor, String secondaryColor, String accentColor,
                String modelUrl, String imageUrl, String modelFormat, boolean animated,
                Map<String, String> modelTextures
        ) {
            this.id = id;
            this.name = name;
            this.slot = slot;
            this.attachment = attachment;
            this.primaryColor = primaryColor;
            this.secondaryColor = secondaryColor;
            this.accentColor = accentColor;
            this.modelUrl = modelUrl;
            this.imageUrl = imageUrl;
            this.modelFormat = modelFormat;
            this.animated = animated;
            this.modelTextures = modelTextures != null ? modelTextures : new HashMap<String, String>();
        }
    }

    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<String, CacheEntry>();
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();
    private final Set<String> assetDownloadsInFlight = ConcurrentHashMap.newKeySet();
    private final Map<String, ResourceLocation> capeTextureCache = new ConcurrentHashMap<String, ResourceLocation>();
    private final Map<String, Boolean> capeIsAtlasMap = new ConcurrentHashMap<String, Boolean>();
    private final Map<String, Long> missingCapeRetryAt = new ConcurrentHashMap<String, Long>();
    private final Map<String, ResourceLocation> modelTextureCache = new ConcurrentHashMap<String, ResourceLocation>();
    private final Map<String, Long> missingModelTexRetryAt = new ConcurrentHashMap<String, Long>();
    private final Map<ResourceLocation, Boolean> hiResTextures = new ConcurrentHashMap<ResourceLocation, Boolean>();
    private final Map<String, JsonObject> modelCache = new ConcurrentHashMap<String, JsonObject>();
    private final Map<String, Long> missingModelRetryAt = new ConcurrentHashMap<String, Long>();
    private final Map<String, CatalogItem> catalogMap = new ConcurrentHashMap<String, CatalogItem>();
    private final Map<String, String> manifestFileNames = new ConcurrentHashMap<String, String>();
    private final Map<String, String> manifestFileNamesLower = new ConcurrentHashMap<String, String>();
    private final Set<String> loggedDiagnostics = ConcurrentHashMap.newKeySet();

    private final ExecutorService executor = Executors.newFixedThreadPool(3, new ThreadFactory() {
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
    private final File modelTexDir;
    private final String apiBase;
    private final String appwriteEndpoint;
    private final String appwriteProject;
    private final String appwriteDatabase;
    private final String configuredPlayerUuid;

    private volatile String sessionToken = null;
    private volatile String syncVersion = "";
    private volatile String currentServerKey = "lobby";
    private volatile long lastSyncMs = 0L;
    private volatile long lastHeartbeatMs = 0L;
    private volatile long lastManifestCheckMs = 0L;
    private volatile long manifestLastModified = -1L;
    private volatile boolean exchangeAttempted = false;
    private volatile boolean catalogFetchStarted = false;
    private volatile ResourceLocation whiteTextureId = null;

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
        this.modelTexDir = new File(this.launcherAssetsDir, "model-tex");
        if (!this.launcherAssetsDir.exists()) {
            this.launcherAssetsDir.mkdirs();
        }
        if (!this.modelTexDir.exists()) {
            this.modelTexDir.mkdirs();
        }

        String configuredBase = propOrEnv("koma.api.base", "KOMA_API_BASE", DEFAULT_API_BASE);
        this.apiBase = configuredBase.replaceAll("/+$", "");
        this.appwriteEndpoint = propOrDefault("koma.appwrite.endpoint", DEFAULT_APPWRITE_ENDPOINT).replaceAll("/+$", "");
        this.appwriteProject = propOrDefault("koma.appwrite.project", DEFAULT_APPWRITE_PROJECT);
        this.appwriteDatabase = propOrDefault("koma.appwrite.database", DEFAULT_APPWRITE_DB);
        this.configuredPlayerUuid = normalizeUuid(System.getProperty("koma.player.uuid"));

        ensureWebpSpiRegistered();
        reloadManifestIfNeeded(true);
        ensureCatalogLoadedAsync();
        File[] existingAssets = this.launcherAssetsDir.listFiles();
        int assetCount = existingAssets != null ? existingAssets.length : 0;
        System.out.println("[KOMA Cosmetics] 1.8.9 sync initialized | dataDir=" + this.launcherCosmeticsDir.getAbsolutePath()
                + " | assets=" + assetCount + " | manifestEntries=" + this.manifestFileNames.size()
                + " | configuredUuid=" + (this.configuredPlayerUuid.length() > 0 ? this.configuredPlayerUuid : "(auto)"));
    }

    private void logOnce(String key, String message) {
        if (loggedDiagnostics.add(key)) {
            System.err.println("[KOMA Cosmetics] " + message);
        }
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

    public CatalogItem getCatalogItem(String itemId) {
        return itemId != null ? catalogMap.get(itemId) : null;
    }

    public boolean isHighResTexture(ResourceLocation loc) {
        if (loc == null) return false;
        Boolean v = hiResTextures.get(loc);
        return v != null && v.booleanValue();
    }

    public ResourceLocation getWhiteTexture() {
        if (whiteTextureId != null) return whiteTextureId;
        try {
            BufferedImage img = new BufferedImage(1, 1, BufferedImage.TYPE_INT_ARGB);
            img.setRGB(0, 0, 0xFFFFFFFF);
            DynamicTexture tex = new DynamicTexture(img);
            whiteTextureId = Minecraft.getMinecraft().getTextureManager()
                    .getDynamicTextureLocation("koma_white_pixel", tex);
            return whiteTextureId;
        } catch (Exception ignored) {
            return null;
        }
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
        Minecraft mc = Minecraft.getMinecraft();
        final boolean isLocal = (configuredPlayerUuid.length() > 0 && key.equals(configuredPlayerUuid))
                || (mc != null && mc.thePlayer != null && mc.thePlayer.getUniqueID() != null
                    && key.equals(mc.thePlayer.getUniqueID().toString().toLowerCase(Locale.ROOT)));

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
        return getOrLoadCapeTexture(capeId, null, null);
    }

    public ResourceLocation getOrLoadCapeTexture(String capeId, String fallbackModelUrl) {
        return getOrLoadCapeTexture(capeId, fallbackModelUrl, null);
    }

    public ResourceLocation getOrLoadCapeTexture(String capeId, String fallbackModelUrl, String dataUrl) {
        if (capeId == null || capeId.trim().length() == 0) return null;
        String cleanA = sanitizeLauncherAssetId(capeId);
        ResourceLocation cached = capeTextureCache.get(cleanA);
        if (cached != null) return cached;

        // Fast-path: check catalog imageUrl if caller didn't pass an inline data URL
        String effectiveDataUrl = dataUrl;
        CatalogItem capeMeta = catalogMap.get(capeId);
        if ((effectiveDataUrl == null || !effectiveDataUrl.startsWith("data:image/"))
                && capeMeta != null && capeMeta.imageUrl != null && capeMeta.imageUrl.startsWith("data:image/")) {
            effectiveDataUrl = capeMeta.imageUrl;
        }
        String effectiveModelUrl = (fallbackModelUrl != null && fallbackModelUrl.trim().length() > 0)
                ? fallbackModelUrl
                : (capeMeta != null ? (capeMeta.modelUrl != null && capeMeta.modelUrl.length() > 0 ? capeMeta.modelUrl : capeMeta.imageUrl) : null);

        // Fast-path: decode inline data:image/...;base64,... cape textures directly
        if (effectiveDataUrl != null && effectiveDataUrl.startsWith("data:image/")) {
            BufferedImage inlineImg = decodeDataUrlImage(effectiveDataUrl);
            if (inlineImg != null) {
                ResourceLocation loc = registerBufferedTexture("koma_cape_" + cleanA, inlineImg);
                if (loc != null) {
                    int iw = inlineImg.getWidth();
                    int ih = inlineImg.getHeight();
                    boolean isAtlas = iw > 0 && ih > 0 && Math.abs((iw / (float) ih) - 2.0f) < 0.08f;
                    capeTextureCache.put(cleanA, loc);
                    capeIsAtlasMap.put(cleanA, Boolean.valueOf(isAtlas));
                    missingCapeRetryAt.remove(cleanA);
                    return loc;
                }
            }
        }

        long now = System.currentTimeMillis();
        Long retryAt = missingCapeRetryAt.get(cleanA);
        if (retryAt != null && now < retryAt.longValue()) {
            return null;
        }

        reloadManifestIfNeeded(false);
        File pngFile = findAssetFile(capeId, ".png");
        if (pngFile == null || !pngFile.isFile()) {
            missingCapeRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            if (effectiveModelUrl != null && effectiveModelUrl.trim().length() > 0) {
                logOnce("cape_dl_" + cleanA, "Cape texture not cached locally for '" + capeId + "', downloading from " + effectiveModelUrl);
            } else {
                logOnce("cape_miss_" + cleanA, "Cape texture not found locally and no URL available for '" + capeId + "' in " + launcherAssetsDir.getAbsolutePath());
            }
            maybeDownloadAssetAsync(capeId, "capes", effectiveModelUrl);
            return null;
        }

        FileInputStream fis = null;
        try {
            ensureWebpSpiRegistered();
            fis = new FileInputStream(pngFile);
            BufferedImage img = ImageIO.read(fis);
            if (img == null) {
                logOnce("cape_decode_" + cleanA, "Could not decode cape image: " + pngFile.getAbsolutePath() + " (" + pngFile.length() + " bytes)");
                missingCapeRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
                return null;
            }
            int w = img.getWidth();
            int h = img.getHeight();
            boolean isAtlas = w > 0 && h > 0 && Math.abs((w / (float) h) - 2.0f) < 0.08f;
            ResourceLocation loc = registerBufferedTexture("koma_cape_" + cleanA, img);
            if (loc == null) {
                missingCapeRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
                return null;
            }
            capeTextureCache.put(cleanA, loc);
            capeIsAtlasMap.put(cleanA, Boolean.valueOf(isAtlas));
            missingCapeRetryAt.remove(cleanA);
            return loc;
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed loading cape image " + pngFile.getName() + ": " + e.getMessage());
            missingCapeRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            return null;
        } finally {
            try { if (fis != null) fis.close(); } catch (Exception ignored) {}
        }
    }

    private ResourceLocation registerBufferedTexture(String rawKey, BufferedImage img) {
        if (img == null) return null;
        try {
            int w = img.getWidth();
            int h = img.getHeight();
            DynamicTexture texture = new DynamicTexture(img);
            String regKey = rawKey.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
            ResourceLocation loc = Minecraft.getMinecraft().getTextureManager().getDynamicTextureLocation(regKey, texture);
            hiResTextures.put(loc, Boolean.valueOf(w > 64 || h > 64));
            return loc;
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed registering texture " + rawKey + ": " + e.getMessage());
            return null;
        }
    }

    private static BufferedImage decodeDataUrlImage(String dataUrl) {
        try {
            int comma = dataUrl.indexOf(',');
            if (comma < 0) return null;
            String b64 = dataUrl.substring(comma + 1).trim();
            byte[] bytes = Base64.getDecoder().decode(b64);
            ensureWebpSpiRegistered();
            return ImageIO.read(new ByteArrayInputStream(bytes));
        } catch (Throwable e) {
            System.err.println("[KOMA Cosmetics] Failed decoding inline image data URL: " + e.getMessage());
            return null;
        }
    }

    public boolean isStandardCapeAtlas(String capeId) {
        if (capeId == null || capeId.trim().length() == 0) return false;
        Boolean v = capeIsAtlasMap.get(sanitizeLauncherAssetId(capeId));
        return v != null && v.booleanValue();
    }

    public JsonObject getOrLoadMcJsonModel(String itemId, String fallbackModelUrl) {
        return getOrLoadMcJsonModel(itemId, null, fallbackModelUrl);
    }

    public JsonObject getOrLoadMcJsonModel(String itemId, String categoryHint, String fallbackModelUrl) {
        if (itemId == null || itemId.trim().length() == 0) return null;
        String cleanA = sanitizeLauncherAssetId(itemId);
        JsonObject cached = modelCache.get(cleanA);
        if (cached != null) return cached;

        long now = System.currentTimeMillis();
        Long retryAt = missingModelRetryAt.get(cleanA);
        if (retryAt != null && now < retryAt.longValue()) {
            return null;
        }

        reloadManifestIfNeeded(false);
        File jsonFile = findAssetFile(itemId, ".json");
        if (jsonFile == null || !jsonFile.isFile()) {
            missingModelRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            String resolvedSlot = (categoryHint != null && categoryHint.trim().length() > 0)
                    ? normalizeSlot(categoryHint)
                    : inferSlotFromId(itemId);
            CatalogItem meta = catalogMap.get(itemId);
            String effectiveUrl = (fallbackModelUrl != null && fallbackModelUrl.trim().length() > 0)
                    ? fallbackModelUrl
                    : (meta != null ? meta.modelUrl : "");
            if (effectiveUrl != null && effectiveUrl.trim().length() > 0) {
                logOnce("model_dl_" + cleanA, "Model JSON not cached for '" + itemId + "' (slot=" + resolvedSlot + "), downloading from " + effectiveUrl);
            } else {
                logOnce("model_miss_" + cleanA, "Model JSON missing locally and no modelUrl for '" + itemId + "' (slot=" + resolvedSlot + ") in " + launcherAssetsDir.getAbsolutePath());
            }
            maybeDownloadAssetAsync(itemId, resolvedSlot, effectiveUrl);
            return null;
        }

        InputStreamReader reader = null;
        try {
            reader = new InputStreamReader(new FileInputStream(jsonFile), StandardCharsets.UTF_8);
            JsonElement parsed = new JsonParser().parse(reader);
            if (parsed == null || !parsed.isJsonObject()) {
                logOnce("model_invalid_" + cleanA, "Model JSON is not an object: " + jsonFile.getAbsolutePath());
                missingModelRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
                return null;
            }
            JsonObject obj = parsed.getAsJsonObject();
            if (!obj.has("elements") || !obj.get("elements").isJsonArray()) {
                logOnce("model_no_elements_" + cleanA, "Model JSON loaded but has no 'elements' array: " + jsonFile.getName());
            }
            modelCache.put(cleanA, obj);
            missingModelRetryAt.remove(cleanA);
            return obj;
        } catch (Exception e) {
            logOnce("model_parse_err_" + cleanA, "Failed parsing model JSON " + jsonFile.getName() + ": " + e.getMessage());
            missingModelRetryAt.put(cleanA, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            return null;
        } finally {
            try { if (reader != null) reader.close(); } catch (Exception ignored) {}
        }
    }

    public ResourceLocation getOrLoadModelTexture(
            String itemId,
            JsonObject model,
            String texSlot,
            Map<String, String> slotModelTextures,
            String fallbackModelUrl
    ) {
        String resolvedUrl = resolveModelTextureUrl(itemId, model, texSlot, slotModelTextures, fallbackModelUrl);
        if (resolvedUrl == null || resolvedUrl.trim().length() == 0) return null;
        String cacheKey = sanitizeLauncherAssetId(itemId + "_" + texSlot + "_" + Integer.toHexString(resolvedUrl.hashCode()));
        ResourceLocation cached = modelTextureCache.get(cacheKey);
        if (cached != null) return cached;

        long now = System.currentTimeMillis();
        Long retryAt = missingModelTexRetryAt.get(cacheKey);
        if (retryAt != null && now < retryAt.longValue()) {
            return null;
        }

        if (resolvedUrl.startsWith("data:image/")) {
            BufferedImage inlineImg = decodeDataUrlImage(resolvedUrl);
            if (inlineImg != null) {
                ResourceLocation loc = registerBufferedTexture("koma_mtex_" + cacheKey, inlineImg);
                if (loc != null) {
                    modelTextureCache.put(cacheKey, loc);
                    missingModelTexRetryAt.remove(cacheKey);
                    return loc;
                }
            }
            missingModelTexRetryAt.put(cacheKey, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            return null;
        }

        if (!modelTexDir.exists()) modelTexDir.mkdirs();
        File texFile = new File(modelTexDir, "tex_" + cacheKey + ".png");
        if (!texFile.isFile() || texFile.length() == 0L) {
            missingModelTexRetryAt.put(cacheKey, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            downloadModelTextureAsync(cacheKey, resolvedUrl, texFile);
            return null;
        }

        FileInputStream fis = null;
        try {
            ensureWebpSpiRegistered();
            fis = new FileInputStream(texFile);
            BufferedImage img = ImageIO.read(fis);
            if (img == null) {
                System.err.println("[KOMA Cosmetics] Could not decode model texture: " + texFile.getAbsolutePath());
                missingModelTexRetryAt.put(cacheKey, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
                return null;
            }
            ResourceLocation loc = registerBufferedTexture("koma_mtex_" + cacheKey, img);
            if (loc == null) {
                missingModelTexRetryAt.put(cacheKey, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
                return null;
            }
            modelTextureCache.put(cacheKey, loc);
            missingModelTexRetryAt.remove(cacheKey);
            return loc;
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed loading model texture " + texFile.getName() + ": " + e.getMessage());
            missingModelTexRetryAt.put(cacheKey, Long.valueOf(now + MISSING_ASSET_RETRY_MS));
            return null;
        } finally {
            try { if (fis != null) fis.close(); } catch (Exception ignored) {}
        }
    }

    private String resolveModelTextureUrl(
            String itemId,
            JsonObject model,
            String texSlot,
            Map<String, String> slotModelTextures,
            String fallbackModelUrl
    ) {
        String normSlot = normalizeTexSlot(texSlot);
        String fromSlotMap = findTextureByNormalizedSlot(slotModelTextures, normSlot);
        if (fromSlotMap != null) {
            return fromSlotMap.startsWith("data:image/") ? fromSlotMap : resolveAssetUrl(fromSlotMap);
        }
        CatalogItem meta = catalogMap.get(itemId);
        if (meta != null) {
            String fromMetaMap = findTextureByNormalizedSlot(meta.modelTextures, normSlot);
            if (fromMetaMap != null) {
                return fromMetaMap.startsWith("data:image/") ? fromMetaMap : resolveAssetUrl(fromMetaMap);
            }
        }
        if (model != null && model.has("textures") && model.get("textures").isJsonObject()) {
            String modelUrl = (fallbackModelUrl != null && fallbackModelUrl.trim().length() > 0)
                    ? fallbackModelUrl
                    : (meta != null ? meta.modelUrl : "");
            String baseTexUrl = inferTexturesBaseUrl(resolveAssetUrl(modelUrl == null ? "" : modelUrl));
            if (baseTexUrl != null) {
                JsonObject textures = model.getAsJsonObject("textures");
                for (Map.Entry<String, JsonElement> entry : textures.entrySet()) {
                    String key = entry.getKey();
                    if ("particle".equalsIgnoreCase(key)) continue;
                    if (!normalizeTexSlot(key).equals(normSlot)) continue;
                    JsonElement val = entry.getValue();
                    if (val == null || val.isJsonNull()) continue;
                    String ref = val.getAsString().trim();
                    if (ref.length() == 0 || ref.startsWith("#")) continue;
                    String rel = ref.replaceFirst("(?i)^minecraft:", "").replaceFirst("^/+", "");
                    String lowerRel = rel.toLowerCase(Locale.ROOT);
                    if (!lowerRel.endsWith(".png") && !lowerRel.endsWith(".webp")
                            && !lowerRel.endsWith(".jpg") && !lowerRel.endsWith(".jpeg")) {
                        rel = rel + ".png";
                    }
                    return baseTexUrl + "/" + rel;
                }
            }
        }
        return null;
    }

    private static String findTextureByNormalizedSlot(Map<String, String> map, String normSlot) {
        if (map == null || map.isEmpty()) return null;
        String direct = map.get(normSlot);
        if (direct != null && direct.trim().length() > 0) return direct.trim();
        for (Map.Entry<String, String> entry : map.entrySet()) {
            if (entry.getKey() == null || entry.getValue() == null) continue;
            String val = entry.getValue().trim();
            if (val.length() == 0) continue;
            if (normalizeTexSlot(entry.getKey()).equals(normSlot)) {
                return val;
            }
        }
        return null;
    }

    private static String inferTexturesBaseUrl(String resolvedModelUrl) {
        if (resolvedModelUrl == null || resolvedModelUrl.trim().length() == 0) return null;
        String marker = "/assets/minecraft/models/";
        int idx = resolvedModelUrl.toLowerCase(Locale.ROOT).indexOf(marker);
        if (idx < 0) return null;
        return resolvedModelUrl.substring(0, idx) + "/assets/minecraft/textures";
    }

    public static String normalizeTexSlot(String raw) {
        if (raw == null || raw.trim().length() == 0) return "primary";
        String clean = raw.replaceFirst("^#", "").toLowerCase(Locale.ROOT);
        if (clean.contains("lens") || clean.contains("glass")) return "lens";
        if (clean.contains("glow") || clean.contains("emissive")) return "glow";
        if (clean.contains("metal") || clean.contains("trim") || clean.contains("steel")) return "metal";
        if (clean.contains("secondary")) return "secondary";
        return "primary";
    }

    private HttpURLConnection openHttpGet(String resolvedUrl) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(resolvedUrl).openConnection();
        conn.setRequestMethod("GET");
        conn.setInstanceFollowRedirects(true);
        conn.setConnectTimeout(6000);
        conn.setReadTimeout(10000);
        conn.setRequestProperty("User-Agent", "KOMA-Cosmetics-1.8.9/1.2.0");
        conn.setRequestProperty("Accept", "image/png,image/webp,image/jpeg,application/json,*/*");
        return conn;
    }

    private void downloadModelTextureAsync(final String cacheKey, final String resolvedUrl, final File dest) {
        if (!isAllowedUrl(resolvedUrl)) return;
        String cleanPath = stripQueryAndFragment(resolvedUrl).toLowerCase(Locale.ROOT);
        final boolean isExtWebp = cleanPath.endsWith(".webp");
        final boolean isExtJpg = cleanPath.endsWith(".jpg") || cleanPath.endsWith(".jpeg");
        final String flightKey = "mtex|" + cacheKey;
        if (!assetDownloadsInFlight.add(flightKey)) return;

        executor.submit(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                InputStream in = null;
                FileOutputStream out = null;
                try {
                    if (dest.isFile() && dest.length() > 0L) return;
                    if (!modelTexDir.exists()) modelTexDir.mkdirs();
                    conn = openHttpGet(resolvedUrl);
                    int code = conn.getResponseCode();
                    if (code == 200) {
                        String ct = conn.getContentType();
                        String ctLower = ct != null ? ct.toLowerCase(Locale.ROOT) : "";
                        boolean isWebp = isExtWebp || ctLower.contains("webp");
                        boolean isJpg = isExtJpg || ctLower.contains("jpeg") || ctLower.contains("jpg");
                        String rawExt = isWebp ? ".webp" : (isJpg ? ".jpg" : ".png");
                        File downloadTarget = (isWebp || isJpg) ? new File(modelTexDir, "tex_" + cacheKey + rawExt) : dest;
                        File tmp = new File(modelTexDir, downloadTarget.getName() + ".tmp");
                        in = conn.getInputStream();
                        out = new FileOutputStream(tmp);
                        byte[] buf = new byte[8192];
                        int r;
                        long total = 0L;
                        while ((r = in.read(buf)) != -1) {
                            total += r;
                            if (total > MAX_ASSET_BYTES) {
                                throw new RuntimeException("Texture too large");
                            }
                            out.write(buf, 0, r);
                        }
                        out.flush();
                        out.close();
                        out = null;
                        in.close();
                        in = null;
                        safeReplaceFile(tmp, downloadTarget);
                        // Ensure dest is a real PNG even if the server omitted extension or Content-Type
                        if (isWebp || isJpg || !downloadTarget.equals(dest)) {
                            convertImageToPng(downloadTarget, dest);
                        } else {
                            ensurePngFileValid(dest);
                        }
                        missingModelTexRetryAt.remove(cacheKey);
                    } else {
                        System.err.println("[KOMA Cosmetics] Model texture HTTP " + code + " for " + resolvedUrl);
                    }
                } catch (Exception e) {
                    System.err.println("[KOMA Cosmetics] Model texture download failed for " + resolvedUrl + ": " + e.getMessage());
                } finally {
                    try { if (out != null) out.close(); } catch (Exception ignored) {}
                    try { if (in != null) in.close(); } catch (Exception ignored) {}
                    if (conn != null) conn.disconnect();
                    assetDownloadsInFlight.remove(flightKey);
                }
            }
        });
    }

    private void maybeDownloadAssetAsync(final String itemId, final String slot, String fallbackModelUrl) {
        CatalogItem meta = catalogMap.get(itemId);
        String rawUrl = "";
        if (meta != null) {
            rawUrl = "capes".equals(slot)
                    ? (meta.modelUrl != null && meta.modelUrl.length() > 0 ? meta.modelUrl : meta.imageUrl)
                    : meta.modelUrl;
        }
        if ((rawUrl == null || rawUrl.trim().length() == 0) && fallbackModelUrl != null && fallbackModelUrl.trim().length() > 0) {
            rawUrl = fallbackModelUrl;
        }
        if (rawUrl == null || rawUrl.trim().length() == 0) return;
        final String resolvedUrl = resolveAssetUrl(rawUrl);
        if (!isAllowedUrl(resolvedUrl)) return;
        String cleanPath = stripQueryAndFragment(resolvedUrl).toLowerCase(Locale.ROOT);
        final boolean isJson = cleanPath.endsWith(".json") || (!"capes".equals(slot) && !cleanPath.endsWith(".png") && !cleanPath.endsWith(".webp") && !cleanPath.endsWith(".jpg") && !cleanPath.endsWith(".jpeg"));
        final boolean isExtWebp = cleanPath.endsWith(".webp");
        final boolean isExtJpg = cleanPath.endsWith(".jpg") || cleanPath.endsWith(".jpeg");
        final String flightKey = itemId + "|" + resolvedUrl;
        if (!assetDownloadsInFlight.add(flightKey)) return;

        executor.submit(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                InputStream in = null;
                FileOutputStream out = null;
                try {
                    if (!launcherAssetsDir.exists()) launcherAssetsDir.mkdirs();
                    String safeId = sanitizeLauncherAssetId(itemId);
                    conn = openHttpGet(resolvedUrl);
                    int code = conn.getResponseCode();
                    if (code != 200) {
                        System.err.println("[KOMA Cosmetics] Asset HTTP " + code + " for " + itemId + " (" + resolvedUrl + ")");
                        return;
                    }
                    String ct = conn.getContentType();
                    String ctLower = ct != null ? ct.toLowerCase(Locale.ROOT) : "";
                    boolean resolvedJson = (isJson && !ctLower.contains("image/")) || ctLower.contains("json");
                    boolean isWebp = !resolvedJson && (isExtWebp || ctLower.contains("webp"));
                    boolean isJpg = !resolvedJson && (isExtJpg || ctLower.contains("jpeg") || ctLower.contains("jpg"));
                    String ext = resolvedJson ? ".json" : (isWebp ? ".webp" : (isJpg ? ".jpg" : ".png"));
                    File dest = new File(launcherAssetsDir, safeId + ext);
                    File pngOut = (isWebp || isJpg) ? new File(launcherAssetsDir, safeId + ".png") : dest;
                    if (!resolvedJson && pngOut.isFile() && pngOut.length() > 0L) return;

                    File tmp = new File(launcherAssetsDir, safeId + ext + ".tmp");
                    in = conn.getInputStream();
                    out = new FileOutputStream(tmp);
                    byte[] buf = new byte[8192];
                    int r;
                    long total = 0L;
                    while ((r = in.read(buf)) != -1) {
                        total += r;
                        if (total > MAX_ASSET_BYTES) {
                            throw new RuntimeException("Asset too large");
                        }
                        out.write(buf, 0, r);
                    }
                    out.flush();
                    out.close();
                    out = null;
                    in.close();
                    in = null;
                    safeReplaceFile(tmp, dest);
                    if (isWebp || isJpg) {
                        convertImageToPng(dest, pngOut);
                    } else if (!resolvedJson) {
                        ensurePngFileValid(dest);
                    }
                    modelCache.remove(safeId);
                    capeTextureCache.remove(safeId);
                    missingCapeRetryAt.remove(safeId);
                    missingModelRetryAt.remove(safeId);
                } catch (Exception e) {
                    System.err.println("[KOMA Cosmetics] Asset download failed for " + itemId + ": " + e.getMessage());
                } finally {
                    try { if (out != null) out.close(); } catch (Exception ignored) {}
                    try { if (in != null) in.close(); } catch (Exception ignored) {}
                    if (conn != null) conn.disconnect();
                    assetDownloadsInFlight.remove(flightKey);
                }
            }
        });
    }

    private void ensureCatalogLoadedAsync() {
        if (catalogFetchStarted) return;
        catalogFetchStarted = true;
        executor.submit(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    conn = openHttpGet(apiBase + "/data/store-products.json");
                    if (conn.getResponseCode() != 200) return;
                    String body = readResponse(conn);
                    JsonElement parsed = new JsonParser().parse(body);
                    if (parsed == null || !parsed.isJsonArray()) return;
                    JsonArray arr = parsed.getAsJsonArray();
                    for (int i = 0; i < arr.size(); i++) {
                        JsonElement je = arr.get(i);
                        if (je == null || !je.isJsonObject()) continue;
                        JsonObject o = je.getAsJsonObject();
                        String id = jsonStr(o, "id", "");
                        if (id.length() == 0) continue;
                        String cat = jsonStr(o, "category", inferSlotFromId(id));
                        String slot = normalizeSlot(cat);
                        Map<String, String> modelTextures = new HashMap<String, String>();
                        if (o.has("modelTextures") && o.get("modelTextures").isJsonObject()) {
                            JsonObject mt = o.getAsJsonObject("modelTextures");
                            for (Map.Entry<String, JsonElement> te : mt.entrySet()) {
                                if (te.getValue() == null || te.getValue().isJsonNull()) continue;
                                String tv = te.getValue().getAsString();
                                if (tv != null && tv.trim().length() > 0) {
                                    modelTextures.put(normalizeTexSlot(te.getKey()), tv.trim());
                                }
                            }
                        }
                        boolean animated = o.has("animated") && !o.get("animated").isJsonNull() && o.get("animated").getAsBoolean();
                        catalogMap.put(id, new CatalogItem(
                                id,
                                jsonStr(o, "name", id),
                                slot,
                                jsonStr(o, "attachment", defaultAttachmentForSlot(slot)),
                                jsonStr(o, "primaryColor", "#7C3AED"),
                                jsonStr(o, "secondaryColor", "#1E1B2E"),
                                jsonStr(o, "accentColor", "#A855F7"),
                                jsonStr(o, "modelUrl", ""),
                                jsonStr(o, "imageUrl", ""),
                                jsonStr(o, "modelFormat", "capes".equals(slot) ? "texture" : "mcjson"),
                                animated,
                                modelTextures
                        ));
                    }
                    missingCapeRetryAt.clear();
                    missingModelRetryAt.clear();
                    missingModelTexRetryAt.clear();
                } catch (Exception ignored) {
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        });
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

    private File convertImageToPng(File inputFile, File pngOut) {
        try {
            ensureWebpSpiRegistered();
            BufferedImage img = ImageIO.read(inputFile);
            if (img == null) {
                System.err.println("[KOMA Cosmetics] Could not decode image for PNG conversion: " + inputFile.getName());
                return null;
            }
            File parent = pngOut.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            File tmp = new File(parent != null ? parent : inputFile.getParentFile(), pngOut.getName() + ".tmp");
            if (ImageIO.write(img, "png", tmp) && tmp.isFile() && tmp.length() > 0L) {
                if (safeReplaceFile(tmp, pngOut)) return pngOut;
            }
            if (tmp.exists()) tmp.delete();
        } catch (Throwable e) {
            System.err.println("[KOMA Cosmetics] Failed converting " + inputFile.getName() + " to PNG: " + e.getMessage());
        }
        return null;
    }

    private static boolean safeReplaceFile(File tmp, File dest) {
        if (tmp == null || !tmp.isFile() || dest == null) return false;
        if (dest.exists()) {
            dest.delete();
        }
        if (tmp.renameTo(dest)) {
            return true;
        }
        FileInputStream in = null;
        FileOutputStream out = null;
        try {
            in = new FileInputStream(tmp);
            out = new FileOutputStream(dest);
            byte[] buf = new byte[8192];
            int r;
            while ((r = in.read(buf)) != -1) {
                out.write(buf, 0, r);
            }
            out.flush();
            return dest.isFile() && dest.length() > 0L;
        } catch (Exception ignored) {
            return false;
        } finally {
            try { if (out != null) out.close(); } catch (Exception ignored) {}
            try { if (in != null) in.close(); } catch (Exception ignored) {}
            if (tmp.exists()) tmp.delete();
        }
    }

    private File ensurePngFileValid(File file) {
        try {
            ensureWebpSpiRegistered();
            BufferedImage img = ImageIO.read(file);
            if (img != null) {
                return file;
            }
            System.err.println("[KOMA Cosmetics] ImageIO returned null for downloaded image: " + file.getName());
        } catch (Throwable e) {
            System.err.println("[KOMA Cosmetics] Downloaded image validation failed for " + file.getName() + ": " + e.getMessage());
        }
        return null;
    }

    private File decodeWebpToPng(File webpFile, File pngOut) {
        return convertImageToPng(webpFile, pngOut);
    }

    private File findAssetFile(String rawId, String ext) {
        String c1 = sanitizeLauncherAssetId(rawId);
        String c2 = sanitizeLegacyId(rawId);
        String fromManifestRaw = manifestFileNames.get(rawId);
        String fromManifestClean = manifestFileNames.get(c1);
        String fromManifestLower = manifestFileNamesLower.get(c1.toLowerCase(Locale.ROOT));
        String fromManifestRawLower = manifestFileNamesLower.get(rawId.trim().toLowerCase(Locale.ROOT));
        String[] candidates = new String[]{
                fromManifestRaw != null ? fromManifestRaw : "",
                fromManifestClean != null ? fromManifestClean : "",
                fromManifestLower != null ? fromManifestLower : "",
                fromManifestRawLower != null ? fromManifestRawLower : "",
                c1 + ext,
                c2 + ext,
                rawId + ext
        };
        for (int i = 0; i < candidates.length; i++) {
            String name = candidates[i];
            if (name == null || name.trim().length() == 0) continue;
            String lower = name.toLowerCase(Locale.ROOT);
            if (".png".equals(ext) && (lower.endsWith(".webp") || lower.endsWith(".jpg") || lower.endsWith(".jpeg"))) {
                int dot = name.lastIndexOf('.');
                File sibling = new File(launcherAssetsDir, name.substring(0, dot) + ".png");
                if (sibling.isFile() && sibling.length() > 0L) return sibling;
                File src = new File(launcherAssetsDir, name);
                if (src.isFile() && src.length() > 0L) {
                    File decoded = convertImageToPng(src, sibling);
                    if (decoded != null) return decoded;
                }
                continue;
            }
            if (!lower.endsWith(ext)) continue;
            File f = new File(launcherAssetsDir, name);
            if (f.isFile() && f.length() > 0L) return f;
        }
        if (".png".equals(ext)) {
            String[] altExts = new String[]{".webp", ".jpg", ".jpeg"};
            String[] bases = new String[]{c1, c2, rawId};
            for (int bi = 0; bi < bases.length; bi++) {
                String base = bases[bi];
                if (base == null || base.length() == 0) continue;
                for (int ei = 0; ei < altExts.length; ei++) {
                    File af = new File(launcherAssetsDir, base + altExts[ei]);
                    if (af.isFile() && af.length() > 0L) {
                        File decoded = convertImageToPng(af, new File(launcherAssetsDir, c1 + ".png"));
                        if (decoded != null) return decoded;
                    }
                }
            }
        }
        // Case-insensitive directory scan fallback for differently cased filenames or .mcjson
        File[] files = launcherAssetsDir.listFiles();
        if (files != null && files.length > 0) {
            String t1 = c1.toLowerCase(Locale.ROOT);
            String t2 = c2.toLowerCase(Locale.ROOT);
            String t3 = rawId.trim().toLowerCase(Locale.ROOT);
            for (int i = 0; i < files.length; i++) {
                File f = files[i];
                if (!f.isFile() || f.length() == 0L) continue;
                String fn = f.getName();
                if ("manifest.json".equalsIgnoreCase(fn)) continue;
                int dot = fn.lastIndexOf('.');
                if (dot <= 0) continue;
                String base = fn.substring(0, dot).toLowerCase(Locale.ROOT);
                String fExt = fn.substring(dot).toLowerCase(Locale.ROOT);
                if (!base.equals(t1) && !base.equals(t2) && !base.equals(t3)) continue;
                if (".json".equals(ext) && (".json".equals(fExt) || ".mcjson".equals(fExt))) {
                    return f;
                }
                if (".png".equals(ext)) {
                    if (".png".equals(fExt)) return f;
                    if (".webp".equals(fExt) || ".jpg".equals(fExt) || ".jpeg".equals(fExt)) {
                        File decoded = convertImageToPng(f, new File(launcherAssetsDir, c1 + ".png"));
                        if (decoded != null) return decoded;
                    }
                }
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
            JsonElement parsed = new JsonParser().parse(reader);
            if (parsed == null || !parsed.isJsonObject()) return;
            JsonObject root = parsed.getAsJsonObject();
            manifestFileNames.clear();
            manifestFileNamesLower.clear();
            for (Map.Entry<String, JsonElement> entry : root.entrySet()) {
                if (entry.getValue() == null || !entry.getValue().isJsonObject()) continue;
                JsonObject val = entry.getValue().getAsJsonObject();
                if (val.has("fileName") && !val.get("fileName").isJsonNull()) {
                    String fn = val.get("fileName").getAsString();
                    if (fn != null && fn.trim().length() > 0) {
                        String trimmed = fn.trim();
                        manifestFileNames.put(entry.getKey(), trimmed);
                        manifestFileNamesLower.put(entry.getKey().trim().toLowerCase(Locale.ROOT), trimmed);
                        manifestFileNamesLower.put(sanitizeLauncherAssetId(entry.getKey()).toLowerCase(Locale.ROOT), trimmed);
                    }
                }
            }
            manifestLastModified = mod;
            missingCapeRetryAt.clear();
            missingModelRetryAt.clear();
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed reading manifest.json: " + e.getMessage());
        } finally {
            try { if (reader != null) reader.close(); } catch (Exception ignored) {}
        }
    }

    private String resolveAssetUrl(String raw) {
        if (raw == null) return "";
        String t = raw.trim();
        if (t.length() == 0) return "";
        if (t.startsWith("data:") || t.startsWith("http://") || t.startsWith("https://")) return t;
        if (t.startsWith("./")) return apiBase + "/" + t.substring(2);
        if (t.startsWith("/")) return apiBase + t;
        return apiBase + "/" + t;
    }

    private static boolean isAllowedUrl(String url) {
        if (url == null || url.trim().length() == 0) return false;
        try {
            URI uri = new URI(url);
            String scheme = uri.getScheme();
            return scheme != null && ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme));
        } catch (Exception e) {
            return false;
        }
    }

    private static String stripQueryAndFragment(String url) {
        if (url == null) return "";
        String clean = url;
        int q = clean.indexOf('?');
        if (q >= 0) clean = clean.substring(0, q);
        int h = clean.indexOf('#');
        if (h >= 0) clean = clean.substring(0, h);
        return clean;
    }

    public static String normalizeSlot(String raw) {
        if (raw == null) return "other";
        String s = raw.trim().toLowerCase(Locale.ROOT);
        if (s.contains("cape")) return "capes";
        if (s.contains("hat") || s.contains("head") || s.contains("helm") || s.contains("ear") || s.contains("crown") || s.contains("halo")) return "hats";
        if (s.contains("glass") || s.contains("mask") || s.contains("visor") || s.contains("face") || s.contains("goggle")) return "glasses";
        if (s.contains("back") || s.contains("wing") || s.contains("jet") || s.contains("tail") || s.contains("aegis")) return "back";
        return s.length() > 0 ? s : "other";
    }

    public static String defaultAttachmentForSlot(String rawSlot) {
        String slot = normalizeSlot(rawSlot);
        if ("hats".equals(slot)) return "head";
        if ("glasses".equals(slot)) return "face";
        if ("back".equals(slot) || "capes".equals(slot)) return "back";
        return "rightShoulder";
    }

    private static String inferSlotFromId(String id) {
        if (id == null) return "other";
        String lower = id.toLowerCase(Locale.ROOT);
        if (lower.contains("cape")) return "capes";
        if (lower.contains("hat") || lower.contains("crown") || lower.contains("helm") || lower.contains("ear")) return "hats";
        if (lower.contains("glass") || lower.contains("mask") || lower.contains("visor") || lower.contains("goggle")) return "glasses";
        if (lower.contains("wing") || lower.contains("back") || lower.contains("jet") || lower.contains("tail") || lower.contains("aegis")) return "back";
        return "other";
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
            conn = openHttpGet(urlStr);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("X-Appwrite-Project", appwriteProject);
            int code = conn.getResponseCode();
            if (code != 200) {
                return null;
            }
            JsonElement parsed = new JsonParser().parse(readResponse(conn));
            if (parsed == null || !parsed.isJsonObject()) return null;
            JsonObject doc = parsed.getAsJsonObject();

            CosmeticProfile p = new CosmeticProfile();
            p.playerUuid = jsonStr(doc, "playerUuid", playerUuid).toLowerCase(Locale.ROOT);
            p.username = jsonStr(doc, "username", "");
            p.selectedSkinId = jsonStr(doc, "selectedSkinId", "");
            p.skinModel = jsonStr(doc, "skinModel", "Classic");
            p.capeId = jsonStr(doc, "capeId", "");
            p.capeColor = jsonStr(doc, "capeColor", "#1E1033");
            p.capeTextureDataUrl = jsonStr(doc, "capeTextureDataUrl", "");
            p.updatedAt = jsonStr(doc, "updatedAt", "");
            String eqRaw = jsonStr(doc, "equippedJson", "{}");
            try {
                JsonElement eqParsed = new JsonParser().parse(eqRaw);
                if (eqParsed != null && eqParsed.isJsonObject()) {
                    JsonObject eqObj = eqParsed.getAsJsonObject();
                    for (Map.Entry<String, JsonElement> entry : eqObj.entrySet()) {
                        if (entry.getValue() == null || !entry.getValue().isJsonObject()) continue;
                        CosmeticProfile.EquippedSlot slot = KomaCosmeticsMod.GSON.fromJson(
                                entry.getValue(), CosmeticProfile.EquippedSlot.class);
                        if (slot != null && slot.resolveId().length() > 0) {
                            if (slot.category == null || slot.category.trim().length() == 0) {
                                slot.category = entry.getKey();
                            }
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
        if (profile == null) return;
        if (profile.customAssets != null) {
            for (int i = 0; i < profile.customAssets.size(); i++) {
                CosmeticProfile.CustomAsset asset = profile.customAssets.get(i);
                if (asset == null || asset.id == null || asset.id.trim().length() == 0) continue;
                String slot = normalizeSlot(asset.category);
                String modelOrTex = (asset.modelUrl != null && asset.modelUrl.trim().length() > 0)
                        ? asset.modelUrl
                        : (asset.textureDataUrl != null && asset.textureDataUrl.startsWith("http") ? asset.textureDataUrl : "");
                CatalogItem existingItem = catalogMap.get(asset.id);
                boolean shouldPut = existingItem == null
                        || ((existingItem.modelUrl == null || existingItem.modelUrl.trim().length() == 0) && modelOrTex.length() > 0)
                        || ((existingItem.modelTextures == null || existingItem.modelTextures.isEmpty()) && asset.modelTextures != null && !asset.modelTextures.isEmpty());
                if (shouldPut) {
                    catalogMap.put(asset.id, new CatalogItem(
                            asset.id,
                            asset.name != null && asset.name.length() > 0 ? asset.name : asset.id,
                            slot,
                            asset.attachment != null && asset.attachment.length() > 0 ? asset.attachment : defaultAttachmentForSlot(slot),
                            asset.primaryColor != null && asset.primaryColor.length() > 0 ? asset.primaryColor : "#7C3AED",
                            asset.secondaryColor != null && asset.secondaryColor.length() > 0 ? asset.secondaryColor : "#1E1B2E",
                            asset.accentColor != null && asset.accentColor.length() > 0 ? asset.accentColor : "#A855F7",
                            modelOrTex.length() > 0 ? modelOrTex : (existingItem != null ? existingItem.modelUrl : ""),
                            asset.textureDataUrl != null ? asset.textureDataUrl : (existingItem != null ? existingItem.imageUrl : ""),
                            asset.modelFormat != null && asset.modelFormat.length() > 0 ? asset.modelFormat : ("capes".equals(slot) ? "texture" : "mcjson"),
                            asset.animated,
                            (asset.modelTextures != null && !asset.modelTextures.isEmpty()) ? asset.modelTextures : (existingItem != null ? existingItem.modelTextures : null)
                    ));
                }
            }
        }
        if (profile.equipped == null) return;
        for (Map.Entry<String, CosmeticProfile.EquippedSlot> entry : profile.equipped.entrySet()) {
            CosmeticProfile.EquippedSlot eq = entry.getValue();
            if (eq == null) continue;
            if (eq.category == null || eq.category.trim().length() == 0) {
                eq.category = entry.getKey();
            }
            if ("capes".equals(normalizeSlot(entry.getKey())) || "capes".equals(normalizeSlot(eq.category))) {
                if (eq.resolveId().length() > 0) {
                    if (profile.capeId == null || profile.capeId.length() == 0) {
                        profile.capeId = eq.resolveId();
                    }
                    if ((profile.capeColor == null || profile.capeColor.length() == 0)
                            && eq.primaryColor != null && eq.primaryColor.length() > 0) {
                        profile.capeColor = eq.primaryColor;
                    }
                }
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
