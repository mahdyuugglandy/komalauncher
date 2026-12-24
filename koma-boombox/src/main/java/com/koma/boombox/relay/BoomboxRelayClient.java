package com.koma.boombox.relay;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.audio.TrackInfo;
import com.koma.boombox.synchronization.BoomboxInstanceState;
import com.koma.boombox.utils.BoomboxLogger;
import com.koma.boombox.utils.SecurityValidator;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Built-in Java 17 WebSocket relay client with auto-reconnect, message validation,
 * and zero Minecraft account credentials ever transmitted.
 */
public final class BoomboxRelayClient {
    private static final Gson GSON = new Gson();
    private static final int MAX_INCOMING_CHARS = 16_384;

    public interface RelayListener {
        void onSessionSnapshot(List<BoomboxInstanceState> states);
        void onBoomboxUpsert(BoomboxInstanceState state);
        void onBoomboxRemove(String boomboxId);
        void onConnectionStatusChanged(boolean connected, String status);
    }

    private final HttpClient httpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(6))
        .build();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "koma-boombox-relay");
        t.setDaemon(true);
        return t;
    });
    private final RelayListener listener;
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final StringBuilder fragmentBuffer = new StringBuilder();

    private volatile WebSocket webSocket;
    private volatile String relayUrl = "";
    private volatile String sessionKey = "";
    private volatile String clientId = "";
    private volatile boolean connected = false;
    private volatile int reconnectAttempt = 0;

    public BoomboxRelayClient(RelayListener listener) {
        this.listener = listener;
        scheduler.scheduleAtFixedRate(this::sendPingIfConnected, 20, 20, TimeUnit.SECONDS);
    }

    public boolean isConnected() { return connected; }

    public synchronized void connect(String rawRelayUrl, String sessionKey, String clientId) {
        String safe = SecurityValidator.validateRelayUrl(rawRelayUrl);
        this.relayUrl = safe;
        this.sessionKey = sessionKey != null ? sessionKey : "";
        this.clientId = clientId != null ? clientId : "";
        this.closed.set(false);
        this.reconnectAttempt = 0;

        disconnectSocketOnly();
        if (safe.isEmpty() || this.sessionKey.isEmpty()) {
            listener.onConnectionStatusChanged(false, "Offline (Relay unset)");
            return;
        }
        attemptConnect();
    }

    private void attemptConnect() {
        if (closed.get() || relayUrl.isEmpty() || sessionKey.isEmpty()) return;
        listener.onConnectionStatusChanged(false, "Connecting…");
        try {
            httpClient.newWebSocketBuilder()
                .connectTimeout(Duration.ofSeconds(6))
                .buildAsync(URI.create(relayUrl), new SocketHandler())
                .whenComplete((ws, err) -> {
                    if (err != null) {
                        connected = false;
                        listener.onConnectionStatusChanged(false, "Offline (retrying)");
                        scheduleReconnect();
                        return;
                    }
                    this.webSocket = ws;
                    this.connected = true;
                    this.reconnectAttempt = 0;
                    listener.onConnectionStatusChanged(true, "Connected");
                    sendJoin();
                });
        } catch (Exception e) {
            connected = false;
            listener.onConnectionStatusChanged(false, "Offline");
            scheduleReconnect();
        }
    }

    private void scheduleReconnect() {
        if (closed.get() || relayUrl.isEmpty()) return;
        long delaySec = Math.min(30L, 2L * (1L << Math.min(4, reconnectAttempt++)));
        scheduler.schedule(this::attemptConnect, delaySec, TimeUnit.SECONDS);
    }

    private void sendJoin() {
        JsonObject msg = new JsonObject();
        msg.addProperty("type", "join");
        msg.addProperty("sessionKey", sessionKey);
        msg.addProperty("clientId", clientId);
        sendRaw(msg.toString());
    }

    public void broadcastUpsert(BoomboxInstanceState state) {
        if (!connected || state == null || sessionKey.isEmpty()) return;
        JsonObject msg = new JsonObject();
        msg.addProperty("type", "boombox_update");
        msg.addProperty("sessionKey", sessionKey);
        msg.add("boombox", serializeState(state));
        sendRaw(msg.toString());
    }

    public void broadcastRemove(String boomboxId) {
        if (!connected || boomboxId == null || sessionKey.isEmpty()) return;
        JsonObject msg = new JsonObject();
        msg.addProperty("type", "boombox_remove");
        msg.addProperty("sessionKey", sessionKey);
        msg.addProperty("boomboxId", boomboxId);
        sendRaw(msg.toString());
    }

    private void sendPingIfConnected() {
        WebSocket ws = webSocket;
        if (ws != null && connected && !ws.isOutputClosed()) {
            try {
                JsonObject ping = new JsonObject();
                ping.addProperty("type", "ping");
                ws.sendText(ping.toString(), true);
            } catch (Exception ignored) {
            }
        }
    }

    private void sendRaw(String json) {
        WebSocket ws = webSocket;
        if (ws == null || !connected || ws.isOutputClosed()) return;
        try {
            ws.sendText(json, true);
        } catch (Exception e) {
            BoomboxLogger.warn("Relay send failed: " + e.getMessage());
        }
    }

    private void handleMessage(String raw) {
        if (raw == null || raw.isBlank() || raw.length() > MAX_INCOMING_CHARS) return;
        try {
            JsonObject root = JsonParser.parseString(raw).getAsJsonObject();
            String type = root.has("type") ? root.get("type").getAsString() : "";
            switch (type) {
                case "snapshot" -> {
                    List<BoomboxInstanceState> states = new ArrayList<>();
                    JsonArray arr = root.has("boomboxes") && root.get("boomboxes").isJsonArray()
                        ? root.getAsJsonArray("boomboxes")
                        : new JsonArray();
                    for (JsonElement je : arr) {
                        BoomboxInstanceState s = parseSafeState(je);
                        if (s != null) states.add(s);
                    }
                    listener.onSessionSnapshot(states);
                }
                case "boombox_update" -> {
                    BoomboxInstanceState s = parseSafeState(root.get("boombox"));
                    if (s != null) listener.onBoomboxUpsert(s);
                }
                case "boombox_remove" -> {
                    if (root.has("boomboxId")) {
                        String id = SecurityValidator.sanitizeText(root.get("boomboxId").getAsString(), 80);
                        if (!id.isEmpty()) listener.onBoomboxRemove(id);
                    }
                }
                default -> {
                    // Ignore unknown/pong messages safely
                }
            }
        } catch (Exception e) {
            BoomboxLogger.warn("Ignored malformed relay message: " + e.getMessage());
        }
    }

    private static JsonObject serializeState(BoomboxInstanceState s) {
        JsonObject o = new JsonObject();
        o.addProperty("id", s.id);
        o.addProperty("ownerTag", SecurityValidator.sanitizeText(s.ownerTag, 32));
        o.addProperty("mode", s.mode);
        o.addProperty("x", s.x);
        o.addProperty("y", s.y);
        o.addProperty("z", s.z);
        o.addProperty("yaw", s.yaw);
        o.addProperty("volume", s.volume);
        o.addProperty("state", s.state.name());
        o.addProperty("startTimeEpochMs", s.startTimeEpochMs);
        o.addProperty("pausedPositionMs", s.pausedPositionMs);
        o.addProperty("updatedAtMs", s.updatedAtMs);
        if (s.track != null) {
            o.add("track", GSON.toJsonTree(s.track));
        }
        return o;
    }

    private static BoomboxInstanceState parseSafeState(JsonElement je) {
        if (je == null || !je.isJsonObject()) return null;
        JsonObject o = je.getAsJsonObject();
        String id = o.has("id") ? SecurityValidator.sanitizeText(o.get("id").getAsString(), 80) : "";
        if (id.isEmpty()) return null;
        BoomboxInstanceState s = new BoomboxInstanceState();
        s.id = id;
        s.ownerTag = o.has("ownerTag") ? SecurityValidator.sanitizeText(o.get("ownerTag").getAsString(), 32) : "Player";
        String mode = o.has("mode") ? o.get("mode").getAsString() : "PORTABLE";
        s.mode = "PLACED".equalsIgnoreCase(mode) ? "PLACED" : "PORTABLE";
        s.x = o.has("x") ? o.get("x").getAsDouble() : 0.0;
        s.y = o.has("y") ? o.get("y").getAsDouble() : 0.0;
        s.z = o.has("z") ? o.get("z").getAsDouble() : 0.0;
        s.yaw = o.has("yaw") ? o.get("yaw").getAsFloat() : 0f;
        s.volume = o.has("volume") ? Math.max(0f, Math.min(1f, o.get("volume").getAsFloat())) : 0.8f;
        s.startTimeEpochMs = o.has("startTimeEpochMs") ? o.get("startTimeEpochMs").getAsLong() : 0L;
        s.pausedPositionMs = o.has("pausedPositionMs") ? Math.max(0L, o.get("pausedPositionMs").getAsLong()) : 0L;
        s.updatedAtMs = o.has("updatedAtMs") ? o.get("updatedAtMs").getAsLong() : System.currentTimeMillis();
        try {
            s.state = o.has("state") ? PlaybackState.valueOf(o.get("state").getAsString()) : PlaybackState.STOPPED;
        } catch (Exception ignored) {
            s.state = PlaybackState.STOPPED;
        }
        if (o.has("track") && o.get("track").isJsonObject()) {
            JsonObject t = o.getAsJsonObject("track");
            String rawUrl = t.has("url") ? t.get("url").getAsString() : "";
            try {
                String validUrl = SecurityValidator.validateAudioUrl(rawUrl);
                String title = t.has("title") ? t.get("title").getAsString() : "";
                String artist = t.has("artist") ? t.get("artist").getAsString() : "";
                String art = t.has("artworkUrl") ? t.get("artworkUrl").getAsString() : "";
                long dur = t.has("durationMs") ? Math.max(0L, t.get("durationMs").getAsLong()) : 0L;
                s.track = new TrackInfo(validUrl, title, artist, SecurityValidator.isValidImageUrl(art) ? art : "", dur);
            } catch (Exception ignored) {
                // Reject invalid/unsafe URLs sent by untrusted relay peers
                s.track = null;
                s.state = PlaybackState.STOPPED;
            }
        }
        return s;
    }

    public void disconnect() {
        closed.set(true);
        disconnectSocketOnly();
        listener.onConnectionStatusChanged(false, "Offline");
    }

    public void shutdown() {
        disconnect();
        scheduler.shutdownNow();
    }

    private void disconnectSocketOnly() {
        connected = false;
        WebSocket ws = webSocket;
        webSocket = null;
        if (ws != null) {
            try { ws.sendClose(WebSocket.NORMAL_CLOSURE, "bye"); } catch (Exception ignored) {}
        }
    }

    private final class SocketHandler implements WebSocket.Listener {
        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            if (fragmentBuffer.length() + data.length() <= MAX_INCOMING_CHARS) {
                fragmentBuffer.append(data);
            } else {
                fragmentBuffer.setLength(0);
            }
            if (last) {
                String msg = fragmentBuffer.toString();
                fragmentBuffer.setLength(0);
                handleMessage(msg);
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            connected = false;
            listener.onConnectionStatusChanged(false, "Disconnected");
            scheduleReconnect();
            return null;
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            connected = false;
            listener.onConnectionStatusChanged(false, "Connection error");
            scheduleReconnect();
        }
    }
}
