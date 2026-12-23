package com.koma.launcher.services;

import com.koma.launcher.database.repositories.SettingsRepository;
import com.koma.launcher.java.JavaDetector;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.FileUtils;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;
import javafx.application.Platform;
import javafx.collections.FXCollections;
import javafx.collections.ObservableList;

import java.io.File;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;

public final class LauncherService {

    private static final String DATA_KEY = "launcher.data.v2";

    private final SettingsRepository repository;
    private final AppPaths appPaths;
    private final LogManager logManager;
    private final MojangAndModrinthClient apiClient;
    private final RealDownloadManager downloadManager;
    private final MinecraftInstaller installer;
    private final MinecraftProcessRunner processRunner;
    private final MicrosoftAuthService authService;
    private final WorldManagerService worldManager;

    private LauncherData data;
    private final ObservableList<LauncherData.DownloadItem> downloads = FXCollections.observableArrayList();
    private volatile Runnable onDownloadTick;
    private volatile Consumer<LauncherData.DownloadItem> downloadListener;

    public boolean launching = false;
    public boolean running = false;
    public String lastCommand = "";
    public String launchStatus = "Ready";

    public LauncherService(SettingsRepository repository, AppPaths appPaths, LogManager logManager) {
        this.repository = repository;
        this.appPaths = appPaths;
        this.logManager = logManager;
        this.apiClient = new MojangAndModrinthClient(appPaths);
        this.downloadManager = new RealDownloadManager(logManager, 10, this::handleDownloadUpdate);
        this.installer = new MinecraftInstaller(appPaths, downloadManager, logManager);
        this.processRunner = new MinecraftProcessRunner(appPaths, installer, logManager);
        this.authService = new MicrosoftAuthService(logManager);
        this.worldManager = new WorldManagerService(appPaths);
        this.data = loadOrCreateDefaults();
    }

    private LauncherData loadOrCreateDefaults() {
        try {
            Optional<String> raw = repository.findValue(DATA_KEY);
            if (raw.isPresent() && !raw.get().isBlank()) {
                LauncherData parsed = JsonUtils.fromJson(raw.get(), LauncherData.class);
                if (parsed != null) {
                    // Sanitize any legacy hardcoded C:\Users\Player\... paths from earlier builds
                    boolean migrated = false;
                    if (parsed.installations != null) {
                        for (LauncherData.Installation inst : parsed.installations) {
                            if (sanitizeInstallationPath(inst)) {
                                migrated = true;
                            }
                        }
                    }
                    // Refresh real installed Java runtimes on every boot while preserving custom entries
                    List<LauncherData.JavaRuntime> detected = JavaDetector.detectInstalledRuntimes(appPaths.getRuntimesDirectory());
                    if (!detected.isEmpty()) {
                        List<LauncherData.JavaRuntime> custom = parsed.javaRuntimes.stream()
                            .filter(j -> "Custom".equalsIgnoreCase(j.vendor))
                            .toList();
                        parsed.javaRuntimes.clear();
                        parsed.javaRuntimes.addAll(detected);
                        for (LauncherData.JavaRuntime c : custom) {
                            boolean dup = parsed.javaRuntimes.stream().anyMatch(d -> d.path.equalsIgnoreCase(c.path));
                            if (!dup) parsed.javaRuntimes.add(c);
                        }
                    }
                    if (ensureKomaClientSeeded(parsed)) {
                        migrated = true;
                    }
                    if (migrated) {
                        this.data = parsed;
                        save();
                    }
                    return parsed;
                }
            }
        } catch (Exception e) {
            logManager.warn("State", "Could not read saved launcher data; creating clean state.");
        }
        LauncherData fresh = createDefaults();
        this.data = fresh;
        save();
        return fresh;
    }

    private LauncherData createDefaults() {
        LauncherData d = new LauncherData();
        // Clean slate: only populate genuinely detected local JDK/JRE runtimes + official koma-Client 1.8.9 profile
        d.javaRuntimes.addAll(JavaDetector.detectInstalledRuntimes(appPaths.getRuntimesDirectory()));
        ensureKomaClientSeeded(d);
        return d;
    }

