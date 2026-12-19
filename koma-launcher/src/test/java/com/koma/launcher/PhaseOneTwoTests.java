package com.koma.launcher;

import com.koma.launcher.app.ApplicationContext;
import com.koma.launcher.java.JavaDetector;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.models.NavigationSection;
import com.koma.launcher.services.RealDownloadManager;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.FileUtils;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

class PhaseOneTwoTests {

    @Test
    void settingsPersistAndRestoreAcrossContextRestarts(@TempDir Path tempDir) throws Exception {
        AppPaths paths = new AppPaths(tempDir);

        try (ApplicationContext ctx = ApplicationContext.createForTests(paths)) {
            LauncherSettings settings = ctx.getSettingsManager().getSettings();
            settings.setSidebarCollapsed(true);
            settings.setLastSelectedSection(NavigationSection.JAVA_MANAGER.getId());
            settings.setAccentColorHex("#9333EA");
            settings.getWindowBounds().setWidth(1440);
            settings.getWindowBounds().setHeight(900);
            ctx.getSettingsManager().save();
        }

        try (ApplicationContext reloaded = ApplicationContext.createForTests(paths)) {
            LauncherSettings restored = reloaded.getSettingsManager().getSettings();
            assertTrue(restored.isSidebarCollapsed());
            assertEquals("java-manager", restored.getLastSelectedSection());
            assertEquals("#9333EA", restored.getAccentColorHex());
            assertEquals(1440, restored.getWindowBounds().getWidth());
            assertEquals(900, restored.getWindowBounds().getHeight());
        }
    }

    @Test
    void corruptedSettingsJsonRecoversSafelyToDefaults(@TempDir Path tempDir) throws Exception {
        AppPaths paths = new AppPaths(tempDir);
        try (ApplicationContext ctx = ApplicationContext.createForTests(paths)) {
            ctx.getSettingsRepository().upsertValue("launcher.settings.v1", "{not-valid-json");
            LauncherSettings recovered = ctx.getSettingsManager().load();
            assertNotNull(recovered);
            assertEquals("#A855F7", recovered.getAccentColorHex());
            assertEquals("home", recovered.getLastSelectedSection());
        }
    }

    @Test
    void resolveSafeBlocksPathTraversal(@TempDir Path tempDir) {
        assertThrows(SecurityException.class, () ->
            FileUtils.resolveSafe(tempDir, "../../etc/passwd")
        );
        Path valid = FileUtils.resolveSafe(tempDir, "instances/survival/mods");
        assertTrue(valid.startsWith(tempDir.toAbsolutePath().normalize()));
    }

    @Test
    void hashUtilsVerifiesSha1Sha256Sha512AndOfflineUuid(@TempDir Path tempDir) throws Exception {
        Path file = tempDir.resolve("sample.txt");
        Files.writeString(file, "koma-launcher");
        String sha1 = HashUtils.sha1(file);
        String sha256 = HashUtils.sha256(file);
        String sha512 = HashUtils.sha512(file);

        assertTrue(HashUtils.verifySha1(file, sha1));
        assertTrue(HashUtils.verifySha256(file, sha256));
        assertTrue(HashUtils.verifySha512(file, sha512));
        assertFalse(HashUtils.verifySha256(file, "0000"));

        // Deterministic Minecraft UUID v3 for OfflinePlayer:<username>
        assertEquals(HashUtils.offlineUuid("Steve"), HashUtils.offlineUuid("Steve"));
        assertNotEquals(HashUtils.offlineUuid("Steve"), HashUtils.offlineUuid("Alex"));
        assertEquals(36, HashUtils.offlineUuid("Steve").length());
    }

    @Test
    void zipBackupAndSafeExtractRejectZipSlip(@TempDir Path tempDir) throws Exception {
        Path worldDir = tempDir.resolve("world");
        Files.createDirectories(worldDir);
        Files.writeString(worldDir.resolve("level.dat"), "nbt-data");
        Files.writeString(worldDir.resolve("session.lock"), "locked");

        Path zipFile = tempDir.resolve("backup.zip");
        long zipSize = FileUtils.zipDirectory(worldDir, zipFile, rel -> rel.equals("session.lock"));
        assertTrue(zipSize > 0);

        Path restored = tempDir.resolve("restored");
        FileUtils.safeExtractZip(zipFile, restored, null, null);
        assertTrue(Files.isRegularFile(restored.resolve("level.dat")));
        assertFalse(Files.exists(restored.resolve("session.lock")));

        // Verify Zip-Slip attack archive is blocked
        Path evilZip = tempDir.resolve("evil.zip");
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(evilZip))) {
            zos.putNextEntry(new ZipEntry("../escape.txt"));
            zos.write("bad".getBytes());
            zos.closeEntry();
        }
        assertThrows(SecurityException.class, () ->
            FileUtils.safeExtractZip(evilZip, tempDir.resolve("safe-dest"), null, null)
        );
    }

    @Test
    void downloadAllowlistBlocksHttpAndUnknownHosts() {
        assertThrows(SecurityException.class, () ->
            RealDownloadManager.validateAllowedHttpsUri("http://piston-meta.mojang.com/mc/game/version_manifest_v2.json")
        );
        assertThrows(SecurityException.class, () ->
            RealDownloadManager.validateAllowedHttpsUri("https://127.0.0.1/secret")
        );
        assertThrows(SecurityException.class, () ->
            RealDownloadManager.validateAllowedHttpsUri("https://evil.example.com/file.jar")
        );
    }

    @Test
    void javaMajorRecommendationMatchesMinecraftRules() {
        assertEquals(21, JavaDetector.requiredMajorForMinecraft("1.21.4"));
        assertEquals(21, JavaDetector.requiredMajorForMinecraft("1.20.5"));
        assertEquals(17, JavaDetector.requiredMajorForMinecraft("1.20.1"));
        assertEquals(17, JavaDetector.requiredMajorForMinecraft("1.17.1"));
        assertEquals(8, JavaDetector.requiredMajorForMinecraft("1.12.2"));
    }

    @Test
    void logManagerRedactsTokens() {
        String sanitized = LogManager.sanitize("Auth failed access_token=secret123 bearer=abc.xyz");
        assertFalse(sanitized.contains("secret123"));
        assertFalse(sanitized.contains("abc.xyz"));
        assertTrue(sanitized.contains("[REDACTED]"));
    }

    @Test
    void navigationSectionsContainAllSeventeenEntries() {
        assertEquals(17, NavigationSection.values().length);
        assertEquals(NavigationSection.HOME, NavigationSection.fromId("unknown-section"));
    }

    @Test
    void jsonUtilsRoundTripsSettings() throws Exception {
        LauncherSettings original = new LauncherSettings();
        original.setDefaultMaxMemoryMb(6144);
        String json = JsonUtils.toJson(original);
        LauncherSettings parsed = JsonUtils.fromJson(json, LauncherSettings.class);
        assertEquals(6144, parsed.getDefaultMaxMemoryMb());
    }
}
