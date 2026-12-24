package com.koma.boombox.networking;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ServerInfo;

/**
 * Thin Fabric 1.20.1 client environment adapter separating MC-specific APIs
 * from shared audio, relay, and synchronization logic.
 */
public final class ClientServerBridge {
    private ClientServerBridge() {}

    public static String getCurrentServerAddress() {
        MinecraftClient mc = MinecraftClient.getInstance();
        ServerInfo info = mc.getCurrentServerEntry();
        if (info != null && info.address != null && !info.address.isBlank()) {
            return info.address.trim();
        }
        if (mc.isInSingleplayer() || mc.isIntegratedServerRunning()) {
            return "singleplayer";
        }
        return "unknown";
    }

    public static String getCurrentDimensionId() {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.world != null) {
            return mc.world.getRegistryKey().getValue().toString();
        }
        return "minecraft:overworld";
    }

    public static String getPlayerDisplayTag() {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.player != null) {
            return mc.player.getGameProfile().getName();
        }
        return mc.getSession() != null ? mc.getSession().getUsername() : "Player";
    }

    public static boolean isInWorld() {
        MinecraftClient mc = MinecraftClient.getInstance();
        return mc.world != null && mc.player != null;
    }
}
