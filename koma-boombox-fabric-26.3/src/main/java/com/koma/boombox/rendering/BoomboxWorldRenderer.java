package com.koma.boombox.rendering;

import com.koma.boombox.KomaBoomboxFabricClient;
import com.koma.boombox.audio.PlaybackState;
import com.koma.boombox.synchronization.BoomboxInstanceState;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderContext;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.world.phys.Vec3;
import org.joml.Matrix4f;

/**
 * Renders animated 3D KOMA Boomboxes in the world using Minecraft 26.3's
 * SubmitNodeCollector.submitCustomGeometry pipeline (Fabric LevelRenderEvents.COLLECT_SUBMITS).
 */
public final class BoomboxWorldRenderer {
    private static Identifier whiteTex;

    private BoomboxWorldRenderer() {}

    private static Identifier getWhiteTex() {
        if (whiteTex != null) return whiteTex;
        NativeImage img = new NativeImage(1, 1, true);
        img.setPixel(0, 0, 0xFFFFFFFF);
        Identifier id = Identifier.fromNamespaceAndPath("koma_boombox", "koma_boombox_white");
        Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(() -> "koma_boombox_white", img));
        whiteTex = id;
        return whiteTex;
    }

    public static void submit(LevelRenderContext context) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null) return;

        PoseStack ps = context.poseStack();
        SubmitNodeCollector collector = context.submitNodeCollector();
        Vec3 cam = context.levelState().cameraRenderState.pos;
        if (ps == null || collector == null || cam == null) return;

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

            final int ledR, ledG, ledB;
            if (pb == PlaybackState.PLAYING) {
                ledR = 52; ledG = 211; ledB = 153;
            } else if (pb == PlaybackState.PAUSED) {
                ledR = 245; ledG = 158; ledB = 11;
            } else if (pb == PlaybackState.BUFFERING) {
                ledR = 168; ledG = 85; ledB = 247;
            } else if (pb == PlaybackState.ERROR) {
                ledR = 239; ledG = 68; ledB = 68;
            } else {
                ledR = 148; ledG = 163; ledB = 184;
            }
            final float coneOut = 0.19f + level * 0.045f;

            ps.pushPose();
            ps.translate(dx, dy, dz);
            ps.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(-st.yaw)));
            ps.scale(pulse, 1.0f + level * 0.05f, pulse);

            collector.submitCustomGeometry(ps, RenderTypes.entityTranslucent(getWhiteTex()), (pose, vc) -> {
                Matrix4f m = pose.pose();
                drawBox(vc, m, fullLight, 0f, 0.25f, 0f, 0.88f, 0.50f, 0.36f, 18, 13, 33, 255);
                drawBox(vc, m, fullLight, -0.32f, 0.58f, 0f, 0.09f, 0.18f, 0.12f, 124, 58, 237, 255);
                drawBox(vc, m, fullLight,  0.32f, 0.58f, 0f, 0.09f, 0.18f, 0.12f, 124, 58, 237, 255);
                drawBox(vc, m, fullLight,  0.00f, 0.66f, 0f, 0.72f, 0.09f, 0.12f, 168, 85, 247, 255);
                drawBox(vc, m, fullLight, -0.25f, 0.25f, coneOut, 0.26f, 0.26f, 0.04f, 168, 85, 247, 255);
                drawBox(vc, m, fullLight,  0.25f, 0.25f, coneOut, 0.26f, 0.26f, 0.04f, 168, 85, 247, 255);
                drawBox(vc, m, fullLight, -0.25f, 0.25f, coneOut + 0.015f, 0.12f, 0.12f, 0.03f, 9, 7, 18, 255);
                drawBox(vc, m, fullLight,  0.25f, 0.25f, coneOut + 0.015f, 0.12f, 0.12f, 0.03f, 9, 7, 18, 255);
                drawBox(vc, m, fullLight, 0f, 0.42f, 0.195f, 0.22f, 0.06f, 0.025f, ledR, ledG, ledB, 255);
            });

            ps.popPose();
        }
    }

    private static void drawBox(
        VertexConsumer vc, Matrix4f m, int light,
        float cx, float cy, float cz, float w, float h, float d,
        int r, int g, int b, int a
    ) {
        float x1 = cx - w * 0.5f, x2 = cx + w * 0.5f;
        float y1 = cy - h * 0.5f, y2 = cy + h * 0.5f;
        float z1 = cz - d * 0.5f, z2 = cz + d * 0.5f;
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
        vc.addVertex(m, x1, y1, z1).setColor(r, g, b, a).setUv(0f, 0f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(nx, ny, nz);
        vc.addVertex(m, x2, y2, z2).setColor(r, g, b, a).setUv(1f, 0f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(nx, ny, nz);
        vc.addVertex(m, x3, y3, z3).setColor(r, g, b, a).setUv(1f, 1f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(nx, ny, nz);
        vc.addVertex(m, x4, y4, z4).setColor(r, g, b, a).setUv(0f, 1f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(nx, ny, nz);
    }
}
