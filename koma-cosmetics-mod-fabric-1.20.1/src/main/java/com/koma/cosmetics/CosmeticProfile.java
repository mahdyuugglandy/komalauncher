package com.koma.cosmetics;

import com.google.gson.Gson;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class CosmeticProfile {
    public String userId = "";
    public String komaUsername = "";
    public String playerUuid = "";
    public String username = "";
    public String selectedSkinId = "";
    public String skinModel = "Classic";
    public String capeId = "";
    public String capeColor = "#1E1033";
    public int profileVersion = 1;
    public Map<String, EquippedSlot> equipped = new HashMap<>();
    public List<CustomAsset> customAssets = new ArrayList<>();
    public String updatedAt = "";

    public static class CustomAsset {
        public String id = "";
        public String name = "";
        public String category = "other";
        public String attachment = "";
        public String primaryColor = "#7C3AED";
        public String secondaryColor = "#1E1B2E";
        public String accentColor = "#A855F7";
        public String modelUrl = "";
        public String textureDataUrl = "";
        public String modelFormat = "";
        public boolean animated = false;
        public Map<String, String> modelTextures = new HashMap<>();
    }

    public static class EquippedSlot {
        public String itemId = "";
        public String productId = "";
        public String name = "";
        public String category = "";
        public String geometryKey = "";
        public String modelUrl = "";
        public String modelFormat = "procedural";
        public Map<String, String> modelTextures = new HashMap<>();
        public String attachment = "head";
        public String primaryColor = "#7C3AED";
        public String secondaryColor = "#1E1B2E";
        public String accentColor = "#A855F7";
        public boolean animated = false;
        public Transform transform = new Transform();

        public String resolveId() {
            if (itemId != null && !itemId.isEmpty()) return itemId;
            return productId != null ? productId : "";
        }

        public Transform ensureTransform() {
            if (transform == null) transform = new Transform();
            return transform;
        }
    }

    public static class Transform {
        public float posX = 0f;
        public float posY = 0f;
        public float posZ = 0f;
        public float rotX = 0f;
        public float rotY = 0f;
        public float rotZ = 0f;
        public float scale = 1f;

        public void reset() {
            posX = 0f;
            posY = 0f;
            posZ = 0f;
            rotX = 0f;
            rotY = 0f;
            rotZ = 0f;
            scale = 1f;
        }
    }

    public static String normalizeSlot(String rawCategory) {
        if (rawCategory == null) return "other";
        String c = rawCategory.trim().toLowerCase(Locale.ROOT);
        if (c.contains("cape")) return "capes";
        if (c.contains("hat") || c.contains("head") || c.contains("helm") || c.contains("ear")) return "hats";
        if (c.contains("glass") || c.contains("mask") || c.contains("visor") || c.contains("face")) return "glasses";
        if (c.contains("back") || c.contains("wing") || c.contains("jet") || c.contains("tail")) return "back";
        return "other";
    }

    public static String defaultAttachmentForSlot(String slot) {
        return switch (slot) {
            case "hats" -> "head";
            case "glasses" -> "face";
            case "back", "capes" -> "back";
            default -> "rightShoulder";
        };
    }

    public static final Gson GSON = new Gson();
}
