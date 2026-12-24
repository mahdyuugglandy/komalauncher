package com.koma.boombox.gui;

import com.koma.boombox.KomaBoombox;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.audio.TrackInfo;
import com.koma.boombox.relay.RelayConnectionState;
import com.koma.boombox.synchronization.BoomboxInstanceState;
import com.koma.boombox.utils.SecurityValidator;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;

import java.util.List;
import java.util.Locale;

/**
 * Modern black-and-purple KOMA music player GUI for KOMA Boombox.
 * Features URL input, Play/Pause/Stop/Prev/Next, Volume slider, Portable/Placed mode toggle,
 * Playlist Add/Remove, Recently Played tab, Album Artwork, LED status, equalizer & progress bar.
 */
public class BoomboxScreen extends Screen {
    private static final int BG_OVERLAY = 0xCC06040D;
    private static final int PANEL_BG = 0xF00E0A1B;
    private static final int CARD_BG = 0xFF17112B;
    private static final int BORDER_PURPLE = 0xFF7C3AED;
    private static final int ACCENT_LIGHT = 0xFFC084FC;
    private static final int TEXT_PRIMARY = 0xFFF5F3FF;
    private static final int TEXT_MUTED = 0xFFA78BFA;

    private final String boomboxId;
    private final String ownerTag;
    private String mode;
    private double anchorX, anchorY, anchorZ;
    private float anchorYaw;

    private EditBox urlBox;
    private EditBox titleBox;
    private String feedbackMsg = "";
    private int feedbackColor = 0xFF34D399;
    private boolean showRecent = false;
    private int listPage = 0;

    public BoomboxScreen(String boomboxId, String ownerTag, String mode, double x, double y, double z, float yaw) {
        super(Component.translatable("screen.koma_boombox.title"));
        this.boomboxId = boomboxId;
        this.ownerTag = ownerTag;
        this.mode = mode;
        this.anchorX = x;
        this.anchorY = y;
        this.anchorZ = z;
        this.anchorYaw = yaw;
    }

