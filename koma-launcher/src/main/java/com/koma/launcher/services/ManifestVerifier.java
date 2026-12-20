package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.koma.launcher.utils.JsonUtils;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Cryptographic and path-safety verifier for KOMA differential update manifests.
 * Uses Java 21's built-in Ed25519 signature verification (zero external dependencies).
 *
 * Security notes:
 * - Only the PUBLIC key belongs in the launcher. The private signing key must stay
 *   exclusively on the release build machine (e.g., GitHub Actions Secret / offline PC).
 * - Set -Dkoma.update.pubkey=<base64-spki-ed25519-key> or replace DEFAULT_PUBLIC_KEY_B64
 *   after running `node scripts/generate-update-keys.mjs`.
 */
public final class ManifestVerifier {

    // Replace with the Base64 SPKI public key output by scripts/generate-update-keys.mjs
    public static final String DEFAULT_PUBLIC_KEY_B64 = "";

    private static final Pattern SHA256_HEX = Pattern.compile("^[0-9a-fA-F]{64}$");
    private static final Pattern WINDOWS_DRIVE = Pattern.compile("^[a-zA-Z]:.*");

    private ManifestVerifier() {
    }

    public static String resolveConfiguredPublicKey() {
        String prop = System.getProperty("koma.update.pubkey", "").trim();
        if (!prop.isBlank()) return prop;
        String env = System.getenv("KOMA_UPDATE_PUBLIC_KEY");
        if (env != null && !env.isBlank()) return env.trim();
        return DEFAULT_PUBLIC_KEY_B64.trim();
    }

    public static boolean isSignatureEnforcementEnabled() {
        return !resolveConfiguredPublicKey().isBlank();
    }

    /**
     * Builds the canonical deterministic JSON bytes signed by scripts/build-update-manifest.mjs.
     * Excludes the "signature" field itself and sorts "files" by normalized path.
     */
    public static byte[] canonicalManifestBytes(JsonNode manifestNode) {
        ObjectNode canonical = JsonUtils.mapper().createObjectNode();
        canonical.put("version", manifestNode.path("version").asText(""));
        canonical.put("minimumVersion", manifestNode.path("minimumVersion").asText(""));
        canonical.put("channel", manifestNode.path("channel").asText("stable"));
        canonical.put("releaseDate", manifestNode.path("releaseDate").asText(""));
        canonical.put("mandatory", manifestNode.path("mandatory").asBoolean(false));
        canonical.put("maintenance", manifestNode.path("maintenance").asBoolean(false));
        canonical.put("fullInstallerUrl", manifestNode.path("fullInstallerUrl").asText(""));
        canonical.put("fullInstallerSha256", manifestNode.path("fullInstallerSha256").asText("").toLowerCase(Locale.ROOT));
        canonical.put("fullInstallerSize", manifestNode.path("fullInstallerSize").asLong(0L));

        ArrayNode sortedFiles = JsonUtils.mapper().createArrayNode();
        if (manifestNode.has("files") && manifestNode.get("files").isArray()) {
            List<JsonNode> fileNodes = new java.util.ArrayList<>();
            manifestNode.get("files").forEach(fileNodes::add);
            fileNodes.sort(Comparator.comparing(n -> n.path("path").asText("").replace('\\', '/')));
            for (JsonNode f : fileNodes) {
                ObjectNode entry = JsonUtils.mapper().createObjectNode();
                entry.put("path", f.path("path").asText("").replace('\\', '/'));
                entry.put("sha256", f.path("sha256").asText("").toLowerCase(Locale.ROOT));
                entry.put("size", f.path("size").asLong(0L));
                entry.put("url", f.path("url").asText(""));
                sortedFiles.add(entry);
            }
        }
        canonical.set("files", sortedFiles);
        return JsonUtils.toJson(canonical).getBytes(StandardCharsets.UTF_8);
    }

