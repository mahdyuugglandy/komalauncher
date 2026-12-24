package com.koma.boombox.synchronization;

import com.koma.boombox.audio.BoomboxAudioManager;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.audio.TrackInfo;
import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.relay.BoomboxRelayClient;
import com.koma.boombox.utils.SecurityValidator;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Central state coordinator for all local and remote Boomboxes.
 * Ensures singleplayer works completely offline while multiplayer servers automatically
 * sync playback state, track info, start timestamps, and positions via WebSocket relay.
 */
public final class BoomboxSyncManager implements BoomboxRelayClient.RelayListener {
    private final BoomboxConfig config;
    private final BoomboxAudioManager audioManager;
    private final BoomboxRelayClient relayClient;
    private final Map<String, BoomboxInstanceState> states = new ConcurrentHashMap<>();

    private volatile String currentSessionKey = "";
    private volatile String localClientId = UUID.randomUUID().toString();
    private volatile String relayStatus = "Offline";
    private volatile boolean relayConnected = false;
    private volatile long lastPortableSyncMs = 0L;

    public BoomboxSyncManager(BoomboxConfig config) {
        this.config = config;
        this.audioManager = new BoomboxAudioManager(config, this::handleTrackEnded);
        this.relayClient = new BoomboxRelayClient(this);
    }

    public BoomboxAudioManager getAudioManager() { return audioManager; }
    public String getRelayStatus() { return relayStatus; }
    public boolean isRelayConnected() { return relayConnected; }
    public String getLocalClientId() { return localClientId; }

    public void onJoinWorld(String serverAddress, String dimensionId, String playerTag) {
        this.localClientId = SessionKeyResolver.sha256Short((playerTag == null ? "p" : playerTag) + "|" + System.nanoTime());
        String key = SessionKeyResolver.resolveSessionKey(serverAddress, dimensionId);
        this.currentSessionKey = key;
        if (!config.relayUrl.isBlank()) {
            relayClient.connect(config.relayUrl, key, localClientId);
        } else {
            relayConnected = false;
            relayStatus = "Singleplayer / Local";
        }
    }

    public void onLeaveWorld() {
        audioManager.stopAll();
        states.clear();
        relayClient.disconnect();
        currentSessionKey = "";
    }

    public void reconnectRelay() {
        if (!currentSessionKey.isBlank() && !config.relayUrl.isBlank()) {
            relayClient.connect(config.relayUrl, currentSessionKey, localClientId);
        } else {
            relayClient.disconnect();
            relayStatus = config.relayUrl.isBlank() ? "Local Mode (No Relay)" : "Not in world";
        }
    }

    public BoomboxInstanceState getOrCreateLocalBoombox(String id, String ownerTag, String mode, double x, double y, double z, float yaw) {
        return states.computeIfAbsent(id, k -> {
            BoomboxInstanceState st = new BoomboxInstanceState(k, ownerTag, mode);
            st.x = x;
            st.y = y;
            st.z = z;
            st.yaw = yaw;
            st.volume = config.defaultVolume;
            return st;
        });
    }

    public Collection<BoomboxInstanceState> getAllStates() {
        return new ArrayList<>(states.values());
    }

    public BoomboxInstanceState getState(String id) {
        return id == null ? null : states.get(id);
    }

    public void playTrack(String id, String ownerTag, String mode, double x, double y, double z, float yaw, String rawUrl) {
        String validUrl = SecurityValidator.validateAudioUrl(rawUrl);
        TrackInfo track = new TrackInfo(validUrl, "", "", "", 0L);
        config.recordRecentlyPlayed(track);
        playTrackInfo(id, ownerTag, mode, x, y, z, yaw, track);
    }

    public void playTrackInfo(String id, String ownerTag, String mode, double x, double y, double z, float yaw, TrackInfo track) {
        BoomboxInstanceState st = getOrCreateLocalBoombox(id, ownerTag, mode, x, y, z, yaw);
        st.ownerTag = ownerTag;
        st.mode = mode;
        st.x = x;
        st.y = y;
        st.z = z;
        st.yaw = yaw;
        st.track = track.copy();
        st.state = PlaybackState.PLAYING;
        st.startTimeEpochMs = System.currentTimeMillis();
        st.pausedPositionMs = 0L;
        st.updatedAtMs = System.currentTimeMillis();

        audioManager.syncFromState(st);
        relayClient.broadcastUpsert(st);
    }

    public void togglePause(String id) {
        BoomboxInstanceState st = states.get(id);
        if (st == null || st.track == null) return;
        long now = System.currentTimeMillis();
        if (st.state == PlaybackState.PLAYING || st.state == PlaybackState.BUFFERING) {
            st.pausedPositionMs = audioManager.getElapsedMs(id);
            st.state = PlaybackState.PAUSED;
        } else if (st.state == PlaybackState.PAUSED) {
            st.startTimeEpochMs = now - Math.max(0L, st.pausedPositionMs);
            st.state = PlaybackState.PLAYING;
        }
        st.updatedAtMs = now;
        audioManager.syncFromState(st);
        relayClient.broadcastUpsert(st);
    }