    @Override
    protected void init() {
        this.clearWidgets();
        BoomboxInstanceState st = KomaBoombox.SYNC_MANAGER.getOrCreateLocalBoombox(
            boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw
        );

        int pw = Math.min(440, width - 24);
        int ph = Math.min(290, height - 24);
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;

        // Top right Config + Mode toggle buttons
        this.addRenderableWidget(Button.builder(Component.literal(st.isPlaced() ? "Mode: Placed" : "Mode: Portable"), b -> {
            if (minecraft != null && minecraft.player != null) {
                if (st.isPlaced()) {
                    mode = "PORTABLE";
                    KomaBoombox.SYNC_MANAGER.setMode(boomboxId, "PORTABLE", minecraft.player.getX(), minecraft.player.getY() + 0.8, minecraft.player.getZ(), minecraft.player.getYRot());
                } else {
                    mode = "PLACED";
                    anchorX = minecraft.player.getX();
                    anchorY = minecraft.player.getY();
                    anchorZ = minecraft.player.getZ();
                    anchorYaw = minecraft.player.getYRot();
                    KomaBoombox.SYNC_MANAGER.setMode(boomboxId, "PLACED", anchorX, anchorY, anchorZ, anchorYaw);
                }
            }
            this.init();
        }).bounds(px + pw - 160, py + 8, 92, 18).build());

        this.addRenderableWidget(Button.builder(Component.literal("Config"), b -> {
            if (minecraft != null) minecraft.setScreen(new BoomboxConfigScreen(this));
        }).bounds(px + pw - 64, py + 8, 54, 18).build());

        // URL & Title input row
        String prevUrl = urlBox != null ? urlBox.getValue() : "";
        String prevTitle = titleBox != null ? titleBox.getValue() : "";

        urlBox = new EditBox(font, px + 14, py + 36, pw - 148, 18, Component.literal("Audio URL (.mp3 / .ogg / .wav)"));
        urlBox.setMaxLength(1024);
        urlBox.setValue(prevUrl);
        urlBox.setHint(Component.literal("https://example.com/track.mp3"));
        this.addRenderableWidget(urlBox);

        this.addRenderableWidget(Button.builder(Component.literal("Play URL"), b -> playFromInput())
            .bounds(px + pw - 128, py + 35, 62, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("+ Save"), b -> addInputToPlaylist())
            .bounds(px + pw - 62, py + 35, 50, 20).build());

        titleBox = new EditBox(font, px + 14, py + 58, pw - 26, 16, Component.literal("Optional Track Name"));
        titleBox.setMaxLength(80);
        titleBox.setValue(prevTitle);
        titleBox.setHint(Component.literal("Optional track title..."));
        this.addRenderableWidget(titleBox);

        // Transport controls row (inside Now Playing card)
        int ctrlY = py + 122;
        int cx = px + 88;
        this.addRenderableWidget(Button.builder(Component.literal("<<"), b ->
            KomaBoombox.SYNC_MANAGER.playPreviousFromPlaylist(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw)
        ).bounds(cx, ctrlY, 30, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal(st.state == PlaybackState.PLAYING ? "Pause" : "Play"), b -> {
            if (st.state == PlaybackState.PLAYING || st.state == PlaybackState.PAUSED) {
                KomaBoombox.SYNC_MANAGER.togglePause(boomboxId);
            } else if (!urlBox.getValue().isBlank()) {
                playFromInput();
            } else if (!KomaBoombox.CONFIG.playlist.isEmpty()) {
                KomaBoombox.SYNC_MANAGER.playTrackInfo(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw, KomaBoombox.CONFIG.playlist.get(0));
            }
            this.init();
        }).bounds(cx + 34, ctrlY, 50, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("Stop"), b -> {
            KomaBoombox.SYNC_MANAGER.stopBoombox(boomboxId);
            this.init();
        }).bounds(cx + 88, ctrlY, 42, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal(">>"), b ->
            KomaBoombox.SYNC_MANAGER.playNextFromPlaylist(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw)
        ).bounds(cx + 134, ctrlY, 30, 20).build());

        // Volume slider
        int volW = Math.max(85, px + pw - 16 - (cx + 170));
        this.addRenderableWidget(new AbstractSliderButton(cx + 170, ctrlY, volW, 20, Component.literal("Vol " + Math.round(st.volume * 100) + "%"), st.volume) {
            @Override
            protected void updateMessage() {
                setMessage(Component.literal("Vol " + Math.round(this.value * 100) + "%"));
            }

            @Override
            protected void applyValue() {
                KomaBoombox.SYNC_MANAGER.setVolume(boomboxId, (float) this.value);
            }
        });

        // Playlist / Recent tabs
        int tabY = py + 158;
        this.addRenderableWidget(Button.builder(Component.literal(!showRecent ? "> Playlist" : "Playlist"), b -> {
            showRecent = false;
            listPage = 0;
            this.init();
        }).bounds(px + 14, tabY, 74, 18).build());

        this.addRenderableWidget(Button.builder(Component.literal(showRecent ? "> Recent" : "Recent"), b -> {
            showRecent = true;
            listPage = 0;
            this.init();
        }).bounds(px + 92, tabY, 70, 18).build());

        // Track list rows
        List<TrackInfo> activeList = showRecent ? KomaBoombox.CONFIG.recentlyPlayed : KomaBoombox.CONFIG.playlist;
        int perPage = Math.max(3, (ph - 208) / 22);
        int start = listPage * perPage;
        int end = Math.min(activeList.size(), start + perPage);
        for (int i = start; i < end; i++) {
            final TrackInfo t = activeList.get(i);
            int rowY = tabY + 22 + (i - start) * 22;
            int playW = showRecent ? (pw - 28) : (pw - 56);
            this.addRenderableWidget(Button.builder(Component.literal(shorten(t.title, 42)), b -> {
                KomaBoombox.SYNC_MANAGER.playTrackInfo(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw, t);
                KomaBoombox.CONFIG.recordRecentlyPlayed(t);
                feedback("Playing: " + shorten(t.title, 28), 0xFF34D399);
                this.init();
            }).bounds(px + 14, rowY, playW, 18).build());

            if (!showRecent) {
                this.addRenderableWidget(Button.builder(Component.literal("X"), b -> {
                    KomaBoombox.CONFIG.removeFromPlaylist(t.url);
                    this.init();
                }).bounds(px + pw - 38, rowY, 24, 18).build());
            }
        }

        // Bottom paging / close
        if (activeList.size() > perPage) {
            this.addRenderableWidget(Button.builder(Component.literal("<"), b -> {
                if (listPage > 0) { listPage--; this.init(); }
            }).bounds(px + pw - 108, tabY, 22, 18).build());
            this.addRenderableWidget(Button.builder(Component.literal(">"), b -> {
                if ((listPage + 1) * perPage < activeList.size()) { listPage++; this.init(); }
            }).bounds(px + pw - 82, tabY, 22, 18).build());
        }
        this.addRenderableWidget(Button.builder(Component.literal("Close"), b -> {
            if (minecraft != null) minecraft.setScreen(null);
        }).bounds(px + pw - 56, tabY, 44, 18).build());
    }

