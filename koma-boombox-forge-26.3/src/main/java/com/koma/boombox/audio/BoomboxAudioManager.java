package com.koma.boombox.audio;

import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.synchronization.BoomboxInstanceState;

import java.util.Collection;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

/**
 * Manages simultaneous Boombox streams, enforces maxSimultaneousBoomboxes,
 * prevents duplicate playback, updates 3D positional audio smoothly, and cleans up resources.
 */
public final class BoomboxAudioManager {
    private final BoomboxConfig config;
    private final Map<String, AudioStreamPlayer> players = new ConcurrentHashMap<>();
    private final Consumer<String> onTrackEnded;

    public BoomboxAudioManager(BoomboxConfig config, Consumer<String> onTrackEnded) {
        this.config = config;
        this.onTrackEnded = onTrackEnded;
    }

    public void syncFromState(BoomboxInstanceState state) {
        if (state == null || state.id == null || state.id.isBlank()) return;
        AudioStreamPlayer existing = players.get(state.id);

        if (state.state == PlaybackState.STOPPED || state.track == null || state.track.url.isBlank()) {
            stop(state.id);
            return;
        }

        if (state.state == PlaybackState.PAUSED) {
            if (existing != null) existing.pause();
            return;
        }

        if (state.state == PlaybackState.PLAYING || state.state == PlaybackState.BUFFERING) {
            boolean sameTrack = existing != null
                && existing.getTrack().url.equals(state.track.url)
                && existing.getState() != PlaybackState.STOPPED
                && existing.getState() != PlaybackState.ERROR;
            if (sameTrack) {
                existing.resume();
                return;
            }
            if (existing != null) {
                existing.stop();
                players.remove(state.id);
            }
            if (players.size() >= config.maxSimultaneousBoomboxes) {
                // Evict first inactive or oldest stream if above limit
                String evictKey = players.entrySet().stream()
                    .findFirst()
                    .map(Map.Entry::getKey)
                    .orElse(null);
                if (evictKey != null) stop(evictKey);
            }
            long offsetMs = state.startTimeEpochMs > 0L
                ? Math.max(0L, System.currentTimeMillis() - state.startTimeEpochMs)
                : Math.max(0L, state.pausedPositionMs);
            AudioStreamPlayer player = new AudioStreamPlayer(
                state.id,
                state.track,
                () -> {
                    if (onTrackEnded != null) onTrackEnded.accept(state.id);
                }
            );
            players.put(state.id, player);
            player.start(offsetMs);
        }
    }

    public void updateListener(
        double listenerX,
        double listenerY,
        double listenerZ,
        float listenerYawDeg,
        Collection<BoomboxInstanceState> states
    ) {
        for (BoomboxInstanceState st : states) {
            AudioStreamPlayer p = players.get(st.id);
            if (p == null) continue;
            SpatialAudioMath.SpatialMix mix = SpatialAudioMath.compute(
                listenerX, listenerY, listenerZ, listenerYawDeg,
                st.x, st.y, st.z,
                config.maxAudioDistance,
                st.volume,
                config.defaultVolume,
                config.enable3DAudio
            );
            p.setSpatialTarget(mix.gain(), mix.pan());
        }
    }

    public AudioStreamPlayer getPlayer(String boomboxId) {
        return boomboxId == null ? null : players.get(boomboxId);
    }

    public float getAudioLevel(String boomboxId) {
        AudioStreamPlayer p = getPlayer(boomboxId);
        return p != null ? p.getLevel() : 0f;
    }

    public PlaybackState getPlaybackState(String boomboxId) {
        AudioStreamPlayer p = getPlayer(boomboxId);
        return p != null ? p.getState() : PlaybackState.STOPPED;
    }

    public long getElapsedMs(String boomboxId) {
        AudioStreamPlayer p = getPlayer(boomboxId);
        return p != null ? p.getElapsedMs() : 0L;
    }

    public String getErrorMessage(String boomboxId) {
        AudioStreamPlayer p = getPlayer(boomboxId);
        return p != null ? p.getErrorMessage() : "";
    }

    public void stop(String boomboxId) {
        if (boomboxId == null) return;
        AudioStreamPlayer removed = players.remove(boomboxId);
        if (removed != null) {
            removed.stop();
        }
    }

    public void stopAll() {
        for (AudioStreamPlayer p : players.values()) {
            p.stop();
        }
        players.clear();
    }
}
