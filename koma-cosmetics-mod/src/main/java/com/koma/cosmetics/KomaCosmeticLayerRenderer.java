package com.koma.cosmetics;

import net.minecraft.client.entity.AbstractClientPlayer;
import net.minecraft.client.renderer.GlStateManager;
import net.minecraft.client.renderer.Tessellator;
import net.minecraft.client.renderer.WorldRenderer;
import net.minecraft.client.renderer.entity.RenderPlayer;
import net.minecraft.client.renderer.entity.layers.LayerRenderer;
import net.minecraft.client.renderer.vertex.DefaultVertexFormats;
import net.minecraft.util.ResourceLocation;
import org.lwjgl.opengl.GL11;

/**
 * Renders KOMA Store & KOMA Clothes visual-only textured capes (with 2:1 standard MC cape atlas UVs),
 * colored cape fallback, 3D glasses, hats, wings, backpacks, shoulder companions, and floating
 * accessories on BOTH local and remote players in 1.8.9 Forge with launcher-matching scales,
 * anchors, and directional face shading.
 */
public class KomaCosmeticLayerRenderer implements LayerRenderer<AbstractClientPlayer> {
    private final RenderPlayer playerRenderer;

    public KomaCosmeticLayerRenderer(RenderPlayer playerRenderer) {
        this.playerRenderer = playerRenderer;
    }

    @Override
    public void doRenderLayer(
            AbstractClientPlayer player,
            float limbSwing,
            float limbSwingAmount,
            float partialTicks,
            float ageInTicks,
            float netHeadYaw,
            float headPitch,
            float scale
    ) {
        if (player == null || player.isInvisible()) return;
        CosmeticSyncClient client = KomaCosmeticsMod.getSyncClient();
        if (client == null) return;
        CosmeticProfile profile = client.getProfile(player);
        if (profile == null) return;

        GlStateManager.pushMatrix();
        GlStateManager.enableBlend();
        GlStateManager.tryBlendFuncSeparate(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA, 1, 0);

        // 1. Render Cape if equipped (real PNG texture with 2:1 atlas UV detection, colored fallback otherwise)
        String capeId = profile.capeId;
        String capePrimary = profile.capeColor;
        String capeAccent = "#C084FC";
        if (profile.equipped != null && profile.equipped.get("capes") != null) {
            CosmeticProfile.EquippedSlot capeSlot = profile.equipped.get("capes");
            if (!capeSlot.resolveId().isEmpty()) {
                if (capeId == null || capeId.isEmpty()) capeId = capeSlot.resolveId();
                if (capeSlot.primaryColor != null && !capeSlot.primaryColor.isEmpty()) capePrimary = capeSlot.primaryColor;
                if (capeSlot.accentColor != null && !capeSlot.accentColor.isEmpty()) capeAccent = capeSlot.accentColor;
            }
        }
        boolean hasCape = capeId != null && !capeId.isEmpty();
        if (hasCape) {
            ResourceLocation capeTex = client.getOrLoadCapeTexture(capeId);
            if (capeTex != null) {
                renderTexturedCape(player, capeTex, ageInTicks, client.isStandardCapeAtlas(capeId));
            } else {
                GlStateManager.disableTexture2D();
                renderFallbackCape(player, capePrimary, capeAccent, ageInTicks);
                GlStateManager.enableTexture2D();
            }
        }

        // 2. Render multiple simultaneous 3D cosmetics across all slots
        if (profile.equipped != null) {
            GlStateManager.disableTexture2D();
            for (CosmeticProfile.EquippedSlot slot : profile.equipped.values()) {
                if (slot == null) continue;
                String id = slot.resolveId();
                if (id.isEmpty() || "capes".equalsIgnoreCase(slot.category)) continue;
                renderAccessory(player, slot, id, ageInTicks, hasCape);
            }
            GlStateManager.enableTexture2D();
        }

        GlStateManager.disableBlend();
        GlStateManager.color(1f, 1f, 1f, 1f);
        GlStateManager.popMatrix();
    }

