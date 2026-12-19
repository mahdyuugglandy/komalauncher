package com.koma.launcher.services;

import com.koma.launcher.models.LauncherData;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.FileUtils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Real Minecraft world manager:
 * - Scans `<gameDir>/saves/*` directories containing `level.dat`
 * - Computes exact recursive disk size in MB
 * - Creates genuine `.zip` backups inside `backups/<world>/` skipping `session.lock`
 * - Restores backups safely (Zip-Slip protected) with an automatic pre-restore backup
 * - Deletes world directories strictly confined to `<gameDir>/saves/`
 */
public final class WorldManagerService {

    private static final DateTimeFormatter STAMP_FMT =
        DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss").withZone(ZoneId.systemDefault());
    private static final DateTimeFormatter DISPLAY_FMT =
        DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneId.systemDefault());

    private final AppPaths appPaths;

    public WorldManagerService(AppPaths appPaths) {
        this.appPaths = appPaths;
    }

    public List<LauncherData.WorldSave> scanWorlds(Path gameDir, String mcVersion) {
        List<LauncherData.WorldSave> worlds = new ArrayList<>();
        Path savesDir = gameDir.resolve("saves");
        if (!Files.isDirectory(savesDir)) {
            return worlds;
        }
        try (var stream = Files.list(savesDir)) {
            List<Path> dirs = stream
                .filter(Files::isDirectory)
                .filter(d -> Files.isRegularFile(d.resolve("level.dat")))
                .sorted(Comparator.comparing(d -> d.getFileName().toString().toLowerCase(Locale.ROOT)))
                .toList();

            for (Path worldDir : dirs) {
                String folderName = worldDir.getFileName().toString();
                long bytes = FileUtils.directorySizeBytes(worldDir);
                double sizeMb = Math.round((bytes / (1024.0 * 1024.0)) * 100.0) / 100.0;
                Instant modified = Files.getLastModifiedTime(worldDir.resolve("level.dat")).toInstant();

                LauncherData.WorldSave save = new LauncherData.WorldSave(
                    "world-" + Math.abs(folderName.hashCode()),
                    folderName,
                    mcVersion,
                    "Survival",
                    DISPLAY_FMT.format(modified),
                    sizeMb
                );
                save.folderName = folderName;
                save.backups.addAll(listBackupFiles(folderName));
                worlds.add(save);
            }
        } catch (IOException ignored) {
        }
        return worlds;
    }

    public String createBackup(Path gameDir, String worldFolderName) throws IOException {
        Path savesDir = gameDir.resolve("saves");
        Path worldDir = FileUtils.resolveSafe(savesDir, worldFolderName);
        if (!Files.isDirectory(worldDir)) {
            throw new IOException("World directory not found: " + worldFolderName);
        }
        String safeWorld = FileUtils.sanitizeFilename(worldFolderName);
        String fileName = safeWorld + "_" + STAMP_FMT.format(Instant.now()) + ".zip";
        Path backupDir = FileUtils.resolveSafe(appPaths.getBackupsDirectory(), safeWorld);
        Files.createDirectories(backupDir);
        Path zipTarget = backupDir.resolve(fileName);

        long zipBytes = FileUtils.zipDirectory(worldDir, zipTarget, rel ->
            rel.equalsIgnoreCase("session.lock") || rel.endsWith("/session.lock")
        );
        double sizeMb = Math.round((zipBytes / (1024.0 * 1024.0)) * 100.0) / 100.0;
        return fileName + " (" + sizeMb + " MB)";
    }

    public void restoreBackup(Path gameDir, String worldFolderName, String backupFileName) throws IOException {
        String safeWorld = FileUtils.sanitizeFilename(worldFolderName);
        String cleanFile = backupFileName.contains(" ")
            ? backupFileName.substring(0, backupFileName.indexOf(' ')).trim()
            : backupFileName.trim();
        Path backupDir = FileUtils.resolveSafe(appPaths.getBackupsDirectory(), safeWorld);
        Path zipFile = FileUtils.resolveSafe(backupDir, cleanFile);
        if (!Files.isRegularFile(zipFile)) {
            throw new IOException("Backup archive not found: " + cleanFile);
        }

        Path worldDir = FileUtils.resolveSafe(gameDir.resolve("saves"), worldFolderName);
        if (Files.isDirectory(worldDir)) {
            // Create a safety snapshot before replacing existing save
            createBackup(gameDir, worldFolderName);
            FileUtils.deleteRecursively(worldDir);
        }
        FileUtils.safeExtractZip(zipFile, worldDir, null, null);
    }

    public boolean deleteWorld(Path gameDir, String worldFolderName) throws IOException {
        Path worldDir = FileUtils.resolveSafe(gameDir.resolve("saves"), worldFolderName);
        if (!Files.isDirectory(worldDir)) return false;
        FileUtils.deleteRecursively(worldDir);
        return true;
    }

    private List<String> listBackupFiles(String worldFolderName) {
        List<String> out = new ArrayList<>();
        String safeWorld = FileUtils.sanitizeFilename(worldFolderName);
        Path backupDir = FileUtils.resolveSafe(appPaths.getBackupsDirectory(), safeWorld);
        if (!Files.isDirectory(backupDir)) return out;
        try (var stream = Files.list(backupDir)) {
            stream
                .filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".zip"))
                .sorted(Comparator.comparing(Path::getFileName).reversed())
                .forEach(p -> {
                    try {
                        double mb = Math.round((Files.size(p) / (1024.0 * 1024.0)) * 100.0) / 100.0;
                        out.add(p.getFileName().toString() + " (" + mb + " MB)");
                    } catch (IOException ignored) {
                    }
                });
        } catch (IOException ignored) {
        }
        return out;
    }
}