    private void playFromInput() {
        try {
            String validUrl = SecurityValidator.validateAudioUrl(urlBox.getValue());
            String customTitle = titleBox.getValue().trim();
            TrackInfo t = new TrackInfo(validUrl, customTitle, ownerTag, "", 0L);
            KomaBoombox.CONFIG.recordRecentlyPlayed(t);
            KomaBoombox.SYNC_MANAGER.playTrackInfo(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw, t);
            feedback("Streaming: " + shorten(t.title, 28), 0xFF34D399);
            this.init();
        } catch (Exception e) {
            feedback(e.getMessage() != null ? e.getMessage() : "Invalid URL", 0xFFF87171);
        }
    }

    private void addInputToPlaylist() {
        try {
            String validUrl = SecurityValidator.validateAudioUrl(urlBox.getValue());
            String customTitle = titleBox.getValue().trim();
            TrackInfo t = new TrackInfo(validUrl, customTitle, ownerTag, "", 0L);
            KomaBoombox.CONFIG.addToPlaylist(t);
            feedback("Added to playlist!", 0xFFA7F3D0);
            this.init();
        } catch (Exception e) {
            feedback(e.getMessage() != null ? e.getMessage() : "Invalid URL", 0xFFF87171);
        }
    }

    private void feedback(String msg, int color) {
        this.feedbackMsg = msg;
        this.feedbackColor = color;
    }

    @Override
    public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
        g.fill(0, 0, width, height, BG_OVERLAY);

        int pw = Math.min(440, width - 24);
        int ph = Math.min(290, height - 24);
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;

        // Outer sleek panel + purple accent border
        g.fill(px - 1, py - 1, px + pw + 1, py + ph + 1, BORDER_PURPLE);
        g.fill(px, py, px + pw, py + ph, PANEL_BG);

        // Header LED dot & title
        BoomboxInstanceState st = KomaBoombox.SYNC_MANAGER.getState(boomboxId);
        PlaybackState pb = KomaBoombox.SYNC_MANAGER.getAudioManager().getPlaybackState(boomboxId);
        if (pb == PlaybackState.STOPPED && st != null) pb = st.state;
        int ledColor = switch (pb) {
            case PLAYING -> 0xFF34D399;
            case PAUSED -> 0xFFF59E0B;
            case BUFFERING -> 0xFFA855F7;
            case ERROR -> 0xFFEF4444;
            default -> 0xFF64748B;
        };
        g.fill(px + 12, py + 13, px + 20, py + 21, ledColor);
        g.drawString(font, "KOMA BOOMBOX", px + 26, py + 13, TEXT_PRIMARY, true);

        // Relay connection status text (explicit state colors)
        RelayConnectionState connState = KomaBoombox.SYNC_MANAGER.getConnectionState();
        int relayColor = switch (connState) {
            case CONNECTED -> 0xFF34D399;
            case CONNECTING, RECONNECTING -> 0xFFF59E0B;
            case CONNECTION_FAILED -> 0xFFF87171;
            default -> TEXT_MUTED;
        };
        String relay = shorten(KomaBoombox.SYNC_MANAGER.getRelayStatus(), 28);
        g.drawString(font, relay, px + 114, py + 13, relayColor, false);