    private boolean ensureKomaClientSeeded(LauncherData d) {
        if (d.komaClientSeeded) return false;
        d.komaClientSeeded = true;
        boolean exists = d.installations.stream().anyMatch(i ->
            MinecraftInstaller.KOMA_CLIENT_INSTALLATION_ID.equals(i.id)
                || MinecraftInstaller.KOMA_CLIENT_VERSION_ID.equalsIgnoreCase(i.name)
                || (MinecraftInstaller.KOMA_CLIENT_BASE_MC.equals(i.minecraftVersion)
                    && "Forge".equalsIgnoreCase(i.loader)
                    && MinecraftInstaller.KOMA_CLIENT_FORGE_VERSION.equals(i.loaderVersion))
        );
        if (!exists) {
            Path gameDir = appPaths.getInstancesDirectory().resolve("koma-client-1.8.9").toAbsolutePath().normalize();
            try {
                java.nio.file.Files.createDirectories(gameDir.resolve("mods"));
                installer.syncKomaClientMods(gameDir);
            } catch (Exception ignored) {
            }
            String javaId = pickPreferredJavaId(d.javaRuntimes, 8);
            LauncherData.Installation komaInst = new LauncherData.Installation(
                MinecraftInstaller.KOMA_CLIENT_INSTALLATION_ID,
                MinecraftInstaller.KOMA_CLIENT_VERSION_ID,
                "کلاینت اختصاصی KOMA — Forge 1.8.9 (11.15.1.2318-1.8.9) با پوشه مود اختصاصی",
                MinecraftInstaller.KOMA_CLIENT_BASE_MC,
                "Forge",
                MinecraftInstaller.KOMA_CLIENT_FORGE_VERSION,
                gameDir.toString(),
                javaId,
                1024,
                4096,
                "-XX:+UseG1GC",
                "#A855F7",
                "Never",
                0.0
            );
            d.installations.add(0, komaInst);
            if (d.selectedInstallationId == null || d.selectedInstallationId.isBlank()) {
                d.selectedInstallationId = komaInst.id;
            }
        }
        return true;
    }

    private static int recommendedJavaMajor(String mcVersion) {
        String clean = mcVersion == null ? "" : mcVersion.trim().toLowerCase(java.util.Locale.ROOT);
        if (clean.contains("koma-client") || clean.startsWith("1.8") || clean.startsWith("1.7")
            || clean.startsWith("1.6") || clean.startsWith("1.5") || clean.startsWith("1.12")
            || clean.startsWith("1.16") || clean.startsWith("b1.") || clean.startsWith("a1.")) {
            return 8;
        }
        // Modern year-based Minecraft releases (26.x+) require Java 25 (class file 69.0)
        java.util.regex.Matcher yearMatch = java.util.regex.Pattern.compile("^(\\d{2,})\\.").matcher(clean);
        if (yearMatch.find()) {
            int majorNum = Integer.parseInt(yearMatch.group(1));
            if (majorNum >= 26) return 25;
        }
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^1\\.(\\d+)(?:\\.(\\d+))?").matcher(clean);
        if (!m.find()) return 25;
        int minor = Integer.parseInt(m.group(1));
        int patch = m.group(2) != null ? Integer.parseInt(m.group(2)) : 0;
        if (minor > 20 || (minor == 20 && patch >= 5)) return 21;
        if (minor >= 17) return 17;
        return 8;
    }

    private static String pickPreferredJavaId(List<LauncherData.JavaRuntime> runtimes, int desiredMajor) {
        if (runtimes == null || runtimes.isEmpty()) return "";
        return runtimes.stream()
            .filter(j -> j.major == desiredMajor)
            .map(j -> j.id)
            .findFirst()
            .orElseGet(() -> runtimes.stream()
                .filter(j -> j.major > desiredMajor)
                .sorted(java.util.Comparator.comparingInt(j -> j.major))
                .map(j -> j.id)
                .findFirst()
                .orElse(runtimes.get(0).id));
    }

    public LauncherData getData() {
        return data;
    }

    public MojangAndModrinthClient getApiClient() {
        return apiClient;
    }

    public RealDownloadManager getDownloadManager() {
        return downloadManager;
    }

    public MinecraftInstaller getInstaller() {
        return installer;
    }

    public MinecraftProcessRunner getProcessRunner() {
        return processRunner;
    }

    public MicrosoftAuthService getAuthService() {
        return authService;
    }

    public WorldManagerService getWorldManager() {
        return worldManager;
    }

    public ObservableList<LauncherData.DownloadItem> getDownloads() {
        return downloads;
    }

    public void setOnDownloadTick(Runnable callback) {
        this.onDownloadTick = callback;
    }

    public void setDownloadListener(Consumer<LauncherData.DownloadItem> listener) {
        this.downloadListener = listener;
    }

    private void handleDownloadUpdate(LauncherData.DownloadItem item) {
        Runnable uiUpdate = () -> {
            if (!downloads.contains(item)) {
                downloads.add(0, item);
            }
            if (onDownloadTick != null) {
                onDownloadTick.run();
            }
        };
        try {
            if (Platform.isFxApplicationThread()) {
                uiUpdate.run();
            } else {
                Platform.runLater(uiUpdate);
            }
        } catch (IllegalStateException ignored) {
            // Headless unit test without JavaFX toolkit
            if (!downloads.contains(item)) {
                downloads.add(0, item);
            }
        }
        Consumer<LauncherData.DownloadItem> listener = this.downloadListener;
        if (listener != null) {
            listener.accept(item);
        }
    }

