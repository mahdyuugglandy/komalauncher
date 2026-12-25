package com.koma.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import org.joml.Matrix3f;
import org.joml.Matrix4f;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Universal Minecraft 26.3 RenderLayer matching KOMA Launcher's 3D preview:
 * - Decoupled AvatarRenderState + SubmitNodeCollector pipeline (official Mojang names)
 * - Real textured capes with 2:1 standard cape atlas UV support (64x32 / 128x64)
 * - 3D custom_mcjson store cosmetics with element pivot rotations, per-face PNG textures,
 *   UVs, face rotation, directional shading, cutout vs translucent render types, and exact anchors/scales.
 */
public class KomaCosmeticLayerRenderer extends RenderLayer<AvatarRenderState, PlayerModel> {
    private static final int FULL_BRIGHT = 15728880; // 0xF000F0
    private static final String[] FACE_ORDER = new String[]{"south", "north", "east", "west", "up", "down"};

    private final CosmeticAssetCache cache;

    private static final class BakedQuad {
        final float x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4;
        final float u1, v1, u2, v2, u3, v3, u4, v4;
        final int r, g, b, a, light;
        final float nx, ny, nz;

        BakedQuad(
            float x1, float y1, float z1,
            float x2, float y2, float z2,
            float x3, float y3, float z3,
            float x4, float y4, float z4,
            float u1, float v1,
            float u2, float v2,
            float u3, float v3,
            float u4, float v4,
            int r, int g, int b, int a,
            int light,
            float nx, float ny, float nz
        ) {
            this.x1 = x1; this.y1 = y1; this.z1 = z1;
            this.x2 = x2; this.y2 = y2; this.z2 = z2;
            this.x3 = x3; this.y3 = y3; this.z3 = z3;
            this.x4 = x4; this.y4 = y4; this.z4 = z4;
            this.u1 = u1; this.v1 = v1;
            this.u2 = u2; this.v2 = v2;
            this.u3 = u3; this.v3 = v3;
            this.u4 = u4; this.v4 = v4;
            this.r = r; this.g = g; this.b = b; this.a = a;
            this.light = light;
            this.nx = nx; this.ny = ny; this.nz = nz;
        }
    }

    public KomaCosmeticLayerRenderer(
        RenderLayerParent<AvatarRenderState, PlayerModel> renderer,
        CosmeticAssetCache cache
    ) {
        super(renderer);
        this.cache = cache;
    }

    @Override
    public void submit(
        PoseStack poseStack,
        SubmitNodeCollector collector,
        int packedLight,
        AvatarRenderState renderState,
        float yRot,
        float xRot
    ) {
        if (renderState == null || renderState.isInvisible) return;

        Minecraft mc = Minecraft.getInstance();
        AbstractClientPlayer player = null;
        if (mc.level != null) {
            Entity e = mc.level.getEntity(renderState.id);
            if (e instanceof AbstractClientPlayer p) {
                player = p;
            }
        }
        UUID playerUuid = player != null ? player.getUUID() : cache.resolveLocalPlayerUuid();
        if (playerUuid == null) return;

        CosmeticProfile profile = cache.getProfile(playerUuid);
        if (profile == null) return;

        float ageInTicks = renderState.ageInTicks;
        boolean isCrouching = renderState.isCrouching;
        boolean isSprinting = player != null && player.isSprinting();
        boolean isMoving = isSprinting || (player != null && player.getDeltaMovement().horizontalDistanceSqr() > 0.0025);

        // 1. Render real PNG cape texture (with 2:1 atlas UV detection & colored fallback)
        String capeId = profile.capeId;
        String capePrimary = profile.capeColor;
        String capeAccent = "#C084FC";
        CosmeticProfile.EquippedSlot capeSlot = profile.equipped != null ? profile.equipped.get("capes") : null;
        if (capeSlot != null && !capeSlot.resolveId().isEmpty()) {
            if (capeId == null || capeId.isBlank()) capeId = capeSlot.resolveId();
            if (capeSlot.primaryColor != null && !capeSlot.primaryColor.isBlank()) capePrimary = capeSlot.primaryColor;
            if (capeSlot.accentColor != null && !capeSlot.accentColor.isBlank()) capeAccent = capeSlot.accentColor;
        }
        boolean hasCape = capeId != null && !capeId.isBlank();
        if (hasCape) {
            Identifier capeTex = cache.getOrLoadCapeTexture(capeId);
            if (capeTex != null) {
                boolean isAtlas = cache.isStandardCapeAtlas(capeId);
                submitCapeQuad(poseStack, collector, RenderTypes.entityCutout(capeTex), packedLight, ageInTicks, isSprinting, isCrouching, isAtlas);
            } else {
                int[] cp = parseHex(capePrimary, new int[]{30, 16, 51});
                int[] ca = parseHex(capeAccent, new int[]{192, 132, 252});
                submitFallbackCape(poseStack, collector, RenderTypes.entityCutout(cache.getWhiteTexture()), packedLight, ageInTicks, isSprinting, isCrouching, cp, ca);
            }
        }

        // 2. Render equipped custom_mcjson & procedural 3D cosmetics
        if (profile.equipped != null) {
            for (CosmeticProfile.EquippedSlot slot : profile.equipped.values()) {
                if (slot == null) continue;
                String id = slot.resolveId();
                if (id.isEmpty() || "capes".equalsIgnoreCase(slot.category)) continue;
                submitAccessory(poseStack, collector, packedLight, isMoving, slot, id, ageInTicks, hasCape);
            }
        }
    }

