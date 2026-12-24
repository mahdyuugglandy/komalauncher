package com.koma.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.render.OverlayTexture;
import net.minecraft.client.render.RenderLayer;
import net.minecraft.client.render.VertexConsumer;
import net.minecraft.client.render.VertexConsumerProvider;
import net.minecraft.client.render.entity.feature.FeatureRenderer;
import net.minecraft.client.render.entity.feature.FeatureRendererContext;
import net.minecraft.client.render.entity.model.PlayerEntityModel;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.RotationAxis;
import org.joml.Matrix4f;

/**
 * Fabric 1.20.1 player FeatureRenderer that draws KOMA capes and 3D custom_mcjson / procedural
 * cosmetics with live transform & color updates for both local and remote players.
 */
public class KomaCosmeticFeatureRenderer
    extends FeatureRenderer<AbstractClientPlayerEntity, PlayerEntityModel<AbstractClientPlayerEntity>> {

    private final CosmeticAssetCache cache;

    public KomaCosmeticFeatureRenderer(
        FeatureRendererContext<AbstractClientPlayerEntity, PlayerEntityModel<AbstractClientPlayerEntity>> context,
        CosmeticAssetCache cache
    ) {
        super(context);
        this.cache = cache;
    }

    @Override
    public void render(
        MatrixStack matrices,
        VertexConsumerProvider vertexConsumers,
        int light,
        AbstractClientPlayerEntity player,
        float limbAngle,
        float limbDistance,
        float tickDelta,
        float animationProgress,
        float headYaw,
        float headPitch
    ) {
        if (player == null || player.isInvisible()) return;
        CosmeticProfile profile = cache.getProfile(player.getUuid());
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
            Identifier capeTex = cache.getOrLoadCapeTexture(capeId);
            if (capeTex != null) {
                renderCapeQuad(matrices, vertexConsumers.getBuffer(RenderLayer.getEntitySolid(capeTex)), light, player, animationProgress);
            } else {
                int[] cp = parseHex(capePrimary, new int[]{30, 16, 51});
                int[] ca = parseHex(capeAccent, new int[]{192, 132, 252});
                renderFallbackCape(matrices, vertexConsumers.getBuffer(RenderLayer.getEntityTranslucent(cache.getWhiteTexture())), light, player, animationProgress, cp, ca);
            }
        }

        // 2. Equipped 3D cosmetics (hats, glasses, wings/back, other accessories)
        if (profile.equipped != null) {
            for (CosmeticProfile.EquippedSlot slot : profile.equipped.values()) {
                if (slot == null) continue;
                String id = slot.resolveId();
                if (id.isEmpty() || "capes".equalsIgnoreCase(slot.category)) continue;
                renderAccessory(matrices, vertexConsumers, light, slot, id, animationProgress);
            }
        }
    }

    private void renderCapeQuad(MatrixStack matrices, VertexConsumer vc, int light, AbstractClientPlayerEntity player, float ageInTicks) {
        matrices.push();
        getContextModel().body.rotate(matrices);
        matrices.translate(0.0, 0.02, 0.145);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (player.isSprinting() ? 18f : 0f) + (player.isInSneakingPose() ? 12f : 0f);
        // Negative X rotation swings the bottom of the cape backward (+Z) behind the player
        matrices.multiply(RotationAxis.POSITIVE_X.rotationDegrees(-sway));
        float hw = 0.3125f;
        float h = 1.0f;
        Matrix4f m = matrices.peek().getPositionMatrix();
        vc.vertex(m, -hw, 0f, 0.015f).color(255, 255, 255, 255).texture(0f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, 1f).next();
        vc.vertex(m,  hw, 0f, 0.015f).color(255, 255, 255, 255).texture(1f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, 1f).next();
        vc.vertex(m,  hw, h,  0.015f).color(255, 255, 255, 255).texture(1f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, 1f).next();
        vc.vertex(m, -hw, h,  0.015f).color(255, 255, 255, 255).texture(0f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, 1f).next();
        vc.vertex(m,  hw, 0f, 0.014f).color(255, 255, 255, 255).texture(1f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, -1f).next();
        vc.vertex(m, -hw, 0f, 0.014f).color(255, 255, 255, 255).texture(0f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, -1f).next();
        vc.vertex(m, -hw, h,  0.014f).color(255, 255, 255, 255).texture(0f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, -1f).next();
        vc.vertex(m,  hw, h,  0.014f).color(255, 255, 255, 255).texture(1f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(0f, 0f, -1f).next();
        matrices.pop();
    }

    private void renderFallbackCape(
        MatrixStack matrices, VertexConsumer vc, int light, AbstractClientPlayerEntity player, float ageInTicks, int[] primary, int[] accent
    ) {
        matrices.push();
        getContextModel().body.rotate(matrices);
        matrices.translate(0.0, 0.02, 0.145);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (player.isSprinting() ? 18f : 0f) + (player.isInSneakingPose() ? 12f : 0f);
        matrices.multiply(RotationAxis.POSITIVE_X.rotationDegrees(-sway));
        drawBox(matrices, vc, light, 0f, 0.5f, 0.02f, 0.625f, 1.0f, 0.04f, primary[0], primary[1], primary[2], 255);
        drawBox(matrices, vc, light, 0f, 0.5f, 0.042f, 0.14f, 0.14f, 0.012f, accent[0], accent[1], accent[2], 240);
        drawBox(matrices, vc, light, 0f, 0.98f, 0.041f, 0.625f, 0.04f, 0.01f, accent[0], accent[1], accent[2], 220);
        matrices.pop();
    }

    private void renderAccessory(
        MatrixStack matrices,
        VertexConsumerProvider vertexConsumers,
        int light,
        CosmeticProfile.EquippedSlot slot,
        String itemId,
        float ageInTicks
    ) {
        matrices.push();
        String att = slot.attachment != null && !slot.attachment.isBlank() ? slot.attachment : "back";
        if ("head".equals(att) || "face".equals(att)) {
            getContextModel().head.rotate(matrices);
            matrices.translate(0.0, "head".equals(att) ? -0.52 : -0.25, "head".equals(att) ? 0.0 : -0.28);
        } else if ("rightShoulder".equals(att)) {
            getContextModel().body.rotate(matrices);
            matrices.translate(-0.38, -0.14, 0.0);
        } else if ("leftShoulder".equals(att)) {
            getContextModel().body.rotate(matrices);
            matrices.translate(0.38, -0.14, 0.0);
        } else {
            getContextModel().body.rotate(matrices);
            matrices.translate(0.0, 0.28, 0.22);
        }

        CosmeticProfile.Transform t = slot.ensureTransform();
        matrices.translate(t.posX * 0.0625, -t.posY * 0.0625, -t.posZ * 0.0625);
        matrices.multiply(RotationAxis.POSITIVE_Y.rotationDegrees(t.rotY));
        matrices.multiply(RotationAxis.POSITIVE_X.rotationDegrees(t.rotX));
        matrices.multiply(RotationAxis.POSITIVE_Z.rotationDegrees(t.rotZ));
        float userScale = Math.max(0.25f, Math.min(2.5f, t.scale <= 0f ? 1f : t.scale));
        matrices.scale(userScale, userScale, userScale);

        int[] p = parseHex(slot.primaryColor, new int[]{124, 58, 237});
        int[] s = parseHex(slot.secondaryColor, new int[]{30, 27, 46});
        int[] a = parseHex(slot.accentColor, new int[]{168, 85, 247});
        VertexConsumer vc = vertexConsumers.getBuffer(RenderLayer.getEntityTranslucent(cache.getWhiteTexture()));

        JsonObject model = cache.getOrLoadMcJsonModel(itemId, slot.modelUrl);
        if (model != null && model.has("elements") && model.get("elements").isJsonArray()) {
            renderMcJsonModel(matrices, vc, light, model.getAsJsonArray("elements"), att, slot.animated, ageInTicks, p, s, a);
        } else if ("back".equals(att) || itemId.toLowerCase().contains("wing")) {
            float flap = (float) Math.sin(ageInTicks * 0.16f) * 14f;
            matrices.push();
            matrices.multiply(RotationAxis.POSITIVE_Y.rotationDegrees(22f + flap));
            drawBox(matrices, vc, light, -0.42f, -0.06f, 0.06f, 0.7f, 0.28f, 0.04f, p[0], p[1], p[2], 235);
            matrices.pop();
            matrices.push();
            matrices.multiply(RotationAxis.POSITIVE_Y.rotationDegrees(-22f - flap));
            drawBox(matrices, vc, light, 0.42f, -0.06f, 0.06f, 0.7f, 0.28f, 0.04f, p[0], p[1], p[2], 235);
            matrices.pop();
        } else if ("face".equals(att)) {
            drawBox(matrices, vc, light, -0.14f, 0f, -0.01f, 0.18f, 0.09f, 0.03f, p[0], p[1], p[2], 240);
            drawBox(matrices, vc, light,  0.14f, 0f, -0.01f, 0.18f, 0.09f, 0.03f, p[0], p[1], p[2], 240);
            drawBox(matrices, vc, light,  0.00f, 0.01f, -0.01f, 0.10f, 0.03f, 0.03f, a[0], a[1], a[2], 255);
        } else {
            drawBox(matrices, vc, light, 0f, 0f, 0f, 0.4f, 0.25f, 0.4f, p[0], p[1], p[2], 240);
        }

        matrices.pop();
    }

    private void renderMcJsonModel(
        MatrixStack matrices,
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
            matrices.push();
            if (flap != 0f) {
                matrices.multiply(RotationAxis.POSITIVE_Y.rotationDegrees(cx >= 0f ? flap : -flap));
            }
            drawBox(matrices, vc, light, cx, cy, cz, sx, sy, sz, rgb[0], rgb[1], rgb[2], 255);
            matrices.pop();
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
        MatrixStack ms, VertexConsumer vc, int light,
        float cx, float cy, float cz, float w, float h, float d,
        int r, int g, int b, int a
    ) {
        float x1 = cx - w * 0.5f, x2 = cx + w * 0.5f;
        float y1 = cy - h * 0.5f, y2 = cy + h * 0.5f;
        float z1 = cz - d * 0.5f, z2 = cz + d * 0.5f;
        Matrix4f m = ms.peek().getPositionMatrix();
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
        vc.vertex(m, x1, y1, z1).color(r, g, b, a).texture(0f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
        vc.vertex(m, x2, y2, z2).color(r, g, b, a).texture(1f, 0f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
        vc.vertex(m, x3, y3, z3).color(r, g, b, a).texture(1f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
        vc.vertex(m, x4, y4, z4).color(r, g, b, a).texture(0f, 1f).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(nx, ny, nz).next();
    }
}
