package com.koma.boombox.gui;

import com.koma.boombox.KomaBoomboxFabricClient;
import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.relay.RelayConnectionState;
import com.koma.boombox.utils.BoomboxLogger;
import com.koma.boombox.utils.SecurityValidator;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.SliderWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.text.Text;

/**
 * Configuration screen for KOMA Boombox (Fabric 1.20.1) with Render relay, heartbeat,
 * auto-reconnect backoff, timeout, debug logging, and live PONG diagnostics.
 */
public class BoomboxConfigScreen extends Screen {
    private final Screen parent;
    private TextFieldWidget relayBox;
    private String statusMsg = "";
    private int statusColor = 0xFFF87171;

    public BoomboxConfigScreen(Screen parent) {
        super(Text.translatable("screen.koma_boombox.config"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        this.clearChildren();
        BoomboxConfig cfg = KomaBoomboxFabricClient.CONFIG;

        int pw = Math.min(370, width - 20);
        int ph = Math.min(286, height - 16);
        int px = (width - pw) / 2;
        int py = Math.max(8, (height - ph) / 2);
        int halfW = (pw - 32) / 2;

        String prevUrl = relayBox != null ? relayBox.getText() : cfg.relayUrl;
        relayBox = new TextFieldWidget(textRenderer, px + 14, py + 40, pw - 28, 18, Text.literal("Relay WebSocket URL"));
        relayBox.setMaxLength(512);
        relayBox.setText(prevUrl);
        relayBox.setPlaceholder(Text.literal(BoomboxConfig.DEFAULT_RELAY_URL));
        this.addDrawableChild(relayBox);

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Relay Sync: " + (cfg.relayEnabled ? "ON" : "OFF")), b -> {
            cfg.relayEnabled = !cfg.relayEnabled;
            this.init();
        }).dimensions(px + 14, py + 64, halfW, 18).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Auto-Reconnect: " + (cfg.reconnectEnabled ? "ON" : "OFF")), b -> {
            cfg.reconnectEnabled = !cfg.reconnectEnabled;
            this.init();
        }).dimensions(px + 18 + halfW, py + 64, halfW, 18).build());

        double hbNorm = (cfg.heartbeatIntervalSec - 30.0) / 30.0;
        this.addDrawableChild(new SliderWidget(px + 14, py + 86, halfW, 18,
            Text.literal("Heartbeat: " + cfg.heartbeatIntervalSec + "s"), hbNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Text.literal("Heartbeat: " + (30 + Math.round(value * 30.0)) + "s"));
            }

            @Override
            protected void applyValue() {
                cfg.heartbeatIntervalSec = (int) (30 + Math.round(value * 30.0));
            }
        });

        double maxDelayNorm = (cfg.maxReconnectDelaySec - 5.0) / 55.0;
        this.addDrawableChild(new SliderWidget(px + 18 + halfW, py + 86, halfW, 18,
            Text.literal("Max Retry: " + cfg.maxReconnectDelaySec + "s"), maxDelayNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Text.literal("Max Retry: " + (5 + Math.round(value * 55.0)) + "s"));
            }

            @Override
            protected void applyValue() {
                cfg.maxReconnectDelaySec = (int) (5 + Math.round(value * 55.0));
            }
        });

        double timeoutNorm = (cfg.connectionTimeoutSec - 3.0) / 27.0;
        this.addDrawableChild(new SliderWidget(px + 14, py + 108, halfW, 18,
            Text.literal("Timeout: " + cfg.connectionTimeoutSec + "s"), timeoutNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Text.literal("Timeout: " + (3 + Math.round(value * 27.0)) + "s"));
            }

            @Override
            protected void applyValue() {
                cfg.connectionTimeoutSec = (int) (3 + Math.round(value * 27.0));
            }
        });

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Debug Logs: " + (cfg.debugLogging ? "ON" : "OFF")), b -> {
            cfg.debugLogging = !cfg.debugLogging;
            BoomboxLogger.setDebugEnabled(cfg.debugLogging);
            this.init();
        }).dimensions(px + 18 + halfW, py + 108, halfW, 18).build());

        double distNorm = (cfg.maxAudioDistance - 4.0) / 92.0;
        this.addDrawableChild(new SliderWidget(px + 14, py + 134, halfW, 18,
            Text.literal("Distance: " + Math.round(cfg.maxAudioDistance) + "m"), distNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Text.literal("Distance: " + Math.round(4.0 + value * 92.0) + "m"));
            }

            @Override
            protected void applyValue() {
                cfg.maxAudioDistance = 4.0 + value * 92.0;
            }
        });

        this.addDrawableChild(new SliderWidget(px + 18 + halfW, py + 134, halfW, 18,
            Text.literal("Volume: " + Math.round(cfg.defaultVolume * 100) + "%"), cfg.defaultVolume) {
            @Override
            protected void updateMessage() {
                setMessage(Text.literal("Volume: " + Math.round(value * 100) + "%"));
            }

            @Override
            protected void applyValue() {
                cfg.defaultVolume = (float) value;
            }
        });

        double maxNorm = (cfg.maxSimultaneousBoomboxes - 1.0) / 11.0;
        this.addDrawableChild(new SliderWidget(px + 14, py + 156, pw - 28, 18,
            Text.literal("Max Simultaneous Boomboxes: " + cfg.maxSimultaneousBoomboxes), maxNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Text.literal("Max Simultaneous Boomboxes: " + (1 + Math.round(value * 11.0))));
            }

            @Override
            protected void applyValue() {
                cfg.maxSimultaneousBoomboxes = (int) (1 + Math.round(value * 11.0));
            }
        });

        this.addDrawableChild(ButtonWidget.builder(Text.literal("3D Audio: " + (cfg.enable3DAudio ? "ON" : "OFF")), b -> {
            cfg.enable3DAudio = !cfg.enable3DAudio;
            this.init();
        }).dimensions(px + 14, py + 178, halfW, 18).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Animations: " + (cfg.enableAnimations ? "ON" : "OFF")), b -> {
            cfg.enableAnimations = !cfg.enableAnimations;
            this.init();
        }).dimensions(px + 18 + halfW, py + 178, halfW, 18).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Artwork Cache: " + (cfg.enableArtworkCache ? "ON" : "OFF")), b -> {
            cfg.enableArtworkCache = !cfg.enableArtworkCache;
            if (!cfg.enableArtworkCache) ArtworkCache.clear();
            this.init();
        }).dimensions(px + 14, py + 200, pw - 28, 18).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Save & Reconnect"), b -> {
            String raw = relayBox.getText().trim();
            if (!raw.isEmpty() && SecurityValidator.validateRelayUrl(raw).isEmpty()) {
                statusMsg = "Relay URL must start with ws:// or wss://";
                statusColor = 0xFFF87171;
                return;
            }
            cfg.relayUrl = raw.isEmpty() ? "" : SecurityValidator.validateRelayUrl(raw);
            cfg.sanitize();
            cfg.save();
            KomaBoomboxFabricClient.SYNC_MANAGER.reconnectRelay();
            statusMsg = "Saved!";
            statusColor = 0xFF34D399;
            if (client != null) client.setScreen(parent);
        }).dimensions(px + 14, py + 250, halfW, 20).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Cancel"), b -> {
            if (client != null) client.setScreen(parent);
        }).dimensions(px + 18 + halfW, py + 250, halfW, 20).build());
    }

    @Override
    public void render(DrawContext g, int mouseX, int mouseY, float delta) {
        g.fill(0, 0, width, height, 0xCC06040D);
        int pw = Math.min(370, width - 20);
        int ph = Math.min(286, height - 16);
        int px = (width - pw) / 2;
        int py = Math.max(8, (height - ph) / 2);

        g.fill(px - 1, py - 1, px + pw + 1, py + ph + 1, 0xFF7C3AED);
        g.fill(px, py, px + pw, py + ph, 0xF00E0A1B);
        g.drawCenteredTextWithShadow(textRenderer, "KOMA BOOMBOX SETTINGS", width / 2, py + 10, 0xFFF5F3FF);
        g.drawText(textRenderer, "Render WebSocket Relay URL (wss://...):", px + 14, py + 27, 0xFFA78BFA, false);

        RelayConnectionState st = KomaBoomboxFabricClient.SYNC_MANAGER.getConnectionState();
        int stColor = switch (st) {
            case CONNECTED -> 0xFF34D399;
            case CONNECTING, RECONNECTING -> 0xFFF59E0B;
            case CONNECTION_FAILED -> 0xFFF87171;
            default -> 0xFF94A3B8;
        };
        long lastPong = KomaBoomboxFabricClient.SYNC_MANAGER.getLastPongEpochMs();
        String pongTxt = lastPong > 0L
            ? ("Last PONG: " + ((System.currentTimeMillis() - lastPong) / 1000L) + "s ago")
            : "No PONG yet";
        g.fill(px + 14, py + 224, px + pw - 14, py + 244, 0xFF17112B);
        g.drawText(textRenderer, st.name() + " · " + KomaBoomboxFabricClient.SYNC_MANAGER.getRelayStatus(), px + 19, py + 230, stColor, false);
        g.drawText(textRenderer, pongTxt, px + pw - 18 - textRenderer.getWidth(pongTxt), py + 230, 0xFFA78BFA, false);

        if (!statusMsg.isBlank()) {
            g.drawCenteredTextWithShadow(textRenderer, statusMsg, width / 2, py + ph - 12, statusColor);
        }
        super.render(g, mouseX, mouseY, delta);
    }

    @Override
    public boolean shouldPause() {
        return false;
    }
}
