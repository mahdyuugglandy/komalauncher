package com.koma.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.entity.AbstractClientPlayer;
import net.minecraft.client.renderer.GlStateManager;
import net.minecraft.client.renderer.OpenGlHelper;
import net.minecraft.client.renderer.Tessellator;
import net.minecraft.client.renderer.WorldRenderer;
import net.minecraft.client.renderer.entity.RenderPlayer;
import net.minecraft.client.renderer.entity.layers.LayerRenderer;
import net.minecraft.client.renderer.vertex.DefaultVertexFormats;
import net.minecraft.util.ResourceLocation;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL12;

/**
 * Renders KOMA Store & KOMA Clothes cosmetics in Minecraft 1.8.9 Forge:
 * - Real textured capes (PNG/WebP with 2:1 standard MC cape atlas UVs & crisp nearest filtering)
 * - Real custom mcjson 3D models with element pivot rotations, per-face textures, UVs,
 *   face rotation, directional shading, alpha cutout / translucent lens, and fullbright glow
 * - Fallback procedural boxes ONLY when a model/texture has not loaded yet or failed to resolve.
 *
 * Strictly Java 8 and Gson 2.2.4 compatible.
 */
public class KomaCosmeticLayerRenderer implements LayerRenderer<AbstractClientPlayer> {
    private static final String[] FACE_ORDER = new String[]{"south", "north", "east", "west", "up", "down"};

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

        float savedBrightX = OpenGlHelper.lastBrightnessX;
        float savedBrightY = OpenGlHelper.lastBrightnessY;

        GlStateManager.pushMatrix();
        GlStateManager.disableLighting();
        GlStateManager.enableBlend();
        GlStateManager.tryBlendFuncSeparate(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA, 1, 0);
        GlStateManager.enableAlpha();
        GlStateManager.alphaFunc(GL11.GL_GREATER, 0.05f);
        GlStateManager.disableCull();
        GlStateManager.color(1f, 1f, 1f, 1f);

        // 1. Render Cape if equipped (real PNG/WebP texture with 2:1 atlas UV detection)
        String capeId = profile.capeId;
        String capePrimary = profile.capeColor;
        String capeAccent = "#C084FC";
        String capeModelUrl = null;
        if (profile.equipped != null) {
            for (java.util.Map.Entry<String, CosmeticProfile.EquippedSlot> entry : profile.equipped.entrySet()) {
                CosmeticProfile.EquippedSlot eq = entry.getValue();
                if (eq == null) continue;
                String normKey = CosmeticSyncClient.normalizeSlot(entry.getKey());
                String normCat = CosmeticSyncClient.normalizeSlot(eq.category);
                if (!"capes".equals(normKey) && !"capes".equals(normCat)) continue;
                if (eq.resolveId().length() > 0) {
                    if (capeId == null || capeId.length() == 0) capeId = eq.resolveId();
                    if (eq.primaryColor != null && eq.primaryColor.length() > 0) capePrimary = eq.primaryColor;
                    if (eq.accentColor != null && eq.accentColor.length() > 0) capeAccent = eq.accentColor;
                    if (eq.modelUrl != null && eq.modelUrl.length() > 0) capeModelUrl = eq.modelUrl;
                }
            }
        }
        boolean hasCape = capeId != null && capeId.length() > 0;
        if (hasCape) {
            ResourceLocation capeTex = client.getOrLoadCapeTexture(capeId, capeModelUrl, profile.capeTextureDataUrl);
            if (capeTex != null) {
                renderTexturedCape(player, client, capeTex, ageInTicks, client.isStandardCapeAtlas(capeId));
            } else {
                GlStateManager.disableTexture2D();
                renderFallbackCape(player, capePrimary, capeAccent, ageInTicks);
                GlStateManager.enableTexture2D();
            }
        }

        // 2. Render equipped custom mcjson 3D models & refined fallback accessories
        if (profile.equipped != null) {
            for (java.util.Map.Entry<String, CosmeticProfile.EquippedSlot> entry : profile.equipped.entrySet()) {
                CosmeticProfile.EquippedSlot slot = entry.getValue();
                if (slot == null) continue;
                String id = slot.resolveId();
                String normCat = CosmeticSyncClient.normalizeSlot(slot.category != null && slot.category.length() > 0 ? slot.category : entry.getKey());
                if (id.length() == 0 || "capes".equals(normCat) || "capes".equals(CosmeticSyncClient.normalizeSlot(entry.getKey()))) continue;
                renderAccessory(player, client, slot, normCat, id, ageInTicks, hasCape);
            }
        }

