package com.koma.boombox.networking;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;

/**
 * Thin Minecraft 26.3 client environment adapter separating MC-specific APIs
 * from shared audio, relay, and synchronization logic.
 */
public final class ClientServerBridge {
    private ClientServerBridge() {}

    public static String getCurrentServerAddress() {
        Minecraft mc = Minecraft.getInstance();
        ServerData data = mc.getCurrentServer();
        if (data != null && data.ip != null && !data.ip.isBlank()) {
            return data.ip.trim();
        }
        if (mc.isSingleplayer() || mc.hasSingleplayerServer()) {
            return "singleplayer";
        }
        return "unknown";
    }

    public static String getCurrentDimensionId() {
        Minecraft mc = Minecraft.getInstance();
        if (mc.level != null) {
            return mc.level.dimension().identifier().toString();
        }
        return "minecraft:overworld";
    }

    public static String getPlayerDisplayTag() {
        Minecraft mc = Minecraft.getInstance();
        if (mc.getUser() != null && mc.getUser().getName() != null && !mc.getUser().getName().isBlank()) {
            return mc.getUser().getName();
        }
        return "Player";
    }

    public static boolean isInWorld() {
        Minecraft mc = Minecraft.getInstance();
        return mc.level != null && mc.player != null;
    }
}
