package com.koma.cosmetics;

import com.google.gson.annotations.SerializedName;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Shared profile schema matching KOMA Backend (/api/game/sync),
 * KOMA Launcher (koma-cosmetics/<uuid>.json), and KOMA Store inventory.
 * Anchored to the KOMA user ID (no Microsoft/Xbox account required).
 */
public class CosmeticProfile {
    public String userId = "";
    public String komaUsername = "";
    public String playerUuid = "";
    public String username = "";
    public String selectedSkinId = "";
    public String skinModel = "Classic";
    public String capeId = "";
    public String capeColor = "#1E1033";
    public String capeTextureDataUrl = "";
    public String identityMode = "koma_session_uuid";
    public int profileVersion = 1;
    public Map<String, EquippedSlot> equipped = new HashMap<String, EquippedSlot>();
    public List<CustomAsset> customAssets = new ArrayList<CustomAsset>();
    public String updatedAt = "";

    public static class CustomAsset {
        public String id = "";
        public String name = "";
        public String category = "";
        public String attachment = "";
        public String primaryColor = "";
        public String secondaryColor = "";
        public String accentColor = "";
        public String modelUrl = "";
        public String textureDataUrl = "";
        public String modelFormat = "";
        public boolean animated = false;
        public Map<String, String> modelTextures = new HashMap<String, String>();
    }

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
        public Map<String, String> modelTextures = new HashMap<String, String>();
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

    public static class ExchangeResponse {
        public boolean ok;
        public String sessionToken;
        public String sessionId;
        public String userId;
        public String username;
        public String playerUuid;
        public String playerName;
        public String serverKey;
        public String identityMode;
        public int profileVersion;
        public Map<String, EquippedSlot> equipped;
        public String expiresAt;
    }

    public static class SyncResponse {
        public boolean ok;
        public boolean unchanged;
        public String syncVersion;
        public String serverKey;
        public int playerCount;
        public SyncPlayer[] players;
    }

    public static class SyncPlayer {
        public String playerUuid;
        public String playerName;
        public String userId;
        public String komaUsername;
        public String identityMode;
        public int profileVersion;
        public Map<String, EquippedSlot> equipped;
        public String updatedAt;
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