    private void renderTexturedCape(AbstractClientPlayer player, ResourceLocation texture, float ageInTicks, boolean isAtlas) {
        GlStateManager.pushMatrix();
        if (player.isSneaking()) {
            GlStateManager.translate(0f, 0.2f, 0f);
            GlStateManager.rotate(28f, 1f, 0f, 0f);
        }
        GlStateManager.translate(0f, 0.02f, 0.145f);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (player.isSprinting() ? 18f : 0f);
        // Positive X rotation swings the bottom of the cape (y > 0) backward (+Z) behind the player
        GlStateManager.rotate(sway, 1f, 0f, 0f);

        GlStateManager.enableTexture2D();
        GlStateManager.color(1f, 1f, 1f, 1f);
        playerRenderer.bindTexture(texture);

        double ou1 = isAtlas ? (1d / 64d) : 0d;
        double ov1 = isAtlas ? (1d / 32d) : 0d;
        double ou2 = isAtlas ? (11d / 64d) : 1d;
        double ov2 = isAtlas ? (17d / 32d) : 1d;
        double iu1 = isAtlas ? (12d / 64d) : 0d;
        double iv1 = isAtlas ? (1d / 32d) : 0d;
        double iu2 = isAtlas ? (22d / 64d) : 1d;
        double iv2 = isAtlas ? (17d / 32d) : 1d;

        float hw = 0.3125f;
        float h = 1.0f;
        Tessellator tess = Tessellator.getInstance();
        WorldRenderer wr = tess.getWorldRenderer();
        wr.begin(GL11.GL_QUADS, DefaultVertexFormats.POSITION_TEX);
        // Outer face (+Z, rotated 180 deg around Y: viewed from behind player, left is +X and right is -X)
        wr.pos(hw, 0f, 0.015f).tex(ou1, ov1).endVertex();
        wr.pos(-hw, 0f, 0.015f).tex(ou2, ov1).endVertex();
        wr.pos(-hw, h, 0.015f).tex(ou2, ov2).endVertex();
        wr.pos(hw, h, 0.015f).tex(ou1, ov2).endVertex();
        // Inner face (-Z, rotated 180 deg around Y)
        wr.pos(-hw, 0f, 0.014f).tex(iu1, iv1).endVertex();
        wr.pos(hw, 0f, 0.014f).tex(iu2, iv1).endVertex();
        wr.pos(hw, h, 0.014f).tex(iu2, iv2).endVertex();
        wr.pos(-hw, h, 0.014f).tex(iu1, iv2).endVertex();
        tess.draw();

        GlStateManager.popMatrix();
    }

    private void renderFallbackCape(AbstractClientPlayer player, String primaryHex, String accentHex, float ageInTicks) {
        GlStateManager.pushMatrix();
        if (player.isSneaking()) {
            GlStateManager.translate(0f, 0.2f, 0f);
            GlStateManager.rotate(28f, 1f, 0f, 0f);
        }
        GlStateManager.translate(0f, 0.02f, 0.145f);
        float sway = 8f + (float) Math.sin(ageInTicks * 0.12f) * 4f + (player.isSprinting() ? 18f : 0f);
        GlStateManager.rotate(sway, 1f, 0f, 0f);
        float[] primary = parseHex(primaryHex, new float[]{0.12f, 0.06f, 0.2f});
        float[] accent = parseHex(accentHex, new float[]{0.75f, 0.52f, 0.99f});
        drawBox(0f, 0.5f, 0.02f, 0.625f, 1.0f, 0.04f, primary[0], primary[1], primary[2], 1f);
        drawBox(0f, 0.5f, 0.042f, 0.14f, 0.14f, 0.012f, accent[0], accent[1], accent[2], 0.95f);
        drawBox(0f, 0.98f, 0.041f, 0.625f, 0.04f, 0.01f, accent[0], accent[1], accent[2], 0.9f);
        GlStateManager.popMatrix();
    }

