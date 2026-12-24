package com.koma.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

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
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Manages KOMA player cosmetic profiles, local asset cache, in-game instant edits,
 * and real-time Appwrite multiplayer sync for Fabric 1.20.1.
 */
public class CosmeticAssetCache {
    private static final String DEFAULT_APPWRITE_ENDPOINT = "https://sgp.cloud.appwrite.io/v1";
    private static final String DEFAULT_APPWRITE_PROJECT = "6b27c21f000868e9a7bc";
    private static final String DEFAULT_APPWRITE_DB = "6b27c2cb0008f0845006";
    private static final String COSMETICS_COLLECTION = "cosmetics_profiles";
    private static final String PUBLIC_SITE_BASE = "https://mahdyuugglandy.github.io/komalauncher";

    private static final long LOCAL_RELOAD_MS = 1_500L;
    private static final long REMOTE_REFRESH_MS = 5_000L;
    private static final long MISSING_ASSET_RETRY_MS = 5_000L;
    private static final long MANIFEST_CHECK_MS = 3_000L;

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
            String modelUrl, String imageUrl, String modelFormat, boolean animated
        ) {
            this(id, name, slot, attachment, primaryColor, secondaryColor, accentColor, modelUrl, imageUrl, modelFormat, animated, new HashMap<>());
        }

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
            this.modelTextures = modelTextures != null ? modelTextures : new HashMap<>();
        }
    }

    private static final class CachedProfile {
        volatile CosmeticProfile profile;
        volatile long loadedAt;
        volatile long lastModified;

        CachedProfile(CosmeticProfile profile, long loadedAt, long lastModified) {
            this.profile = profile;
            this.loadedAt = loadedAt;
            this.lastModified = lastModified;
        }
    }

    private final File cosmeticsRoot;
    private final File assetsDir;
    private final File modelTexDir;
    private final String appwriteEndpoint;
    private final String appwriteProject;
    private final String appwriteDatabase;

    private final Map<String, CachedProfile> profileCache = new ConcurrentHashMap<>();
    private final Set<String> remoteInFlight = ConcurrentHashMap.newKeySet();
    private final Set<String> assetDownloadsInFlight = ConcurrentHashMap.newKeySet();
    private final Map<String, Identifier> capeTextureCache = new ConcurrentHashMap<>();
    private final Map<String, Boolean> capeIsAtlasMap = new ConcurrentHashMap<>();
    private final Map<String, Long> missingCapeRetryAt = new ConcurrentHashMap<>();
    private final Map<String, Identifier> modelTextureCache = new ConcurrentHashMap<>();
    private final Map<String, Long> missingModelTexRetryAt = new ConcurrentHashMap<>();
    private final Map<String, JsonObject> modelCache = new ConcurrentHashMap<>();
    private final Map<String, Long> missingModelRetryAt = new ConcurrentHashMap<>();
    private final Map<String, CatalogItem> catalogMap = new ConcurrentHashMap<>();
    private final Map<String, String> manifestFileNames = new ConcurrentHashMap<>();
    private final ExecutorService executor = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "koma-cosmetics-io");
        t.setDaemon(true);
        return t;
    });

    private volatile Identifier whiteTextureId = null;
    private volatile boolean catalogFetchStarted = false;
    private volatile long lastManifestCheckMs = 0L;
    private volatile long manifestLastModified = -1L;
    private volatile String lastSyncStatus = "Ready";

    private static volatile boolean webpSpiRegistered = false;

    public CosmeticAssetCache() {
        File dataRoot = resolveKomaDataRoot();
        this.cosmeticsRoot = new File(dataRoot, "koma-cosmetics");
        this.assetsDir = new File(this.cosmeticsRoot, "assets");
        this.modelTexDir = new File(this.assetsDir, "model-tex");
        this.cosmeticsRoot.mkdirs();
        this.assetsDir.mkdirs();
        this.modelTexDir.mkdirs();

        this.appwriteEndpoint = propOrDefault("koma.appwrite.endpoint", DEFAULT_APPWRITE_ENDPOINT).replaceAll("/+$", "");
        this.appwriteProject = propOrDefault("koma.appwrite.project", DEFAULT_APPWRITE_PROJECT);
        this.appwriteDatabase = propOrDefault("koma.appwrite.database", DEFAULT_APPWRITE_DB);

        ensureWebpSpiRegistered();
        reloadManifestIfNeeded(true);
        ensureCatalogLoadedAsync();
    }

    private static void ensureWebpSpiRegistered() {
        if (webpSpiRegistered) return;
        webpSpiRegistered = true;
        try {
            Class<?> spiClass = Class.forName("com.twelvemonkeys.imageio.plugins.webp.WebPImageReaderSpi");
            Object spi = spiClass.getDeclaredConstructor().newInstance();
            if (spi instanceof ImageReaderSpi readerSpi) {
                IIORegistry.getDefaultInstance().registerServiceProvider(readerSpi);
            }
        } catch (Throwable ignored) {
            // Fall back to any ImageIO WebP SPI already discovered on the classpath
        }
    }

    private static boolean decodeWebpToPng(File webpFile, File pngOut) {
        if (webpFile == null || !webpFile.isFile() || webpFile.length() == 0L || pngOut == null) {
            return false;
        }
        try {
            ensureWebpSpiRegistered();
            BufferedImage img = ImageIO.read(webpFile);
            if (img == null) {
                System.err.println("[KOMA Cosmetics] WebP decoder returned null for " + webpFile.getName());
                return false;
            }
            File parent = pngOut.getParentFile();
            if (parent != null) parent.mkdirs();
            File tmp = new File(parent != null ? parent : webpFile.getParentFile(), pngOut.getName() + ".tmp");
            if (!ImageIO.write(img, "png", tmp) || !tmp.isFile() || tmp.length() == 0L) {
                if (tmp.exists()) tmp.delete();
                return false;
            }
            try {
                Files.move(tmp.toPath(), pngOut.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (Exception fallback) {
                Files.move(tmp.toPath(), pngOut.toPath(), StandardCopyOption.REPLACE_EXISTING);
            }
            return true;
        } catch (Throwable e) {
            System.err.println("[KOMA Cosmetics] Failed converting WebP " + webpFile.getName() + " to PNG: " + e.getMessage());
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

    public void refreshInventoryAndCatalog() {
        missingCapeRetryAt.clear();
        missingModelRetryAt.clear();
        missingModelTexRetryAt.clear();
        capeTextureCache.clear();
        capeIsAtlasMap.clear();
        modelTextureCache.clear();
        reloadManifestIfNeeded(true);
        catalogFetchStarted = false;
        ensureCatalogLoadedAsync();
        UUID localUuid = resolveLocalPlayerUuid();
        String key = localUuid.toString().toLowerCase(Locale.ROOT);
        CachedProfile cp = profileCache.get(key);
        if (cp != null) {
            cp.loadedAt = 0L;
            cp.lastModified = -1L;
        }
        getProfile(localUuid);
        lastSyncStatus = "Refreshing…";
    }

    private static String propOrDefault(String key, String fallback) {
        String v = System.getProperty(key);
        return (v != null && !v.isBlank()) ? v.trim() : fallback;
    }

    private File resolveKomaDataRoot() {
        String custom = System.getProperty("koma.data.dir");
        if (custom != null && !custom.isBlank()) {
            return new File(custom);
        }
        String appData = System.getenv("APPDATA");
        if (appData != null && !appData.isBlank()) {
            return new File(appData, "KOMA-Launcher");
        }
        return new File(System.getProperty("user.home"), ".koma-launcher");
    }

    public String getLastSyncStatus() {
        return lastSyncStatus;
    }

    public UUID resolveLocalPlayerUuid() {
        String prop = System.getProperty("koma.player.uuid");
        UUID parsed = parseUuidFlexible(prop);
        if (parsed != null) return parsed;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.player != null && mc.player.getUuid() != null) {
            return mc.player.getUuid();
        }
        if (mc.getSession() != null) {
            UUID fromSession = parseUuidFlexible(mc.getSession().getUuid());
            if (fromSession != null) return fromSession;
            String name = mc.getSession().getUsername();
            if (name != null && !name.isBlank()) {
                return UUID.nameUUIDFromBytes(("OfflinePlayer:" + name).getBytes(StandardCharsets.UTF_8));
            }
        }
        return UUID.nameUUIDFromBytes("OfflinePlayer:Player".getBytes(StandardCharsets.UTF_8));
    }

    private static UUID parseUuidFlexible(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        try {
            if (clean.length() == 32 && !clean.contains("-")) {
                clean = clean.substring(0, 8) + "-" + clean.substring(8, 12) + "-"
                    + clean.substring(12, 16) + "-" + clean.substring(16, 20) + "-" + clean.substring(20);
            }
            return UUID.fromString(clean);
        } catch (Exception ignored) {
            return null;
        }
    }

    public Identifier getWhiteTexture() {
        if (whiteTextureId != null) return whiteTextureId;
        try {
            NativeImage img = new NativeImage(1, 1, true);
            img.setColor(0, 0, 0xFFFFFFFF);
            NativeImageBackedTexture tex = new NativeImageBackedTexture(img);
            whiteTextureId = MinecraftClient.getInstance().getTextureManager()
                .registerDynamicTexture("koma_white_pixel", tex);
            return whiteTextureId;
        } catch (Exception ignored) {
            return new Identifier("minecraft", "textures/misc/white.png");
        }
    }

    public CosmeticProfile getProfile(UUID playerUuid) {
        if (playerUuid == null) return null;
        String key = playerUuid.toString().toLowerCase(Locale.ROOT);
        long now = System.currentTimeMillis();
        boolean isLocal = key.equals(resolveLocalPlayerUuid().toString().toLowerCase(Locale.ROOT));

        CachedProfile cached = profileCache.get(key);
        if (cached != null) {
            long ttl = isLocal ? LOCAL_RELOAD_MS : REMOTE_REFRESH_MS;
            if ((now - cached.loadedAt) < ttl) {
                return cached.profile;
            }
        }

        File profileFile = new File(cosmeticsRoot, key + ".json");
        if (profileFile.isFile()) {
            long mod = profileFile.lastModified();
            if (cached == null || cached.lastModified != mod) {
                CosmeticProfile loaded = readProfileFile(profileFile);
                if (loaded != null) {
                    normalizeProfile(loaded, key);
                    cached = new CachedProfile(loaded, now, mod);
                    profileCache.put(key, cached);
                    return loaded;
                }
            } else {
                cached.loadedAt = now;
            }
        } else if (isLocal) {
            if (cached == null) {
                cached = new CachedProfile(null, now, 0L);
                profileCache.put(key, cached);
            } else {
                cached.loadedAt = now;
            }
        }

        // Pull from Appwrite asynchronously so other players' cosmetics & live edits show up automatically
        if (remoteInFlight.add(key)) {
            if (cached != null) cached.loadedAt = now;
            executor.submit(() -> {
                try {
                    CosmeticProfile remote = fetchFromAppwrite(key);
                    if (remote != null) {
                        normalizeProfile(remote, key);
                        // Keep newer local edits if local file was saved more recently
                        CosmeticProfile current = profileCache.containsKey(key) ? profileCache.get(key).profile : null;
                        if (isLocal && current != null && current.updatedAt != null && !current.updatedAt.isEmpty()
                            && remote.updatedAt != null && current.updatedAt.compareTo(remote.updatedAt) > 0) {
                            return;
                        }
                        long mod = profileFile.isFile() ? profileFile.lastModified() : 0L;
                        profileCache.put(key, new CachedProfile(remote, System.currentTimeMillis(), mod));
                    }
                } finally {
                    remoteInFlight.remove(key);
                }
            });
        }
        return cached != null ? cached.profile : null;
    }

    public CosmeticProfile getOrCreateLocalProfile() {
        UUID uuid = resolveLocalPlayerUuid();
        String key = uuid.toString().toLowerCase(Locale.ROOT);
        CosmeticProfile p = getProfile(uuid);
        if (p == null) {
            p = new CosmeticProfile();
            p.playerUuid = key;
            MinecraftClient mc = MinecraftClient.getInstance();
            p.username = mc.getSession() != null ? mc.getSession().getUsername() : "Player";
            p.equipped = new HashMap<>();
            profileCache.put(key, new CachedProfile(p, System.currentTimeMillis(), 0L));
        }
        if (p.equipped == null) p.equipped = new HashMap<>();
        return p;
    }

    /**
     * Immediately updates the in-memory profile for instant (same-frame) feedback in-game.
     */
    public void applyLocalEditInstant(CosmeticProfile profile) {
        if (profile == null) return;
        UUID uuid = resolveLocalPlayerUuid();
        String key = uuid.toString().toLowerCase(Locale.ROOT);
        profile.playerUuid = key;
        profile.updatedAt = Instant.now().toString();
        normalizeProfile(profile, key);
        profileCache.put(key, new CachedProfile(profile, System.currentTimeMillis(), -1L));
    }

    /**
     * Saves the local profile atomically to disk and pushes it to Appwrite so other players see it live.
     */
    public void saveAndSyncLocalProfileAsync(CosmeticProfile profile) {
        if (profile == null) return;
        applyLocalEditInstant(profile);
        String key = profile.playerUuid.toLowerCase(Locale.ROOT);
        String jsonSnapshot = CosmeticProfile.GSON.toJson(profile);
        lastSyncStatus = "Saving…";

        executor.submit(() -> {
            boolean diskOk = false;
            try {
                cosmeticsRoot.mkdirs();
                File target = new File(cosmeticsRoot, key + ".json");
                File tmp = new File(cosmeticsRoot, key + ".json.tmp");
                try (OutputStreamWriter w = new OutputStreamWriter(new FileOutputStream(tmp), StandardCharsets.UTF_8)) {
                    w.write(jsonSnapshot);
                }
                try {
                    Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                } catch (Exception fallback) {
                    Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING);
                }
                diskOk = true;
                CachedProfile cp = profileCache.get(key);
                if (cp != null) {
                    cp.lastModified = target.lastModified();
                }
            } catch (Exception ignored) {
            }

            boolean cloudOk = pushToAppwrite(profile);
            if (cloudOk) {
                lastSyncStatus = "Synced live";
            } else if (diskOk) {
                lastSyncStatus = "Saved locally";
            } else {
                lastSyncStatus = "Save failed";
            }
        });
    }

    /**
     * Lists items available for the selected slot in the in-game customizer:
     * combines locally cached assets (`manifest.json` + directory scan), currently equipped items,
     * and public store catalog entries matching the slot.
     */
    public List<CatalogItem> getSelectableItemsForSlot(String slot, CosmeticProfile profile) {
        String normSlot = CosmeticProfile.normalizeSlot(slot);
        Map<String, CatalogItem> byId = new LinkedHashMap<>();

        // 1. Currently equipped item (always selectable even if custom/local)
        if (profile != null) {
            if ("capes".equals(normSlot) && profile.capeId != null && !profile.capeId.isBlank()) {
                byId.put(profile.capeId, describeItem(profile.capeId, "capes", null));
            }
            if (profile.equipped != null) {
                CosmeticProfile.EquippedSlot eq = profile.equipped.get(normSlot);
                if (eq != null && !eq.resolveId().isEmpty()) {
                    byId.put(eq.resolveId(), describeItem(eq.resolveId(), normSlot, eq));
                }
            }
            if (profile.customAssets != null) {
                for (CosmeticProfile.CustomAsset asset : profile.customAssets) {
                    if (asset == null || asset.id == null || asset.id.isBlank()) continue;
                    String aSlot = CosmeticProfile.normalizeSlot(asset.category);
                    if (!normSlot.equals(aSlot)) continue;
                    String niceName = (asset.name != null && !asset.name.isBlank()) ? asset.name : prettifyId(asset.id);
                    String modelOrTex = (asset.modelUrl != null && !asset.modelUrl.isBlank())
                        ? asset.modelUrl
                        : (asset.textureDataUrl != null && asset.textureDataUrl.startsWith("http") ? asset.textureDataUrl : "");
                    byId.putIfAbsent(asset.id, new CatalogItem(
                        asset.id,
                        niceName,
                        normSlot,
                        (asset.attachment != null && !asset.attachment.isBlank()) ? asset.attachment : CosmeticProfile.defaultAttachmentForSlot(normSlot),
                        asset.primaryColor != null ? asset.primaryColor : "#7C3AED",
                        asset.secondaryColor != null ? asset.secondaryColor : "#1E1B2E",
                        asset.accentColor != null ? asset.accentColor : "#A855F7",
                        modelOrTex,
                        "",
                        (asset.modelFormat != null && !asset.modelFormat.isBlank()) ? asset.modelFormat : ("capes".equals(normSlot) ? "texture" : "mcjson"),
                        asset.animated,
                        asset.modelTextures != null ? asset.modelTextures : new HashMap<>()
                    ));
                }
            }
        }

        // 2. Cached items in <dataRoot>/koma-cosmetics/assets/
        reloadManifestIfNeeded(false);
        for (String pid : manifestFileNames.keySet()) {
            CatalogItem meta = catalogMap.get(pid);
            if (meta != null && normSlot.equals(meta.slot)) {
                byId.putIfAbsent(pid, meta);
            } else if (meta == null && inferSlotFromId(pid).equals(normSlot)) {
                byId.putIfAbsent(pid, describeItem(pid, normSlot, null));
            }
        }
        File[] files = assetsDir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (!f.isFile()) continue;
                String fn = f.getName();
                if ("manifest.json".equalsIgnoreCase(fn)) continue;
                int dot = fn.lastIndexOf('.');
                if (dot <= 0) continue;
                String id = fn.substring(0, dot);
                String ext = fn.substring(dot + 1).toLowerCase(Locale.ROOT);
                if (!ext.equals("json") && !ext.equals("png") && !ext.equals("webp")) continue;
                CatalogItem meta = catalogMap.get(id);
                if (meta != null) {
                    if (normSlot.equals(meta.slot)) byId.putIfAbsent(id, meta);
                } else {
                    String inferred = ext.equals("png") || ext.equals("webp") ? "capes" : inferSlotFromId(id);
                    if (normSlot.equals(inferred)) byId.putIfAbsent(id, describeItem(id, normSlot, null));
                }
            }
        }

        // 3. Any matching catalog entries already loaded
        for (CatalogItem item : catalogMap.values()) {
            if (normSlot.equals(item.slot)) {
                byId.putIfAbsent(item.id, item);
            }
        }

        List<CatalogItem> list = new ArrayList<>(byId.values());
        list.sort(Comparator.comparing(a -> a.name.toLowerCase(Locale.ROOT)));
        return list;
    }

    public CatalogItem describeItem(String itemId, String slot, CosmeticProfile.EquippedSlot eq) {
        CatalogItem meta = catalogMap.get(itemId);
        if (meta != null) return meta;
        String niceName = (eq != null && eq.name != null && !eq.name.isBlank())
            ? eq.name
            : prettifyId(itemId);
        return new CatalogItem(
            itemId,
            niceName,
            slot,
            eq != null && eq.attachment != null && !eq.attachment.isBlank() ? eq.attachment : CosmeticProfile.defaultAttachmentForSlot(slot),
            eq != null && eq.primaryColor != null ? eq.primaryColor : "#7C3AED",
            eq != null && eq.secondaryColor != null ? eq.secondaryColor : "#1E1B2E",
            eq != null && eq.accentColor != null ? eq.accentColor : "#A855F7",
            eq != null && eq.modelUrl != null ? eq.modelUrl : "",
            "",
            eq != null && eq.modelFormat != null ? eq.modelFormat : ("capes".equals(slot) ? "texture" : "mcjson"),
            eq != null && eq.animated,
            eq != null && eq.modelTextures != null ? new HashMap<>(eq.modelTextures) : new HashMap<>()
        );
    }

    private static String inferSlotFromId(String id) {
        String lower = id.toLowerCase(Locale.ROOT);
        if (lower.contains("cape")) return "capes";
        if (lower.contains("hat") || lower.contains("crown") || lower.contains("helm") || lower.contains("ear")) return "hats";
        if (lower.contains("glass") || lower.contains("mask") || lower.contains("visor") || lower.contains("goggle")) return "glasses";
        if (lower.contains("wing") || lower.contains("back") || lower.contains("jet") || lower.contains("tail") || lower.contains("aegis")) return "back";
        return "other";
    }

    private static String prettifyId(String id) {
        String s = id.replace('_', ' ').replace('-', ' ').trim();
        return s.length() > 26 ? s.substring(0, 26) + "…" : s;
    }

    public Identifier getOrLoadCapeTexture(String capeId) {
        if (capeId == null || capeId.isBlank()) return null;
        String cleanA = sanitizeLauncherAssetId(capeId);
        String cleanB = sanitizeLegacyId(capeId);
        Identifier existing = capeTextureCache.get(cleanA);
        if (existing != null) return existing;

        long now = System.currentTimeMillis();
        Long retryAt = missingCapeRetryAt.get(cleanA);
        if (retryAt != null && now < retryAt) {
            return null;
        }

        reloadManifestIfNeeded(false);
        File pngFile = findAssetFile(capeId, ".png");
        if (pngFile == null || !pngFile.isFile()) {
            missingCapeRetryAt.put(cleanA, now + MISSING_ASSET_RETRY_MS);
            maybeDownloadAssetAsync(capeId, "capes", null);
            return null;
        }
        try (FileInputStream fis = new FileInputStream(pngFile)) {
            NativeImage image = NativeImage.read(fis);
            int w = image.getWidth();
            int h = image.getHeight();
            boolean isAtlas = w > 0 && h > 0 && Math.abs((w / (float) h) - 2.0f) < 0.08f;
            NativeImageBackedTexture texture = new NativeImageBackedTexture(image);
            String regKey = ("koma_cape_" + cleanB).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
            Identifier loc = MinecraftClient.getInstance().getTextureManager().registerDynamicTexture(regKey, texture);
            capeTextureCache.put(cleanA, loc);
            capeIsAtlasMap.put(cleanA, isAtlas);
            missingCapeRetryAt.remove(cleanA);
            return loc;
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed reading cape PNG " + pngFile.getName() + ": " + e.getMessage());
            missingCapeRetryAt.put(cleanA, now + MISSING_ASSET_RETRY_MS);
            return null;
        }
    }

    public boolean isStandardCapeAtlas(String capeId) {
        if (capeId == null || capeId.isBlank()) return false;
        Boolean v = capeIsAtlasMap.get(sanitizeLauncherAssetId(capeId));
        return v != null && v;
    }

    public CatalogItem getCatalogItem(String itemId) {
        return itemId != null ? catalogMap.get(itemId) : null;
    }

    public Identifier getOrLoadModelTexture(
        String itemId,
        JsonObject model,
        String texSlot,
        Map<String, String> slotModelTextures,
        String fallbackModelUrl
    ) {
        String resolvedUrl = resolveModelTextureUrl(itemId, model, texSlot, slotModelTextures, fallbackModelUrl);
        if (resolvedUrl == null || resolvedUrl.isBlank()) return null;
        String cacheKey = sanitizeLauncherAssetId(itemId + "_" + texSlot + "_" + Integer.toHexString(resolvedUrl.hashCode()));
        Identifier cached = modelTextureCache.get(cacheKey);
        if (cached != null) return cached;

        long now = System.currentTimeMillis();
        Long retryAt = missingModelTexRetryAt.get(cacheKey);
        if (retryAt != null && now < retryAt) {
            return null;
        }

        modelTexDir.mkdirs();
        File texFile = new File(modelTexDir, "tex_" + cacheKey + ".png");
        if (!texFile.isFile() || texFile.length() == 0L) {
            missingModelTexRetryAt.put(cacheKey, now + MISSING_ASSET_RETRY_MS);
            downloadModelTextureAsync(cacheKey, resolvedUrl, texFile);
            return null;
        }
        try (FileInputStream fis = new FileInputStream(texFile)) {
            NativeImage image = NativeImage.read(fis);
            NativeImageBackedTexture texture = new NativeImageBackedTexture(image);
            String regKey = ("koma_mtex_" + cacheKey).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
            Identifier loc = MinecraftClient.getInstance().getTextureManager().registerDynamicTexture(regKey, texture);
            modelTextureCache.put(cacheKey, loc);
            missingModelTexRetryAt.remove(cacheKey);
            return loc;
        } catch (Exception e) {
            missingModelTexRetryAt.put(cacheKey, now + MISSING_ASSET_RETRY_MS);
            return null;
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
        if (slotModelTextures != null && slotModelTextures.containsKey(normSlot)) {
            String u = slotModelTextures.get(normSlot);
            if (u != null && !u.isBlank()) return resolveAssetUrl(u);
        }
        CatalogItem meta = catalogMap.get(itemId);
        if (meta != null && meta.modelTextures != null && meta.modelTextures.containsKey(normSlot)) {
            String u = meta.modelTextures.get(normSlot);
            if (u != null && !u.isBlank()) return resolveAssetUrl(u);
        }
        if (model != null && model.has("textures") && model.get("textures").isJsonObject()) {
            String modelUrl = (fallbackModelUrl != null && !fallbackModelUrl.isBlank())
                ? fallbackModelUrl
                : (meta != null ? meta.modelUrl : "");
            String baseTexUrl = inferTexturesBaseUrl(resolveAssetUrl(modelUrl == null ? "" : modelUrl));
            if (baseTexUrl != null) {
                JsonObject textures = model.getAsJsonObject("textures");
                for (String key : textures.keySet()) {
                    if ("particle".equalsIgnoreCase(key)) continue;
                    if (!normalizeTexSlot(key).equals(normSlot)) continue;
                    JsonElement val = textures.get(key);
                    if (val == null || val.isJsonNull()) continue;
                    String ref = val.getAsString().trim();
                    if (ref.isEmpty() || ref.startsWith("#")) continue;
                    String rel = ref.replaceFirst("(?i)^minecraft:", "").replaceFirst("^/+", "");
                    if (!rel.toLowerCase(Locale.ROOT).endsWith(".png")
                        && !rel.toLowerCase(Locale.ROOT).endsWith(".webp")
                        && !rel.toLowerCase(Locale.ROOT).endsWith(".jpg")
                        && !rel.toLowerCase(Locale.ROOT).endsWith(".jpeg")) {
                        rel = rel + ".png";
                    }
                    return baseTexUrl + "/" + rel;
                }
            }
        }
        return null;
    }

    private static String inferTexturesBaseUrl(String resolvedModelUrl) {
        if (resolvedModelUrl == null || resolvedModelUrl.isBlank()) return null;
        String marker = "/assets/minecraft/models/";
        int idx = resolvedModelUrl.toLowerCase(Locale.ROOT).indexOf(marker);
        if (idx < 0) return null;
        return resolvedModelUrl.substring(0, idx) + "/assets/minecraft/textures";
    }

    public static String normalizeTexSlot(String raw) {
        if (raw == null || raw.isBlank()) return "primary";
        String clean = raw.replaceFirst("^#", "").toLowerCase(Locale.ROOT);
        if (clean.contains("lens") || clean.contains("glass")) return "lens";
        if (clean.contains("glow") || clean.contains("emissive")) return "glow";
        if (clean.contains("metal") || clean.contains("trim") || clean.contains("steel")) return "metal";
        if (clean.contains("secondary")) return "secondary";
        return "primary";
    }

    private void downloadModelTextureAsync(String cacheKey, String resolvedUrl, File dest) {
        if (!isAllowedUrl(resolvedUrl)) return;
        String cleanPath = stripQueryAndFragment(resolvedUrl).toLowerCase(Locale.ROOT);
        boolean isWebp = cleanPath.endsWith(".webp");
        if (!cleanPath.endsWith(".png") && !isWebp) return;
        String flightKey = "mtex|" + cacheKey;
        if (!assetDownloadsInFlight.add(flightKey)) return;

        executor.submit(() -> {
            HttpURLConnection conn = null;
            try {
                if (dest.isFile() && dest.length() > 0L) return;
                modelTexDir.mkdirs();
                conn = (HttpURLConnection) new URL(resolvedUrl).openConnection();
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(8000);
                if (conn.getResponseCode() == 200) {
                    File downloadTarget = isWebp ? new File(modelTexDir, "tex_" + cacheKey + ".webp") : dest;
                    File tmp = new File(modelTexDir, downloadTarget.getName() + ".tmp");
                    try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
                        byte[] buf = new byte[8192];
                        int r;
                        long total = 0L;
                        while ((r = in.read(buf)) != -1) {
                            total += r;
                            if (total > 4 * 1024 * 1024L) throw new RuntimeException("Texture too large");
                            out.write(buf, 0, r);
                        }
                    }
                    Files.move(tmp.toPath(), downloadTarget.toPath(), StandardCopyOption.REPLACE_EXISTING);
                    if (isWebp) {
                        decodeWebpToPng(downloadTarget, dest);
                    }
                    missingModelTexRetryAt.remove(cacheKey);
                }
            } catch (Exception e) {
                System.err.println("[KOMA Cosmetics] Model texture download failed for " + resolvedUrl + ": " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
                assetDownloadsInFlight.remove(flightKey);
            }
        });
    }

    public JsonObject getOrLoadMcJsonModel(String itemId) {
        return getOrLoadMcJsonModel(itemId, null);
    }

    public JsonObject getOrLoadMcJsonModel(String itemId, String fallbackModelUrl) {
        if (itemId == null || itemId.isBlank()) return null;
        String cleanA = sanitizeLauncherAssetId(itemId);
        JsonObject cached = modelCache.get(cleanA);
        if (cached != null) return cached;

        long now = System.currentTimeMillis();
        Long retryAt = missingModelRetryAt.get(cleanA);
        if (retryAt != null && now < retryAt) {
            return null;
        }

        reloadManifestIfNeeded(false);
        File jsonFile = findAssetFile(itemId, ".json");
        if (jsonFile == null || !jsonFile.isFile()) {
            missingModelRetryAt.put(cleanA, now + MISSING_ASSET_RETRY_MS);
            maybeDownloadAssetAsync(itemId, inferSlotFromId(itemId), fallbackModelUrl);
            return null;
        }
        try (InputStreamReader reader = new InputStreamReader(new FileInputStream(jsonFile), StandardCharsets.UTF_8)) {
            JsonObject obj = JsonParser.parseReader(reader).getAsJsonObject();
            modelCache.put(cleanA, obj);
            missingModelRetryAt.remove(cleanA);
            return obj;
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed parsing model JSON " + jsonFile.getName() + ": " + e.getMessage());
            missingModelRetryAt.put(cleanA, now + MISSING_ASSET_RETRY_MS);
            return null;
        }
    }

    private File findAssetFile(String rawId, String ext) {
        String c1 = sanitizeLauncherAssetId(rawId);
        String c2 = sanitizeLegacyId(rawId);
        String[] candidates = new String[]{
            manifestFileNames.getOrDefault(rawId, ""),
            manifestFileNames.getOrDefault(c1, ""),
            c1 + ext,
            c2 + ext,
            rawId + ext
        };
        for (String name : candidates) {
            if (name == null || name.isBlank()) continue;
            if (".png".equals(ext) && name.toLowerCase(Locale.ROOT).endsWith(".webp")) {
                File sibling = new File(assetsDir, name.substring(0, name.length() - 5) + ".png");
                if (sibling.isFile() && sibling.length() > 0L) return sibling;
                File webp = new File(assetsDir, name);
                if (webp.isFile() && webp.length() > 0L && decodeWebpToPng(webp, sibling)) {
                    return sibling;
                }
                continue;
            }
            if (!name.toLowerCase(Locale.ROOT).endsWith(ext)) continue;
            File f = new File(assetsDir, name);
            if (f.isFile() && f.length() > 0L) return f;
        }
        if (".png".equals(ext)) {
            String[] webpNames = new String[]{c1 + ".webp", c2 + ".webp", rawId + ".webp"};
            for (String wn : webpNames) {
                File wf = new File(assetsDir, wn);
                if (wf.isFile() && wf.length() > 0L) {
                    File outPng = new File(assetsDir, c1 + ".png");
                    if (decodeWebpToPng(wf, outPng)) return outPng;
                }
            }
        }
        return null;
    }

    private void maybeDownloadAssetAsync(String itemId, String slot, String fallbackModelUrl) {
        CatalogItem meta = catalogMap.get(itemId);
        String rawUrl = "";
        if (meta != null) {
            rawUrl = "capes".equals(slot)
                ? (!meta.modelUrl.isEmpty() ? meta.modelUrl : meta.imageUrl)
                : meta.modelUrl;
        }
        if ((rawUrl == null || rawUrl.isBlank()) && fallbackModelUrl != null && !fallbackModelUrl.isBlank()) {
            rawUrl = fallbackModelUrl;
        }
        if (rawUrl == null || rawUrl.isBlank()) return;
        String resolvedUrl = resolveAssetUrl(rawUrl);
        if (!isAllowedUrl(resolvedUrl)) return;
        String cleanPath = stripQueryAndFragment(resolvedUrl).toLowerCase(Locale.ROOT);
        boolean isJson = cleanPath.endsWith(".json");
        boolean isWebp = cleanPath.endsWith(".webp");
        boolean isPng = cleanPath.endsWith(".png");
        if (!isPng && !isWebp && !isJson) return;
        String key = itemId + "|" + resolvedUrl;
        if (!assetDownloadsInFlight.add(key)) return;

        executor.submit(() -> {
            HttpURLConnection conn = null;
            try {
                String safeId = sanitizeLauncherAssetId(itemId);
                String ext = isJson ? ".json" : (isWebp ? ".webp" : ".png");
                File dest = new File(assetsDir, safeId + ext);
                File pngOut = isWebp ? new File(assetsDir, safeId + ".png") : dest;
                if (pngOut.isFile() && pngOut.length() > 0L) return;
                if (isWebp && dest.isFile() && dest.length() > 0L) {
                    if (decodeWebpToPng(dest, pngOut)) {
                        capeTextureCache.remove(safeId);
                        missingCapeRetryAt.remove(safeId);
                    }
                    return;
                }
                conn = (HttpURLConnection) new URL(resolvedUrl).openConnection();
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(8000);
                if (conn.getResponseCode() == 200) {
                    File tmp = new File(assetsDir, safeId + ext + ".tmp");
                    try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
                        byte[] buf = new byte[8192];
                        int r;
                        long total = 0L;
                        while ((r = in.read(buf)) != -1) {
                            total += r;
                            if (total > 4 * 1024 * 1024L) throw new RuntimeException("Asset too large");
                            out.write(buf, 0, r);
                        }
                    }
                    Files.move(tmp.toPath(), dest.toPath(), StandardCopyOption.REPLACE_EXISTING);
                    if (isWebp) {
                        decodeWebpToPng(dest, pngOut);
                    }
                    modelCache.remove(safeId);
                    capeTextureCache.remove(safeId);
                    missingCapeRetryAt.remove(safeId);
                    missingModelRetryAt.remove(safeId);
                }
            } catch (Exception e) {
                System.err.println("[KOMA Cosmetics] Asset download failed for " + itemId + ": " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
                assetDownloadsInFlight.remove(key);
            }
        });
    }

    private void reloadManifestIfNeeded(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && (now - lastManifestCheckMs) < MANIFEST_CHECK_MS) {
            return;
        }
        lastManifestCheckMs = now;
        File mf = new File(assetsDir, "manifest.json");
        if (!mf.isFile()) return;
        long mod = mf.lastModified();
        if (!force && mod == manifestLastModified) return;
        try (InputStreamReader r = new InputStreamReader(new FileInputStream(mf), StandardCharsets.UTF_8)) {
            JsonObject root = JsonParser.parseReader(r).getAsJsonObject();
            manifestFileNames.clear();
            for (String k : root.keySet()) {
                JsonElement el = root.get(k);
                if (el == null || !el.isJsonObject()) continue;
                JsonObject val = el.getAsJsonObject();
                String fn = (val.has("fileName") && !val.get("fileName").isJsonNull()) ? val.get("fileName").getAsString() : "";
                if (!fn.isBlank()) manifestFileNames.put(k, fn);
            }
            manifestLastModified = mod;
            missingCapeRetryAt.clear();
            missingModelRetryAt.clear();
        } catch (Exception e) {
            System.err.println("[KOMA Cosmetics] Failed reading manifest.json: " + e.getMessage());
        }
    }

    private void ensureCatalogLoadedAsync() {
        if (catalogFetchStarted) return;
        catalogFetchStarted = true;
        executor.submit(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(PUBLIC_SITE_BASE + "/data/store-products.json").openConnection();
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(8000);
                if (conn.getResponseCode() != 200) return;
                String body = readStream(conn.getInputStream());
                JsonElement parsed = JsonParser.parseString(body);
                if (!parsed.isJsonArray()) return;
                JsonArray arr = parsed.getAsJsonArray();
                for (JsonElement je : arr) {
                    if (!je.isJsonObject()) continue;
                    JsonObject o = je.getAsJsonObject();
                    String id = str(o, "id", "");
                    if (id.isEmpty()) continue;
                    String cat = str(o, "category", inferSlotFromId(id));
                    String slot = CosmeticProfile.normalizeSlot(cat);
                    Map<String, String> modelTextures = new HashMap<>();
                    if (o.has("modelTextures") && o.get("modelTextures").isJsonObject()) {
                        JsonObject mt = o.getAsJsonObject("modelTextures");
                        for (String tk : mt.keySet()) {
                            String tv = str(mt, tk, "");
                            if (!tv.isBlank()) modelTextures.put(normalizeTexSlot(tk), tv);
                        }
                    }
                    catalogMap.put(id, new CatalogItem(
                        id,
                        str(o, "name", prettifyId(id)),
                        slot,
                        str(o, "attachment", CosmeticProfile.defaultAttachmentForSlot(slot)),
                        str(o, "primaryColor", "#7C3AED"),
                        str(o, "secondaryColor", "#1E1B2E"),
                        str(o, "accentColor", "#A855F7"),
                        str(o, "modelUrl", ""),
                        str(o, "imageUrl", ""),
                        str(o, "modelFormat", "capes".equals(slot) ? "texture" : "mcjson"),
                        o.has("animated") && o.get("animated").getAsBoolean(),
                        modelTextures
                    ));
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private CosmeticProfile fetchFromAppwrite(String playerUuid) {
        String docId = uuidToDocId(playerUuid);
        if (docId.isEmpty() || appwriteEndpoint.isEmpty() || appwriteProject.isEmpty()) return null;
        HttpURLConnection conn = null;
        try {
            String url = appwriteEndpoint + "/databases/" + appwriteDatabase
                + "/collections/" + COSMETICS_COLLECTION + "/documents/" + docId;
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4500);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("X-Appwrite-Project", appwriteProject);
            if (conn.getResponseCode() != 200) return null;

            JsonObject doc = JsonParser.parseString(readStream(conn.getInputStream())).getAsJsonObject();
            CosmeticProfile p = new CosmeticProfile();
            p.playerUuid = str(doc, "playerUuid", playerUuid).toLowerCase(Locale.ROOT);
            p.username = str(doc, "username", "");
            p.selectedSkinId = str(doc, "selectedSkinId", "");
            p.skinModel = str(doc, "skinModel", "Classic");
            p.capeId = str(doc, "capeId", "");
            p.capeColor = str(doc, "capeColor", "#1E1033");
            p.updatedAt = str(doc, "updatedAt", "");
            p.equipped = new HashMap<>();
            String eqRaw = str(doc, "equippedJson", "{}");
            try {
                JsonObject eqObj = JsonParser.parseString(eqRaw).getAsJsonObject();
                for (String slotKey : eqObj.keySet()) {
                    JsonElement el = eqObj.get(slotKey);
                    if (el != null && el.isJsonObject()) {
                        CosmeticProfile.EquippedSlot slot = CosmeticProfile.GSON.fromJson(el, CosmeticProfile.EquippedSlot.class);
                        if (slot != null && !slot.resolveId().isEmpty()) {
                            p.equipped.put(slotKey, slot);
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

    private boolean pushToAppwrite(CosmeticProfile profile) {
        String docId = uuidToDocId(profile.playerUuid);
        if (docId.isEmpty() || appwriteEndpoint.isEmpty() || appwriteProject.isEmpty()) return false;

        JsonObject payload = new JsonObject();
        payload.addProperty("playerUuid", profile.playerUuid.toLowerCase(Locale.ROOT));
        payload.addProperty("username", profile.username != null ? profile.username : "");
        payload.addProperty("selectedSkinId", profile.selectedSkinId != null ? profile.selectedSkinId : "");
        payload.addProperty("skinModel", "Slim".equalsIgnoreCase(profile.skinModel) ? "Slim" : "Classic");
        payload.addProperty("capeId", profile.capeId != null ? profile.capeId : "");
        payload.addProperty("capeColor", profile.capeColor != null ? profile.capeColor : "#1E1033");
        String eqJson = CosmeticProfile.GSON.toJson(profile.equipped != null ? profile.equipped : new HashMap<>());
        if (eqJson.length() > 4096) {
            Map<String, Object> compact = new HashMap<>();
            if (profile.equipped != null) {
                for (Map.Entry<String, CosmeticProfile.EquippedSlot> e : profile.equipped.entrySet()) {
                    CosmeticProfile.EquippedSlot s = e.getValue();
                    if (s == null || s.resolveId().isEmpty()) continue;
                    Map<String, Object> item = new HashMap<>();
                    item.put("itemId", s.resolveId());
                    item.put("category", s.category);
                    item.put("attachment", s.attachment);
                    item.put("transform", s.ensureTransform());
                    compact.put(e.getKey(), item);
                }
            }
            eqJson = CosmeticProfile.GSON.toJson(compact);
            if (eqJson.length() > 4096) eqJson = "{}";
        }
        payload.addProperty("equippedJson", eqJson);
        payload.addProperty("updatedAt", profile.updatedAt != null ? profile.updatedAt : Instant.now().toString());

        JsonObject wrapper = new JsonObject();
        wrapper.add("data", payload);
        String body = wrapper.toString();

        String baseUrl = appwriteEndpoint + "/databases/" + appwriteDatabase
            + "/collections/" + COSMETICS_COLLECTION + "/documents";

        int patchCode = sendJsonRequest(baseUrl + "/" + docId, "PATCH", body);
        if (patchCode >= 200 && patchCode < 300) return true;
        if (patchCode == 404) {
            JsonObject createWrapper = new JsonObject();
            createWrapper.addProperty("documentId", docId);
            createWrapper.add("data", payload);
            int postCode = sendJsonRequest(baseUrl, "POST", createWrapper.toString());
            return postCode >= 200 && postCode < 300;
        }
        return false;
    }

    private int sendJsonRequest(String url, String method, String jsonBody) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(5000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("X-Appwrite-Project", appwriteProject);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(jsonBody.getBytes(StandardCharsets.UTF_8));
            }
            return conn.getResponseCode();
        } catch (Exception ignored) {
            return -1;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void normalizeProfile(CosmeticProfile p, String uuid) {
        if (p.playerUuid == null || p.playerUuid.isBlank()) p.playerUuid = uuid;
        if (p.equipped == null) p.equipped = new HashMap<>();
        CosmeticProfile.EquippedSlot capeSlot = p.equipped.get("capes");
        if (capeSlot != null && !capeSlot.resolveId().isEmpty()) {
            if (p.capeId == null || p.capeId.isBlank()) {
                p.capeId = capeSlot.resolveId();
            }
            if ((p.capeColor == null || p.capeColor.isBlank()) && capeSlot.primaryColor != null && !capeSlot.primaryColor.isBlank()) {
                p.capeColor = capeSlot.primaryColor;
            }
        }
    }

    private CosmeticProfile readProfileFile(File file) {
        try (InputStreamReader reader = new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8)) {
            return CosmeticProfile.GSON.fromJson(reader, CosmeticProfile.class);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String readStream(InputStream is) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
        }
        return sb.toString();
    }

    private static String str(JsonObject o, String key, String fallback) {
        if (o == null || !o.has(key) || o.get(key).isJsonNull()) return fallback;
        try {
            return o.get(key).getAsString();
        } catch (Exception e) {
            return fallback;
        }
    }

    private static String uuidToDocId(String uuid) {
        if (uuid == null) return "";
        String clean = uuid.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        return clean.length() > 36 ? clean.substring(0, 36) : clean;
    }

    private static String resolveAssetUrl(String raw) {
        String t = raw.trim();
        if (t.startsWith("https://") || t.startsWith("http://")) return t;
        if (t.startsWith("./")) return PUBLIC_SITE_BASE + "/" + t.substring(2);
        if (t.startsWith("/")) return PUBLIC_SITE_BASE + t;
        return PUBLIC_SITE_BASE + "/" + t;
    }

    private static boolean isAllowedUrl(String raw) {
        try {
            URI uri = URI.create(raw);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            return "https".equalsIgnoreCase(uri.getScheme()) && (
                host.equals("mahdyuugglandy.github.io")
                    || host.endsWith(".github.io")
                    || host.endsWith(".githubusercontent.com")
                    || host.endsWith(".appwrite.io")
                    || host.endsWith(".appwrite.run")
            );
        } catch (Exception e) {
            return false;
        }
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
