package com.koma.launcher.utils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Locale;

public final class AppPaths {

    private final Path dataRoot;

    public AppPaths() {
        this(resolveDefaultDataRoot());
    }

    public AppPaths(Path dataRoot) {
        this.dataRoot = dataRoot.toAbsolutePath().normalize();
    }

    public static Path resolveDefaultDataRoot() {
        String customRoot = System.getProperty("koma.data.dir");
        if (customRoot != null && !customRoot.isBlank()) {
            return Paths.get(customRoot).toAbsolutePath().normalize();
        }
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (os.contains("win")) {
            String appData = System.getenv("APPDATA");
            if (appData != null && !appData.isBlank()) {
                return Paths.get(appData, "KomaLauncher").toAbsolutePath().normalize();
            }
        } else if (os.contains("mac")) {
            return Paths.get(System.getProperty("user.home"), "Library", "Application Support", "KomaLauncher")
                .toAbsolutePath().normalize();
        }
        String xdgData = System.getenv("XDG_DATA_HOME");
        if (xdgData != null && !xdgData.isBlank()) {
            return Paths.get(xdgData, "KomaLauncher").toAbsolutePath().normalize();
        }
        return Paths.get(System.getProperty("user.home"), ".local", "share", "KomaLauncher")
            .toAbsolutePath().normalize();
    }

    public void ensureDirectories() throws IOException {
        Files.createDirectories(getDataRoot());
        Files.createDirectories(getDatabaseDirectory());
        Files.createDirectories(getLogsDirectory());
        Files.createDirectories(getInstancesDirectory());
        Files.createDirectories(getAssetsDirectory());
        Files.createDirectories(getLibrariesDirectory());
        Files.createDirectories(getVersionsDirectory());
        Files.createDirectories(getRuntimesDirectory());
        Files.createDirectories(getDownloadsCacheDirectory());
        Files.createDirectories(getBackupsDirectory());
    }

    public Path getDataRoot() {
        return dataRoot;
    }

    public Path getDatabaseDirectory() {
        return dataRoot.resolve("db");
    }

    public Path getDatabaseFile() {
        return getDatabaseDirectory().resolve("koma.db");
    }

    public Path getLogsDirectory() {
        return dataRoot.resolve("logs");
    }

    public Path getInstancesDirectory() {
        return dataRoot.resolve("instances");
    }

    public Path getAssetsDirectory() {
        return dataRoot.resolve("assets");
    }

    public Path getLibrariesDirectory() {
        return dataRoot.resolve("libraries");
    }

    public Path getVersionsDirectory() {
        return dataRoot.resolve("versions");
    }

    public Path getRuntimesDirectory() {
        return dataRoot.resolve("runtimes");
    }

    public Path getDownloadsCacheDirectory() {
        return dataRoot.resolve("cache");
    }

    public Path getBackupsDirectory() {
        return dataRoot.resolve("backups");
    }
}