    public LauncherData.Installation getSelectedInstallation() {
        if (data.installations.isEmpty()) return null;
        return data.installations.stream()
            .filter(i -> i.id.equals(data.selectedInstallationId))
            .findFirst()
            .orElse(data.installations.get(0));
    }

    public LauncherData.AccountProfile getActiveAccount() {
        if (data.accounts.isEmpty()) return null;
        return data.accounts.stream()
            .filter(a -> a.id.equals(data.activeAccountId))
            .findFirst()
            .orElse(data.accounts.get(0));
    }

    public LauncherData.JavaRuntime getJavaFor(LauncherData.Installation inst) {
        if (data.javaRuntimes.isEmpty()) {
            data.javaRuntimes.addAll(JavaDetector.detectInstalledRuntimes(appPaths.getRuntimesDirectory()));
        }
        if (data.javaRuntimes.isEmpty()) return null;
        int desiredMajor = recommendedJavaMajor(inst != null ? inst.minecraftVersion : "");
        String targetJavaId = inst != null ? inst.javaId : null;
        LauncherData.JavaRuntime exactMatch = null;
        if (targetJavaId != null && !targetJavaId.isBlank()) {
            exactMatch = data.javaRuntimes.stream()
                .filter(j -> j.id.equals(targetJavaId))
                .findFirst()
                .orElse(null);
            // Only honor saved Java if it meets the minimum major version required by this Minecraft version
            if (exactMatch != null && exactMatch.major >= desiredMajor) {
                return exactMatch;
            }
        }
        Optional<LauncherData.JavaRuntime> best = data.javaRuntimes.stream()
            .filter(j -> j.major == desiredMajor)
            .findFirst();
        if (best.isPresent()) return best.get();
        Optional<LauncherData.JavaRuntime> newer = data.javaRuntimes.stream()
            .filter(j -> j.major > desiredMajor)
            .sorted(java.util.Comparator.comparingInt(j -> j.major))
            .findFirst();
        if (newer.isPresent()) return newer.get();
        return exactMatch != null ? exactMatch : data.javaRuntimes.get(0);
    }

    public String buildLaunchCommand(LauncherData.Installation inst) {
        if (processRunner.getLastCommand() != null && !processRunner.getLastCommand().isBlank()) {
            return processRunner.getLastCommand();
        }
        if (inst == null) return "";
        LauncherData.JavaRuntime java = getJavaFor(inst);
        LauncherData.AccountProfile acc = getActiveAccount();
        if (java == null || acc == null) return "";
        String uuid = "Microsoft".equalsIgnoreCase(acc.type) ? acc.uuid : HashUtils.offlineUuid(acc.username);
        String mainClass = switch (inst.loader) {
            case "Fabric" -> "net.fabricmc.loader.impl.launch.knot.KnotClient";
            case "Quilt" -> "org.quiltmc.loader.impl.launch.knot.KnotClient";
            case "NeoForge" -> "cpw.mods.bootstraplauncher.BootstrapLauncher";
            case "Forge" -> resolveForgeMainClassPreview(inst.minecraftVersion);
            default -> "net.minecraft.client.main.Main";
        };
        return "\"" + java.path + "\" -Xms" + inst.minRamMb + "M -Xmx" + inst.maxRamMb + "M " + inst.jvmArgs
            + " -Dminecraft.launcher.brand=KOMA -cp \"libraries" + File.pathSeparator + "versions/" + inst.minecraftVersion + "/" + inst.minecraftVersion + ".jar\" "
            + mainClass + " --username " + acc.username + " --version " + inst.minecraftVersion
            + " --gameDir \"" + inst.gameDir + "\" --uuid " + uuid
            + " --width " + inst.resolutionW + " --height " + inst.resolutionH;
    }

    private static String resolveForgeMainClassPreview(String mcVersion) {
        if (mcVersion == null || mcVersion.isBlank()) {
            return "cpw.mods.bootstraplauncher.BootstrapLauncher";
        }
        String[] parts = mcVersion.trim().split("\\.");
        try {
            int major = parts.length > 0 ? Integer.parseInt(parts[0].replaceAll("[^0-9]", "")) : 1;
            int minor = parts.length > 1 ? Integer.parseInt(parts[1].replaceAll("[^0-9]", "")) : 0;
            if (major > 1 || minor >= 17) return "cpw.mods.bootstraplauncher.BootstrapLauncher";
            if (minor >= 13) return "cpw.mods.modlauncher.Launcher";
        } catch (NumberFormatException ignored) {
        }
        return "net.minecraft.launchwrapper.Launch";
    }