    private void renderAccessory(AbstractClientPlayer player, CosmeticProfile.EquippedSlot slot, String itemId, float ageInTicks, boolean hasCape) {
        GlStateManager.pushMatrix();
        if (player.isSneaking()) {
            GlStateManager.translate(0f, 0.2f, 0f);
        }

        String att = slot.attachment != null ? slot.attachment : "head";
        if ("head".equals(att) || "face".equals(att)) {
            playerRenderer.getMainModel().bipedHead.postRender(0.0625f);
            if ("head".equals(att)) {
                GlStateManager.translate(0f, -0.5125f, 0f);
            } else {
                GlStateManager.translate(0f, -0.25625f, -0.284f);
            }
        } else if ("back".equals(att)) {
            playerRenderer.getMainModel().bipedBody.postRender(0.0625f);
            GlStateManager.translate(0f, 0.20f, hasCape ? 0.22f : 0.15f);
        } else if ("rightShoulder".equals(att)) {
            playerRenderer.getMainModel().bipedBody.postRender(0.0625f);
            GlStateManager.translate(-0.40f, -0.1125f, 0f);
        } else if ("leftShoulder".equals(att)) {
            playerRenderer.getMainModel().bipedBody.postRender(0.0625f);
            GlStateManager.translate(0.40f, -0.1125f, 0f);
        } else {
            GlStateManager.translate(0f, 0.375f, 0f);
        }

        CosmeticProfile.Transform t = slot.transform != null ? slot.transform : new CosmeticProfile.Transform();
        GlStateManager.translate(t.posX * 0.0625f, -t.posY * 0.0625f, -t.posZ * 0.0625f);
        GlStateManager.rotate(t.rotY, 0f, 1f, 0f);
        GlStateManager.rotate(t.rotX, 1f, 0f, 0f);
        GlStateManager.rotate(t.rotZ, 0f, 0f, 1f);
        float s = Math.max(0.25f, Math.min(2.5f, t.scale <= 0f ? 1f : t.scale));
        GlStateManager.scale(s, s, s);

        float[] p = parseHex(slot.primaryColor, new float[]{0.35f, 0.13f, 0.71f});
        float[] sec = parseHex(slot.secondaryColor, new float[]{0.12f, 0.1f, 0.18f});
        float[] acc = parseHex(slot.accentColor, new float[]{0.66f, 0.33f, 0.97f});
        float bob = (float) Math.sin(ageInTicks * 0.12f) * 0.03f;
        String key = ((slot.geometryKey != null ? slot.geometryKey : "") + " " + itemId).toLowerCase();
        String cat = slot.category != null ? slot.category.toLowerCase() : "";

        if ("glasses".equals(cat) || "face".equals(att)) {
            drawBox(-0.13f, 0f, -0.01f, 0.20f, 0.025f, 0.03f, sec[0], sec[1], sec[2], 1f);
            drawBox(0.13f, 0f, -0.01f, 0.20f, 0.025f, 0.03f, sec[0], sec[1], sec[2], 1f);
            drawBox(0f, -0.005f, -0.01f, 0.08f, 0.02f, 0.025f, sec[0], sec[1], sec[2], 1f);
            drawBox(-0.13f, 0.035f, -0.008f, 0.18f, 0.075f, 0.016f, acc[0], acc[1], acc[2], 0.62f);
            drawBox(0.13f, 0.035f, -0.008f, 0.18f, 0.075f, 0.016f, acc[0], acc[1], acc[2], 0.62f);
        } else if ("hats".equals(cat)) {
            if (key.contains("halo")) {
                GlStateManager.translate(0f, -0.14f + bob, 0f);
                drawBox(0f, 0f, -0.20f, 0.40f, 0.05f, 0.05f, p[0], p[1], p[2], 1f);
                drawBox(0f, 0f, 0.20f, 0.40f, 0.05f, 0.05f, p[0], p[1], p[2], 1f);
                drawBox(-0.20f, 0f, 0f, 0.05f, 0.05f, 0.40f, p[0], p[1], p[2], 1f);
                drawBox(0.20f, 0f, 0f, 0.05f, 0.05f, 0.40f, p[0], p[1], p[2], 1f);
            } else if (key.contains("crown")) {
                drawBox(0f, -0.02f, 0f, 0.54f, 0.09f, 0.54f, p[0], p[1], p[2], 1f);
                drawBox(-0.20f, -0.11f, -0.20f, 0.09f, 0.11f, 0.09f, p[0], p[1], p[2], 1f);
                drawBox(0.20f, -0.11f, -0.20f, 0.09f, 0.11f, 0.09f, p[0], p[1], p[2], 1f);
                drawBox(0f, -0.13f, -0.22f, 0.11f, 0.13f, 0.08f, acc[0], acc[1], acc[2], 1f);
            } else {
                drawBox(0f, -0.03f, 0f, 0.54f, 0.12f, 0.54f, p[0], p[1], p[2], 1f);
                drawBox(0f, -0.12f, -0.24f, 0.12f, 0.12f, 0.07f, acc[0], acc[1], acc[2], 1f);
            }
        } else if ("wings".equals(cat) || key.contains("wing")) {
            float flap = (float) Math.sin(ageInTicks * 0.14f) * 10f;
            GlStateManager.pushMatrix();
            GlStateManager.rotate(22f + flap, 0f, 1f, 0f);
            GlStateManager.rotate(-18f, 0f, 0f, 1f);
            drawBox(-0.32f, -0.05f, 0.04f, 0.56f, 0.18f, 0.04f, p[0], p[1], p[2], 1f);
            drawBox(-0.44f, 0.08f, 0.04f, 0.36f, 0.12f, 0.03f, acc[0], acc[1], acc[2], 1f);
            GlStateManager.popMatrix();
            GlStateManager.pushMatrix();
            GlStateManager.rotate(-22f - flap, 0f, 1f, 0f);
            GlStateManager.rotate(18f, 0f, 0f, 1f);
            drawBox(0.32f, -0.05f, 0.04f, 0.56f, 0.18f, 0.04f, p[0], p[1], p[2], 1f);
            drawBox(0.44f, 0.08f, 0.04f, 0.36f, 0.12f, 0.03f, acc[0], acc[1], acc[2], 1f);
            GlStateManager.popMatrix();
        } else if ("back".equals(cat)) {
            if (key.contains("ring")) {
                GlStateManager.rotate(ageInTicks * 1.4f, 0f, 0f, 1f);
                drawBox(0f, -0.22f, 0.08f, 0.44f, 0.05f, 0.05f, acc[0], acc[1], acc[2], 1f);
                drawBox(0f, 0.22f, 0.08f, 0.44f, 0.05f, 0.05f, acc[0], acc[1], acc[2], 1f);
                drawBox(-0.22f, 0f, 0.08f, 0.05f, 0.44f, 0.05f, p[0], p[1], p[2], 1f);
                drawBox(0.22f, 0f, 0.08f, 0.05f, 0.44f, 0.05f, p[0], p[1], p[2], 1f);
            } else {
                drawBox(0f, 0.02f, 0.08f, 0.40f, 0.44f, 0.18f, p[0], p[1], p[2], 1f);
                drawBox(0f, -0.06f, 0.18f, 0.14f, 0.12f, 0.04f, acc[0], acc[1], acc[2], 1f);
                drawBox(0f, 0.16f, 0.08f, 0.42f, 0.08f, 0.12f, sec[0], sec[1], sec[2], 1f);
            }
        } else if (key.contains("orbs") || "world".equals(att)) {
            for (int i = 0; i < 3; i++) {
                double angle = (ageInTicks * 0.06) + (i * Math.PI * 2.0 / 3.0);
                float ox = (float) Math.cos(angle) * 0.58f;
                float oz = (float) Math.sin(angle) * 0.58f;
                float oy = (float) Math.sin(ageInTicks * 0.1 + i) * 0.10f;
                drawBox(ox, oy, oz, 0.11f, 0.11f, 0.11f, acc[0], acc[1], acc[2], 1f);
            }
        } else {
            GlStateManager.translate(0f, -0.06f + bob, 0f);
            GlStateManager.rotate(45f, 0f, 1f, 0f);
            drawBox(0f, 0f, 0f, 0.16f, 0.22f, 0.16f, p[0], p[1], p[2], 1f);
            drawBox(0f, 0.01f, 0f, 0.09f, 0.12f, 0.18f, acc[0], acc[1], acc[2], 1f);
        }

        GlStateManager.popMatrix();
    }