    private void flushBatches(PoseStack poseStack, SubmitNodeCollector collector, Map<RenderType, List<BakedQuad>> batches) {
        for (Map.Entry<RenderType, List<BakedQuad>> entry : batches.entrySet()) {
            List<BakedQuad> quads = entry.getValue();
            if (quads.isEmpty()) continue;
            RenderType rt = entry.getKey();
            collector.submitCustomGeometry(poseStack, rt, (pose, vc) -> {
                Matrix4f m = pose.pose();
                Matrix3f nm = pose.normal();
                Vector3f n = new Vector3f();
                for (BakedQuad q : quads) {
                    n.set(q.nx, q.ny, q.nz);
                    nm.transform(n);
                    if (n.lengthSquared() > 1e-6f) n.normalize();
                    vc.addVertex(m, q.x1, q.y1, q.z1).setColor(q.r, q.g, q.b, q.a).setUv(q.u1, q.v1).setOverlay(OverlayTexture.NO_OVERLAY).setLight(q.light).setNormal(n.x, n.y, n.z);
                    vc.addVertex(m, q.x2, q.y2, q.z2).setColor(q.r, q.g, q.b, q.a).setUv(q.u2, q.v2).setOverlay(OverlayTexture.NO_OVERLAY).setLight(q.light).setNormal(n.x, n.y, n.z);
                    vc.addVertex(m, q.x3, q.y3, q.z3).setColor(q.r, q.g, q.b, q.a).setUv(q.u3, q.v3).setOverlay(OverlayTexture.NO_OVERLAY).setLight(q.light).setNormal(n.x, n.y, n.z);
                    vc.addVertex(m, q.x4, q.y4, q.z4).setColor(q.r, q.g, q.b, q.a).setUv(q.u4, q.v4).setOverlay(OverlayTexture.NO_OVERLAY).setLight(q.light).setNormal(n.x, n.y, n.z);
                }
            });
        }
    }

    private void submitCapeQuad(
        PoseStack poseStack,
        SubmitNodeCollector collector,
        RenderType rt,
        int light,
        float ageInTicks,
        boolean isSprinting,
        boolean isCrouching,
        boolean isAtlas
    ) {
        poseStack.pushPose();
        getParentModel().body.translateAndRotate(poseStack);
        poseStack.translate(0.0f, 0.02f, 0.145f);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (isSprinting ? 18f : 0f) + (isCrouching ? 12f : 0f);
        poseStack.mulPose(new Matrix4f().rotation(Axis.XP.rotationDegrees(sway)));

        float hw = 0.3125f;
        float h = 1.0f;
        float ou1 = isAtlas ? 1f / 64f : 0f;
        float ov1 = isAtlas ? 1f / 32f : 0f;
        float ou2 = isAtlas ? 11f / 64f : 1f;
        float ov2 = isAtlas ? 17f / 32f : 1f;
        float iu1 = isAtlas ? 12f / 64f : 0f;
        float iv1 = isAtlas ? 1f / 32f : 0f;
        float iu2 = isAtlas ? 22f / 64f : 1f;
        float iv2 = isAtlas ? 17f / 32f : 1f;

        collector.submitCustomGeometry(poseStack, rt, (pose, vc) -> {
            Matrix4f m = pose.pose();
            Matrix3f nm = pose.normal();
            quadUv(vc, m, nm, light,
                 hw, 0f, 0.015f, -hw, 0f, 0.015f, -hw, h, 0.015f, hw, h, 0.015f,
                ou1, ov1, ou2, ov1, ou2, ov2, ou1, ov2,
                255, 255, 255, 255, 0f, 0f, 1f);
            quadUv(vc, m, nm, light,
                -hw, 0f, 0.014f, hw, 0f, 0.014f, hw, h, 0.014f, -hw, h, 0.014f,
                iu1, iv1, iu2, iv1, iu2, iv2, iu1, iv2,
                230, 230, 230, 255, 0f, 0f, -1f);
        });
        poseStack.popPose();
    }

