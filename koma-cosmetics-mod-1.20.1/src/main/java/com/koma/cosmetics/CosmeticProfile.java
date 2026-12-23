package com.koma.cosmetics;

import com.google.gson.Gson;
import java.util.HashMap;
import java.util.Map;

public class CosmeticProfile {
    public String userId = "";
    public String komaUsername = "";
    public String playerUuid = "";
    public String username = "";
    public String skinModel = "Classic";
    public String capeId = "";
    public String capeColor = "#1E1033";
    public int profileVersion = 1;
    public Map<String, EquippedSlot> equipped = new HashMap<>();
    public String updatedAt = "";

    public static class EquippedSlot {
        public String itemId = "";
        public String productId = "";
        public String name = "";
        public String category = "";
        public String geometryKey = "";
        public String modelUrl = "";
        public String modelFormat = "procedural";
        public String attachment = "head";
        public String primaryColor = "#5B21B6";
        public String secondaryColor = "#1E1B2E";
        public String accentColor = "#A855F7";
        public boolean animated = false;
        public Transform transform = new Transform();

        public String resolveId() {
            if (itemId != null && !itemId.isEmpty()) return itemId;
            return productId != null ? productId : "";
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
    }

    public static final Gson GSON = new Gson();
}
