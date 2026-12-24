package com.koma.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;
import net.minecraft.client.model.PlayerModel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.ResourceLocation;
import org.joml.Matrix4f;

/**
 * Universal Minecraft 1.20.1 Forge RenderLayer that draws:
 * - Real textured capes (including launcher-decoded .webp -> .png capes)
 * - 3D custom_mcjson store cosmetics (wings, hats, glasses, accessories)
 */
public class KomaCosmeticLayerRenderer extends RenderLayer<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> {
    private final CosmeticAssetCache cache;

    public KomaCosmeticLayerRenderer(
        RenderLayerParent<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> renderer,
        CosmeticAssetCache cache
    ) {
        super(renderer);
        this.cache = cache;
    }

    @Override
    public void render(
        PoseStack poseStack,
        MultiBufferSource bufferSource,
        int packedLight,
        AbstractClientPlayer player,
        float limbSwing,
        float limbSwingAmount,
        float partialTicks,
        float ageInTicks,
        float netHeadYaw,
        float headPitch
    ) {
        if (player == null || player.isInvisible()) return;
        CosmeticProfile profile = cache.getProfile(player.getUUID());
        if (profile == null) return;

        // 1. Render real PNG cape texture (with colored fallback while texture downloads)
        String capeId = profile.capeId;
        String capePrimary = profile.capeColor;
        String capeAccent = "#C084FC";
        CosmeticProfile.EquippedSlot capeSlot = profile.equipped != null ? profile.equipped.get("capes") : null;
        if (capeSlot != null && !capeSlot.resolveId().isEmpty()) {
            if (capeId == null || capeId.isBlank()) capeId = capeSlot.resolveId();
            if (capeSlot.primaryColor != null && !capeSlot.primaryColor.isBlank()) capePrimary = capeSlot.primaryColor;
            if (capeSlot.accentColor != null && !capeSlot.accentColor.isBlank()) capeAccent = capeSlot.accentColor;
        }
        if (capeId != null && !capeId.isBlank()) {
            ResourceLocation capeTex = cache.getOrLoadCapeTexture(capeId);
            if (capeTex != null) {
                renderCapeQuad(poseStack, bufferSource.getBuffer(RenderType.entitySolid(capeTex)), packedLight, player, ageInTicks);
            } else {
                int[] cp = parseHex(capePrimary, new int[]{30, 16, 51});
                int[] ca = parseHex(capeAccent, new int[]{192, 132, 252});
                renderFallbackCape(poseStack, bufferSource.getBuffer(RenderType.entityTranslucent(cache.getWhiteTexture())), packedLight, player, ageInTicks, cp, ca);
            }
        }

        // 2. Render equipped custom_mcjson & procedural 3D cosmetics
        if (profile.equipped != null) {
            for (CosmeticProfile.EquippedSlot slot : profile.equipped.values()) {
                if (slot == null) continue;
                String id = slot.resolveId();
                if (id.isEmpty() || "capes".equalsIgnoreCase(slot.category)) continue;
                renderAccessory(poseStack, bufferSource, packedLight, player, slot, id, ageInTicks);
            }
        }
    }

    private void renderCapeQuad(PoseStack poseStack, VertexConsumer vc, int light, AbstractClientPlayer player, float ageInTicks) {
        poseStack.pushPose();
        getParentModel().body.translateAndRotate(poseStack);
        poseStack.translate(0.0f, 0.02f, 0.145f);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (player.isSprinting() ? 18f : 0f) + (player.isCrouching() ? 12f : 0f);
        // Negative X rotation swings the bottom of the cape backward (+Z) behind the player
        poseStack.mulPose(Axis.XP.rotationDegrees(-sway));
        float hw = 0.3125f; // 10/32 blocks
        float h = 1.0f;     // 16/16 blocks
        Matrix4f m = poseStack.last().pose();
        vc.vertex(m, -hw, 0f, 0.015f).color(255, 255, 255, 255).uv(0f, 0f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, 1f).endVertex();
        vc.vertex(m,  hw, 0f, 0.015f).color(255, 255, 255, 255).uv(1f, 0f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, 1f).endVertex();
        vc.vertex(m,  hw, h,  0.015f).color(255, 255, 255, 255).uv(1f, 1f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, 1f).endVertex();
        vc.vertex(m, -hw, h,  0.015f).color(255, 255, 255, 255).uv(0f, 1f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, 1f).endVertex();
        // Back face so cape is visible from front/angles
        vc.vertex(m,  hw, 0f, 0.014f).color(255, 255, 255, 255).uv(1f, 0f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, -1f).endVertex();
        vc.vertex(m, -hw, 0f, 0.014f).color(255, 255, 255, 255).uv(0f, 0f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, -1f).endVertex();
        vc.vertex(m, -hw, h,  0.014f).color(255, 255, 255, 255).uv(0f, 1f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, -1f).endVertex();
        vc.vertex(m,  hw, h,  0.014f).color(255, 255, 255, 255).uv(1f, 1f).overlayCoords(OverlayTexture.NO_OVERLAY).uv2(light).normal(0f, 0f, -1f).endVertex();
        poseStack.popPose();
    }

