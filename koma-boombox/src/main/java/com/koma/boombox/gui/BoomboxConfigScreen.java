package com.koma.boombox.gui;

import com.koma.boombox.KomaBoombox;
import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.relay.RelayConnectionState;
import com.koma.boombox.utils.BoomboxLogger;
import com.koma.boombox.utils.SecurityValidator;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/**
 * Configuration screen for KOMA Boombox Render relay settings, heartbeat interval,
 * auto-reconnect backoff, timeout, debug logging, 3D audio distance, volume, and artwork cache.
 */
public class BoomboxConfigScreen extends Screen {
    private final Screen parent;
    private EditBox relayBox;
    private String statusMsg = "";
    private int statusColor = 0xFFF87171;

    public BoomboxConfigScreen(Screen parent) {
        super(Component.translatable("screen.koma_boombox.config"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        this.clearWidgets();
        BoomboxConfig cfg = KomaBoombox.CONFIG;

        int pw = Math.min(370, width - 20);
        int ph = Math.min(286, height - 16);
        int px = (width - pw) / 2;
        int py = Math.max(8, (height - ph) / 2);
        int halfW = (pw - 32) / 2;

        // Relay URL input
        String prevUrl = relayBox != null ? relayBox.getValue() : cfg.relayUrl;
        relayBox = new EditBox(font, px + 14, py + 40, pw - 28, 18, Component.literal("Relay WebSocket URL"));
        relayBox.setMaxLength(512);
        relayBox.setValue(prevUrl);
        relayBox.setHint(Component.literal(BoomboxConfig.DEFAULT_RELAY_URL));
        this.addRenderableWidget(relayBox);

        // Relay Enabled + Auto-Reconnect toggles
        this.addRenderableWidget(Button.builder(Component.literal("Relay Sync: " + (cfg.relayEnabled ? "ON" : "OFF")), b -> {
            cfg.relayEnabled = !cfg.relayEnabled;
            this.init();
        }).bounds(px + 14, py + 64, halfW, 18).build());

        this.addRenderableWidget(Button.builder(Component.literal("Auto-Reconnect: " + (cfg.reconnectEnabled ? "ON" : "OFF")), b -> {
            cfg.reconnectEnabled = !cfg.reconnectEnabled;
            this.init();
        }).bounds(px + 18 + halfW, py + 64, halfW, 18).build());

        // Heartbeat Interval slider (30..60s)
        double hbNorm = (cfg.heartbeatIntervalSec - 30.0) / 30.0;
        this.addRenderableWidget(new AbstractSliderButton(px + 14, py + 86, halfW, 18,
            Component.literal("Heartbeat: " + cfg.heartbeatIntervalSec + "s"), hbNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Heartbeat: " + (30 + Math.round(value * 30.0)) + "s"));
            }

            @Override
            protected void applyValue() {
                cfg.heartbeatIntervalSec = (int) (30 + Math.round(value * 30.0));
            }
        });

        // Max Reconnect Delay slider (5..60s)
        double maxDelayNorm = (cfg.maxReconnectDelaySec - 5.0) / 55.0;
        this.addRenderableWidget(new AbstractSliderButton(px + 18 + halfW, py + 86, halfW, 18,
            Component.literal("Max Retry: " + cfg.maxReconnectDelaySec + "s"), maxDelayNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Max Retry: " + (5 + Math.round(value * 55.0)) + "s"));
            }

            @Override
            protected void applyValue() {
                cfg.maxReconnectDelaySec = (int) (5 + Math.round(value * 55.0));
            }
        });

        // Connection Timeout slider (3..30s) + Debug Logging toggle
        double timeoutNorm = (cfg.connectionTimeoutSec - 3.0) / 27.0;
        this.addRenderableWidget(new AbstractSliderButton(px + 14, py + 108, halfW, 18,
            Component.literal("Timeout: " + cfg.connectionTimeoutSec + "s"), timeoutNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Timeout: " + (3 + Math.round(value * 27.0)) + "s"));
            }

            @Override
            protected void applyValue() {
                cfg.connectionTimeoutSec = (int) (3 + Math.round(value * 27.0));
            }
        });

        this.addRenderableWidget(Button.builder(Component.literal("Debug Logs: " + (cfg.debugLogging ? "ON" : "OFF")), b -> {
            cfg.debugLogging = !cfg.debugLogging;
            BoomboxLogger.setDebugEnabled(cfg.debugLogging);
            this.init();
        }).bounds(px + 18 + halfW, py + 108, halfW, 18).build());

