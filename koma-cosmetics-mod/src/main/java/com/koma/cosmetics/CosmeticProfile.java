package com.koma.cosmetics;

import com.google.gson.annotations.SerializedName;
import java.util.HashMap;
import java.util.Map;

/**
 * Shared profile schema matching KOMA Launcher's koma-cosmetics/<uuid>.json
 * and Appwrite collection `cosmetics_profiles`.
 */
public class CosmeticProfile {
    public String playerUuid = "";
    public String username = "";
    public String skinModel = "Classic";
    public String capeId = "";
    public String capeColor = "#1E1033";
    public String capeTextureDataUrl = "";
    public Map<String, EquippedSlot> equipped = new HashMap<String, EquippedSlot>();
    public String updatedAt = "";

    public static class EquippedSlot {
        public String itemId = "";
        public String category = "";
        public String attachment = "head";
        public String primaryColor = "#5B21B6";
        public String secondaryColor = "#1E1B2E";
        public String accentColor = "#A855F7";
        public Transform transform = new Transform();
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

    public static class AppwriteDocWrapper {
        public String playerUuid;
        public String username;
        public String skinModel;
        public String capeId;
        public String capeColor;
        @SerializedName("equippedJson")
        public String equippedJson;
        public String updatedAt;
    }
}