    private void renderFallbackCape(
        PoseStack poseStack, VertexConsumer vc, int light, AbstractClientPlayer player, float ageInTicks, int[] primary, int[] accent
    ) {
        poseStack.pushPose();
        getParentModel().body.translateAndRotate(poseStack);
        poseStack.translate(0.0f, 0.02f, 0.145f);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (player.isSprinting() ? 18f : 0f) + (player.isCrouching() ? 12f : 0f);
        poseStack.mulPose(Axis.XP.rotationDegrees(-sway));
        drawBox(poseStack, vc, light, 0f, 0.5f, 0.02f, 0.625f, 1.0f, 0.04f, primary[0], primary[1], primary[2], 255);
        drawBox(poseStack, vc, light, 0f, 0.5f, 0.042f, 0.14f, 0.14f, 0.012f, accent[0], accent[1], accent[2], 240);
        drawBox(poseStack, vc, light, 0f, 0.98f, 0.041f, 0.625f, 0.04f, 0.01f, accent[0], accent[1], accent[2], 220);
        poseStack.popPose();
    }

    private void renderAccessory(
        PoseStack poseStack,
        MultiBufferSource bufferSource,
        int light,
        AbstractClientPlayer player,
        CosmeticProfile.EquippedSlot slot,
        String itemId,
        float ageInTicks
    ) {
        poseStack.pushPose();
        String att = slot.attachment != null ? slot.attachment : "back";
        if ("head".equals(att) || "face".equals(att)) {
            getParentModel().head.translateAndRotate(poseStack);
            poseStack.translate(0f, "head".equals(att) ? -0.52f : -0.25f, "head".equals(att) ? 0f : -0.28f);
        } else if ("rightShoulder".equals(att)) {
            getParentModel().body.translateAndRotate(poseStack);
            poseStack.translate(-0.38f, -0.14f, 0f);
        } else if ("leftShoulder".equals(att)) {
            getParentModel().body.translateAndRotate(poseStack);
            poseStack.translate(0.38f, -0.14f, 0f);
        } else {
            getParentModel().body.translateAndRotate(poseStack);
            poseStack.translate(0f, 0.28f, 0.22f);
        }

        CosmeticProfile.Transform t = slot.ensureTransform();
        poseStack.translate(t.posX * 0.0625f, -t.posY * 0.0625f, -t.posZ * 0.0625f);
        poseStack.mulPose(Axis.YP.rotationDegrees(t.rotY));
        poseStack.mulPose(Axis.XP.rotationDegrees(t.rotX));
        poseStack.mulPose(Axis.ZP.rotationDegrees(t.rotZ));
        float userScale = Math.max(0.25f, Math.min(2.5f, t.scale <= 0f ? 1f : t.scale));
        poseStack.scale(userScale, userScale, userScale);

        int[] p = parseHex(slot.primaryColor, new int[]{124, 58, 237});
        int[] s = parseHex(slot.secondaryColor, new int[]{30, 27, 46});
        int[] a = parseHex(slot.accentColor, new int[]{168, 85, 247});
        VertexConsumer vc = bufferSource.getBuffer(RenderType.entityTranslucent(cache.getWhiteTexture()));

        JsonObject model = cache.getOrLoadMcJsonModel(itemId, slot.modelUrl);
        if (model != null && model.has("elements") && model.get("elements").isJsonArray()) {
            renderMcJsonModel(poseStack, vc, light, model.getAsJsonArray("elements"), att, slot.animated, ageInTicks, p, s, a);
        } else if ("back".equals(att) || itemId.contains("wing")) {
            float flap = (float) Math.sin(ageInTicks * 0.16f) * 14f;
            poseStack.pushPose();
            poseStack.mulPose(Axis.YP.rotationDegrees(22f + flap));
            drawBox(poseStack, vc, light, -0.42f, -0.06f, 0.06f, 0.7f, 0.28f, 0.04f, p[0], p[1], p[2], 235);
            poseStack.popPose();
            poseStack.pushPose();
            poseStack.mulPose(Axis.YP.rotationDegrees(-22f - flap));
            drawBox(poseStack, vc, light, 0.42f, -0.06f, 0.06f, 0.7f, 0.28f, 0.04f, p[0], p[1], p[2], 235);
            poseStack.popPose();
        } else {
            drawBox(poseStack, vc, light, 0f, 0f, 0f, 0.4f, 0.25f, 0.4f, p[0], p[1], p[2], 240);
        }

        poseStack.popPose();
    }

