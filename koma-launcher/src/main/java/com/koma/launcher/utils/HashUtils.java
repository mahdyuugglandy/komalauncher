package com.koma.launcher.utils;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

public final class HashUtils {

    private HashUtils() {
    }

    public static String sha1(Path file) throws IOException {
        return digest(file, "SHA-1");
    }

    public static String sha256(Path file) throws IOException {
        return digest(file, "SHA-256");
    }

    public static String sha512(Path file) throws IOException {
        return digest(file, "SHA-512");
    }

    public static boolean verifySha1(Path file, String expectedHex) throws IOException {
        if (expectedHex == null || expectedHex.isBlank()) {
            return false;
        }
        return sha1(file).equalsIgnoreCase(expectedHex.trim());
    }

    public static boolean verifySha256(Path file, String expectedHex) throws IOException {
        if (expectedHex == null || expectedHex.isBlank()) {
            return false;
        }
        return sha256(file).equalsIgnoreCase(expectedHex.trim());
    }

    public static boolean verifySha512(Path file, String expectedHex) throws IOException {
        if (expectedHex == null || expectedHex.isBlank()) {
            return false;
        }
        return sha512(file).equalsIgnoreCase(expectedHex.trim());
    }

    public static boolean verifyHash(Path file, String algorithm, String expectedHex) throws IOException {
        if (expectedHex == null || expectedHex.isBlank() || algorithm == null || algorithm.isBlank()) {
            return false;
        }
        return switch (algorithm.toUpperCase()) {
            case "SHA-1", "SHA1" -> verifySha1(file, expectedHex);
            case "SHA-256", "SHA256" -> verifySha256(file, expectedHex);
            case "SHA-512", "SHA512" -> verifySha512(file, expectedHex);
            default -> false;
        };
    }

    /**
     * Computes Minecraft's exact offline-mode UUID v3:
     * UUID.nameUUIDFromBytes("OfflinePlayer:<username>".getBytes(UTF_8)).
     */
    public static String offlineUuid(String username) {
        String safe = (username == null || username.isBlank()) ? "Player" : username.trim();
        return UUID.nameUUIDFromBytes(("OfflinePlayer:" + safe).getBytes(StandardCharsets.UTF_8)).toString();
    }

    private static String digest(Path file, String algorithm) throws IOException {
        try {
            MessageDigest md = MessageDigest.getInstance(algorithm);
            byte[] buffer = new byte[16384];
            try (InputStream in = Files.newInputStream(file)) {
                int read;
                while ((read = in.read(buffer)) != -1) {
                    md.update(buffer, 0, read);
                }
            }
            return HexFormat.of().formatHex(md.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("Missing digest algorithm: " + algorithm, e);
        }
    }
}
