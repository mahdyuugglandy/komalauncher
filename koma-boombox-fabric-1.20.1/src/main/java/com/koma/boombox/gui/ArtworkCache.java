package com.koma.boombox.gui;

import com.koma.boombox.KomaBoomboxFabricClient;
import com.koma.boombox.utils.SecurityValidator;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Lightweight async album artwork cache (Fabric 1.20.1).
 */
public final class ArtworkCache {
    private static final long MAX_IMAGE_BYTES = 2L * 1024L * 1024L;
    private static final ExecutorService LOADER = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "koma-boombox-artwork");
        t.setDaemon(true);
        return t;
    });
    private static final Set<String> IN_FLIGHT = ConcurrentHashMap.newKeySet();
    private static final Map<String, Identifier> TEXTURES = new LinkedHashMap<>();

    private ArtworkCache() {}

    public static Identifier getOrLoad(String rawUrl) {
        if (!KomaBoomboxFabricClient.CONFIG.enableArtworkCache || !SecurityValidator.isValidImageUrl(rawUrl)) {
            return null;
        }
        String url = rawUrl.trim();
        synchronized (TEXTURES) {
            if (TEXTURES.containsKey(url)) return TEXTURES.get(url);
        }
        if (!IN_FLIGHT.add(url)) return null;

        LOADER.submit(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(6000);
                conn.setRequestProperty("User-Agent", "KOMA-Boombox/1.0");
                if (conn.getResponseCode() != 200) return;
                long len = conn.getContentLengthLong();
                if (len > MAX_IMAGE_BYTES) return;
                BufferedImage img;
                try (InputStream is = conn.getInputStream()) {
                    img = ImageIO.read(is);
                }
                if (img == null) return;
                int size = 64;
                NativeImage nativeImg = new NativeImage(size, size, true);
                for (int y = 0; y < size; y++) {
                    int sy = (y * img.getHeight()) / size;
                    for (int x = 0; x < size; x++) {
                        int sx = (x * img.getWidth()) / size;
                        int argb = img.getRGB(sx, sy);
                        int a = (argb >> 24) & 0xFF;
                        int r = (argb >> 16) & 0xFF;
                        int g = (argb >> 8) & 0xFF;
                        int b = argb & 0xFF;
                        nativeImg.setColor(x, y, (a << 24) | (b << 16) | (g << 8) | r);
                    }
                }
                MinecraftClient.getInstance().execute(() -> {
                    String key = "koma_art_" + Integer.toHexString(url.hashCode());
                    Identifier loc = MinecraftClient.getInstance().getTextureManager().registerDynamicTexture(key, new NativeImageBackedTexture(nativeImg));
                    synchronized (TEXTURES) {
                        int max = Math.max(4, KomaBoomboxFabricClient.CONFIG.maxArtworkCacheItems);
                        while (TEXTURES.size() >= max) {
                            String firstKey = TEXTURES.keySet().iterator().next();
                            TEXTURES.remove(firstKey);
                        }
                        TEXTURES.put(url, loc);
                    }
                });
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
                IN_FLIGHT.remove(url);
            }
        });
        return null;
    }

    public static void clear() {
        synchronized (TEXTURES) {
            TEXTURES.clear();
        }
    }
}
