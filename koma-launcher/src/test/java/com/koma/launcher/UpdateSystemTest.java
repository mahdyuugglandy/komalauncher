package com.koma.launcher;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.services.DifferentialUpdateService;
import com.koma.launcher.services.HashCache;
import com.koma.launcher.services.ManifestVerifier;
import com.koma.launcher.services.UpdateService;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.Base64;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class UpdateSystemTest {

    @TempDir
    Path tempDir;

    @Test
    void rejectsPathTraversalAndProtectedUserData() {
        assertThrows(SecurityException.class, () -> ManifestVerifier.resolveSafeRelativePath(tempDir, "../evil.jar"));
        assertThrows(SecurityException.class, () -> ManifestVerifier.resolveSafeRelativePath(tempDir, "C:\\Windows\\cmd.exe"));
        assertThrows(SecurityException.class, () -> ManifestVerifier.resolveSafeRelativePath(tempDir, "/etc/passwd"));
        assertTrue(ManifestVerifier.isProtectedUserDataPath("saves/World1/level.dat"));
        assertTrue(ManifestVerifier.isProtectedUserDataPath("settings.json"));
        assertTrue(ManifestVerifier.isProtectedUserDataPath("instances/main/options.txt"));
        assertFalse(ManifestVerifier.isProtectedUserDataPath("app/koma-launcher.jar"));
    }

    @Test
    void verifiesValidEd25519SignatureAndRejectsTamperedManifest() throws Exception {
        KeyPair kp = KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
        String pubB64 = Base64.getEncoder().encodeToString(kp.getPublic().getEncoded());

        String raw = """
            {
              "version": "1.1.0",
              "minimumVersion": "1.0.0",
              "channel": "stable",
              "releaseDate": "2026-12-19",
              "mandatory": false,
              "maintenance": false,
              "fullInstallerUrl": "",
              "fullInstallerSha256": "",
              "fullInstallerSize": 0,
              "files": []
            }
            """;
        JsonNode node = JsonUtils.mapper().readTree(raw);
        Signature signer = Signature.getInstance("Ed25519");
        signer.initSign(kp.getPrivate());
        signer.update(ManifestVerifier.canonicalManifestBytes(node));
        String sigB64 = Base64.getEncoder().encodeToString(signer.sign());

        String signed = raw.replace("\"files\": []", "\"files\": [], \"signature\": \"" + sigB64 + "\"");
        assertTrue(ManifestVerifier.verifyManifestSignature(JsonUtils.mapper().readTree(signed), pubB64));

        String tampered = signed.replace("1.1.0", "9.9.9");
        assertThrows(SecurityException.class,
            () -> ManifestVerifier.verifyManifestSignature(JsonUtils.mapper().readTree(tampered), pubB64));
    }

    @Test
    void computesDifferentialPatchAndPreservesUserData() throws Exception {
        Path appRoot = tempDir.resolve("app");
        Path dataRoot = tempDir.resolve("data");
        Files.createDirectories(appRoot.resolve("lib"));
        Files.createDirectories(appRoot.resolve("saves/MyWorld"));

        Path coreFile = appRoot.resolve("lib/core.jar");
        Path uiFile = appRoot.resolve("lib/ui.jar");
        Files.writeString(coreFile, "CORE_V1");
        Files.writeString(uiFile, "UI_V1");
        Files.writeString(appRoot.resolve("settings.json"), "{\"keep\":true}");
        Files.writeString(appRoot.resolve("saves/MyWorld/level.dat"), "SAFE");

        DifferentialUpdateService updater = new DifferentialUpdateService(
            new AppPaths(dataRoot),
            new LogManager(dataRoot.resolve("logs")),
            appRoot
        );

        DifferentialUpdateService.UpdateManifest manifest = new DifferentialUpdateService.UpdateManifest();
        manifest.version = "1.0.1";
        DifferentialUpdateService.ManifestFile f1 = new DifferentialUpdateService.ManifestFile();
        f1.path = "lib/core.jar";
        f1.sha256 = HashUtils.sha256(coreFile);
        f1.size = Files.size(coreFile);
        f1.url = "https://mahdyuugglandy.github.io/komalauncher/KOMA-UPDATE/stable/files/lib/core.jar";

        DifferentialUpdateService.ManifestFile f2 = new DifferentialUpdateService.ManifestFile();
        f2.path = "lib/ui.jar";
        f2.sha256 = "0".repeat(64);
        f2.size = 100;
        f2.url = "https://mahdyuugglandy.github.io/komalauncher/KOMA-UPDATE/stable/files/lib/ui.jar";

        manifest.files = List.of(f1, f2);

        DifferentialUpdateService.UpdatePlan plan = updater.buildPlanFromManifest(manifest, "https://example.com/m.json", false);
        assertEquals("PATCH", plan.mode);
        assertEquals(1, plan.unchangedCount);
        assertEquals(1, plan.corruptedCount);
        assertEquals("lib/ui.jar", plan.filesToDownload.get(0).path);
    }

    @Test
    void rollsBackWhenStagedPatchFails() throws Exception {
        Path appRoot = tempDir.resolve("install");
        Path stageRoot = tempDir.resolve("stage");
        Path backupRoot = tempDir.resolve("backup");
        Path dataRoot = tempDir.resolve("data");
        Files.createDirectories(appRoot.resolve("bin"));
        Files.createDirectories(stageRoot.resolve("bin"));

        Path existing = appRoot.resolve("bin/a.jar");
        Files.writeString(existing, "ORIGINAL");
        Files.writeString(stageRoot.resolve("bin/a.jar"), "UPDATED");

        DifferentialUpdateService.ManifestFile good = new DifferentialUpdateService.ManifestFile();
        good.path = "bin/a.jar";
        good.sha256 = HashUtils.sha256(stageRoot.resolve("bin/a.jar"));

        DifferentialUpdateService.ManifestFile missing = new DifferentialUpdateService.ManifestFile();
        missing.path = "bin/missing.jar";
        missing.sha256 = "a".repeat(64);

        DifferentialUpdateService updater = new DifferentialUpdateService(
            new AppPaths(dataRoot),
            new LogManager(dataRoot.resolve("logs")),
            appRoot
        );

        assertThrows(Exception.class, () ->
            updater.applyStagedPatchTransaction(stageRoot, backupRoot, appRoot, List.of(good, missing))
        );
        assertEquals("ORIGINAL", Files.readString(existing, StandardCharsets.UTF_8));
    }

    @Test
    void cachesHashesAndRehashesOnFileChange() throws Exception {
        Path cacheFile = tempDir.resolve("hash-cache.json");
        Path sample = tempDir.resolve("sample.txt");
        Files.writeString(sample, "HELLO");

        HashCache cache = new HashCache(cacheFile);
        String h1 = cache.getOrComputeSha256("sample.txt", sample, false);
        cache.saveIfDirty();
        assertTrue(Files.isRegularFile(cacheFile));
        assertEquals(HashUtils.sha256(sample), h1);

        Files.writeString(sample, "HELLO_WORLD");
        String h2 = cache.getOrComputeSha256("sample.txt", sample, false);
        assertNotEquals(h1, h2);
    }

    @Test
    void validatesHttpsAllowlistAndSemver() {
        assertTrue(UpdateService.isNewerVersion("1.0.0", "1.0.1"));
        assertFalse(UpdateService.isNewerVersion("1.2.0", "1.1.9"));
        assertThrows(SecurityException.class, () -> UpdateService.validateUpdateUri("http://mahdyuugglandy.github.io/a.json"));
        assertThrows(SecurityException.class, () -> UpdateService.validateUpdateUri("https://evil.example.org/a.json"));
        assertDoesNotThrow(() -> UpdateService.validateUpdateUri("https://mahdyuugglandy.github.io/komalauncher/data/manifest.json"));
    }
}
