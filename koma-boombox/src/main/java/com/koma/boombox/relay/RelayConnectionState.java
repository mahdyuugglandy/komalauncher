package com.koma.boombox.relay;

/**
 * Explicit connection lifecycle states for KOMA Boombox WebSocket relay management.
 */
public enum RelayConnectionState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    RECONNECTING,
    CONNECTION_FAILED
}
