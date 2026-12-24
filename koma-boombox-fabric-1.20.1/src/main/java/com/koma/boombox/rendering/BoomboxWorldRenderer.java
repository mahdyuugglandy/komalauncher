package com.koma.boombox.rendering;

import com.koma.boombox.KomaBoomboxFabricClient;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.synchronization.BoomboxInstanceState;
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderContext;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.OverlayTexture;
import net.minecraft.client.render.RenderLayer;
import net.minecraft.client.render.VertexConsumer;
import net.minecraft.client.render.VertexConsumerProvider;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.RotationAxis;
import net.minecraft.util.math.Vec3d;
import org.joml.Matrix4f;

/**
 * Renders animated 3D KOMA Boomboxes in Fabric 1.20.1 for all placed Boomboxes synced
 * over the WebSocket relay — works even on ordinary vanilla/plugin servers without server mods!
 */
public final class BoomboxWorldRenderer {
    private static Identifier whiteTex;

    private BoomboxWorldRenderer() {}

    private static Identifier getWhiteTex() {
        if (whiteTex != null) return whiteTex;
        NativeImage img = new NativeImage(1, 1, true);
        img.setColor(0, 0, 0xFFFFFFFF);
        whiteTex = MinecraftClient.getInstance().getTextureManager().registerDynamicTexture("koma_boombox_white", new NativeImageBackedTexture(img));
        return whiteTex;
    }

    public static void render(WorldRenderContext context) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.world == null || mc.player == null) return;
        VertexConsumerProvider consumers = context.consumers();
        MatrixStack ps = context.matrixStack();
        if (consumers == null || ps == null) return;

        Vec3d cam = context.camera().getPos();
        RenderLayer layer = RenderLayer.getEntityTranslucent(getWhiteTex());
        VertexConsumer vc = consumers.getBuffer(layer);
        int fullLight = 0x00F000F0;

        for (BoomboxInstanceState st : KomaBoomboxFabricClient.SYNC_MANAGER.getAllStates()) {
            if (!st.isPlaced()) continue;
            double dx = st.x - cam.x;
            double dy = st.y - cam.y;
            double dz = st.z - cam.z;
            if (dx * dx + dy * dy + dz * dz > 96 * 96) continue;

            float level = KomaBoomboxFabricClient.CONFIG.enableAnimations
                ? KomaBoomboxFabricClient.SYNC_MANAGER.getAudioManager().getAudioLevel(st.id)
                : 0f;
            float pulse = 1.0f + level * 0.14f;
            PlaybackState pb = KomaBoomboxFabricClient.SYNC_MANAGER.getAudioManager().getPlaybackState(st.id);
            if (pb == PlaybackState.STOPPED) pb = st.state;

            int ledR = 148, ledG = 163, ledB = 184;
            if (pb == PlaybackState.PLAYING) {
                ledR = 52; ledG = 211; ledB = 153;
            } else if (pb == PlaybackState.PAUSED) {
                ledR = 245; ledG = 158; ledB = 11;
            } else if (pb == PlaybackState.BUFFERING) {
                ledR = 168; ledG = 85; ledB = 247;
            } else if (pb == PlaybackState.ERROR) {
                ledR = 239; ledG = 68; ledB = 68;
            }

            ps.push();
            ps.translate(dx, dy, dz);
            ps.multiply(RotationAxis.POSITIVE_Y.rotationDegrees(-st.yaw));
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

            ps.pop();
        }
        if (consumers instanceof VertexConsumerProvider.Immediate imm) {
            imm.draw(layer);
        }
    }

    private static void drawBox(
        MatrixStack ps, VertexConsumer vc, int light,
        float cx, float cy, float cz, float w, float h, float d,
        int r, int g, int b, int a
    ) {
        float x1 = cx - w * 0.5f, x2 = cx + w * 0.5f;
        float y1 = cy - h * 0.5f, y2 = cy + h * 0.5f;
        float z1 = cz - d * 0.5f, z2 = cz + d * 0.5f;
        Matrix4f m = ps.peek().getPositionMatrix();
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
        vc.vertex(m, x1, y1, z1).color(r, g, b, a).texture(0f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
        vc.vertex(m, x2, y2, z2).color(r, g, b, a).texture(1f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
        vc.vertex(m, x3, y3, z3).color(r, g, b, a).texture(1f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
        vc.vertex(m, x4, y4, z4).color(r, g, b, a).texture(0f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
    }
}
