package com.koma.boombox.gui;

import com.koma.boombox.KomaBoomboxFabricClient;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.audio.TrackInfo;
import com.koma.boombox.relay.RelayConnectionState;
import com.koma.boombox.synchronization.BoomboxInstanceState;
import com.koma.boombox.utils.SecurityValidator;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.SliderWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;

import java.util.List;
import java.util.Locale;

/**
 * Modern black-and-purple KOMA music player GUI for Fabric 1.20.1.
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

    private TextFieldWidget urlBox;
    private TextFieldWidget titleBox;
    private String feedbackMsg = "";
    private int feedbackColor = 0xFF34D399;
    private boolean showRecent = false;
    private int listPage = 0;

    public BoomboxScreen(String boomboxId, String ownerTag, String mode, double x, double y, double z, float yaw) {
        super(Text.translatable("screen.koma_boombox.title"));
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
        this.clearChildren();
        BoomboxInstanceState st = KomaBoomboxFabricClient.SYNC_MANAGER.getOrCreateLocalBoombox(
            boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw
        );

        int pw = Math.min(440, width - 24);
        int ph = Math.min(290, height - 24);
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;

        // Mode toggle + Config
        this.addDrawableChild(ButtonWidget.builder(Text.literal(st.isPlaced() ? "Mode: Placed" : "Mode: Portable"), b -> {
            if (client != null && client.player != null) {
                if (st.isPlaced()) {
                    mode = "PORTABLE";
                    KomaBoomboxFabricClient.SYNC_MANAGER.setMode(boomboxId, "PORTABLE", client.player.getX(), client.player.getY() + 0.8, client.player.getZ(), client.player.getYaw());
                } else {
                    mode = "PLACED";
                    anchorX = client.player.getX();
                    anchorY = client.player.getY();
                    anchorZ = client.player.getZ();
                    anchorYaw = client.player.getYaw();
                    KomaBoomboxFabricClient.SYNC_MANAGER.setMode(boomboxId, "PLACED", anchorX, anchorY, anchorZ, anchorYaw);
                }
            }
            this.init();
        }).dimensions(px + pw - 160, py + 8, 92, 18).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Config"), b -> {
            if (client != null) client.setScreen(new BoomboxConfigScreen(this));
        }).dimensions(px + pw - 64, py + 8, 54, 18).build());

        String prevUrl = urlBox != null ? urlBox.getText() : "";
        String prevTitle = titleBox != null ? titleBox.getText() : "";

        urlBox = new TextFieldWidget(textRenderer, px + 14, py + 36, pw - 148, 18, Text.literal("Audio URL (.mp3 / .ogg / .wav)"));
        urlBox.setMaxLength(1024);
        urlBox.setText(prevUrl);
        urlBox.setPlaceholder(Text.literal("https://example.com/track.mp3"));
        this.addDrawableChild(urlBox);

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Play URL"), b -> playFromInput())
            .dimensions(px + pw - 128, py + 35, 62, 20).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("+ Save"), b -> addInputToPlaylist())
            .dimensions(px + pw - 62, py + 35, 50, 20).build());

        titleBox = new TextFieldWidget(textRenderer, px + 14, py + 58, pw - 26, 16, Text.literal("Optional Track Name"));
        titleBox.setMaxLength(80);
        titleBox.setText(prevTitle);
        titleBox.setPlaceholder(Text.literal("Optional track title..."));
        this.addDrawableChild(titleBox);

        int ctrlY = py + 122;
        int cx = px + 88;
        this.addDrawableChild(ButtonWidget.builder(Text.literal("<<"), b ->
            KomaBoomboxFabricClient.SYNC_MANAGER.playPreviousFromPlaylist(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw)
        ).dimensions(cx, ctrlY, 30, 20).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal(st.state == PlaybackState.PLAYING ? "Pause" : "Play"), b -> {
            if (st.state == PlaybackState.PLAYING || st.state == PlaybackState.PAUSED) {
                KomaBoomboxFabricClient.SYNC_MANAGER.togglePause(boomboxId);
            } else if (!urlBox.getText().isBlank()) {
                playFromInput();
            } else if (!KomaBoomboxFabricClient.CONFIG.playlist.isEmpty()) {
                KomaBoomboxFabricClient.SYNC_MANAGER.playTrackInfo(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw, KomaBoomboxFabricClient.CONFIG.playlist.get(0));
            }
            this.init();
        }).dimensions(cx + 34, ctrlY, 50, 20).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Stop"), b -> {
            KomaBoomboxFabricClient.SYNC_MANAGER.stopBoombox(boomboxId);
            this.init();
        }).dimensions(cx + 88, ctrlY, 42, 20).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal(">>"), b ->
            KomaBoomboxFabricClient.SYNC_MANAGER.playNextFromPlaylist(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw)
        ).dimensions(cx + 134, ctrlY, 30, 20).build());

        int volW = Math.max(85, px + pw - 16 - (cx + 170));
        this.addDrawableChild(new SliderWidget(cx + 170, ctrlY, volW, 20, Text.literal("Vol " + Math.round(st.volume * 100) + "%"), st.volume) {
            @Override
            protected void updateMessage() {
                setMessage(Text.literal("Vol " + Math.round(this.value * 100) + "%"));
            }

            @Override
            protected void applyValue() {
                KomaBoomboxFabricClient.SYNC_MANAGER.setVolume(boomboxId, (float) this.value);
            }
        });

        int tabY = py + 158;
        this.addDrawableChild(ButtonWidget.builder(Text.literal(!showRecent ? "> Playlist" : "Playlist"), b -> {
            showRecent = false;
            listPage = 0;
            this.init();
        }).dimensions(px + 14, tabY, 74, 18).build());

        this.addDrawableChild(ButtonWidget.builder(Text.literal(showRecent ? "> Recent" : "Recent"), b -> {
            showRecent = true;
            listPage = 0;
            this.init();
        }).dimensions(px + 92, tabY, 70, 18).build());

        List<TrackInfo> activeList = showRecent ? KomaBoomboxFabricClient.CONFIG.recentlyPlayed : KomaBoomboxFabricClient.CONFIG.playlist;
        int perPage = Math.max(3, (ph - 208) / 22);
        int start = listPage * perPage;
        int end = Math.min(activeList.size(), start + perPage);
        for (int i = start; i < end; i++) {
            final TrackInfo t = activeList.get(i);
            int rowY = tabY + 22 + (i - start) * 22;
            int playW = showRecent ? (pw - 28) : (pw - 56);
            this.addDrawableChild(ButtonWidget.builder(Text.literal(shorten(t.title, 42)), b -> {
                KomaBoomboxFabricClient.SYNC_MANAGER.playTrackInfo(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw, t);
                KomaBoomboxFabricClient.CONFIG.recordRecentlyPlayed(t);
                feedback("Playing: " + shorten(t.title, 28), 0xFF34D399);
                this.init();
            }).dimensions(px + 14, rowY, playW, 18).build());

            if (!showRecent) {
                this.addDrawableChild(ButtonWidget.builder(Text.literal("X"), b -> {
                    KomaBoomboxFabricClient.CONFIG.removeFromPlaylist(t.url);
                    this.init();
                }).dimensions(px + pw - 38, rowY, 24, 18).build());
            }
        }

        if (activeList.size() > perPage) {
            this.addDrawableChild(ButtonWidget.builder(Text.literal("<"), b -> {
                if (listPage > 0) { listPage--; this.init(); }
            }).dimensions(px + pw - 108, tabY, 22, 18).build());
            this.addDrawableChild(ButtonWidget.builder(Text.literal(">"), b -> {
                if ((listPage + 1) * perPage < activeList.size()) { listPage++; this.init(); }
            }).dimensions(px + pw - 82, tabY, 22, 18).build());
        }
        this.addDrawableChild(ButtonWidget.builder(Text.literal("Close"), b -> {
            if (client != null) client.setScreen(null);
        }).dimensions(px + pw - 56, tabY, 44, 18).build());
    }

    private void playFromInput() {
        try {
            String validUrl = SecurityValidator.validateAudioUrl(urlBox.getText());
            String customTitle = titleBox.getText().trim();
            TrackInfo t = new TrackInfo(validUrl, customTitle, ownerTag, "", 0L);
            KomaBoomboxFabricClient.CONFIG.recordRecentlyPlayed(t);
            KomaBoomboxFabricClient.SYNC_MANAGER.playTrackInfo(boomboxId, ownerTag, mode, anchorX, anchorY, anchorZ, anchorYaw, t);
            feedback("Streaming: " + shorten(t.title, 28), 0xFF34D399);
            this.init();
        } catch (Exception e) {
            feedback(e.getMessage() != null ? e.getMessage() : "Invalid URL", 0xFFF87171);
        }
    }

    private void addInputToPlaylist() {
        try {
            String validUrl = SecurityValidator.validateAudioUrl(urlBox.getText());
            String customTitle = titleBox.getText().trim();
            TrackInfo t = new TrackInfo(validUrl, customTitle, ownerTag, "", 0L);
            KomaBoomboxFabricClient.CONFIG.addToPlaylist(t);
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
    public void render(DrawContext g, int mouseX, int mouseY, float delta) {
        g.fill(0, 0, width, height, BG_OVERLAY);

        int pw = Math.min(440, width - 24);
        int ph = Math.min(290, height - 24);
        int px = (width - pw) / 2;
        int py = (height - ph) / 2;

        g.fill(px - 1, py - 1, px + pw + 1, py + ph + 1, BORDER_PURPLE);
        g.fill(px, py, px + pw, py + ph, PANEL_BG);

        BoomboxInstanceState st = KomaBoomboxFabricClient.SYNC_MANAGER.getState(boomboxId);
        PlaybackState pb = KomaBoomboxFabricClient.SYNC_MANAGER.getAudioManager().getPlaybackState(boomboxId);
        if (pb == PlaybackState.STOPPED && st != null) pb = st.state;
        int ledColor = switch (pb) {
            case PLAYING -> 0xFF34D399;
            case PAUSED -> 0xFFF59E0B;
            case BUFFERING -> 0xFFA855F7;
            case ERROR -> 0xFFEF4444;
            default -> 0xFF64748B;
        };
        g.fill(px + 12, py + 13, px + 20, py + 21, ledColor);
        g.drawText(textRenderer, "KOMA BOOMBOX", px + 26, py + 13, TEXT_PRIMARY, true);

        RelayConnectionState connState = KomaBoomboxFabricClient.SYNC_MANAGER.getConnectionState();
        int relayColor = switch (connState) {
            case CONNECTED -> 0xFF34D399;
            case CONNECTING, RECONNECTING -> 0xFFF59E0B;
            case CONNECTION_FAILED -> 0xFFF87171;
            default -> TEXT_MUTED;
        };
        String relay = shorten(KomaBoomboxFabricClient.SYNC_MANAGER.getRelayStatus(), 28);
        g.drawText(textRenderer, relay, px + 114, py + 13, relayColor, false);

        int cardY = py + 80;
        g.fill(px + 12, cardY, px + pw - 12, cardY + 68, CARD_BG);
        g.fill(px + 12, cardY, px + 14, cardY + 68, BORDER_PURPLE);

        int artX = px + 20;
        int artY = cardY + 4;
        g.fill(artX, artY, artX + 60, artY + 60, 0xFF21173D);
        TrackInfo currentTrack = st != null ? st.track : null;
        Identifier artTex = currentTrack != null ? ArtworkCache.getOrLoad(currentTrack.artworkUrl) : null;
        if (artTex != null) {
            g.drawTexture(artTex, artX, artY, 0, 0, 60, 60, 60, 60);
        } else {
            float lvl = KomaBoomboxFabricClient.CONFIG.enableAnimations ? KomaBoomboxFabricClient.SYNC_MANAGER.getAudioManager().getAudioLevel(boomboxId) : 0.1f;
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

        String trackTitle = currentTrack != null ? shorten(currentTrack.title, 36) : "No track playing";
        g.drawText(textRenderer, trackTitle, px + 88, cardY + 8, TEXT_PRIMARY, true);
        String err = KomaBoomboxFabricClient.SYNC_MANAGER.getAudioManager().getErrorMessage(boomboxId);
        String subLine = pb == PlaybackState.ERROR && !err.isBlank()
            ? shorten("Error: " + err, 44)
            : (pb.name() + " • " + (st != null && st.isPlaced() ? "3D Placed" : "Portable"));
        g.drawText(textRenderer, subLine, px + 88, cardY + 20, pb == PlaybackState.ERROR ? 0xFFF87171 : TEXT_MUTED, false);

        long elapsedMs = KomaBoomboxFabricClient.SYNC_MANAGER.getAudioManager().getElapsedMs(boomboxId);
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
        g.drawText(textRenderer, formatTime(elapsedMs), barX + barW - 30, cardY + 20, TEXT_MUTED, false);

        if (!feedbackMsg.isBlank()) {
            g.drawText(textRenderer, shorten(feedbackMsg, 64), px + 14, py + ph - 14, feedbackColor, false);
        }

        super.render(g, mouseX, mouseY, delta);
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
    public boolean shouldPause() {
        return false;
    }
}
