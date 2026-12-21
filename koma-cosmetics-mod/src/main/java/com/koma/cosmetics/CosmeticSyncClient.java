package com.koma.cosmetics;

import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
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
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Synchronizes KOMA Store & KOMA Clothes cosmetics in Minecraft 1.8.9 multiplayer.
 *
 * Security model:
 * - KOMA Launcher requests a short-lived, single-use game session ticket via POST /api/game/ticket
 *   and passes it via JVM property (-Dkoma.game.ticket=...) or env var (KOMA_GAME_TICKET).
 * - On startup, this client exchanges the ticket once via POST /api/game/session/exchange
 *   and immediately clears the ticket from memory/system properties.
 * - No KOMA passwords or long-lived account tokens are ever given to the Minecraft client.
 * - Equipped profiles for all active KOMA players on the same server are polled via
 *   GET /api/game/sync using a deterministic syncVersion digest to minimize bandwidth.
 */
public class CosmeticSyncClient {
    private static final String DEFAULT_API_BASE = "http://localhost:3000";
    private static final long CACHE_TTL_MS = 3 * 60 * 1000L;
    private static final long SYNC_INTERVAL_MS = 12_000L;
    private static final long HEARTBEAT_INTERVAL_MS = 60_000L;

    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<String, CacheEntry>();
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();
    private final ExecutorService executor = Executors.newFixedThreadPool(2);
    private final File cacheDir;
    private final File launcherCosmeticsDir;
    private final String apiBase;

    private volatile String sessionToken = null;
    private volatile String syncVersion = "";
    private volatile String currentServerKey = "lobby";
    private volatile long lastSyncMs = 0L;
    private volatile long lastHeartbeatMs = 0L;
    private volatile boolean exchangeAttempted = false;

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
        File appData = resolveKomaDataRoot();
        this.launcherCosmeticsDir = new File(appData, "koma-cosmetics");

        String configuredBase = System.getProperty("koma.api.base");
        if (configuredBase == null || configuredBase.trim().isEmpty()) {
            configuredBase = System.getenv("KOMA_API_BASE");
        }
        if (configuredBase == null || configuredBase.trim().isEmpty()) {
            configuredBase = DEFAULT_API_BASE;
        }
        this.apiBase = configuredBase.trim().replaceAll("/+$", "");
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

    public void setServerKey(String serverKey) {
        if (serverKey == null || serverKey.trim().isEmpty()) {
            this.currentServerKey = "singleplayer";
        } else {
            this.currentServerKey = serverKey.trim().toLowerCase().replaceAll("[^a-z0-9.:/_-]", "");
        }
        this.syncVersion = "";
        this.lastSyncMs = 0L;
        triggerSyncIfDue(true);
    }

    public void ensureGameSession(final String playerUuid, final String playerName) {
        if (exchangeAttempted || sessionToken != null || playerUuid == null || playerUuid.isEmpty()) {
            return;
        }
        String rawTicket = System.getProperty("koma.game.ticket");
        if (rawTicket == null || rawTicket.trim().isEmpty()) {
            rawTicket = System.getenv("KOMA_GAME_TICKET");
        }
        if (rawTicket == null || rawTicket.trim().isEmpty()) {
            return;
        }
        final String ticket = rawTicket.trim();
        // Immediately clear ticket from JVM properties so other mods cannot inspect it
        try { System.clearProperty("koma.game.ticket"); } catch (Exception ignored) {}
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
            UUID uuid = mc.thePlayer.getUniqueID();
            if (uuid != null && !exchangeAttempted) {
                ensureGameSession(uuid.toString().toLowerCase(), mc.thePlayer.getName());
            }
        }
        if (sessionToken == null) return;
        long now = System.currentTimeMillis();
        if ((now - lastHeartbeatMs) >= HEARTBEAT_INTERVAL_MS) {
            lastHeartbeatMs = now;
            final String uuid = mc.thePlayer != null ? mc.thePlayer.getUniqueID().toString().toLowerCase() : "";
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
                        CosmeticProfile remote = sessionToken != null ? fetchPlayerFromSession(key) : null;
                        if (remote != null) {
                            resolved = remote;
                            saveDiskCache(key, remote);
                        } else if (resolved == null) {
                            resolved = loadLocalFile(new File(cacheDir, key + ".json"));
                        }
                        cache.put(key, new CacheEntry(resolved, System.currentTimeMillis()));
                    } finally {
                        inFlight.remove(key);
                    }
                }
            });
        }
        return existing != null ? existing.profile : null;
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
            if (res != null && res.ok && res.sessionToken != null && !res.sessionToken.isEmpty()) {
                this.sessionToken = res.sessionToken;
                this.lastHeartbeatMs = System.currentTimeMillis();

                CosmeticProfile self = new CosmeticProfile();
                self.userId = res.userId != null ? res.userId : "";
                self.komaUsername = res.username != null ? res.username : "";
                self.playerUuid = res.playerUuid != null ? res.playerUuid.toLowerCase() : playerUuid.toLowerCase();
                self.username = res.playerName != null ? res.playerName : playerName;
                self.profileVersion = res.profileVersion;
                if (res.equipped != null) self.equipped = res.equipped;
                applyCapeSlotFromEquipped(self);
                cache.put(self.playerUuid, new CacheEntry(self, System.currentTimeMillis()));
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
            if (playerUuid != null && !playerUuid.isEmpty()) payload.addProperty("playerUuid", playerUuid);
            if (playerName != null && !playerName.isEmpty()) payload.addProperty("playerName", playerName);
            payload.addProperty("serverKey", currentServerKey);
            conn = openJsonPost(apiBase + "/api/game/session/heartbeat", payload.toString(), token);
            int code = conn.getResponseCode();
            if (code == 401) {
                // Session expired or revoked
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
            if (syncVersion != null && !syncVersion.isEmpty()) {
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
                if (p == null || p.playerUuid == null || p.playerUuid.isEmpty()) continue;
                String key = p.playerUuid.toLowerCase();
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
                cache.put(key, new CacheEntry(profile, now));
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
            if (p == null || p.playerUuid == null || p.playerUuid.isEmpty()) return null;
            CosmeticProfile profile = new CosmeticProfile();
            profile.playerUuid = p.playerUuid.toLowerCase();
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
        if (profile.equipped == null) return;
        CosmeticProfile.EquippedSlot capeSlot = profile.equipped.get("capes");
        if (capeSlot != null && !capeSlot.resolveId().isEmpty()) {
            profile.capeId = capeSlot.resolveId();
            if (capeSlot.primaryColor != null && !capeSlot.primaryColor.isEmpty()) {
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
        if (gameSessionToken != null && !gameSessionToken.isEmpty()) {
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
}