    private void submitFallbackCape(
        PoseStack poseStack,
        SubmitNodeCollector collector,
        RenderType rt,
        int light,
        float ageInTicks,
        boolean isSprinting,
        boolean isCrouching,
        int[] primary,
        int[] accent
    ) {
        poseStack.pushPose();
        getParentModel().body.translateAndRotate(poseStack);
        poseStack.translate(0.0f, 0.02f, 0.145f);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (isSprinting ? 18f : 0f) + (isCrouching ? 12f : 0f);
        poseStack.mulPose(new Matrix4f().rotation(Axis.XP.rotationDegrees(sway)));

        Map<RenderType, List<BakedQuad>> batches = new LinkedHashMap<>();
        List<BakedQuad> list = batches.computeIfAbsent(rt, k -> new ArrayList<>());
        Matrix4f id4 = new Matrix4f();
        Matrix3f id3 = new Matrix3f();
        addShadedBox(list, id4, id3, light, 0f, 0.5f, 0.02f, 0.625f, 1.0f, 0.04f, primary[0], primary[1], primary[2], 255, false);
        addShadedBox(list, id4, id3, light, 0f, 0.5f, 0.042f, 0.14f, 0.14f, 0.012f, accent[0], accent[1], accent[2], 255, false);
        addShadedBox(list, id4, id3, light, 0f, 0.98f, 0.041f, 0.625f, 0.04f, 0.01f, accent[0], accent[1], accent[2], 255, false);
        flushBatches(poseStack, collector, batches);
        poseStack.popPose();
    }