        OpenGlHelper.setLightmapTextureCoords(OpenGlHelper.lightmapTexUnit, savedBrightX, savedBrightY);
        GlStateManager.depthMask(true);
        GlStateManager.enableTexture2D();
        GlStateManager.enableCull();
        GlStateManager.disableBlend();
        GlStateManager.alphaFunc(GL11.GL_GREATER, 0.1f);
        GlStateManager.enableLighting();
        GlStateManager.color(1f, 1f, 1f, 1f);
        GlStateManager.popMatrix();
    }

    private void renderTexturedCape(AbstractClientPlayer player, CosmeticSyncClient client, ResourceLocation texture, float ageInTicks, boolean isAtlas) {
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
        bindQualityTexture(client, texture);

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

    private void renderAccessory(
            AbstractClientPlayer player,
            CosmeticSyncClient client,
            CosmeticProfile.EquippedSlot slot,
            String normCat,
            String itemId,
            float ageInTicks,
            boolean hasCape
    ) {
        GlStateManager.pushMatrix();
        if (player.isSneaking()) {
            GlStateManager.translate(0f, 0.2f, 0f);
        }

        CosmeticSyncClient.CatalogItem meta = client.getCatalogItem(itemId);
        String att = (slot.attachment != null && slot.attachment.trim().length() > 0)
                ? slot.attachment.trim()
                : ((meta != null && meta.attachment != null && meta.attachment.trim().length() > 0)
                    ? meta.attachment.trim()
                    : CosmeticSyncClient.defaultAttachmentForSlot(normCat));
        if ("head".equals(att) || "face".equals(att)) {
            playerRenderer.getMainModel().bipedHead.postRender(0.0625f);
            if ("head".equals(att)) {
                GlStateManager.translate(0f, -0.5125f, 0f);
            } else {
                GlStateManager.translate(0f, -0.25625f, -0.284f);
            }
        } else if ("rightShoulder".equals(att)) {
            playerRenderer.getMainModel().bipedBody.postRender(0.0625f);
            GlStateManager.translate(-0.40f, -0.1125f, 0f);
        } else if ("leftShoulder".equals(att)) {
            playerRenderer.getMainModel().bipedBody.postRender(0.0625f);
            GlStateManager.translate(0.40f, -0.1125f, 0f);
        } else if ("body".equals(att) || "world".equals(att)) {
            playerRenderer.getMainModel().bipedBody.postRender(0.0625f);
            GlStateManager.translate(0f, 0.375f, 0f);
        } else {
            playerRenderer.getMainModel().bipedBody.postRender(0.0625f);
            GlStateManager.translate(0f, 0.20f, hasCape ? 0.22f : 0.15f);
        }

        CosmeticProfile.Transform t = slot.transform != null ? slot.transform : new CosmeticProfile.Transform();
        GlStateManager.translate(t.posX * 0.0625f, -t.posY * 0.0625f, -t.posZ * 0.0625f);
        GlStateManager.rotate(t.rotY, 0f, 1f, 0f);
        GlStateManager.rotate(t.rotX, 1f, 0f, 0f);
        GlStateManager.rotate(t.rotZ, 0f, 0f, 1f);
        float s = Math.max(0.25f, Math.min(2.5f, t.scale <= 0f ? 1f : t.scale));
        GlStateManager.scale(s, s, s);

        float[] p = parseHex(firstNonEmpty(slot.primaryColor, meta != null ? meta.primaryColor : null), new float[]{0.486f, 0.227f, 0.929f});
        float[] sec = parseHex(firstNonEmpty(slot.secondaryColor, meta != null ? meta.secondaryColor : null), new float[]{0.118f, 0.106f, 0.18f});
        float[] acc = parseHex(firstNonEmpty(slot.accentColor, meta != null ? meta.accentColor : null), new float[]{0.659f, 0.333f, 0.969f});

        String resolvedModelUrl = firstNonEmpty(slot.modelUrl, meta != null ? meta.modelUrl : null);
        boolean isAnimated = slot.animated || (meta != null && meta.animated);

        JsonObject model = client.getOrLoadMcJsonModel(itemId, normCat, resolvedModelUrl);
        if (model != null && model.has("elements") && model.get("elements").isJsonArray()) {
            renderMcJsonModel(player, client, model, slot, itemId, resolvedModelUrl, att, isAnimated, ageInTicks, p, sec, acc);
        } else {
            GlStateManager.disableTexture2D();
            renderProceduralFallback(slot, normCat, itemId, att, isAnimated, ageInTicks, p, sec, acc);
            GlStateManager.enableTexture2D();
        }

        GlStateManager.popMatrix();
    }

    private void renderMcJsonModel(
            AbstractClientPlayer player,
            CosmeticSyncClient client,
            JsonObject model,
            CosmeticProfile.EquippedSlot slot,
            String itemId,
            String resolvedModelUrl,
            String att,
            boolean animated,
            float ageInTicks,
            float[] p,
            float[] sec,
            float[] acc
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
        for (int i = 0; i < elements.size(); i++) {
            JsonElement je = elements.get(i);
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
        if (Float.isInfinite(minX) || Float.isNaN(minX)) return;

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
        double hSpeedSq = player.motionX * player.motionX + player.motionZ * player.motionZ;
        boolean walking = player.isSprinting() || hSpeedSq > 0.0025d;
        float wingFlapDeg = (animated && "back".equals(att))
                ? (float) Math.sin(ageInTicks * 0.125f) * (walking ? 9.2f : 4.6f)
                : 0f;

        float prevBrightX = OpenGlHelper.lastBrightnessX;
        float prevBrightY = OpenGlHelper.lastBrightnessY;
        ResourceLocation whiteTex = client.getWhiteTexture();

        for (int i = 0; i < elements.size(); i++) {
            JsonElement je = elements.get(i);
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

            // Convert MC JSON (+Y up, +Z front) -> MC entity space (+Y down, -Z front)
            float ex1 = (fx1 - midX) / 16f * normScale;
            float ex2 = (fx2 - midX) / 16f * normScale;
            float ey1 = -(fy2 - midY) / 16f * normScale; // top
            float ey2 = -(fy1 - midY) / 16f * normScale; // bottom
            float ez1 = -(fz2 - midZ) / 16f * normScale; // front (MC JSON south)
            float ez2 = -(fz1 - midZ) / 16f * normScale; // back  (MC JSON north)

            if (ex2 - ex1 < 0.004f) {
                float mx = (ex1 + ex2) * 0.5f;
                ex1 = mx - 0.002f;
                ex2 = mx + 0.002f;
            }
            if (ey2 - ey1 < 0.004f) {
                float my = (ey1 + ey2) * 0.5f;
                ey1 = my - 0.002f;
                ey2 = my + 0.002f;
            }
            if (ez2 - ez1 < 0.004f) {
                float mz = (ez1 + ez2) * 0.5f;
                ez1 = mz - 0.002f;
                ez2 = mz + 0.002f;
            }

            float cx = (ex1 + ex2) * 0.5f;

            GlStateManager.pushMatrix();
            if (animBob != 0f) {
                GlStateManager.translate(0f, animBob, 0f);
            }
            if (wingFlapDeg != 0f && Math.abs(cx) >= 0.025f) {
                GlStateManager.rotate(cx > 0f ? -wingFlapDeg : wingFlapDeg, 0f, 1f, 0f);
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
                        GlStateManager.translate(ox, oy, oz);
                        if ("x".equals(axis)) {
                            GlStateManager.rotate(angle, 1f, 0f, 0f);
                        } else if ("y".equals(axis)) {
                            GlStateManager.rotate(-angle, 0f, 1f, 0f);
                        } else if ("z".equals(axis)) {
                            GlStateManager.rotate(-angle, 0f, 0f, 1f);
                        }
                        GlStateManager.translate(-ox, -oy, -oz);
                    }
                }
            }

            JsonObject facesObj = (el.has("faces") && el.get("faces").isJsonObject()) ? el.getAsJsonObject("faces") : null;
            Tessellator tess = Tessellator.getInstance();
            WorldRenderer wr = tess.getWorldRenderer();

            for (int fi = 0; fi < FACE_ORDER.length; fi++) {
                String faceName = FACE_ORDER[fi];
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
                String texSlot = CosmeticSyncClient.normalizeTexSlot(rawFaceTex);
                boolean isGlow = "glow".equals(texSlot);
                boolean isLens = "lens".equals(texSlot);

                ResourceLocation texLoc = client.getOrLoadModelTexture(itemId, model, texSlot, slot.modelTextures, resolvedModelUrl);
                float shade = isGlow ? 1.0f : directionalShade(faceName);
                float r, g, b, a;
                if (texLoc != null) {
                    GlStateManager.enableTexture2D();
                    bindQualityTexture(client, texLoc);
                    r = shade;
                    g = shade;
                    b = shade;
                    a = isLens ? 0.78f : 1.0f;
                } else if (whiteTex != null) {
                    GlStateManager.enableTexture2D();
                    bindQualityTexture(client, whiteTex);
                    float[] rgb = resolveSlotColor(texSlot, p, sec, acc);
                    r = rgb[0] * shade;
                    g = rgb[1] * shade;
                    b = rgb[2] * shade;
                    a = isLens ? 0.62f : 1.0f;
                } else {
                    GlStateManager.disableTexture2D();
                    float[] rgb = resolveSlotColor(texSlot, p, sec, acc);
                    r = rgb[0] * shade;
                    g = rgb[1] * shade;
                    b = rgb[2] * shade;
                    a = isLens ? 0.62f : 1.0f;
                }

                if (isGlow) {
                    OpenGlHelper.setLightmapTextureCoords(OpenGlHelper.lightmapTexUnit, 240f, 240f);
                }
                if (isLens) {
                    GlStateManager.depthMask(false);
                }

                float[] uvs = extractFaceUvs(face, texW, texH, texLoc != null);
                wr.begin(GL11.GL_QUADS, DefaultVertexFormats.POSITION_TEX_COLOR);
                emitElementFace(wr, faceName, ex1, ey1, ez1, ex2, ey2, ez2, uvs, r, g, b, a);
                tess.draw();

                if (isLens) {
                    GlStateManager.depthMask(true);
                }
                if (isGlow) {
                    OpenGlHelper.setLightmapTextureCoords(OpenGlHelper.lightmapTexUnit, prevBrightX, prevBrightY);
                }
            }

            GlStateManager.popMatrix();
        }
        GlStateManager.enableTexture2D();
    }

    private void bindQualityTexture(CosmeticSyncClient client, ResourceLocation tex) {
        playerRenderer.bindTexture(tex);
        boolean hiRes = client != null && client.isHighResTexture(tex);
        int filter = hiRes ? GL11.GL_LINEAR : GL11.GL_NEAREST;
        GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MIN_FILTER, filter);
        GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MAG_FILTER, filter);
        GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_WRAP_S, GL12.GL_CLAMP_TO_EDGE);
        GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_WRAP_T, GL12.GL_CLAMP_TO_EDGE);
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
                    u1 = ru1 / divU;
                    v1 = rv1 / divV;
                    u2 = ru2 / divU;
                    v2 = rv2 / divV;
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
            WorldRenderer wr, String faceName,
            float x1, float y1, float z1, float x2, float y2, float z2,
            float[] uvs, float r, float g, float b, float a
    ) {
        if ("south".equals(faceName)) {
            emitQuadTexColor(wr, x2, y1, z1, x1, y1, z1, x1, y2, z1, x2, y2, z1,
                    uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a);
        } else if ("north".equals(faceName)) {
            emitQuadTexColor(wr, x1, y1, z2, x2, y1, z2, x2, y2, z2, x1, y2, z2,
                    uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a);
        } else if ("east".equals(faceName)) {
            emitQuadTexColor(wr, x2, y1, z2, x2, y1, z1, x2, y2, z1, x2, y2, z2,
                    uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a);
        } else if ("west".equals(faceName)) {
            emitQuadTexColor(wr, x1, y1, z1, x1, y1, z2, x1, y2, z2, x1, y2, z1,
                    uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a);
        } else if ("up".equals(faceName)) {
            emitQuadTexColor(wr, x2, y1, z2, x1, y1, z2, x1, y1, z1, x2, y1, z1,
                    uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a);
        } else if ("down".equals(faceName)) {
            emitQuadTexColor(wr, x2, y2, z1, x1, y2, z1, x1, y2, z2, x2, y2, z2,
                    uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5], uvs[6], uvs[7], r, g, b, a);
        }
    }

    private void emitQuadTexColor(
            WorldRenderer wr,
            float x1, float y1, float z1,
            float x2, float y2, float z2,
            float x3, float y3, float z3,
            float x4, float y4, float z4,
            float u1, float v1,
            float u2, float v2,
            float u3, float v3,
            float u4, float v4,
            float r, float g, float b, float a
    ) {
        wr.pos(x1, y1, z1).tex(u1, v1).color(r, g, b, a).endVertex();
        wr.pos(x2, y2, z2).tex(u2, v2).color(r, g, b, a).endVertex();
        wr.pos(x3, y3, z3).tex(u3, v3).color(r, g, b, a).endVertex();
        wr.pos(x4, y4, z4).tex(u4, v4).color(r, g, b, a).endVertex();
    }

    private float directionalShade(String faceName) {
        if ("up".equals(faceName)) return 1.00f;
        if ("down".equals(faceName)) return 0.62f;
        if ("east".equals(faceName) || "west".equals(faceName)) return 0.78f;
        return 0.88f;
    }

    private float[] resolveSlotColor(String texSlot, float[] p, float[] sec, float[] acc) {
        if ("glow".equals(texSlot) || "lens".equals(texSlot)) return acc;
        if ("metal".equals(texSlot)) return new float[]{0.58f, 0.64f, 0.72f};
        if ("secondary".equals(texSlot)) return sec;
        return p;
    }

    private static String defaultAttachmentForSlot(String cat) {
        if (cat == null) return "head";
        String s = cat.toLowerCase();
        if ("glasses".equals(s) || "face".equals(s)) return "face";
        if ("back".equals(s) || "wings".equals(s)) return "back";
        return "head";
    }

    private static String firstNonEmpty(String a, String b) {
        if (a != null && a.trim().length() > 0) return a;
        return (b != null && b.trim().length() > 0) ? b : "";
    }

    private static boolean isVec3Array(JsonObject obj, String key) {
        if (!obj.has(key) || !obj.get(key).isJsonArray()) return false;
        JsonArray arr = obj.getAsJsonArray(key);
        return arr.size() >= 3 && !arr.get(0).isJsonNull() && !arr.get(1).isJsonNull() && !arr.get(2).isJsonNull();
    }

    private void renderProceduralFallback(
            CosmeticProfile.EquippedSlot slot,
            String normCat,
            String itemId,
            String att,
            boolean animated,
            float ageInTicks,
            float[] p,
            float[] sec,
            float[] acc
    ) {
        float bob = animated ? (float) Math.sin(ageInTicks * 0.12f) * 0.025f : 0f;
        String key = ((slot.geometryKey != null ? slot.geometryKey : "") + " " + (slot.name != null ? slot.name : "") + " " + itemId).toLowerCase();

        if ("glasses".equals(normCat) || "face".equals(att)) {
            drawBox(-0.13f, -0.01f, -0.012f, 0.19f, 0.022f, 0.026f, sec[0], sec[1], sec[2], 1f);
            drawBox(0.13f, -0.01f, -0.012f, 0.19f, 0.022f, 0.026f, sec[0], sec[1], sec[2], 1f);
            drawBox(0f, -0.012f, -0.012f, 0.07f, 0.018f, 0.022f, sec[0], sec[1], sec[2], 1f);
            drawBox(-0.13f, 0.032f, -0.008f, 0.17f, 0.068f, 0.014f, acc[0], acc[1], acc[2], 0.65f);
            drawBox(0.13f, 0.032f, -0.008f, 0.17f, 0.068f, 0.014f, acc[0], acc[1], acc[2], 0.65f);
        } else if ("hats".equals(normCat) || "head".equals(att)) {
            if (key.contains("halo")) {
                GlStateManager.translate(0f, -0.15f + bob, 0f);
                drawBox(0f, 0f, -0.19f, 0.34f, 0.036f, 0.036f, p[0], p[1], p[2], 1f);
                drawBox(0f, 0f, 0.19f, 0.34f, 0.036f, 0.036f, p[0], p[1], p[2], 1f);
                drawBox(-0.19f, 0f, 0f, 0.036f, 0.036f, 0.34f, p[0], p[1], p[2], 1f);
                drawBox(0.19f, 0f, 0f, 0.036f, 0.036f, 0.34f, p[0], p[1], p[2], 1f);
            } else if (key.contains("crown")) {
                drawBox(0f, -0.02f, 0f, 0.50f, 0.065f, 0.50f, p[0], p[1], p[2], 1f);
                drawBox(0f, 0.012f, 0f, 0.52f, 0.02f, 0.52f, sec[0], sec[1], sec[2], 1f);
                drawBox(-0.19f, -0.085f, -0.19f, 0.07f, 0.085f, 0.07f, p[0], p[1], p[2], 1f);
                drawBox(0.19f, -0.085f, -0.19f, 0.07f, 0.085f, 0.07f, p[0], p[1], p[2], 1f);
                drawBox(-0.19f, -0.085f, 0.19f, 0.07f, 0.085f, 0.07f, p[0], p[1], p[2], 1f);
                drawBox(0.19f, -0.085f, 0.19f, 0.07f, 0.085f, 0.07f, p[0], p[1], p[2], 1f);
                drawBox(0f, -0.10f, -0.21f, 0.085f, 0.10f, 0.065f, acc[0], acc[1], acc[2], 1f);
            } else {
                drawBox(0f, 0.005f, 0f, 0.53f, 0.032f, 0.53f, sec[0], sec[1], sec[2], 1f);
                drawBox(0f, -0.045f, 0f, 0.46f, 0.085f, 0.46f, p[0], p[1], p[2], 1f);
                drawBox(0f, -0.04f, -0.24f, 0.11f, 0.055f, 0.04f, acc[0], acc[1], acc[2], 1f);
            }
        } else if ("back".equals(normCat) || "back".equals(att) || key.contains("wing")) {
            float flap = (float) Math.sin(ageInTicks * 0.14f) * (animated ? 11f : 4f);
            for (int side = -1; side <= 1; side += 2) {
                GlStateManager.pushMatrix();
                GlStateManager.rotate(side * (-24f - flap), 0f, 1f, 0f);
                GlStateManager.rotate(side * 16f, 0f, 0f, 1f);
                drawBox(side * 0.12f, -0.02f, 0.025f, 0.20f, 0.055f, 0.028f, sec[0], sec[1], sec[2], 1f);
                drawBox(side * 0.28f, -0.06f, 0.028f, 0.28f, 0.085f, 0.024f, p[0], p[1], p[2], 1f);
                drawBox(side * 0.42f, -0.09f, 0.030f, 0.18f, 0.060f, 0.020f, acc[0], acc[1], acc[2], 1f);
                drawBox(side * 0.30f, 0.02f, 0.030f, 0.24f, 0.060f, 0.018f, p[0], p[1], p[2], 1f);
                drawBox(side * 0.20f, 0.08f, 0.032f, 0.18f, 0.055f, 0.016f, acc[0], acc[1], acc[2], 1f);
                GlStateManager.popMatrix();
            }
        } else {
            GlStateManager.translate(0f, -0.06f + bob, 0f);
            GlStateManager.rotate(45f, 0f, 1f, 0f);
            drawBox(0f, 0f, 0f, 0.14f, 0.20f, 0.14f, p[0], p[1], p[2], 1f);
            drawBox(0f, 0.01f, 0f, 0.08f, 0.11f, 0.16f, acc[0], acc[1], acc[2], 1f);
        }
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
        emitQuadColor(wr, x1, y1, z2, x2, y1, z2, x2, y2, z2, x1, y2, z2, r * 0.88f, g * 0.88f, b * 0.88f, a);
        emitQuadColor(wr, x2, y1, z1, x1, y1, z1, x1, y2, z1, x2, y2, z1, r * 0.88f, g * 0.88f, b * 0.88f, a);
        emitQuadColor(wr, x1, y1, z1, x1, y1, z2, x1, y2, z2, x1, y2, z1, r * 0.78f, g * 0.78f, b * 0.78f, a);
        emitQuadColor(wr, x2, y1, z2, x2, y1, z1, x2, y2, z1, x2, y2, z2, r * 0.78f, g * 0.78f, b * 0.78f, a);
        emitQuadColor(wr, x1, y1, z1, x2, y1, z1, x2, y1, z2, x1, y1, z2, r, g, b, a);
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
