package com.koma.boombox.synchronization;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * Generates anonymous session keys scoped to (Minecraft server address + dimension)
 * so the relay isolates music sessions without storing raw server credentials or PII.
 */
public final class SessionKeyResolver {
    private SessionKeyResolver() {}

    public static String resolveSessionKey(String serverAddress, String dimensionId) {
        String addr = (serverAddress == null || serverAddress.isBlank())
            ? "singleplayer"
            : serverAddress.trim().toLowerCase(Locale.ROOT);
        String dim = (dimensionId == null || dimensionId.isBlank())
            ? "minecraft:overworld"
            : dimensionId.trim().toLowerCase(Locale.ROOT);
        return sha256Short(addr + "|" + dim);
    }

    public static String sha256Short(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 16; i++) {
                sb.append(String.format("%02x", digest[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