    /**
     * Verifies an Ed25519 manifest signature against the configured Base64 SPKI public key.
     *
     * @throws SecurityException if signature enforcement is enabled and verification fails.
     */
    public static boolean verifyManifestSignature(JsonNode manifestNode, String overridePublicKeyB64) {
        String pubKeyB64 = (overridePublicKeyB64 != null && !overridePublicKeyB64.isBlank())
            ? overridePublicKeyB64.trim()
            : resolveConfiguredPublicKey();

        String signatureB64 = manifestNode.path("signature").asText("").trim();
        if (pubKeyB64.isBlank()) {
            // No embedded public key configured yet: signature cannot be cryptographically enforced.
            return false;
        }
        if (signatureB64.isBlank()) {
            throw new SecurityException("Update manifest is missing required Ed25519 signature.");
        }
        try {
            byte[] keyBytes = Base64.getDecoder().decode(pubKeyB64);
            byte[] sigBytes = Base64.getDecoder().decode(signatureB64);
            PublicKey publicKey = KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(keyBytes));
            Signature verifier = Signature.getInstance("Ed25519");
            verifier.initVerify(publicKey);
            verifier.update(canonicalManifestBytes(manifestNode));
            if (!verifier.verify(sigBytes)) {
                throw new SecurityException("Update manifest Ed25519 signature verification failed!");
            }
            return true;
        } catch (SecurityException se) {
            throw se;
        } catch (Exception ex) {
            throw new SecurityException("Invalid manifest signature or public key: " + ex.getMessage(), ex);
        }
    }

    public static boolean isValidSha256(String value) {
        return value != null && SHA256_HEX.matcher(value.trim()).matches();
    }

    /**
     * Strictly validates a manifest relative path against traversal, absolute paths,
     * backslashes, null bytes, Windows drive letters, and symlink escapes.
     */
    public static Path resolveSafeRelativePath(Path rootDir, String rawRelativePath) {
        if (rootDir == null) {
            throw new IllegalArgumentException("Root directory must not be null");
        }
        if (rawRelativePath == null || rawRelativePath.isBlank()) {
            throw new SecurityException("Manifest file path must not be blank");
        }
        if (rawRelativePath.indexOf('\0') >= 0) {
            throw new SecurityException("Manifest file path contains null byte");
        }
        String normalized = rawRelativePath.replace('\\', '/').trim();
        if (normalized.startsWith("/") || normalized.startsWith("//") || WINDOWS_DRIVE.matcher(normalized).matches()) {
            throw new SecurityException("Absolute paths are forbidden in update manifest: " + rawRelativePath);
        }
        if (normalized.contains("://")) {
            throw new SecurityException("Invalid file path syntax in update manifest: " + rawRelativePath);
        }
        String[] segments = normalized.split("/");
        for (String seg : segments) {
            if (seg.isEmpty() || seg.equals(".") || seg.equals("..")) {
                throw new SecurityException("Forbidden path segment in update manifest: " + rawRelativePath);
            }
            if (seg.matches(".*[:*?\"<>|].*")) {
                throw new SecurityException("Illegal filename character in update manifest: " + rawRelativePath);
            }
        }
        Path base = rootDir.toAbsolutePath().normalize();
        Path resolved = base.resolve(normalized).normalize();
        if (!resolved.startsWith(base) || resolved.equals(base)) {
            throw new SecurityException("Path traversal blocked in update manifest: " + rawRelativePath);
        }
        if (Files.exists(resolved) && Files.isSymbolicLink(resolved)) {
            throw new SecurityException("Refusing to overwrite symbolic link: " + rawRelativePath);
        }
        return resolved;
    }

    /**
     * Protects user data folders from ever being overwritten by a differential update.
     */
    public static boolean isProtectedUserDataPath(String rawRelativePath) {
        String lower = rawRelativePath.replace('\\', '/').trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("saves/")
            || lower.startsWith("instances/")
            || lower.startsWith("db/")
            || lower.startsWith("backups/")
            || lower.startsWith("logs/")
            || lower.equals("settings.json")
            || lower.equals("launcher-data.json")
            || lower.equals("accounts.json");
    }
}