    public void stopBoombox(String id) {
        BoomboxInstanceState st = states.get(id);
        if (st != null) {
            st.state = PlaybackState.STOPPED;
            st.pausedPositionMs = 0L;
            st.startTimeEpochMs = 0L;
            st.updatedAtMs = System.currentTimeMillis();
            relayClient.broadcastUpsert(st);
        }
        audioManager.stop(id);
    }

    public void removeBoombox(String id) {
        states.remove(id);
        audioManager.stop(id);
        relayClient.broadcastRemove(id);
    }

    public void setVolume(String id, float volume) {
        BoomboxInstanceState st = states.get(id);
        if (st == null) return;
        st.volume = Math.max(0f, Math.min(1f, volume));
        st.updatedAtMs = System.currentTimeMillis();
        relayClient.broadcastUpsert(st);
    }

    public void setMode(String id, String mode, double x, double y, double z, float yaw) {
        BoomboxInstanceState st = states.get(id);
        if (st == null) return;
        st.mode = "PLACED".equalsIgnoreCase(mode) ? "PLACED" : "PORTABLE";
        st.x = x;
        st.y = y;
        st.z = z;
        st.yaw = yaw;
        st.updatedAtMs = System.currentTimeMillis();
        relayClient.broadcastUpsert(st);
    }

    public void playNextFromPlaylist(String id, String ownerTag, String mode, double x, double y, double z, float yaw) {
        List<TrackInfo> list = config.playlist;
        if (list == null || list.isEmpty()) return;
        BoomboxInstanceState st = states.get(id);
        int idx = -1;
        if (st != null && st.track != null) {
            for (int i = 0; i < list.size(); i++) {
                if (st.track.url.equals(list.get(i).url)) {
                    idx = i;
                    break;
                }
            }
        }
        TrackInfo next = list.get((idx + 1) % list.size());
        playTrackInfo(id, ownerTag, mode, x, y, z, yaw, next);
    }

    public void playPreviousFromPlaylist(String id, String ownerTag, String mode, double x, double y, double z, float yaw) {
        List<TrackInfo> list = config.playlist;
        if (list == null || list.isEmpty()) return;
        BoomboxInstanceState st = states.get(id);
        int idx = 0;
        if (st != null && st.track != null) {
            for (int i = 0; i < list.size(); i++) {
                if (st.track.url.equals(list.get(i).url)) {
                    idx = i;
                    break;
                }
            }
        }
        int prev = (idx - 1 + list.size()) % list.size();
        playTrackInfo(id, ownerTag, mode, x, y, z, yaw, list.get(prev));
    }

    public void tickListener(String localPortableId, double px, double py, double pz, float yawDeg) {
        BoomboxInstanceState portable = states.get(localPortableId);
        if (portable != null && !portable.isPlaced() && portable.state == PlaybackState.PLAYING) {
            portable.x = px;
            portable.y = py + 0.8;
            portable.z = pz;
            portable.yaw = yawDeg;
            long now = System.currentTimeMillis();
            if ((now - lastPortableSyncMs) > 650L) {
                lastPortableSyncMs = now;
                portable.updatedAtMs = now;
                relayClient.broadcastUpsert(portable);
            }
        }
        audioManager.updateListener(px, py, pz, yawDeg, states.values());
    }

    private void handleTrackEnded(String boomboxId) {
        BoomboxInstanceState st = states.get(boomboxId);
        if (st == null) return;
        if (boomboxId.startsWith("portable-" + localClientId) || !relayConnected) {
            st.state = PlaybackState.STOPPED;
            st.pausedPositionMs = 0L;
            relayClient.broadcastUpsert(st);
        }
    }

    @Override
    public void onSessionSnapshot(List<BoomboxInstanceState> remoteStates) {
        for (BoomboxInstanceState s : remoteStates) {
            if (s != null && s.id != null) {
                states.put(s.id, s);
                audioManager.syncFromState(s);
            }
        }
    }

    @Override
    public void onBoomboxUpsert(BoomboxInstanceState remoteState) {
        if (remoteState == null || remoteState.id == null) return;
        BoomboxInstanceState current = states.get(remoteState.id);
        if (current != null && current.updatedAtMs > remoteState.updatedAtMs) {
            return;
        }
        states.put(remoteState.id, remoteState);
        audioManager.syncFromState(remoteState);
    }

    @Override
    public void onBoomboxRemove(String boomboxId) {
        states.remove(boomboxId);
        audioManager.stop(boomboxId);
    }

    @Override
    public void onConnectionStatusChanged(boolean connected, String status) {
        this.relayConnected = connected;
        this.relayStatus = status;
    }

    public void shutdown() {
        audioManager.stopAll();
        relayClient.shutdown();
    }
}