    /**
     * Legacy compatibility entry point for native JavaFX views; logs honestly that real URL is required.
     */
    public void queueDownload(String title, String category, String source, double sizeMb, Runnable onComplete) {
        LauncherData.DownloadItem item = new LauncherData.DownloadItem(
            "dl-" + System.nanoTime(), title, category, source, sizeMb, ""
        );
        item.status = "Queued";
        downloads.add(0, item);
        logManager.info("Downloads", "Use verified Modrinth/Mojang download action for " + title);
        if (onComplete != null) {
            onComplete.run();
        }
    }

    public boolean sanitizeInstallationPath(LauncherData.Installation inst) {
        if (inst == null) return false;
        String raw = inst.gameDir == null ? "" : inst.gameDir.trim();
        String lower = raw.toLowerCase(java.util.Locale.ROOT).replace('/', '\\');
        boolean isLegacyHardcoded = lower.startsWith("c:\\users\\player\\")
            || lower.equals("c:\\users\\player")
            || lower.startsWith("\\instances\\");
        if (raw.isBlank() || isLegacyHardcoded) {
            String slugSource = (inst.name != null && !inst.name.isBlank()) ? inst.name : inst.minecraftVersion;
            String safeSlug = FileUtils.sanitizeFilename(slugSource == null ? "instance" : slugSource)
                .toLowerCase(java.util.Locale.ROOT)
                .replaceAll("[^a-z0-9._-]+", "-");
            if (safeSlug.isBlank() || "-".equals(safeSlug)) {
                safeSlug = "instance-" + Math.abs((inst.id == null ? "default" : inst.id).hashCode());
            }
            String updated = appPaths.getInstancesDirectory().resolve(safeSlug).toAbsolutePath().normalize().toString();
            if (!updated.equals(inst.gameDir)) {
                logManager.info("Paths", "Remapped installation \"" + inst.name + "\" to writable path: " + updated);
                inst.gameDir = updated;
                return true;
            }
        }
        return false;
    }

    /**
     * Calculates exact real bytes on disk for launcher storage & selected installation.
     */
    public Map<String, Object> calculateRealDiskUsage(LauncherData.Installation inst) {
        Path gameDir = appPaths.getInstancesDirectory();
        if (inst != null) {
            sanitizeInstallationPath(inst);
            try {
                gameDir = Path.of(inst.gameDir);
            } catch (Exception ignored) {
                gameDir = appPaths.getInstancesDirectory();
            }
        }
        long modsBytes = FileUtils.directorySizeBytes(gameDir.resolve("mods"));
        long resourcePacksBytes = FileUtils.directorySizeBytes(gameDir.resolve("resourcepacks"));
        long shaderPacksBytes = FileUtils.directorySizeBytes(gameDir.resolve("shaderpacks"));
        long worldsBytes = FileUtils.directorySizeBytes(gameDir.resolve("saves"));
        long instanceBytes = FileUtils.directorySizeBytes(gameDir);
        long assetsBytes = FileUtils.directorySizeBytes(appPaths.getAssetsDirectory());
        long librariesBytes = FileUtils.directorySizeBytes(appPaths.getLibrariesDirectory());
        long versionsBytes = FileUtils.directorySizeBytes(appPaths.getVersionsDirectory());
        long runtimesBytes = FileUtils.directorySizeBytes(appPaths.getRuntimesDirectory());
        long backupsBytes = FileUtils.directorySizeBytes(appPaths.getBackupsDirectory());
        long totalBytes = assetsBytes + librariesBytes + versionsBytes + runtimesBytes + backupsBytes + FileUtils.directorySizeBytes(appPaths.getInstancesDirectory());

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("modsMb", bytesToMb(modsBytes));
        map.put("resourcePacksMb", bytesToMb(resourcePacksBytes));
        map.put("shaderPacksMb", bytesToMb(shaderPacksBytes));
        map.put("worldsMb", bytesToMb(worldsBytes));
        map.put("instanceMb", bytesToMb(instanceBytes));
        map.put("assetsMb", bytesToMb(assetsBytes));
        map.put("librariesMb", bytesToMb(librariesBytes));
        map.put("versionsMb", bytesToMb(versionsBytes));
        map.put("runtimesMb", bytesToMb(runtimesBytes));
        map.put("backupsMb", bytesToMb(backupsBytes));
        map.put("totalMb", bytesToMb(totalBytes));
        map.put("totalBytes", totalBytes);
        return map;
    }

    private static double bytesToMb(long bytes) {
        return Math.round((bytes / (1024.0 * 1024.0)) * 100.0) / 100.0;
    }

    public void save() {
        try {
            repository.upsertValue(DATA_KEY, JsonUtils.toJson(data));
        } catch (Exception e) {
            logManager.error("State", "Failed to save launcher data", e);
        }
    }

    public static String nowTime() {
        return LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss"));
    }

    public void shutdown() {
        processRunner.stop();
        downloadManager.shutdown();
        save();
    }
}
