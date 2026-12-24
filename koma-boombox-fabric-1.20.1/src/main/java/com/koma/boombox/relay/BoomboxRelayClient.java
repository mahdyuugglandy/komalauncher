package com.koma.boombox.relay;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.audio.TrackInfo;
import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.synchronization.BoomboxInstanceState;
import com.koma.boombox.utils.BoomboxLogger;
import com.koma.boombox.utils.SecurityValidator;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import java.util.concurrent.CompletionStage;

/**
 * Reliable Java 17 WebSocket relay client designed for Render Free Tier and multiplayer sync.
 *
 * Guarantees:
 * - Single heartbeat timer (30-60s configurable) with unique clientId and PONG dead-link detection.
 * - Single reconnect timer with exponential backoff (2s -> max 60s) + random jitter.
 * - Per-socket fragment buffer and identity guards to prevent duplicate connections or stale-socket races.
 * - Automatic session restoration after reconnect (re-sending active local Boomboxes).
 * - Explicit lifecycle states: DISCONNECTED, CONNECTING, CONNECTED, RECONNECTING, CONNECTION_FAILED.
 * - Zero Minecraft credentials ever transmitted.
 */
public final class BoomboxRelayClient {
    private static final Gson GSON = new Gson();
    private static final int MAX_INCOMING_CHARS = 32_768;
    private static final long INITIAL_RECONNECT_DELAY_SEC = 2L;