        // Max hearing distance slider (4..96 blocks)
        double distNorm = (cfg.maxAudioDistance - 4.0) / 92.0;
        this.addRenderableWidget(new AbstractSliderButton(px + 14, py + 134, halfW, 18,
            Component.literal("Distance: " + Math.round(cfg.maxAudioDistance) + "m"), distNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Distance: " + Math.round(4.0 + value * 92.0) + "m"));
            }

            @Override
            protected void applyValue() {
                cfg.maxAudioDistance = 4.0 + value * 92.0;
            }
        });

        // Default volume slider
        this.addRenderableWidget(new AbstractSliderButton(px + 18 + halfW, py + 134, halfW, 18,
            Component.literal("Volume: " + Math.round(cfg.defaultVolume * 100) + "%"), cfg.defaultVolume) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Volume: " + Math.round(value * 100) + "%"));
            }

            @Override
            protected void applyValue() {
                cfg.defaultVolume = (float) value;
            }
        });

        // Max simultaneous Boomboxes slider (1..12)
        double maxNorm = (cfg.maxSimultaneousBoomboxes - 1.0) / 11.0;
        this.addRenderableWidget(new AbstractSliderButton(px + 14, py + 156, pw - 28, 18,
            Component.literal("Max Simultaneous Boomboxes: " + cfg.maxSimultaneousBoomboxes), maxNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Max Simultaneous Boomboxes: " + (1 + Math.round(value * 11.0))));
            }

            @Override
            protected void applyValue() {
                cfg.maxSimultaneousBoomboxes = (int) (1 + Math.round(value * 11.0));
            }
        });

        // Audio / visual toggles
        this.addRenderableWidget(Button.builder(Component.literal("3D Audio: " + (cfg.enable3DAudio ? "ON" : "OFF")), b -> {
            cfg.enable3DAudio = !cfg.enable3DAudio;
            this.init();
        }).bounds(px + 14, py + 178, halfW, 18).build());

        this.addRenderableWidget(Button.builder(Component.literal("Animations: " + (cfg.enableAnimations ? "ON" : "OFF")), b -> {
            cfg.enableAnimations = !cfg.enableAnimations;
            this.init();
        }).bounds(px + 18 + halfW, py + 178, halfW, 18).build());

        this.addRenderableWidget(Button.builder(Component.literal("Artwork Cache: " + (cfg.enableArtworkCache ? "ON" : "OFF")), b -> {
            cfg.enableArtworkCache = !cfg.enableArtworkCache;
            if (!cfg.enableArtworkCache) ArtworkCache.clear();
            this.init();
        }).bounds(px + 14, py + 200, pw - 28, 18).build());

        // Action row
        this.addRenderableWidget(Button.builder(Component.literal("Save & Reconnect"), b -> {
            String raw = relayBox.getValue().trim();
            if (!raw.isEmpty() && SecurityValidator.validateRelayUrl(raw).isEmpty()) {
                statusMsg = "Relay URL must start with ws:// or wss://";
                statusColor = 0xFFF87171;
                return;
            }
            cfg.relayUrl = raw.isEmpty() ? "" : SecurityValidator.validateRelayUrl(raw);
            cfg.sanitize();
            cfg.save();
            KomaBoombox.SYNC_MANAGER.reconnectRelay();
            statusMsg = "Saved!";
            statusColor = 0xFF34D399;
            if (minecraft != null) minecraft.setScreen(parent);
        }).bounds(px + 14, py + 250, halfW, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("Cancel"), b -> {
            if (minecraft != null) minecraft.setScreen(parent);
        }).bounds(px + 18 + halfW, py + 250, halfW, 20).build());
    }

    @Override
    public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
        g.fill(0, 0, width, height, 0xCC06040D);
        int pw = Math.min(370, width - 20);
        int ph = Math.min(286, height - 16);
        int px = (width - pw) / 2;
        int py = Math.max(8, (height - ph) / 2);

        g.fill(px - 1, py - 1, px + pw + 1, py + ph + 1, 0xFF7C3AED);
        g.fill(px, py, px + pw, py + ph, 0xF00E0A1B);
        g.drawCenteredString(font, "KOMA BOOMBOX SETTINGS", width / 2, py + 10, 0xFFF5F3FF);
        g.drawString(font, "Render WebSocket Relay URL (wss://...):", px + 14, py + 27, 0xFFA78BFA, false);

        // Live connection diagnostics strip
        RelayConnectionState st = KomaBoombox.SYNC_MANAGER.getConnectionState();
        int stColor = switch (st) {
            case CONNECTED -> 0xFF34D399;
            case CONNECTING, RECONNECTING -> 0xFFF59E0B;
            case CONNECTION_FAILED -> 0xFFF87171;
            default -> 0xFF94A3B8;
        };
        long lastPong = KomaBoombox.SYNC_MANAGER.getLastPongEpochMs();
        String pongTxt = lastPong > 0L
            ? ("Last PONG: " + ((System.currentTimeMillis() - lastPong) / 1000L) + "s ago")
            : "No PONG yet";
        g.fill(px + 14, py + 224, px + pw - 14, py + 244, 0xFF17112B);
        g.drawString(font, st.name() + " · " + KomaBoombox.SYNC_MANAGER.getRelayStatus(), px + 19, py + 230, stColor, false);
        g.drawString(font, pongTxt, px + pw - 18 - font.width(pongTxt), py + 230, 0xFFA78BFA, false);

        if (!statusMsg.isBlank()) {
            g.drawCenteredString(font, statusMsg, width / 2, py + ph - 12, statusColor);
        }
        super.render(g, mouseX, mouseY, partialTick);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
