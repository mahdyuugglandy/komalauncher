package com.koma.boombox.gui;

import com.koma.boombox.KomaBoombox;
import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.utils.SecurityValidator;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/**
 * Configuration screen for KOMA Boombox relay address, 3D audio distance, volume,
 * animations, simultaneous stream limit, and artwork cache.
 */
public class BoomboxConfigScreen extends Screen {
    private final Screen parent;
    private EditBox relayBox;
    private String statusMsg = "";

    public BoomboxConfigScreen(Screen parent) {
        super(Component.translatable("screen.koma_boombox.config"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        this.clearWidgets();
        BoomboxConfig cfg = KomaBoombox.CONFIG;

        int pw = Math.min(340, width - 24);
        int px = (width - pw) / 2;
        int py = Math.max(24, (height - 220) / 2);

        relayBox = new EditBox(font, px + 14, py + 42, pw - 28, 18, Component.literal("Relay WebSocket URL"));
        relayBox.setMaxLength(512);
        relayBox.setValue(cfg.relayUrl);
        relayBox.setHint(Component.literal("wss://your-relay.example.com/ws"));
        this.addRenderableWidget(relayBox);

        // Max hearing distance slider (4..96 blocks)
        double distNorm = (cfg.maxAudioDistance - 4.0) / 92.0;
        this.addRenderableWidget(new AbstractSliderButton(px + 14, py + 68, pw - 28, 20,
            Component.literal("Max Distance: " + Math.round(cfg.maxAudioDistance) + " blocks"), distNorm) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Max Distance: " + Math.round(4.0 + value * 92.0) + " blocks"));
            }

            @Override
            protected void applyValue() {
                cfg.maxAudioDistance = 4.0 + value * 92.0;
            }
        });

        // Default volume slider
        this.addRenderableWidget(new AbstractSliderButton(px + 14, py + 92, pw - 28, 20,
            Component.literal("Default Volume: " + Math.round(cfg.defaultVolume * 100) + "%"), cfg.defaultVolume) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Default Volume: " + Math.round(value * 100) + "%"));
            }

            @Override
            protected void applyValue() {
                cfg.defaultVolume = (float) value;
            }
        });

        // Max simultaneous Boomboxes slider (1..12)
        double maxNorm = (cfg.maxSimultaneousBoomboxes - 1.0) / 11.0;
        this.addRenderableWidget(new AbstractSliderButton(px + 14, py + 116, pw - 28, 20,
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

        int halfW = (pw - 32) / 2;
        this.addRenderableWidget(Button.builder(Component.literal("3D Audio: " + (cfg.enable3DAudio ? "ON" : "OFF")), b -> {
            cfg.enable3DAudio = !cfg.enable3DAudio;
            this.init();
        }).bounds(px + 14, py + 142, halfW, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("Animations: " + (cfg.enableAnimations ? "ON" : "OFF")), b -> {
            cfg.enableAnimations = !cfg.enableAnimations;
            this.init();
        }).bounds(px + 18 + halfW, py + 142, halfW, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("Artwork Cache: " + (cfg.enableArtworkCache ? "ON" : "OFF")), b -> {
            cfg.enableArtworkCache = !cfg.enableArtworkCache;
            if (!cfg.enableArtworkCache) ArtworkCache.clear();
            this.init();
        }).bounds(px + 14, py + 166, pw - 28, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("Save & Reconnect"), b -> {
            String raw = relayBox.getValue().trim();
            if (!raw.isEmpty() && SecurityValidator.validateRelayUrl(raw).isEmpty()) {
                statusMsg = "Relay URL must start with ws:// or wss://";
                return;
            }
            cfg.relayUrl = SecurityValidator.validateRelayUrl(raw);
            cfg.sanitize();
            cfg.save();
            KomaBoombox.SYNC_MANAGER.reconnectRelay();
            statusMsg = "Saved!";
            if (minecraft != null) minecraft.setScreen(parent);
        }).bounds(px + 14, py + 194, halfW, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("Cancel"), b -> {
            if (minecraft != null) minecraft.setScreen(parent);
        }).bounds(px + 18 + halfW, py + 194, halfW, 20).build());
    }

    @Override
    public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
        g.fill(0, 0, width, height, 0xCC06040D);
        int pw = Math.min(340, width - 24);
        int px = (width - pw) / 2;
        int py = Math.max(24, (height - 220) / 2);

        g.fill(px - 1, py - 1, px + pw + 1, py + 223, 0xFF7C3AED);
        g.fill(px, py, px + pw, py + 222, 0xF00E0A1B);
        g.drawCenteredString(font, "KOMA BOOMBOX SETTINGS", width / 2, py + 10, 0xFFF5F3FF);
        g.drawString(font, "WebSocket Relay URL (optional for multiplayer):", px + 14, py + 28, 0xFFA78BFA, false);
        if (!statusMsg.isBlank()) {
            g.drawCenteredString(font, statusMsg, width / 2, py + 228, 0xFFF87171);
        }
        super.render(g, mouseX, mouseY, partialTick);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