    public interface RelayListener {
        void onSessionSnapshot(List<BoomboxInstanceState> states, int peers, boolean restored);
        void onBoomboxUpsert(BoomboxInstanceState state);
        void onBoomboxRemove(String boomboxId);
        void onPeerCountChanged(int peers);
        void onConnectionStateChanged(RelayConnectionState state, String statusText, int peers);
    }

    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "koma-boombox-relay");
        t.setDaemon(true);
        return t;
    });

    private final RelayListener listener;
    private final BoomboxConfig config;
    private final Supplier<List<BoomboxInstanceState>> localRestoreSupplier;
    private final AtomicBoolean closed = new AtomicBoolean(true);
    private final AtomicBoolean connecting = new AtomicBoolean(false);
    private final AtomicInteger reconnectAttempt = new AtomicInteger(0);
    private final Object stateLock = new Object();

    private volatile HttpClient httpClient;
    private volatile WebSocket activeSocket;
    private volatile ScheduledFuture<?> heartbeatTask;
    private volatile ScheduledFuture<?> reconnectTask;

    private volatile String relayUrl = "";
    private volatile String sessionKey = "";
    private volatile String clientId = "";
    private volatile boolean connected = false;
    private volatile boolean everConnected = false;
    private volatile int peerCount = 0;
    private volatile long lastHeartbeatSentEpochMs = 0L;
    private volatile long lastPongEpochMs = 0L;
    private volatile RelayConnectionState connectionState = RelayConnectionState.DISCONNECTED;

    public BoomboxRelayClient(
        BoomboxConfig config,
        RelayListener listener,
        Supplier<List<BoomboxInstanceState>> localRestoreSupplier
    ) {
        this.config = config;
        this.listener = listener;
        this.localRestoreSupplier = localRestoreSupplier;
    }

    public boolean isConnected() { return connected; }
    public RelayConnectionState getConnectionState() { return connectionState; }
    public long getLastPongEpochMs() { return lastPongEpochMs; }
    public long getLastHeartbeatSentEpochMs() { return lastHeartbeatSentEpochMs; }
    public int getPeerCount() { return peerCount; }

    public void connect(String rawRelayUrl, String sessionKey, String clientId) {
        synchronized (stateLock) {
            cancelScheduledTasksLocked();
            disconnectSocketLocked(false);

            this.relayUrl = SecurityValidator.validateRelayUrl(rawRelayUrl);
            this.sessionKey = sessionKey != null ? sessionKey : "";
            this.clientId = clientId != null ? clientId : "";
            this.reconnectAttempt.set(0);
            this.everConnected = false;
            this.peerCount = 0;
            this.lastHeartbeatSentEpochMs = 0L;
            this.lastPongEpochMs = 0L;

            if (!config.relayEnabled) {
                this.closed.set(true);
                transitionState(RelayConnectionState.DISCONNECTED, "Relay Disabled", 0);
                BoomboxLogger.info("Relay connection skipped (disabled in config).");
                return;
            }
            if (this.relayUrl.isEmpty() || this.sessionKey.isEmpty()) {
                this.closed.set(true);
                transitionState(RelayConnectionState.DISCONNECTED, "Local Mode (No Relay)", 0);
                BoomboxLogger.info("Relay URL not configured; running in local/offline mode.");
                return;
            }
            if (BoomboxConfig.isPlaceholderUrl(this.relayUrl)) {
                this.closed.set(true);
                transitionState(RelayConnectionState.CONNECTION_FAILED, "Set Render URL in Config", 0);
                BoomboxLogger.warn("Default placeholder Relay URL detected (" + this.relayUrl + "). Set your real Render wss:// URL in Config to enable multiplayer sync.");
                return;
            }

            this.closed.set(false);
            this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(config.connectionTimeoutSec))
                .build();
        }
        attemptConnect(false);
    }

    private void attemptConnect(boolean isReconnect) {
        final String targetUrl;
        final String targetSession;
        final String targetClient;
        final HttpClient client;

        synchronized (stateLock) {
            if (closed.get() || !config.relayEnabled || relayUrl.isEmpty() || sessionKey.isEmpty()) {
                return;
            }
            if (connected || !connecting.compareAndSet(false, true)) {
                BoomboxLogger.debug("Skipping duplicate connect attempt (connected=" + connected + ", connecting=" + connecting.get() + ").");
                return;
            }
            targetUrl = relayUrl;
            targetSession = sessionKey;
            targetClient = clientId;
            client = this.httpClient;
            if (client == null) {
                connecting.set(false);
                return;
            }
            // Cancel any pending reconnect timer so only one flow runs at a time
            if (reconnectTask != null) {
                reconnectTask.cancel(false);
                reconnectTask = null;
            }
        }

        int attemptNum = reconnectAttempt.get();
        if (isReconnect) {
            transitionState(RelayConnectionState.RECONNECTING, "Reconnecting #" + attemptNum + "…", 0);
            BoomboxLogger.info("Reconnecting to relay (attempt " + attemptNum + "): " + targetUrl);
        } else {
            transitionState(RelayConnectionState.CONNECTING, "Connecting…", 0);
            BoomboxLogger.info("Connecting to relay: " + targetUrl + " (session=" + targetSession.substring(0, Math.min(8, targetSession.length())) + ", client=" + targetClient + ")");
        }

        try {
            SocketHandler handler = new SocketHandler(isReconnect);
            client.newWebSocketBuilder()
                .connectTimeout(Duration.ofSeconds(config.connectionTimeoutSec))
                .buildAsync(URI.create(targetUrl), handler)
                .whenComplete((ws, err) -> {
                    synchronized (stateLock) {
                        connecting.set(false);
                        if (closed.get()) {
                            if (ws != null) {
                                try { ws.sendClose(WebSocket.NORMAL_CLOSURE, "closed"); } catch (Exception ignored) {}
                            }
                            return;
                        }
                        if (err != null || ws == null) {
                            String reason = err != null && err.getMessage() != null ? err.getMessage() : "connection refused or timed out";
                            connected = false;
                            activeSocket = null;
                            peerCount = 0;
                            BoomboxLogger.warn("Relay connection failed: " + reason);
                            if (config.reconnectEnabled) {
                                scheduleReconnectLocked(reason);
                            } else {
                                transitionState(RelayConnectionState.CONNECTION_FAILED, "Connection Failed", 0);
                            }
                            return;
                        }

                        // Ensure no stale socket stays open
                        if (activeSocket != null && activeSocket != ws) {
                            try { activeSocket.sendClose(WebSocket.NORMAL_CLOSURE, "replaced"); } catch (Exception ignored) {}
                        }
                        activeSocket = ws;
                        handler.bindSocket(ws);
                        connected = true;
                        long now = System.currentTimeMillis();
                        lastPongEpochMs = now;
                        lastHeartbeatSentEpochMs = now;
                        boolean restore = everConnected || isReconnect;
                        everConnected = true;
                        reconnectAttempt.set(0);

                        startHeartbeatTimerLocked();
                        BoomboxLogger.info("Connected to relay (" + (restore ? "session restored" : "initial join") + ").");
                        transitionState(RelayConnectionState.CONNECTED, "Connected", Math.max(1, peerCount));
                        sendJoin(restore);
                    }
                });
        } catch (Exception e) {
            synchronized (stateLock) {
                connecting.set(false);
                connected = false;
                activeSocket = null;
                BoomboxLogger.warn("Relay connect error: " + e.getMessage());
                if (config.reconnectEnabled) {
                    scheduleReconnectLocked(e.getMessage());
                } else {
                    transitionState(RelayConnectionState.CONNECTION_FAILED, "Connection Failed", 0);
                }
            }
        }
    }

    private void startHeartbeatTimerLocked() {
        if (heartbeatTask != null) {
            heartbeatTask.cancel(false);
            heartbeatTask = null;
        }
        long intervalSec = Math.max(30L, Math.min(60L, config.heartbeatIntervalSec));
        heartbeatTask = scheduler.scheduleAtFixedRate(this::runHeartbeatTick, intervalSec, intervalSec, TimeUnit.SECONDS);
        BoomboxLogger.debug("Started single heartbeat timer (interval=" + intervalSec + "s).");
    }

    private void runHeartbeatTick() {
        WebSocket ws;
        long now = System.currentTimeMillis();
        long maxSilentMs = (Math.max(30L, config.heartbeatIntervalSec) + Math.max(10L, config.connectionTimeoutSec) + 10L) * 1000L;

        synchronized (stateLock) {
            if (closed.get() || !connected || activeSocket == null) return;
            ws = activeSocket;
            if (lastPongEpochMs > 0L && (now - lastPongEpochMs) > maxSilentMs) {
                long silentSec = (now - lastPongEpochMs) / 1000L;
                BoomboxLogger.warn("Dead/unresponsive relay detected (no PONG for " + silentSec + "s). Reconnecting...");
                connected = false;
                activeSocket = null;
                peerCount = 0;
                cancelHeartbeatLocked();
                try { ws.abort(); } catch (Exception ignored) {}
                if (config.reconnectEnabled) {
                    scheduleReconnectLocked("heartbeat timeout");
                } else {
                    transitionState(RelayConnectionState.CONNECTION_FAILED, "Heartbeat Timeout", 0);
                }
                return;
            }
            lastHeartbeatSentEpochMs = now;
        }

        try {
            JsonObject hb = new JsonObject();
            hb.addProperty("type", "heartbeat");
            hb.addProperty("clientId", clientId);
            hb.addProperty("sessionKey", sessionKey);
            hb.addProperty("ts", now);
            ws.sendText(hb.toString(), true);
            BoomboxLogger.debug("HEARTBEAT sent (client=" + clientId + ", ts=" + now + ").");
        } catch (Exception e) {
            BoomboxLogger.warn("Failed to send HEARTBEAT: " + e.getMessage());
            handleSocketLoss(ws, "heartbeat send error");
        }
    }

    private void scheduleReconnectLocked(String reason) {
        if (closed.get() || !config.relayEnabled || !config.reconnectEnabled || relayUrl.isEmpty()) {
            transitionState(RelayConnectionState.CONNECTION_FAILED, "Disconnected", 0);
            return;
        }
        if (reconnectTask != null && !reconnectTask.isDone()) {
            BoomboxLogger.debug("Reconnect already scheduled; ignoring duplicate trigger.");
            return;
        }
        int attempt = reconnectAttempt.incrementAndGet();
        long maxDelay = Math.max(5L, Math.min(60L, config.maxReconnectDelaySec));
        long expDelay = Math.min(maxDelay, INITIAL_RECONNECT_DELAY_SEC * (1L << Math.min(5, attempt - 1)));
        // Add +-25% random jitter to avoid synchronized reconnect storms
        double jitterFactor = 0.75 + (ThreadLocalRandom.current().nextDouble() * 0.50);
        long delayMs = Math.max(1500L, Math.min(maxDelay * 1000L, Math.round(expDelay * 1000L * jitterFactor)));
        long delaySec = Math.max(1L, Math.round(delayMs / 1000.0));

        String status = "Reconnecting in " + delaySec + "s (#" + attempt + ")";
        transitionState(RelayConnectionState.RECONNECTING, status, 0);
        BoomboxLogger.info("Scheduling reconnect attempt #" + attempt + " in " + delayMs + "ms (reason=" + reason + ")");

        reconnectTask = scheduler.schedule(() -> {
            synchronized (stateLock) {
                reconnectTask = null;
            }
            attemptConnect(true);
        }, delayMs, TimeUnit.MILLISECONDS);
    }

    private void handleSocketLoss(WebSocket ws, String reason) {
        synchronized (stateLock) {
            if (ws != activeSocket) {
                BoomboxLogger.debug("Ignoring close/error from stale socket (" + reason + ").");
                return;
            }
            connected = false;
            activeSocket = null;
            peerCount = 0;
            cancelHeartbeatLocked();
            if (closed.get()) {
                transitionState(RelayConnectionState.DISCONNECTED, "Disconnected", 0);
                return;
            }
            BoomboxLogger.warn("Relay socket lost (" + reason + ").");
            if (config.reconnectEnabled) {
                scheduleReconnectLocked(reason);
            } else {
                transitionState(RelayConnectionState.CONNECTION_FAILED, "Connection Lost", 0);
            }
        }
    }

    private void sendJoin(boolean restore) {
        JsonObject msg = new JsonObject();
        msg.addProperty("type", "join");
        msg.addProperty("sessionKey", sessionKey);
        msg.addProperty("clientId", clientId);
        msg.addProperty("restore", restore);

        if (restore && localRestoreSupplier != null) {
            try {
                List<BoomboxInstanceState> active = localRestoreSupplier.get();
                if (active != null && !active.isEmpty()) {
                    JsonArray arr = new JsonArray();
                    for (BoomboxInstanceState s : active) {
                        if (s != null) arr.add(serializeState(s));
                    }
                    msg.add("boomboxes", arr);
                    BoomboxLogger.info("Restoring " + arr.size() + " local Boombox state(s) on reconnect.");
                }
            } catch (Exception e) {
                BoomboxLogger.warn("Failed preparing session restore payload: " + e.getMessage());
            }
        }
        sendRaw(msg.toString());
    }

    public void requestSync() {
        if (!connected || sessionKey.isEmpty()) return;
        JsonObject msg = new JsonObject();
        msg.addProperty("type", "sync_request");
        msg.addProperty("sessionKey", sessionKey);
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

    private void sendRaw(String json) {
        WebSocket ws = activeSocket;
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
            String type = root.has("type") ? root.get("type").getAsString().toLowerCase() : "";
            switch (type) {
                case "pong" -> {
                    long now = System.currentTimeMillis();
                    lastPongEpochMs = now;
                    int peers = root.has("peers") ? root.get("peers").getAsInt() : peerCount;
                    if (peers != peerCount && peers > 0) {
                        peerCount = peers;
                        listener.onPeerCountChanged(peers);
                        transitionState(RelayConnectionState.CONNECTED, formatConnectedStatus(peers), peers);
                    }
                    BoomboxLogger.debug("PONG received (peers=" + peers + ").");
                }
                case "peer_count" -> {
                    int peers = root.has("peers") ? Math.max(0, root.get("peers").getAsInt()) : peerCount;
                    peerCount = peers;
                    listener.onPeerCountChanged(peers);
                    if (connected) {
                        transitionState(RelayConnectionState.CONNECTED, formatConnectedStatus(peers), peers);
                    }
                }
                case "snapshot" -> {
                    int peers = root.has("peers") ? Math.max(0, root.get("peers").getAsInt()) : 1;
                    boolean restored = root.has("restored") && root.get("restored").getAsBoolean();
                    peerCount = peers;
                    List<BoomboxInstanceState> states = new ArrayList<>();
                    JsonArray arr = root.has("boomboxes") && root.get("boomboxes").isJsonArray()
                        ? root.getAsJsonArray("boomboxes")
                        : new JsonArray();
                    for (JsonElement je : arr) {
                        BoomboxInstanceState s = parseSafeState(je, root);
                        if (s != null) states.add(s);
                    }
                    BoomboxLogger.info("Received session snapshot (" + states.size() + " boomboxes, " + peers + " peer(s), restored=" + restored + ").");
                    transitionState(RelayConnectionState.CONNECTED, formatConnectedStatus(peers), peers);
                    listener.onSessionSnapshot(states, peers, restored);
                }
                case "boombox_update" -> {
                    BoomboxInstanceState s = parseSafeState(root.get("boombox"), root);
                    if (s != null) {
                        BoomboxLogger.debug("Sync update received: id=" + s.id + " state=" + s.state + " seq=" + s.serverSeq);
                        listener.onBoomboxUpsert(s);
                    }
                }
                case "boombox_remove" -> {
                    if (root.has("boomboxId")) {
                        String id = SecurityValidator.sanitizeText(root.get("boomboxId").getAsString(), 80);
                        if (!id.isEmpty()) {
                            BoomboxLogger.debug("Sync remove received: id=" + id);
                            listener.onBoomboxRemove(id);
                        }
                    }
                }
                case "error" -> {
                    String errMsg = root.has("message") ? root.get("message").getAsString() : "unknown relay error";
                    BoomboxLogger.warn("Relay server error message: " + errMsg);
                }
                default -> BoomboxLogger.debug("Ignored unknown relay message type: " + type);
            }
        } catch (Exception e) {
            BoomboxLogger.warn("Ignored malformed relay message: " + e.getMessage());
        }
    }

    private static String formatConnectedStatus(int peers) {
        return peers > 1 ? ("Connected (" + peers + " players)") : "Connected (1 player)";
    }

    private void transitionState(RelayConnectionState next, String statusText, int peers) {
        this.connectionState = next;
        listener.onConnectionStateChanged(next, statusText, peers);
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

    private static BoomboxInstanceState parseSafeState(JsonElement je, JsonObject envelope) {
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
        if (o.has("serverSeq")) {
            s.serverSeq = o.get("serverSeq").getAsLong();
        } else if (envelope != null && envelope.has("serverSeq")) {
            s.serverSeq = envelope.get("serverSeq").getAsLong();
        }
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
                s.track = null;
                s.state = PlaybackState.STOPPED;
            }
        }
        return s;
    }

    public void disconnect() {
        synchronized (stateLock) {
            closed.set(true);
            connecting.set(false);
            peerCount = 0;
            cancelScheduledTasksLocked();
            disconnectSocketLocked(true);
            transitionState(RelayConnectionState.DISCONNECTED, "Disconnected", 0);
        }
        BoomboxLogger.info("Disconnected cleanly from relay.");
    }

    public void shutdown() {
        disconnect();
        scheduler.shutdownNow();
    }

    private void cancelHeartbeatLocked() {
        if (heartbeatTask != null) {
            heartbeatTask.cancel(false);
            heartbeatTask = null;
        }
    }

    private void cancelScheduledTasksLocked() {
        cancelHeartbeatLocked();
        if (reconnectTask != null) {
            reconnectTask.cancel(false);
            reconnectTask = null;
        }
    }

    private void disconnectSocketLocked(boolean sendLeave) {
        connected = false;
        WebSocket ws = activeSocket;
        activeSocket = null;
        if (ws != null) {
            if (sendLeave && !ws.isOutputClosed()) {
                try {
                    ws.sendText("{\"type\":\"leave\"}", true);
                } catch (Exception ignored) {}
            }
            try {
                ws.sendClose(WebSocket.NORMAL_CLOSURE, "bye");
            } catch (Exception ignored) {}
        }
    }

    private final class SocketHandler implements WebSocket.Listener {
        private final StringBuilder fragmentBuffer = new StringBuilder();
        private final boolean isReconnect;
        private volatile WebSocket boundSocket;

        SocketHandler(boolean isReconnect) {
            this.isReconnect = isReconnect;
        }

        void bindSocket(WebSocket ws) {
            this.boundSocket = ws;
        }

        @Override
        public void onOpen(WebSocket webSocket) {
            this.boundSocket = webSocket;
            BoomboxLogger.debug("WebSocket opened (isReconnect=" + isReconnect + ").");
            webSocket.request(1);
        }

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            if (webSocket == activeSocket || boundSocket == null) {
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
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onPong(WebSocket webSocket, java.nio.ByteBuffer message) {
            lastPongEpochMs = System.currentTimeMillis();
            BoomboxLogger.debug("WS protocol PONG received.");
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            handleSocketLoss(webSocket, "close:" + statusCode + (reason == null || reason.isBlank() ? "" : ":" + reason));
            return null;
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            String msg = error != null && error.getMessage() != null ? error.getMessage() : "socket error";
            handleSocketLoss(webSocket, "error:" + msg);
        }
    }
}