        // Now Playing card
        int cardY = py + 80;
        g.fill(px + 12, cardY, px + pw - 12, cardY + 68, CARD_BG);
        g.fill(px + 12, cardY, px + 14, cardY + 68, BORDER_PURPLE);

        // Album artwork slot (60x60)
        int artX = px + 20;
        int artY = cardY + 4;
        g.fill(artX, artY, artX + 60, artY + 60, 0xFF21173D);
        TrackInfo currentTrack = st != null ? st.track : null;
        ResourceLocation artTex = currentTrack != null ? ArtworkCache.getOrLoad(currentTrack.artworkUrl) : null;
        if (artTex != null) {
            g.blit(artTex, artX, artY, 0, 0, 60, 60, 60, 60);
        } else {
            // Animated purple equalizer bars inside artwork placeholder
            float lvl = KomaBoombox.CONFIG.enableAnimations ? KomaBoombox.SYNC_MANAGER.getAudioManager().getAudioLevel(boomboxId) : 0.1f;
            long t = System.currentTimeMillis();
            for (int b = 0; b < 5; b++) {
                float wave = pb == PlaybackState.PLAYING
                    ? (0.3f + 0.7f * Math.abs((float) Math.sin((t * 0.008) + b * 1.1))) * (0.4f + lvl * 1.4f)
                    : 0.15f;
                int bh = Math.max(4, Math.min(44, Math.round(wave * 44)));
                int bx = artX + 8 + b * 10;
                g.fill(bx, artY + 52 - bh, bx + 6, artY + 52, b % 2 == 0 ? 0xFFA855F7 : 0xFF34D399);
            }
        }

        // Current track title & status
        String trackTitle = currentTrack != null ? shorten(currentTrack.title, 36) : "No track playing";
        g.drawString(font, trackTitle, px + 88, cardY + 8, TEXT_PRIMARY, true);
        String err = KomaBoombox.SYNC_MANAGER.getAudioManager().getErrorMessage(boomboxId);
        String subLine = pb == PlaybackState.ERROR && !err.isBlank()
            ? shorten("Error: " + err, 44)
            : (pb.name() + " • " + (st != null && st.isPlaced() ? "3D Placed" : "Portable"));
        g.drawString(font, subLine, px + 88, cardY + 20, pb == PlaybackState.ERROR ? 0xFFF87171 : TEXT_MUTED, false);

        // Progress bar
        long elapsedMs = KomaBoombox.SYNC_MANAGER.getAudioManager().getElapsedMs(boomboxId);
        int barX = px + 88;
        int barY = cardY + 32;
        int barW = pw - 108;
        g.fill(barX, barY, barX + barW, barY + 4, 0xFF2B214A);
        float progress = 0f;
        if (currentTrack != null && currentTrack.durationMs > 0L) {
            progress = Math.min(1f, (float) elapsedMs / currentTrack.durationMs);
        } else if (pb == PlaybackState.PLAYING) {
            progress = ((elapsedMs / 1000L) % 60L) / 60f;
        }
        g.fill(barX, barY, barX + Math.round(barW * progress), barY + 4, ACCENT_LIGHT);
        g.drawString(font, formatTime(elapsedMs), barX + barW - 30, cardY + 20, TEXT_MUTED, false);

        // Feedback line
        if (!feedbackMsg.isBlank()) {
            g.drawString(font, shorten(feedbackMsg, 64), px + 14, py + ph - 14, feedbackColor, false);
        }

        super.render(g, mouseX, mouseY, partialTick);
    }

    private static String formatTime(long ms) {
        long sec = Math.max(0L, ms / 1000L);
        return String.format(Locale.ROOT, "%d:%02d", sec / 60L, sec % 60L);
    }

    private static String shorten(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max - 1) + "…" : s;
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