    private void renderMcJsonModel(
        PoseStack poseStack,
        VertexConsumer vc,
        int light,
        JsonArray elements,
        String att,
        boolean animated,
        float ageInTicks,
        int[] p,
        int[] s,
        int[] a
    ) {
        float minX = Float.POSITIVE_INFINITY, minY = Float.POSITIVE_INFINITY, minZ = Float.POSITIVE_INFINITY;
        float maxX = Float.NEGATIVE_INFINITY, maxY = Float.NEGATIVE_INFINITY, maxZ = Float.NEGATIVE_INFINITY;
        for (JsonElement je : elements) {
            if (!je.isJsonObject()) continue;
            JsonObject el = je.getAsJsonObject();
            if (!el.has("from") || !el.has("to")) continue;
            JsonArray f = el.getAsJsonArray("from");
            JsonArray to = el.getAsJsonArray("to");
            minX = Math.min(minX, Math.min(f.get(0).getAsFloat(), to.get(0).getAsFloat()));
            maxX = Math.max(maxX, Math.max(f.get(0).getAsFloat(), to.get(0).getAsFloat()));
            minY = Math.min(minY, Math.min(f.get(1).getAsFloat(), to.get(1).getAsFloat()));
            maxY = Math.max(maxY, Math.max(f.get(1).getAsFloat(), to.get(1).getAsFloat()));
            minZ = Math.min(minZ, Math.min(f.get(2).getAsFloat(), to.get(2).getAsFloat()));
            maxZ = Math.max(maxZ, Math.max(f.get(2).getAsFloat(), to.get(2).getAsFloat()));
        }
        if (!Float.isFinite(minX)) return;
        float maxDim = Math.max(Math.max(maxX - minX, maxY - minY), Math.max(maxZ - minZ, 1f)) / 16f;
        float normScale = ("back".equals(att) ? 1.55f : 0.72f) / maxDim;
        float midX = (minX + maxX) * 0.5f;
        float midY = (minY + maxY) * 0.5f;
        float midZ = (minZ + maxZ) * 0.5f;
        float flap = (animated && "back".equals(att)) ? (float) Math.sin(ageInTicks * 0.14f) * 8f : 0f;

        for (JsonElement je : elements) {
            if (!je.isJsonObject()) continue;
            JsonObject el = je.getAsJsonObject();
            if (!el.has("from") || !el.has("to")) continue;
            JsonArray f = el.getAsJsonArray("from");
            JsonArray to = el.getAsJsonArray("to");
            float x1 = Math.min(f.get(0).getAsFloat(), to.get(0).getAsFloat());
            float x2 = Math.max(f.get(0).getAsFloat(), to.get(0).getAsFloat());
            float y1 = Math.min(f.get(1).getAsFloat(), to.get(1).getAsFloat());
            float y2 = Math.max(f.get(1).getAsFloat(), to.get(1).getAsFloat());
            float z1 = Math.min(f.get(2).getAsFloat(), to.get(2).getAsFloat());
            float z2 = Math.max(f.get(2).getAsFloat(), to.get(2).getAsFloat());

            float sx = Math.max(0.008f, ((x2 - x1) / 16f) * normScale);
            float sy = Math.max(0.008f, ((y2 - y1) / 16f) * normScale);
            float sz = Math.max(0.008f, ((z2 - z1) / 16f) * normScale);
            float cx = (((x1 + x2) * 0.5f) - midX) / 16f * normScale;
            float cy = -(((y1 + y2) * 0.5f) - midY) / 16f * normScale;
            float cz = (((z1 + z2) * 0.5f) - midZ) / 16f * normScale;

            int[] rgb = pickSlotColor(el, p, s, a);
            poseStack.pushPose();
            if (flap != 0f) {
                poseStack.mulPose(Axis.YP.rotationDegrees(cx >= 0f ? flap : -flap));
            }
            drawBox(poseStack, vc, light, cx, cy, cz, sx, sy, sz, rgb[0], rgb[1], rgb[2], 255);
            poseStack.popPose();
        }
    }

    private int[] pickSlotColor(JsonObject el, int[] p, int[] s, int[] a) {
        if (!el.has("faces") || !el.get("faces").isJsonObject()) return p;
        JsonObject faces = el.getAsJsonObject("faces");
        for (String key : faces.keySet()) {
            JsonObject face = faces.getAsJsonObject(key);
            if (!face.has("texture") || face.get("texture").isJsonNull()) continue;
            String tex = face.get("texture").getAsString().toLowerCase();
            if (tex.contains("glow") || tex.contains("lens")) return a;
            if (tex.contains("metal")) return new int[]{148, 163, 184};
            if (tex.contains("secondary")) return s;
            return p;
        }
        return p;
    }

    private int[] parseHex(String hex, int[] fallback) {
        if (hex == null || hex.length() < 6) return fallback;
        try {
            String clean = hex.startsWith("#") ? hex.substring(1) : hex;
            int v = Integer.parseInt(clean.substring(0, 6), 16);
            return new int[]{(v >> 16) & 255, (v >> 8) & 255, v & 255};
        } catch (Exception e) {
            return fallback;
        }
    }

    private void drawBox(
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

    private void quad(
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