    private float[] parseHex(String hex, float[] fallback) {
        if (hex == null || hex.length() < 6) return fallback;
        try {
            String clean = hex.startsWith("#") ? hex.substring(1) : hex;
            int v = Integer.parseInt(clean.substring(0, 6), 16);
            return new float[]{
                    ((v >> 16) & 255) / 255f,
                    ((v >> 8) & 255) / 255f,
                    (v & 255) / 255f
            };
        } catch (Exception e) {
            return fallback;
        }
    }

    private void drawBox(float cx, float cy, float cz, float w, float h, float d, float r, float g, float b, float a) {
        float x1 = cx - w * 0.5f, x2 = cx + w * 0.5f;
        float y1 = cy - h * 0.5f, y2 = cy + h * 0.5f;
        float z1 = cz - d * 0.5f, z2 = cz + d * 0.5f;

        Tessellator tess = Tessellator.getInstance();
        WorldRenderer wr = tess.getWorldRenderer();
        wr.begin(GL11.GL_QUADS, DefaultVertexFormats.POSITION_COLOR);
        // Back (+Z) - 0.88
        emitQuadColor(wr, x1, y1, z2, x2, y1, z2, x2, y2, z2, x1, y2, z2, r * 0.88f, g * 0.88f, b * 0.88f, a);
        // Front (-Z) - 0.88
        emitQuadColor(wr, x2, y1, z1, x1, y1, z1, x1, y2, z1, x2, y2, z1, r * 0.88f, g * 0.88f, b * 0.88f, a);
        // West (-X) - 0.78
        emitQuadColor(wr, x1, y1, z1, x1, y1, z2, x1, y2, z2, x1, y2, z1, r * 0.78f, g * 0.78f, b * 0.78f, a);
        // East (+X) - 0.78
        emitQuadColor(wr, x2, y1, z2, x2, y1, z1, x2, y2, z1, x2, y2, z2, r * 0.78f, g * 0.78f, b * 0.78f, a);
        // Top (-Y in entity space) - 1.00
        emitQuadColor(wr, x1, y1, z1, x2, y1, z1, x2, y1, z2, x1, y1, z2, r, g, b, a);
        // Bottom (+Y in entity space) - 0.62
        emitQuadColor(wr, x1, y2, z2, x2, y2, z2, x2, y2, z1, x1, y2, z1, r * 0.62f, g * 0.62f, b * 0.62f, a);
        tess.draw();
    }

    private void emitQuadColor(
            WorldRenderer wr,
            float x1, float y1, float z1,
            float x2, float y2, float z2,
            float x3, float y3, float z3,
            float x4, float y4, float z4,
            float r, float g, float b, float a
    ) {
        wr.pos(x1, y1, z1).color(r, g, b, a).endVertex();
        wr.pos(x2, y2, z2).color(r, g, b, a).endVertex();
        wr.pos(x3, y3, z3).color(r, g, b, a).endVertex();
        wr.pos(x4, y4, z4).color(r, g, b, a).endVertex();
    }

    @Override
    public boolean shouldCombineTextures() {
        return false;
    }
}
