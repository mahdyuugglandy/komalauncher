package com.koma.cosmetics;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.ResourceLocation;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Loads KOMA player cosmetic profiles and cached PNG/mcjson assets directly from
 * KOMA Launcher's local disk cache (%APPDATA%\KOMA-Launcher\koma-cosmetics\).
 * Supports companion PNG textures automatically converted by the launcher from .webp capes.
 */
public class CosmeticAssetCache {
    private static final long RELOAD_INTERVAL_MS = 10_000L;

    private final File cosmeticsRoot;
    private final File assetsDir;
    private final Map<String, CachedProfile> profileCache = new ConcurrentHashMap<>();
    private final Map<String, ResourceLocation> capeTextureCache = new ConcurrentHashMap<>();
    private final Map<String, JsonObject> modelCache = new ConcurrentHashMap<>();

    private static final class CachedProfile {
        final CosmeticProfile profile;
        final long loadedAt;
        final long lastModified;

        CachedProfile(CosmeticProfile profile, long loadedAt, long lastModified) {
            this.profile = profile;
            this.loadedAt = loadedAt;
            this.lastModified = lastModified;
        }
    }

    public CosmeticAssetCache() {
        File dataRoot = resolveKomaDataRoot();
        this.cosmeticsRoot = new File(dataRoot, "koma-cosmetics");
        this.assetsDir = new File(this.cosmeticsRoot, "assets");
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

    public CosmeticProfile getProfile(UUID playerUuid) {
        if (playerUuid == null) return null;
        String key = playerUuid.toString().toLowerCase();
        File profileFile = new File(cosmeticsRoot, key + ".json");
        long now = System.currentTimeMillis();
        CachedProfile cached = profileCache.get(key);
        if (cached != null && (now - cached.loadedAt) < RELOAD_INTERVAL_MS) {
            return cached.profile;
        }
        if (!profileFile.isFile()) {
            profileCache.put(key, new CachedProfile(null, now, 0L));
            return null;
        }
        long mod = profileFile.lastModified();
        if (cached != null && cached.lastModified == mod) {
            profileCache.put(key, new CachedProfile(cached.profile, now, mod));
            return cached.profile;
        }
        try (InputStreamReader reader = new InputStreamReader(new FileInputStream(profileFile), StandardCharsets.UTF_8)) {
            CosmeticProfile profile = CosmeticProfile.GSON.fromJson(reader, CosmeticProfile.class);
            if (profile != null && profile.equipped != null) {
                CosmeticProfile.EquippedSlot capeSlot = profile.equipped.get("capes");
                if (capeSlot != null && !capeSlot.resolveId().isEmpty()) {
                    profile.capeId = capeSlot.resolveId();
                }
            }
            profileCache.put(key, new CachedProfile(profile, now, mod));
            return profile;
        } catch (Exception ignored) {
            return cached != null ? cached.profile : null;
        }
    }

    /**
     * Resolves a cape PNG texture on the render thread.
     * The KOMA Launcher automatically converts .webp capes into a sibling <capeId>.png file.
     */
    public ResourceLocation getOrLoadCapeTexture(String capeId) {
        if (capeId == null || capeId.isBlank()) return null;
        String safeId = sanitizeId(capeId);
        if (safeId.isEmpty()) return null;

        ResourceLocation existing = capeTextureCache.get(safeId);
        if (existing != null) return existing;

        File pngFile = new File(assetsDir, safeId + ".png");
        if (!pngFile.isFile()) return null;

        try (FileInputStream fis = new FileInputStream(pngFile)) {
            NativeImage image = NativeImage.read(fis);
            DynamicTexture texture = new DynamicTexture(image);
            ResourceLocation loc = Minecraft.getInstance().getTextureManager()
                .register("koma_cape_" + safeId.replace('-', '_'), texture);
            capeTextureCache.put(safeId, loc);
            return loc;
        } catch (Exception ignored) {
            return null;
        }
    }

    public JsonObject getOrLoadMcJsonModel(String itemId) {
        if (itemId == null || itemId.isBlank()) return null;
        String safeId = sanitizeId(itemId);
        if (safeId.isEmpty()) return null;
        if (modelCache.containsKey(safeId)) return modelCache.get(safeId);

        File jsonFile = new File(assetsDir, safeId + ".json");
        if (!jsonFile.isFile()) return null;
        try (InputStreamReader reader = new InputStreamReader(new FileInputStream(jsonFile), StandardCharsets.UTF_8)) {
            JsonObject obj = JsonParser.parseReader(reader).getAsJsonObject();
            modelCache.put(safeId, obj);
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String sanitizeId(String raw) {
        return raw.trim().toLowerCase().replaceAll("[^a-z0-9._-]", "");
    }
}
