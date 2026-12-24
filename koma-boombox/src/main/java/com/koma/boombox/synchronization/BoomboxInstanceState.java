package com.koma.boombox.synchronization;

import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.audio.TrackInfo;

/**
 * Shared state snapshot for a single Boombox (portable or placed), serialized across the relay.
 */
public class BoomboxInstanceState {
    public String id = "";
    public String ownerTag = "";
    public String mode = "PORTABLE"; // "PORTABLE" or "PLACED"
    public double x = 0.0;
    public double y = 0.0;
    public double z = 0.0;
    public float yaw = 0f;
    public float volume = 0.8f;
    public PlaybackState state = PlaybackState.STOPPED;
    public TrackInfo track = null;
    public long startTimeEpochMs = 0L;
    public long pausedPositionMs = 0L;
    public long updatedAtMs = 0L;
    public long serverSeq = 0L;

    public BoomboxInstanceState() {}

    public BoomboxInstanceState(String id, String ownerTag, String mode) {
        this.id = id;
        this.ownerTag = ownerTag != null ? ownerTag : "Player";
        this.mode = mode != null ? mode : "PORTABLE";
        this.updatedAtMs = System.currentTimeMillis();
    }

    public boolean isPlaced() {
        return "PLACED".equalsIgnoreCase(mode);
    }

    public BoomboxInstanceState copy() {
        BoomboxInstanceState c = new BoomboxInstanceState(id, ownerTag, mode);
        c.x = x;
        c.y = y;
        c.z = z;
        c.yaw = yaw;
        c.volume = volume;
        c.state = state;
        c.track = track != null ? track.copy() : null;
        c.startTimeEpochMs = startTimeEpochMs;
        c.pausedPositionMs = pausedPositionMs;
        c.updatedAtMs = updatedAtMs;
        c.serverSeq = serverSeq;
        return c;
    }
}
