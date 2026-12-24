package com.koma.boombox.rendering;

import com.koma.boombox.KomaBoombox;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.synchronization.BoomboxInstanceState;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.phys.Vec3;
import net.minecraftforge.client.event.RenderLevelStageEvent;
import org.joml.Matrix4f;

/**
 * Renders animated 3D KOMA Boomboxes in the world (with pulsing speaker cones and state LEDs)
 * for all placed Boomboxes synced over the WebSocket relay — works even on vanilla/plugin servers
 * without requiring server-side blocks or mods!
 */
public final class BoomboxWorldRenderer {
    private static ResourceLocation whiteTex;

    private BoomboxWorldRenderer() {}

    private static ResourceLocation getWhiteTex() {
        if (whiteTex != null) return whiteTex;
        NativeImage img = new NativeImage(1, 1, true);
        img.setPixelRGBA(0, 0, 0xFFFFFFFF);
        whiteTex = Minecraft.getInstance().getTextureManager().register("koma_boombox_white", new DynamicTexture(img));
        return whiteTex;
    }

    public static void onRenderLevelStage(RenderLevelStageEvent event) {
        if (event.getStage() != RenderLevelStageEvent.Stage.AFTER_ENTITIES) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null) return;

        PoseStack ps = event.getPoseStack();
        Vec3 cam = event.getCamera().getPosition();
        MultiBufferSource.BufferSource buffers = mc.renderBuffers().bufferSource();
        VertexConsumer vc = buffers.getBuffer(RenderType.entityTranslucent(getWhiteTex()));
        int fullLight = 0x00F000F0;

        for (BoomboxInstanceState st : KomaBoombox.SYNC_MANAGER.getAllStates()) {
            if (!st.isPlaced()) continue;
            // Avoid double-rendering if it's a real local block entity at exact coords
            double dx = st.x - cam.x;
            double dy = st.y - cam.y;
            double dz = st.z - cam.z;
            if (dx * dx + dy * dy + dz * dz > 96 * 96) continue;

            float level = KomaBoombox.CONFIG.enableAnimations
                ? KomaBoombox.SYNC_MANAGER.getAudioManager().getAudioLevel(st.id)
                : 0f;
            float pulse = 1.0f + level * 0.14f;
            PlaybackState pb = KomaBoombox.SYNC_MANAGER.getAudioManager().getPlaybackState(st.id);
            if (pb == PlaybackState.STOPPED) pb = st.state;

            int ledR = 148, ledG = 163, ledB = 184; // STOPPED: slate
            if (pb == PlaybackState.PLAYING) {
                ledR = 52; ledG = 211; ledB = 153;  // PLAYING: emerald
            } else if (pb == PlaybackState.PAUSED) {
                ledR = 245; ledG = 158; ledB = 11;  // PAUSED: amber
            } else if (pb == PlaybackState.BUFFERING) {
                ledR = 168; ledG = 85; ledB = 247;  // BUFFERING: purple
            } else if (pb == PlaybackState.ERROR) {
                ledR = 239; ledG = 68; ledB = 68;   // ERROR: red
            }

            ps.pushPose();
            ps.translate(dx, dy, dz);
            ps.mulPose(Axis.YP.rotationDegrees(-st.yaw));
            ps.scale(pulse, 1.0f + level * 0.05f, pulse);

            // Chassis (obsidian)
            drawBox(ps, vc, fullLight, 0f, 0.25f, 0f, 0.88f, 0.50f, 0.36f, 18, 13, 33, 255);
            // Violet handle bar
            drawBox(ps, vc, fullLight, -0.32f, 0.58f, 0f, 0.09f, 0.18f, 0.12f, 124, 58, 237, 255);
            drawBox(ps, vc, fullLight,  0.32f, 0.58f, 0f, 0.09f, 0.18f, 0.12f, 124, 58, 237, 255);
            drawBox(ps, vc, fullLight,  0.00f, 0.66f, 0f, 0.72f, 0.09f, 0.12f, 168, 85, 247, 255);

            // Pulsing dual speakers
            float coneOut = 0.19f + level * 0.045f;
            drawBox(ps, vc, fullLight, -0.25f, 0.25f, coneOut, 0.26f, 0.26f, 0.04f, 168, 85, 247, 255);
            drawBox(ps, vc, fullLight,  0.25f, 0.25f, coneOut, 0.26f, 0.26f, 0.04f, 168, 85, 247, 255);
            drawBox(ps, vc, fullLight, -0.25f, 0.25f, coneOut + 0.015f, 0.12f, 0.12f, 0.03f, 9, 7, 18, 255);
            drawBox(ps, vc, fullLight,  0.25f, 0.25f, coneOut + 0.015f, 0.12f, 0.12f, 0.03f, 9, 7, 18, 255);

            // State LED indicator bar
            drawBox(ps, vc, fullLight, 0f, 0.42f, 0.195f, 0.22f, 0.06f, 0.025f, ledR, ledG, ledB, 255);

            ps.popPose();
        }
        buffers.endBatch(RenderType.entityTranslucent(getWhiteTex()));
    }

    private static void drawBox(
        PoseStack ps, VertexConsumer vc, int light,
        float cx, float cy, float cz, float w, float h, float d,
        int r, int g, int b, int a
    ) {
        float x1 = cx - w * 0.5f, x2 = cx + w * 0.5f;
        float y1 = cy - h * 0.5f, y2 = cy + h * 0.5f;
        float z1 = cz - d * 0.5f, z2 = cz + d * 0.5f;
        Matrix4f m = ps.last().pose();
        quad(vc, m, light, x1, y1, z2, x2, y1, z2, x2, y2, z2, x1, y2, z2, r, g, b, a, 0f, 0f, 1f);
        quad(vc, m, light, x2, y1, z1, x1, y1, z1, x1, y2, z1, x2, y2, z1, r, g, b, a, 0f, 0f, -1f);
        quad(vc, m, light, x1, y1, z1, x1, y1, z2, x1, y2, z2, x1, y2, z1, r, g, b, a, -1f, 0f, 0f);
        quad(vc, m, light, x2, y1, z2, x2, y1, z1, x2, y2, z1, x2, y2, z2, r, g, b, a, 1f, 0f, 0f);
        quad(vc, m, light, x1, y2, z2, x2, y2, z2, x2, y2, z1, x1, y2, z1, r, g, b, a, 0f, 1f, 0f);
        quad(vc, m, light, x1, y1, z1, x2, y1, z1, x2, y1, z2, x1, y1, z2, r, g, b, a, 0f, -1f, 0f);
    }

    private static void quad(
        VertexConsumer vc, Matrix4f m, int light,
        float x1, float y1, float z1,
        float x2, float y2, float z2,
        float x3, float y3, float z3,
        float x4, float y4, float z4,
        int r, int g, int b, int a,
        float nx, float ny, float nz
    ) {
        vc.vertex(m, x1, y1, z1).color(r, g, b, a).uv(0f, 0f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(nx, ny, nz).endVertex();
        vc.vertex(m, x2, y2, z2).color(r, g, b, a).uv(1f, 0f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(nx, ny, nz).endVertex();
        vc.vertex(m, x3, y3, z3).color(r, g, b, a).uv(1f, 1f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(nx, ny, nz).endVertex();
        vc.vertex(m, x4, y4, z4).color(r, g, b, a).uv(0f, 1f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(nx, ny, nz).endVertex();
    }
}