    private void submitAccessory(
        PoseStack poseStack,
        SubmitNodeCollector collector,
        int light,
        boolean isMoving,
        CosmeticProfile.EquippedSlot slot,
        String itemId,
        float ageInTicks,
        boolean hasCape
    ) {
        poseStack.pushPose();
        String att = slot.attachment != null && !slot.attachment.isBlank() ? slot.attachment : CosmeticProfile.defaultAttachmentForSlot(slot.category);
        if ("head".equals(att) || "face".equals(att)) {
            getParentModel().head.translateAndRotate(poseStack);
            if ("head".equals(att)) {
                poseStack.translate(0f, -0.5125f, 0f);
            } else {
                poseStack.translate(0f, -0.25625f, -0.284f);
            }
        } else if ("rightShoulder".equals(att)) {
            getParentModel().body.translateAndRotate(poseStack);
            poseStack.translate(-0.40f, -0.1125f, 0f);
        } else if ("leftShoulder".equals(att)) {
            getParentModel().body.translateAndRotate(poseStack);
            poseStack.translate(0.40f, -0.1125f, 0f);
        } else if ("body".equals(att) || "world".equals(att)) {
            getParentModel().body.translateAndRotate(poseStack);
            poseStack.translate(0f, 0.375f, 0f);
        } else {
            getParentModel().body.translateAndRotate(poseStack);
            poseStack.translate(0f, 0.20f, hasCape ? 0.22f : 0.15f);
        }

        CosmeticProfile.Transform t = slot.ensureTransform();
        poseStack.translate(t.posX * 0.0625f, -t.posY * 0.0625f, -t.posZ * 0.0625f);
        poseStack.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(t.rotY)));
        poseStack.mulPose(new Matrix4f().rotation(Axis.XP.rotationDegrees(t.rotX)));
        poseStack.mulPose(new Matrix4f().rotation(Axis.ZP.rotationDegrees(t.rotZ)));
        float userScale = Math.max(0.25f, Math.min(2.5f, t.scale <= 0f ? 1f : t.scale));
        poseStack.scale(userScale, userScale, userScale);

        CosmeticAssetCache.CatalogItem meta = cache.getCatalogItem(itemId);
        int[] p = parseHex(slot.primaryColor != null && !slot.primaryColor.isBlank() ? slot.primaryColor : (meta != null ? meta.primaryColor : null), new int[]{124, 58, 237});
        int[] s = parseHex(slot.secondaryColor != null && !slot.secondaryColor.isBlank() ? slot.secondaryColor : (meta != null ? meta.secondaryColor : null), new int[]{30, 27, 46});
        int[] a = parseHex(slot.accentColor != null && !slot.accentColor.isBlank() ? slot.accentColor : (meta != null ? meta.accentColor : null), new int[]{168, 85, 247});

        String resolvedModelUrl = (slot.modelUrl != null && !slot.modelUrl.isBlank())
            ? slot.modelUrl
            : (meta != null ? meta.modelUrl : "");
        boolean isAnimated = slot.animated || (meta != null && meta.animated);

        JsonObject model = cache.getOrLoadMcJsonModel(itemId, resolvedModelUrl);
        if (model != null && model.has("elements") && model.get("elements").isJsonArray()) {
            submitMcJsonModel(poseStack, collector, light, isMoving, model, slot, itemId, resolvedModelUrl, att, isAnimated, ageInTicks, p, s, a);
        } else {
            submitProceduralFallback(poseStack, collector, light, att, itemId, isAnimated, ageInTicks, p, s, a);
        }

        poseStack.popPose();
    }

    private void submitProceduralFallback(
        PoseStack poseStack,
        SubmitNodeCollector collector,
        int light,
        String att,
        String itemId,
        boolean animated,
        float ageInTicks,
        int[] p,
        int[] s,
        int[] a
    ) {
        RenderType solidRt = RenderTypes.entityCutout(cache.getWhiteTexture());
        Map<RenderType, List<BakedQuad>> batches = new LinkedHashMap<>();
        List<BakedQuad> solid = batches.computeIfAbsent(solidRt, k -> new ArrayList<>());
        String lower = itemId.toLowerCase();

        PoseStack local = new PoseStack();
        if ("back".equals(att) || lower.contains("wing")) {
            float flap = (float) Math.sin(ageInTicks * 0.14f) * (animated ? 12f : 4f);
            local.pushPose();
            local.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(22f + flap)));
            local.mulPose(new Matrix4f().rotation(Axis.ZP.rotationDegrees(-18f)));
            addShadedBox(solid, local.last().pose(), local.last().normal(), light, -0.32f, -0.05f, 0.04f, 0.56f, 0.18f, 0.04f, p[0], p[1], p[2], 255, false);
            addShadedBox(solid, local.last().pose(), local.last().normal(), light, -0.44f, 0.08f, 0.04f, 0.36f, 0.12f, 0.03f, a[0], a[1], a[2], 255, false);
            local.popPose();

            local.pushPose();
            local.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(-22f - flap)));
            local.mulPose(new Matrix4f().rotation(Axis.ZP.rotationDegrees(18f)));
            addShadedBox(solid, local.last().pose(), local.last().normal(), light, 0.32f, -0.05f, 0.04f, 0.56f, 0.18f, 0.04f, p[0], p[1], p[2], 255, false);
            addShadedBox(solid, local.last().pose(), local.last().normal(), light, 0.44f, 0.08f, 0.04f, 0.36f, 0.12f, 0.03f, a[0], a[1], a[2], 255, false);
            local.popPose();
        } else if ("face".equals(att)) {
            addShadedBox(solid, local.last().pose(), local.last().normal(), light, -0.13f, 0f, -0.01f, 0.20f, 0.025f, 0.03f, s[0], s[1], s[2], 255, false);
            addShadedBox(solid, local.last().pose(), local.last().normal(), light,  0.13f, 0f, -0.01f, 0.20f, 0.025f, 0.03f, s[0], s[1], s[2], 255, false);
            addShadedBox(solid, local.last().pose(), local.last().normal(), light,  0.00f, -0.005f, -0.01f, 0.08f, 0.02f, 0.025f, s[0], s[1], s[2], 255, false);
            List<BakedQuad> lens = batches.computeIfAbsent(RenderTypes.entityTranslucent(cache.getWhiteTexture()), k -> new ArrayList<>());
            addShadedBox(lens, local.last().pose(), local.last().normal(), light, -0.13f, 0.035f, -0.008f, 0.18f, 0.075f, 0.016f, a[0], a[1], a[2], 158, false);
            addShadedBox(lens, local.last().pose(), local.last().normal(), light,  0.13f, 0.035f, -0.008f, 0.18f, 0.075f, 0.016f, a[0], a[1], a[2], 158, false);
        } else if ("rightShoulder".equals(att) || "leftShoulder".equals(att)) {
            float bob = animated ? (float) Math.sin(ageInTicks * 0.12f) * 0.025f : 0f;
            local.translate(0f, -0.06f + bob, 0f);
            local.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(45f)));
            addShadedBox(solid, local.last().pose(), local.last().normal(), light, 0f, 0f, 0f, 0.16f, 0.22f, 0.16f, p[0], p[1], p[2], 255, false);
            addShadedBox(solid, local.last().pose(), local.last().normal(), FULL_BRIGHT, 0f, 0.01f, 0f, 0.09f, 0.12f, 0.18f, a[0], a[1], a[2], 255, true);
        } else {
            addShadedBox(solid, local.last().pose(), local.last().normal(), light, 0f, -0.02f, 0f, 0.42f, 0.12f, 0.42f, p[0], p[1], p[2], 255, false);
            addShadedBox(solid, local.last().pose(), local.last().normal(), FULL_BRIGHT, 0f, -0.09f, -0.19f, 0.12f, 0.08f, 0.04f, a[0], a[1], a[2], 255, true);
        }
        flushBatches(poseStack, collector, batches);
    }

    private void submitMcJsonModel(
        PoseStack poseStack,
        SubmitNodeCollector collector,
        int light,
        boolean walking,
        JsonObject model,
        CosmeticProfile.EquippedSlot slot,
        String itemId,
        String resolvedModelUrl,
        String att,
        boolean animated,
        float ageInTicks,
        int[] p,
        int[] s,
        int[] a
    ) {
        JsonArray elements = model.getAsJsonArray("elements");
        if (elements == null || elements.size() == 0) return;

        float texW = 16f;
        float texH = 16f;
        if (model.has("texture_size") && model.get("texture_size").isJsonArray()) {
            JsonArray ts = model.getAsJsonArray("texture_size");
            if (ts.size() >= 2 && !ts.get(0).isJsonNull() && !ts.get(1).isJsonNull()) {
                texW = Math.max(1f, ts.get(0).getAsFloat());
                texH = Math.max(1f, ts.get(1).getAsFloat());
            }
        }

        float minX = Float.POSITIVE_INFINITY, minY = Float.POSITIVE_INFINITY, minZ = Float.POSITIVE_INFINITY;
        float maxX = Float.NEGATIVE_INFINITY, maxY = Float.NEGATIVE_INFINITY, maxZ = Float.NEGATIVE_INFINITY;
        for (JsonElement je : elements) {
            if (je == null || !je.isJsonObject()) continue;
            JsonObject el = je.getAsJsonObject();
            if (!isVec3Array(el, "from") || !isVec3Array(el, "to")) continue;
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
        float targetSize;
        if ("back".equals(att)) {
            targetSize = 1.156f;
        } else if ("head".equals(att)) {
            targetSize = 0.594f;
        } else if ("face".equals(att)) {
            targetSize = 0.56f;
        } else if ("rightShoulder".equals(att) || "leftShoulder".equals(att)) {
            targetSize = 0.34f;
        } else {
            targetSize = 0.56f;
        }
        float normScale = targetSize / maxDim;

        float midX = (minX + maxX) * 0.5f;
        float midY = (minY + maxY) * 0.5f;
        float midZ = (minZ + maxZ) * 0.5f;

        float animBob = animated ? -(float) Math.sin(ageInTicks * 0.11f) * 0.028f : 0f;
        float wingFlapDeg = (animated && "back".equals(att))
            ? (float) Math.sin(ageInTicks * 0.125f) * (walking ? 9.2f : 4.6f)
            : 0f;

        Map<RenderType, List<BakedQuad>> batches = new LinkedHashMap<>();
        PoseStack local = new PoseStack();

        for (JsonElement je : elements) {
            if (je == null || !je.isJsonObject()) continue;
            JsonObject el = je.getAsJsonObject();
            if (!isVec3Array(el, "from") || !isVec3Array(el, "to")) continue;
            JsonArray f = el.getAsJsonArray("from");
            JsonArray to = el.getAsJsonArray("to");

            float fx1 = Math.min(f.get(0).getAsFloat(), to.get(0).getAsFloat());
            float fx2 = Math.max(f.get(0).getAsFloat(), to.get(0).getAsFloat());
            float fy1 = Math.min(f.get(1).getAsFloat(), to.get(1).getAsFloat());
            float fy2 = Math.max(f.get(1).getAsFloat(), to.get(1).getAsFloat());
            float fz1 = Math.min(f.get(2).getAsFloat(), to.get(2).getAsFloat());
            float fz2 = Math.max(f.get(2).getAsFloat(), to.get(2).getAsFloat());

            float ex1 = (fx1 - midX) / 16f * normScale;
            float ex2 = (fx2 - midX) / 16f * normScale;
            float ey1 = -(fy2 - midY) / 16f * normScale;
            float ey2 = -(fy1 - midY) / 16f * normScale;
            float ez1 = -(fz2 - midZ) / 16f * normScale;
            float ez2 = -(fz1 - midZ) / 16f * normScale;

            if (ex2 - ex1 < 0.004f) { float mx = (ex1 + ex2) * 0.5f; ex1 = mx - 0.002f; ex2 = mx + 0.002f; }
            if (ey2 - ey1 < 0.004f) { float my = (ey1 + ey2) * 0.5f; ey1 = my - 0.002f; ey2 = my + 0.002f; }
            if (ez2 - ez1 < 0.004f) { float mz = (ez1 + ez2) * 0.5f; ez1 = mz - 0.002f; ez2 = mz + 0.002f; }

            float cx = (ex1 + ex2) * 0.5f;

            local.pushPose();
            if (animBob != 0f) {
                local.translate(0f, animBob, 0f);
            }
            if (wingFlapDeg != 0f && Math.abs(cx) >= 0.025f) {
                local.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(cx > 0f ? -wingFlapDeg : wingFlapDeg)));
            }

            if (el.has("rotation") && el.get("rotation").isJsonObject()) {
                JsonObject rot = el.getAsJsonObject("rotation");
                if (isVec3Array(rot, "origin")) {
                    JsonArray origin = rot.getAsJsonArray("origin");
                    float ox = (origin.get(0).getAsFloat() - midX) / 16f * normScale;
                    float oy = -(origin.get(1).getAsFloat() - midY) / 16f * normScale;
                    float oz = -(origin.get(2).getAsFloat() - midZ) / 16f * normScale;
                    float angle = (rot.has("angle") && !rot.get("angle").isJsonNull()) ? rot.get("angle").getAsFloat() : 0f;
                    String axis = (rot.has("axis") && !rot.get("axis").isJsonNull()) ? rot.get("axis").getAsString().toLowerCase() : "y";
                    if (angle != 0f) {
                        local.translate(ox, oy, oz);
                        if ("x".equals(axis)) {
                            local.mulPose(new Matrix4f().rotation(Axis.XP.rotationDegrees(angle)));
                        } else if ("y".equals(axis)) {
                            local.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(-angle)));
                        } else if ("z".equals(axis)) {
                            local.mulPose(new Matrix4f().rotation(Axis.ZP.rotationDegrees(-angle)));
                        }
                        local.translate(-ox, -oy, -oz);
                    }
                }
            }

            Matrix4f m = local.last().pose();
            Matrix3f nm = local.last().normal();
            JsonObject facesObj = (el.has("faces") && el.get("faces").isJsonObject()) ? el.getAsJsonObject("faces") : null;

            for (String faceName : FACE_ORDER) {
                JsonObject face = null;
                if (facesObj != null) {
                    if (!facesObj.has(faceName) || !facesObj.get(faceName).isJsonObject()) {
                        continue;
                    }
                    face = facesObj.getAsJsonObject(faceName);
                }

                String rawFaceTex = (face != null && face.has("texture") && !face.get("texture").isJsonNull())
                    ? face.get("texture").getAsString()
                    : "primary";
                String texSlot = CosmeticAssetCache.normalizeTexSlot(rawFaceTex);
                boolean isGlow = "glow".equals(texSlot);
                boolean isLens = "lens".equals(texSlot);

                Identifier texLoc = cache.getOrLoadModelTexture(itemId, model, texSlot, slot.modelTextures, resolvedModelUrl);
                Identifier bindTex = texLoc != null ? texLoc : cache.getWhiteTexture();
                RenderType rt = isLens ? RenderTypes.entityTranslucent(bindTex) : RenderTypes.entityCutout(bindTex);

                int faceLight = isGlow ? FULL_BRIGHT : light;
                float shade = isGlow ? 1.0f : directionalShade(faceName);
                int baseR, baseG, baseB, alpha;
                if (texLoc != null) {
                    baseR = 255; baseG = 255; baseB = 255;
                    alpha = isLens ? 199 : 255;
                } else {
                    int[] rgb = resolveSlotColor(texSlot, p, s, a);
                    baseR = rgb[0]; baseG = rgb[1]; baseB = rgb[2];
                    alpha = isLens ? 158 : 255;
                }
                int r = clampColor(Math.round(baseR * shade));
                int g = clampColor(Math.round(baseG * shade));
                int b = clampColor(Math.round(baseB * shade));

                float[] uvs = extractFaceUvs(face, texW, texH, texLoc != null);
                List<BakedQuad> list = batches.computeIfAbsent(rt, k -> new ArrayList<>());
                emitElementFace(list, m, nm, faceLight, faceName, ex1, ey1, ez1, ex2, ey2, ez2, uvs, r, g, b, alpha);
            }

            local.popPose();
        }

        flushBatches(poseStack, collector, batches);
    }

    private float[] extractFaceUvs(JsonObject face, float texW, float texH, boolean hasTexture) {
        if (!hasTexture) {
            return new float[]{0f, 0f, 1f, 0f, 1f, 1f, 0f, 1f};
        }
        float u1 = 0f, v1 = 0f, u2 = 1f, v2 = 1f;
        int rot = 0;
        if (face != null) {
            if (face.has("uv") && face.get("uv").isJsonArray()) {
                JsonArray uv = face.getAsJsonArray("uv");
                if (uv.size() >= 4 && !uv.get(0).isJsonNull() && !uv.get(1).isJsonNull() && !uv.get(2).isJsonNull() && !uv.get(3).isJsonNull()) {
                    float ru1 = uv.get(0).getAsFloat();
                    float rv1 = uv.get(1).getAsFloat();
                    float ru2 = uv.get(2).getAsFloat();
                    float rv2 = uv.get(3).getAsFloat();
                    float divU = Math.max(Math.abs(ru1), Math.abs(ru2)) > 16.01f ? texW : 16f;
                    float divV = Math.max(Math.abs(rv1), Math.abs(rv2)) > 16.01f ? texH : 16f;
                    u1 = ru1 / divU; v1 = rv1 / divV; u2 = ru2 / divU; v2 = rv2 / divV;
                }
            }
            if (face.has("rotation") && !face.get("rotation").isJsonNull()) {
                rot = face.get("rotation").getAsInt();
            }
        }
        float[] baseU = new float[]{u1, u2, u2, u1};
        float[] baseV = new float[]{v1, v1, v2, v2};
        int shift = ((rot / 90) % 4 + 4) % 4;
        float[] out = new float[8];
        for (int i = 0; i < 4; i++) {
            int idx = (i + 4 - shift) % 4;
            out[i * 2] = baseU[idx];
            out[i * 2 + 1] = baseV[idx];
        }
        return out;
    }

    private void emitElementFace(
        List<BakedQuad> out, Matrix4f m, Matrix3f nm, int light, String faceName,
        float x1, float y1, float z1, float x2, float y2, float z2,
        float[] uvs, int r, int g, int b, int a
    ) {
        if ("south".equals(faceName)) {
            bakeQuad(out, m, nm, light, x2, y1, z1, x1, y1, z1, x1, y2, z1, x2, y2, z1,
                uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a, 0f, 0f, -1f);
        } else if ("north".equals(faceName)) {
            bakeQuad(out, m, nm, light, x1, y1, z2, x2, y1, z2, x2, y2, z2, x1, y2, z2,
                uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a, 0f, 0f, 1f);
        } else if ("east".equals(faceName)) {
            bakeQuad(out, m, nm, light, x2, y1, z2, x2, y1, z1, x2, y2, z1, x2, y2, z2,
                uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a, 1f, 0f, 0f);
        } else if ("west".equals(faceName)) {
            bakeQuad(out, m, nm, light, x1, y1, z1, x1, y1, z2, x1, y2, z2, x1, y2, z1,
                uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a, -1f, 0f, 0f);
        } else if ("up".equals(faceName)) {
            bakeQuad(out, m, nm, light, x2, y1, z2, x1, y1, z2, x1, y1, z1, x2, y1, z1,
                uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a, 0f, -1f, 0f);
        } else if ("down".equals(faceName)) {
            bakeQuad(out, m, nm, light, x2, y2, z1, x1, y2, z1, x1, y2, z2, x2, y2, z2,
                uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a, 0f, 1f, 0f);
        }
    }

    private void bakeQuad(
        List<BakedQuad> out, Matrix4f m, Matrix3f nm, int light,
        float x1, float y1, float z1,
        float x2, float y2, float z2,
        float x3, float y3, float z3,
        float x4, float y4, float z4,
        float u1, float v1,
        float u2, float v2,
        float u3, float v3,
        float u4, float v4,
        int r, int g, int b, int a,
        float nx, float ny, float nz
    ) {
        Vector3f p1 = m.transformPosition(x1, y1, z1, new Vector3f());
        Vector3f p2 = m.transformPosition(x2, y2, z2, new Vector3f());
        Vector3f p3 = m.transformPosition(x3, y3, z3, new Vector3f());
        Vector3f p4 = m.transformPosition(x4, y4, z4, new Vector3f());
        Vector3f n = nm.transform(new Vector3f(nx, ny, nz));
        if (n.lengthSquared() > 1e-6f) n.normalize();
        out.add(new BakedQuad(
            p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z,
            u1, v1, u2, v2, u3, v3, u4, v4, r, g, b, a, light, n.x, n.y, n.z
        ));
    }

    private void addShadedBox(
        List<BakedQuad> out, Matrix4f m, Matrix3f nm, int light,
        float cx, float cy, float cz, float w, float h, float d,
        int r, int g, int b, int a, boolean fullbright
    ) {
        float x1 = cx - w * 0.5f, x2 = cx + w * 0.5f;
        float y1 = cy - h * 0.5f, y2 = cy + h * 0.5f;
        float z1 = cz - d * 0.5f, z2 = cz + d * 0.5f;
        float[] defUv = new float[]{0f, 0f, 1f, 0f, 1f, 1f, 0f, 1f};
        for (String fn : FACE_ORDER) {
            float sh = fullbright ? 1.0f : directionalShade(fn);
            emitElementFace(out, m, nm, light, fn, x1, y1, z1, x2, y2, z2, defUv,
                clampColor(Math.round(r * sh)), clampColor(Math.round(g * sh)), clampColor(Math.round(b * sh)), a);
        }
    }

    private void quadUv(
        VertexConsumer vc, Matrix4f m, Matrix3f nm, int light,
        float x1, float y1, float z1,
        float x2, float y2, float z2,
        float x3, float y3, float z3,
        float x4, float y4, float z4,
        float u1, float v1,
        float u2, float v2,
        float u3, float v3,
        float u4, float v4,
        int r, int g, int b, int a,
        float nx, float ny, float nz
    ) {
        Vector3f n = nm.transform(new Vector3f(nx, ny, nz));
        if (n.lengthSquared() > 1e-6f) n.normalize();
        vc.addVertex(m, x1, y1, z1).setColor(r, g, b, a).setUv(u1, v1).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(n.x, n.y, n.z);
        vc.addVertex(m, x2, y2, z2).setColor(r, g, b, a).setUv(u2, v2).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(n.x, n.y, n.z);
        vc.addVertex(m, x3, y3, z3).setColor(r, g, b, a).setUv(u3, v3).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(n.x, n.y, n.z);
        vc.addVertex(m, x4, y4, z4).setColor(r, g, b, a).setUv(u4, v4).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(n.x, n.y, n.z);
    }

    private float directionalShade(String faceName) {
        if ("up".equals(faceName)) return 1.00f;
        if ("down".equals(faceName)) return 0.62f;
        if ("east".equals(faceName) || "west".equals(faceName)) return 0.78f;
        return 0.88f;
    }

    private int[] resolveSlotColor(String texSlot, int[] p, int[] s, int[] a) {
        if ("glow".equals(texSlot) || "lens".equals(texSlot)) return a;
        if ("metal".equals(texSlot)) return new int[]{148, 163, 184};
        if ("secondary".equals(texSlot)) return s;
        return p;
    }

    private boolean isVec3Array(JsonObject obj, String key) {
        if (!obj.has(key) || !obj.get(key).isJsonArray()) return false;
        JsonArray arr = obj.getAsJsonArray(key);
        return arr.size() >= 3 && !arr.get(0).isJsonNull() && !arr.get(1).isJsonNull() && !arr.get(2).isJsonNull();
    }

    private int clampColor(int v) {
        return Math.max(0, Math.min(255, v));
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
}
