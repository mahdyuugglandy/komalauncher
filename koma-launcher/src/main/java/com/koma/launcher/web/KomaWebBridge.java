package com.koma.launcher.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.app.ApplicationContext;
import com.koma.launcher.java.JavaDetector;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.services.BootstrapperService;
import com.koma.launcher.services.DifferentialUpdateService;
import com.koma.launcher.services.LauncherService;
import com.koma.launcher.services.MicrosoftAuthService;
import com.koma.launcher.services.MinecraftProcessRunner;
import com.koma.launcher.services.MinecraftServerPinger;
import com.koma.launcher.services.MojangAndModrinthClient;
import com.koma.launcher.services.RealDownloadManager;
import com.koma.launcher.services.SystemMetricsService;
import com.koma.launcher.services.UpdateService;
import com.koma.launcher.ui.notifications.NotificationManager;
import com.koma.launcher.utils.FileUtils;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;
import javafx.application.Platform;

import java.awt.Desktop;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * Explicit, allowlisted JavaScript-to-Java bridge exposed as window.komaBridge.
 * All downloads, SHA-1/256/512 verifications, Java probes, Microsoft OAuth device flow,
 * Minecraft SLP server pings, world ZIP backups/restores, disk calculations, and game
 * launching run strictly through real allowlisted Java services.
 * Does NOT expose reflection, arbitrary file access, or shell command execution.
 */
public final class KomaWebBridge {

    private final ApplicationContext context;
    private final LauncherService launcherService;
    private final UpdateService updateService;
    private final DifferentialUpdateService diffUpdateService;
    private final BootstrapperService bootstrapperService;
    private final SystemMetricsService metricsService;
    private final Runnable onMinimize;
    private final Runnable onToggleMaximize;
    private final Runnable onClose;
    private final Runnable onToggleFullscreen;
    private final Consumer<String> jsEventEmitter;
    private final Map<String, AtomicBoolean> activeJobCancels = new ConcurrentHashMap<>();

    public KomaWebBridge(
        ApplicationContext context,
        Runnable onMinimize,
        Runnable onToggleMaximize,
        Runnable onClose,
        Runnable onToggleFullscreen,
        Consumer<String> jsEventEmitter
    ) {
        this.context = context;
        this.launcherService = context.getLauncherService();
        this.updateService = new UpdateService(context.getAppPaths(), context.getLogManager());
        this.diffUpdateService = new DifferentialUpdateService(context.getAppPaths(), context.getLogManager());
        this.bootstrapperService = new BootstrapperService(
            context.getAppPaths(),
            this.launcherService,
            this.diffUpdateService,
            context.getLogManager()
        );
        this.metricsService = new SystemMetricsService();
        this.onMinimize = onMinimize;
        this.onToggleMaximize = onToggleMaximize;
        this.onClose = onClose;
        this.onToggleFullscreen = onToggleFullscreen;
        this.jsEventEmitter = jsEventEmitter;

        this.launcherService.setDownloadListener(item ->
            emitEvent("download-updated", item)
        );
    }

    public String ping() {
        return "ok";
    }

    public String getLauncherInfo() {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("name", "KOMA Launcher");
        info.put("version", UpdateService.CURRENT_VERSION);
        info.put("runtime", "javafx-webview");
        info.put("javaVersion", System.getProperty("java.version", "21"));
        info.put("osName", System.getProperty("os.name", "Windows"));
        info.put("osArch", System.getProperty("os.arch", "amd64"));
        info.put("dataRoot", context.getAppPaths().getDataRoot().toString());
        info.put("databaseFile", context.getAppPaths().getDatabaseFile().toString());
        info.put("instancesDir", context.getAppPaths().getInstancesDirectory().toString());
        info.put("hasMsClientId", !resolveMsClientId().isBlank());
        return JsonUtils.toJson(info);
    }

    public String getSettings() {
        return JsonUtils.toJson(context.getSettingsManager().getSettings());
    }

    public String getFullState() {
        LauncherSettings s = context.getSettingsManager().getSettings();
        LauncherData d = launcherService.getData();
        String dataRoot = context.getAppPaths().getDataRoot().toAbsolutePath().normalize().toString();
        String instancesDir = context.getAppPaths().getInstancesDirectory().toAbsolutePath().normalize().toString();

        Map<String, Object> uiSettings = new LinkedHashMap<>();
        uiSettings.put("language", s.getLanguage().toLowerCase().startsWith("fa") ? "fa" : "en");
        uiSettings.put("theme", "KOMA_LIGHT".equalsIgnoreCase(s.getThemeMode()) ? "light" : "dark");
        uiSettings.put("accentColor", s.getAccentColorHex());
        uiSettings.put("secondaryColor", s.getSecondaryColorHex());
        uiSettings.put("backgroundId", s.getBackgroundId());
        uiSettings.put("backgroundOpacity", s.getBackgroundOpacity());
        uiSettings.put("backgroundBlur", s.isBackgroundBlurEnabled());
        uiSettings.put("blurIntensity", s.getBlurIntensity());
        uiSettings.put("sidebarCollapsed", s.isSidebarCollapsed());
        uiSettings.put("defaultMinRamMb", s.getDefaultMinMemoryMb());
        uiSettings.put("defaultRamMb", s.getDefaultMaxMemoryMb());
        String savedDir = s.getDefaultMcDir();
        String lowerDir = savedDir.toLowerCase(java.util.Locale.ROOT).replace('/', '\\');
        if (savedDir.isBlank() || lowerDir.startsWith("c:\\users\\player")) {
            savedDir = dataRoot;
        }
        uiSettings.put("defaultMcDir", savedDir);
        uiSettings.put("downloadConcurrency", s.getDownloadConcurrency());
        uiSettings.put("downloadRetryCount", s.getDownloadRetryCount());
        uiSettings.put("bandwidthLimitMbps", s.getBandwidthLimitMbps());
        uiSettings.put("confirmBeforeDelete", s.isConfirmBeforeDelete());
        uiSettings.put("minimizeToTray", s.isMinimizeToTray());
        uiSettings.put("autoUpdates", s.isCheckForUpdatesOnStartup());
        uiSettings.put("debugLogging", s.isDebugLogging());
        uiSettings.put("showConsoleOnLaunch", s.isShowConsoleOnLaunch());
        uiSettings.put("gcType", s.getGcType());
        uiSettings.put("vsync", s.isVsync());
        uiSettings.put("fpsLimit", s.getFpsLimit());
        uiSettings.put("msClientId", s.getMsClientId());
        uiSettings.put("updateManifestUrl", s.getUpdateManifestUrl());
        uiSettings.put("updateStatusUrl", s.getUpdateStatusUrl());
        uiSettings.put("developerMode", s.isDeveloperMode());

        if (d.installations != null) {
            boolean migrated = false;
            for (LauncherData.Installation inst : d.installations) {
                if (launcherService.sanitizeInstallationPath(inst)) {
                    migrated = true;
                }
            }
            if (migrated) launcherService.save();
        }

        Map<String, Object> state = new LinkedHashMap<>();
        state.put("dataRoot", dataRoot);
        state.put("instancesDir", instancesDir);
        state.put("settings", uiSettings);
        state.put("installations", d.installations);
        state.put("selectedInstallationId", d.selectedInstallationId == null ? "" : d.selectedInstallationId);
        state.put("accounts", d.accounts);
        state.put("activeAccountId", d.activeAccountId == null ? "" : d.activeAccountId);
        state.put("servers", d.servers);
        state.put("skins", d.skins);
        state.put("javaRuntimes", d.javaRuntimes);
        return JsonUtils.toJson(state);
    }

    public boolean updateSettings(String jsonPatch) {
        if (jsonPatch == null || jsonPatch.length() > 32_768) {
            return false;
        }
        try {
            JsonNode node = JsonUtils.mapper().readTree(jsonPatch);
            LauncherSettings s = context.getSettingsManager().getSettings();
            if (node.has("accentColor") && node.get("accentColor").isTextual()) {
                s.setAccentColorHex(node.get("accentColor").asText());
            }
            if (node.has("secondaryColor") && node.get("secondaryColor").isTextual()) {
                s.setSecondaryColorHex(node.get("secondaryColor").asText());
            }
            if (node.has("backgroundId") && node.get("backgroundId").isTextual()) {
                s.setBackgroundId(node.get("backgroundId").asText());
            }
            if (node.has("backgroundOpacity") && node.get("backgroundOpacity").isNumber()) {
                s.setBackgroundOpacity(node.get("backgroundOpacity").asDouble());
            }
            if (node.has("backgroundBlur") && node.get("backgroundBlur").isBoolean()) {
                s.setBackgroundBlurEnabled(node.get("backgroundBlur").asBoolean());
            }
            if (node.has("blurIntensity") && node.get("blurIntensity").isNumber()) {
                s.setBlurIntensity(node.get("blurIntensity").asDouble());
            }
            if (node.has("sidebarCollapsed") && node.get("sidebarCollapsed").isBoolean()) {
                s.setSidebarCollapsed(node.get("sidebarCollapsed").asBoolean());
            }
            if (node.has("theme") && node.get("theme").isTextual()) {
                String mode = node.get("theme").asText();
                s.setThemeMode("light".equalsIgnoreCase(mode) ? "KOMA_LIGHT" : "KOMA_DARK");
            }
            if (node.has("language") && node.get("language").isTextual()) {
                String lang = node.get("language").asText();
                s.setLanguage("fa".equalsIgnoreCase(lang) ? "fa-IR" : "en-US");
            }
            if (node.has("defaultMinRamMb") && node.get("defaultMinRamMb").isInt()) {
                s.setDefaultMinMemoryMb(node.get("defaultMinRamMb").asInt());
            }
            if (node.has("defaultRamMb") && node.get("defaultRamMb").isInt()) {
                s.setDefaultMaxMemoryMb(node.get("defaultRamMb").asInt());
            }
            if (node.has("defaultMcDir") && node.get("defaultMcDir").isTextual()) {
                String dir = node.get("defaultMcDir").asText().trim();
                String lower = dir.toLowerCase(java.util.Locale.ROOT).replace('/', '\\');
                if (!dir.isBlank() && !lower.startsWith("c:\\users\\player")) {
                    s.setDefaultMcDir(dir);
                }
            }
            if (node.has("downloadConcurrency") && node.get("downloadConcurrency").isInt()) {
                s.setDownloadConcurrency(node.get("downloadConcurrency").asInt());
            }
            if (node.has("downloadRetryCount") && node.get("downloadRetryCount").isInt()) {
                s.setDownloadRetryCount(node.get("downloadRetryCount").asInt());
            }
            if (node.has("bandwidthLimitMbps") && node.get("bandwidthLimitMbps").isInt()) {
                s.setBandwidthLimitMbps(node.get("bandwidthLimitMbps").asInt());
            }
            if (node.has("confirmBeforeDelete") && node.get("confirmBeforeDelete").isBoolean()) {
                s.setConfirmBeforeDelete(node.get("confirmBeforeDelete").asBoolean());
            }
            if (node.has("minimizeToTray") && node.get("minimizeToTray").isBoolean()) {
                s.setMinimizeToTray(node.get("minimizeToTray").asBoolean());
            }
            if (node.has("autoUpdates") && node.get("autoUpdates").isBoolean()) {
                s.setCheckForUpdatesOnStartup(node.get("autoUpdates").asBoolean());
            }
            if (node.has("debugLogging") && node.get("debugLogging").isBoolean()) {
                s.setDebugLogging(node.get("debugLogging").asBoolean());
            }
            if (node.has("gcType") && node.get("gcType").isTextual()) {
                s.setGcType(node.get("gcType").asText());
            }
            if (node.has("vsync") && node.get("vsync").isBoolean()) {
                s.setVsync(node.get("vsync").asBoolean());
            }
            if (node.has("fpsLimit") && node.get("fpsLimit").isInt()) {
                s.setFpsLimit(node.get("fpsLimit").asInt());
            }
            if (node.has("showConsoleOnLaunch") && node.get("showConsoleOnLaunch").isBoolean()) {
                s.setShowConsoleOnLaunch(node.get("showConsoleOnLaunch").asBoolean());
            }
            if (node.has("msClientId") && node.get("msClientId").isTextual()) {
                s.setMsClientId(node.get("msClientId").asText());
            }
            if (node.has("updateManifestUrl") && node.get("updateManifestUrl").isTextual()) {
                s.setUpdateManifestUrl(node.get("updateManifestUrl").asText());
            }
            if (node.has("updateStatusUrl") && node.get("updateStatusUrl").isTextual()) {
                s.setUpdateStatusUrl(node.get("updateStatusUrl").asText());
            }
            if (node.has("developerMode") && node.get("developerMode").isBoolean()) {
                s.setDeveloperMode(node.get("developerMode").asBoolean());
            }
            launcherService.getDownloadManager().configure(s.getDownloadRetryCount(), s.getBandwidthLimitMbps());
            launcherService.getDownloadManager().setConcurrency(s.getDownloadConcurrency());
            context.getSettingsManager().save();
            return true;
        } catch (Exception e) {
            context.getLogManager().warn("WebBridge", "Rejected invalid settings patch");
            return false;
        }
    }

    // --- Real Java Detection, Testing, and Adoptium Download ---

    public String detectJava() {
        List<LauncherData.JavaRuntime> detected = JavaDetector.detectInstalledRuntimes(
            context.getAppPaths().getRuntimesDirectory()
        );
        List<LauncherData.JavaRuntime> custom = launcherService.getData().javaRuntimes.stream()
            .filter(j -> "Custom".equalsIgnoreCase(j.vendor))
            .toList();
        launcherService.getData().javaRuntimes.clear();
        launcherService.getData().javaRuntimes.addAll(detected);
        for (LauncherData.JavaRuntime c : custom) {
            boolean dup = launcherService.getData().javaRuntimes.stream()
                .anyMatch(d -> d.path.equalsIgnoreCase(c.path));
            if (!dup) launcherService.getData().javaRuntimes.add(c);
        }
        launcherService.save();
        return JsonUtils.toJson(launcherService.getData().javaRuntimes);
    }

    public String testJavaRuntime(String path) {
        if (path == null || path.isBlank() || path.length() > 512) {
            return JsonUtils.toJson(Map.of("ok", false, "output", "Invalid Java path"));
        }
        JavaDetector.JavaProbeResult probe = JavaDetector.probeRuntime(path.trim());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", probe.ok());
        out.put("version", probe.version());
        out.put("major", probe.major());
        out.put("vendor", probe.vendor());
        out.put("arch", probe.arch());
        out.put("output", probe.rawOutput());
        return JsonUtils.toJson(out);
    }

    public boolean installManagedJava(int major) {
        if (major != 8 && major != 17 && major != 21) return false;
        String dlId = "java-dl-" + major + "-" + System.currentTimeMillis();
        emitEvent("download-updated", Map.of(
            "id", dlId, "title", "Eclipse Temurin " + major + " LTS (JRE)",
            "category", "Java Runtime", "source", "Adoptium API v3",
            "progress", 5, "status", "Downloading", "sizeMb", 48.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", ""
        ));
        Thread.ofVirtual().name("koma-java-dl-" + major).start(() -> {
            try {
                LauncherData.JavaRuntime installed = launcherService.getInstaller().installManagedTemurinJava(
                    major,
                    new AtomicBoolean(false),
                    (stage, pct) -> emitEvent("download-updated", Map.of(
                        "id", dlId, "title", stage,
                        "category", "Java Runtime", "source", "Adoptium API v3",
                        "progress", pct, "status", pct >= 100 ? "Completed" : "Downloading",
                        "sizeMb", 48.0, "downloadedMb", Math.round(48.0 * pct) / 100.0, "speedMbps", 0.0, "sha1", ""
                    ))
                );
                launcherService.getData().javaRuntimes.add(installed);
                launcherService.save();
                emitEvent("java-installed", installed);
                emitEvent("download-completed", Map.of("title", installed.name, "category", "Java Runtime"));
                context.getNotificationManager().show("Java Installed", installed.name + " (" + installed.version + ")", NotificationManager.Type.SUCCESS);
            } catch (Exception ex) {
                emitEvent("download-failed", Map.of("id", dlId, "title", "Eclipse Temurin " + major, "error", String.valueOf(ex.getMessage())));
                context.getNotificationManager().show("Java Install Failed", String.valueOf(ex.getMessage()), NotificationManager.Type.ERROR);
            }
        });
        return true;
    }

    // --- Real Installations & Disk Usage ---

    public String getInstallations() {
        return JsonUtils.toJson(launcherService.getData().installations);
    }

    public boolean saveInstallation(String json) {
        if (json == null || json.length() > 16_384) return false;
        try {
            LauncherData.Installation incoming = JsonUtils.fromJson(json, LauncherData.Installation.class);
            if (incoming == null || incoming.id == null || incoming.id.isBlank()) return false;
            launcherService.sanitizeInstallationPath(incoming);
            List<LauncherData.Installation> list = launcherService.getData().installations;
            boolean updated = false;
            for (int i = 0; i < list.size(); i++) {
                if (list.get(i).id.equals(incoming.id)) {
                    list.set(i, incoming);
                    updated = true;
                    break;
                }
            }
            if (!updated) list.add(0, incoming);
            launcherService.save();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean deleteInstallation(String id) {
        if (id == null || id.isBlank()) return false;
        List<LauncherData.Installation> list = launcherService.getData().installations;
        boolean removed = list.removeIf(i -> i.id.equals(id));
        if (removed) {
            if (id.equals(launcherService.getData().selectedInstallationId)) {
                launcherService.getData().selectedInstallationId = list.isEmpty() ? "" : list.get(0).id;
            }
            launcherService.save();
        }
        return removed;
    }

    public void selectInstallation(String id) {
        if (id != null && !id.isBlank()) {
            launcherService.getData().selectedInstallationId = id;
            launcherService.save();
        }
    }

    public String getRealDiskUsage(String installationId) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        return JsonUtils.toJson(launcherService.calculateRealDiskUsage(inst));
    }

    // --- Real Version Manifest & Loader Resolution ---

    public String fetchMinecraftVersions() {
        return JsonUtils.toJson(launcherService.getApiClient().fetchVersions());
    }

    public String getLoaderVersions(String loader, String mcVersion) {
        return JsonUtils.toJson(launcherService.getInstaller().fetchLoaderVersions(loader, mcVersion));
    }

    public boolean installMinecraftVersion(String versionId, String loader, String loaderVersion) {
        if (versionId == null || versionId.isBlank()) return false;
        String dlId = "mc-ver-" + versionId + "-" + System.currentTimeMillis();
        String safeLoader = sanitizeShort(loader, "Vanilla");
        AtomicBoolean cancelFlag = new AtomicBoolean(false);
        activeJobCancels.put(dlId, cancelFlag);
        emitEvent("download-updated", Map.of(
            "id", dlId, "title", "Minecraft " + versionId + " (" + safeLoader + ") — Preparing…",
            "category", "Version", "source", "Mojang Piston Meta",
            "progress", 1, "status", "Downloading",
            "sizeMb", 0.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", ""
        ));
        Thread.ofVirtual().name("koma-mc-install-" + versionId).start(() -> {
            try {
                int concurrency = context.getSettingsManager().getSettings().getDownloadConcurrency();
                launcherService.getInstaller().ensureInstalled(
                    versionId.trim(),
                    safeLoader,
                    loaderVersion,
                    concurrency,
                    cancelFlag,
                    (stage, pct) -> {
                        if (cancelFlag.get()) return;
                        emitEvent("download-updated", Map.of(
                            "id", dlId, "title", "Minecraft " + versionId + " (" + safeLoader + ") — " + stage,
                            "category", "Version", "source", "Mojang Piston Meta",
                            "progress", pct, "status", pct >= 100 ? "Completed" : "Downloading",
                            "sizeMb", 0.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", ""
                        ));
                    }
                );
                if (cancelFlag.get()) {
                    emitEvent("download-updated", Map.of(
                        "id", dlId, "title", "Minecraft " + versionId + " (" + safeLoader + ")",
                        "category", "Version", "source", "Mojang Piston Meta",
                        "progress", 0, "status", "Cancelled",
                        "sizeMb", 0.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", ""
                    ));
                    return;
                }
                emitEvent("download-completed", Map.of("title", "Minecraft " + versionId, "category", "Version"));
                emitEvent("version-installed", Map.of("versionId", versionId, "loader", safeLoader));
                context.getNotificationManager().show("Version Ready", "Minecraft " + versionId + " (" + safeLoader + ") verified.", NotificationManager.Type.SUCCESS);
            } catch (InterruptedException ie) {
                emitEvent("download-updated", Map.of(
                    "id", dlId, "title", "Minecraft " + versionId + " (" + safeLoader + ")",
                    "category", "Version", "source", "Mojang Piston Meta",
                    "progress", 0, "status", "Cancelled",
                    "sizeMb", 0.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", ""
                ));
                context.getNotificationManager().show("Download Cancelled", "Minecraft " + versionId + " download cancelled.", NotificationManager.Type.INFO);
            } catch (Exception ex) {
                if (cancelFlag.get()) {
                    emitEvent("download-updated", Map.of(
                        "id", dlId, "title", "Minecraft " + versionId + " (" + safeLoader + ")",
                        "category", "Version", "source", "Mojang Piston Meta",
                        "progress", 0, "status", "Cancelled",
                        "sizeMb", 0.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", ""
                    ));
                } else {
                    emitEvent("download-failed", Map.of("id", dlId, "title", "Minecraft " + versionId, "error", String.valueOf(ex.getMessage())));
                    context.getNotificationManager().show("Install Failed", String.valueOf(ex.getMessage()), NotificationManager.Type.ERROR);
                }
            } finally {
                activeJobCancels.remove(dlId);
            }
        });
        return true;
    }

    // --- Real Modrinth Download, SHA Verification, .mrpack Install, & Disk Content Scan ---

    public boolean installModrinthProject(String projectId, String kind, String installationId) {
        return startModrinthInstall(projectId, kind, installationId, null);
    }

    public boolean installModrinthProjectVersion(String projectId, String kind, String installationId, String versionId) {
        return startModrinthInstall(projectId, kind, installationId, versionId);
    }

    private boolean startModrinthInstall(String projectId, String kind, String installationId, String preferredVersionId) {
        if (projectId == null || projectId.isBlank()) return false;
        final String safeKind = sanitizeShort(kind, "mod");
        final boolean isModpack = "modpack".equalsIgnoreCase(safeKind);

        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (!isModpack && inst == null) {
            emitEvent("download-failed", Map.of("title", projectId, "error", "Create an installation profile first."));
            return false;
        }
        if (inst != null) {
            launcherService.sanitizeInstallationPath(inst);
        }
        final LauncherData.Installation targetInst = inst;
        final String safeVersionId = (preferredVersionId == null || preferredVersionId.isBlank()) ? null : preferredVersionId.trim();

        Thread.ofVirtual().name("koma-modrinth-" + projectId).start(() -> {
            try {
                // For modpacks, always resolve the pack's own latest compatible release (not locked to an unrelated profile)
                LauncherData.ModrinthFile mf = launcherService.getApiClient().resolveBestModrinthFile(
                    projectId.trim(),
                    safeKind,
                    isModpack ? "" : targetInst.minecraftVersion,
                    isModpack ? "" : targetInst.loader,
                    safeVersionId
                );
                String hashAlg = (mf.sha512 != null && !mf.sha512.isBlank()) ? "SHA-512" : "SHA-1";
                String expectedHash = (mf.sha512 != null && !mf.sha512.isBlank()) ? mf.sha512 : mf.sha1;
                String dlId = "mr-" + mf.versionId + "-" + System.currentTimeMillis();

                if (isModpack && mf.fileName.toLowerCase().endsWith(".mrpack")) {
                    Path instancesRoot = context.getAppPaths().getInstancesDirectory().toAbsolutePath().normalize();
                    Path cacheDir = instancesRoot.resolve(".mrpack-cache");
                    Files.createDirectories(cacheDir);
                    Path mrpackFile = FileUtils.resolveSafe(cacheDir, mf.fileName);

                    launcherService.getDownloadManager().enqueue(
                        new RealDownloadManager.DownloadSpec(
                            dlId,
                            mf.fileName,
                            "Modpack",
                            "Modrinth API v2",
                            mf.url,
                            mrpackFile,
                            mf.sizeBytes,
                            hashAlg,
                            expectedHash
                        ),
                        () -> {
                            try {
                                MojangAndModrinthClient.MrpackMetadata meta =
                                    launcherService.getApiClient().readMrpackMetadata(mrpackFile);

                                String slug = meta.name.toLowerCase()
                                    .replaceAll("[^a-z0-9]+", "-")
                                    .replaceAll("^-+|-+$", "");
                                if (slug.isEmpty()) slug = "modpack";
                                Path newInstanceDir = FileUtils.resolveSafe(instancesRoot, slug);
                                int suffix = 2;
                                while (Files.exists(newInstanceDir)) {
                                    newInstanceDir = FileUtils.resolveSafe(instancesRoot, slug + "-" + suffix++);
                                }
                                Files.createDirectories(newInstanceDir);

                                String extractId = dlId + "-extract";
                                AtomicBoolean extractCancel = new AtomicBoolean(false);
                                activeJobCancels.put(extractId, extractCancel);
                                try {
                                    launcherService.getApiClient().installMrpack(
                                        mrpackFile,
                                        newInstanceDir,
                                        launcherService.getDownloadManager(),
                                        (msg, pct, doneBytes, totalBytes, speedMbps) -> {
                                            if (extractCancel.get()) return;
                                            double sizeMb = totalBytes > 0 ? Math.round((totalBytes / (1024.0 * 1024.0)) * 100.0) / 100.0 : 0.0;
                                            double doneMb = doneBytes > 0 ? Math.round((doneBytes / (1024.0 * 1024.0)) * 100.0) / 100.0 : 0.0;
                                            emitEvent("download-updated", Map.of(
                                                "id", extractId, "title", meta.name + " · " + msg, "category", "Modpack",
                                                "source", "Modrinth .mrpack", "progress", pct,
                                                "status", pct >= 100 ? "Completed" : "Downloading",
                                                "sizeMb", sizeMb, "downloadedMb", doneMb, "speedMbps", speedMbps, "sha1", mf.sha1
                                            ));
                                        },
                                        extractCancel
                                    );
                                } finally {
                                    activeJobCancels.remove(extractId);
                                }

                                if (extractCancel.get()) {
                                    try { FileUtils.deleteRecursively(newInstanceDir); } catch (IOException ignored) {}
                                    try { Files.deleteIfExists(mrpackFile); } catch (IOException ignored) {}
                                    emitEvent("download-updated", Map.of(
                                        "id", extractId, "title", meta.name, "category", "Modpack",
                                        "source", "Modrinth .mrpack", "progress", 0, "status", "Cancelled",
                                        "sizeMb", 0.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", mf.sha1
                                    ));
                                    return;
                                }

                                String javaId = launcherService.getData().javaRuntimes.isEmpty()
                                    ? ""
                                    : launcherService.getData().javaRuntimes.get(0).id;
                                LauncherSettings appSettings = context.getSettingsManager().getSettings();
                                int minRam = appSettings.getDefaultMinMemoryMb();
                                int maxRam = Math.max(4096, appSettings.getDefaultMaxMemoryMb());
                                String desc = meta.summary.isBlank()
                                    ? ("Modpack " + meta.name + (meta.versionId.isBlank() ? "" : " (" + meta.versionId + ")"))
                                    : meta.summary;
                                LauncherData.Installation newInst = new LauncherData.Installation(
                                    "mp-" + System.currentTimeMillis(),
                                    meta.name,
                                    desc,
                                    meta.minecraftVersion,
                                    meta.loader,
                                    meta.loaderVersion,
                                    newInstanceDir.toString(),
                                    javaId,
                                    minRam,
                                    maxRam,
                                    "-XX:+UseG1GC",
                                    "#10B981",
                                    "Never",
                                    0.0
                                );
                                launcherService.getData().installations.add(0, newInst);
                                launcherService.getData().selectedInstallationId = newInst.id;
                                launcherService.save();

                                try { Files.deleteIfExists(mrpackFile); } catch (IOException ignored) {}

                                emitEvent("installation-created", Map.of("installation", newInst));
                                emitEvent("download-completed", Map.of(
                                    "title", meta.name,
                                    "fileName", mf.fileName,
                                    "kind", "modpack",
                                    "isModpackInstance", true,
                                    "installationId", newInst.id,
                                    "category", "Modpack",
                                    "sha1", mf.sha1,
                                    "versionNumber", mf.versionNumber,
                                    "sizeBytes", mf.sizeBytes
                                ));
                            } catch (InterruptedException ie) {
                                context.getLogManager().info("Modpack", "Cancelled .mrpack install: " + mf.fileName);
                                emitEvent("download-updated", Map.of(
                                    "id", dlId + "-extract", "title", mf.fileName, "category", "Modpack",
                                    "source", "Modrinth .mrpack", "progress", 0, "status", "Cancelled",
                                    "sizeMb", 0.0, "downloadedMb", 0.0, "speedMbps", 0.0, "sha1", mf.sha1
                                ));
                            } catch (Exception ex) {
                                context.getLogManager().warn("Modpack", "Failed installing .mrpack instance: " + ex.getMessage());
                                emitEvent("download-failed", Map.of("id", dlId, "title", mf.fileName, "error", String.valueOf(ex.getMessage())));
                            }
                        },
                        err -> emitEvent("download-failed", Map.of("id", dlId, "title", mf.fileName, "error", err))
                    );
                    return;
                }

                if (targetInst == null) {
                    emitEvent("download-failed", Map.of("id", dlId, "title", mf.fileName, "error", "Expected a .mrpack modpack file or an active installation profile."));
                    return;
                }
                Path gameDir = Path.of(targetInst.gameDir).toAbsolutePath().normalize();
                Path destFolder = MojangAndModrinthClient.resolveContentFolder(gameDir, safeKind);
                Files.createDirectories(destFolder);
                Path targetFile = FileUtils.resolveSafe(destFolder, mf.fileName);

                launcherService.getDownloadManager().enqueue(
                    new RealDownloadManager.DownloadSpec(
                        dlId,
                        mf.fileName,
                        mapCategory(safeKind),
                        "Modrinth API v2",
                        mf.url,
                        targetFile,
                        mf.sizeBytes,
                        hashAlg,
                        expectedHash
                    ),
                    () -> emitEvent("download-completed", Map.of(
                        "title", mf.fileName, "fileName", mf.fileName, "kind", safeKind,
                        "installationId", targetInst.id, "category", mapCategory(safeKind),
                        "sha1", mf.sha1, "versionNumber", mf.versionNumber, "sizeBytes", mf.sizeBytes
                    )),
                    err -> emitEvent("download-failed", Map.of("id", dlId, "title", mf.fileName, "error", err))
                );
            } catch (Exception ex) {
                emitEvent("download-failed", Map.of("title", projectId, "error", String.valueOf(ex.getMessage())));
                context.getNotificationManager().show("Modrinth Error", String.valueOf(ex.getMessage()), NotificationManager.Type.ERROR);
            }
        });
        return true;
    }

    public String scanInstalledContent(String installationId, String kind) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return "[]";
        return JsonUtils.toJson(launcherService.getApiClient().scanContentDirectory(
            Path.of(inst.gameDir), kind, inst.minecraftVersion, inst.loader
        ));
    }

    public boolean toggleContentFile(String installationId, String kind, String fileName, boolean enabled) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return false;
        try {
            launcherService.getApiClient().toggleContentFile(Path.of(inst.gameDir), kind, fileName, enabled);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    public boolean deleteContentFile(String installationId, String kind, String fileName) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return false;
        try {
            return launcherService.getApiClient().deleteContentFile(Path.of(inst.gameDir), kind, fileName);
        } catch (IOException e) {
            return false;
        }
    }

    public String listKomaMods(String installationId) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return "[]";
        return JsonUtils.toJson(launcherService.getInstaller().listKomaModsForInstance(
            Path.of(inst.gameDir), inst.minecraftVersion, inst.loader
        ));
    }

    public boolean installKomaMod(String installationId, String modId) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null || modId == null || modId.isBlank()) return false;
        boolean ok = launcherService.getInstaller().installBundledKomaMod(
            Path.of(inst.gameDir), inst.minecraftVersion, inst.loader, modId.trim()
        );
        if (ok) {
            emitEvent("content-changed", Map.of("installationId", inst.id, "kind", "mod"));
        }
        return ok;
    }

    public boolean uninstallKomaMod(String installationId, String modId) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null || modId == null || modId.isBlank()) return false;
        boolean ok = launcherService.getInstaller().uninstallBundledKomaMod(
            Path.of(inst.gameDir), modId.trim()
        );
        if (ok) {
            emitEvent("content-changed", Map.of("installationId", inst.id, "kind", "mod"));
        }
        return ok;
    }

    // --- Real Download Queue Controls ---

    public String getDownloads() {
        return JsonUtils.toJson(launcherService.getDownloads());
    }

    public boolean startDownload(String title, String category, String source, double sizeMb) {
        // Backward-compatible overload: inform frontend to use real URL endpoints
        context.getLogManager().info("Downloads", "Queued metadata notice for " + sanitizeShort(title, "item"));
        return false;
    }

    public boolean pauseDownload(String id) {
        return launcherService.getDownloadManager().pause(id);
    }

    public boolean resumeDownload(String id) {
        return launcherService.getDownloadManager().resume(id);
    }

    public boolean cancelDownload(String id) {
        if (id == null || id.isBlank()) return false;
        boolean cancelled = launcherService.getDownloadManager().cancel(id);
        AtomicBoolean jobFlag = activeJobCancels.get(id);
        if (jobFlag != null) {
            jobFlag.set(true);
            emitEvent("download-updated", Map.of(
                "id", id,
                "status", "Cancelled",
                "speedMbps", 0.0
            ));
            cancelled = true;
        }
        return cancelled;
    }

    public void clearCompletedDownloads() {
        Platform.runLater(() ->
            launcherService.getDownloads().removeIf(d ->
                "Completed".equalsIgnoreCase(d.status) || "Cancelled".equalsIgnoreCase(d.status)
            )
        );
    }

    // --- Real Accounts & Microsoft Device Code OAuth 2.0 ---

    public String getAccounts() {
        return JsonUtils.toJson(launcherService.getData().accounts);
    }

    public String createOfflineAccount(String username) {
        LauncherData.AccountProfile profile = launcherService.getAuthService().createOfflineAccount(username);
        launcherService.getData().accounts.add(profile);
        launcherService.getData().activeAccountId = profile.id;
        launcherService.save();
        return JsonUtils.toJson(profile);
    }

    public boolean startMicrosoftLogin(String optionalClientId) {
        String clientId = (optionalClientId != null && !optionalClientId.isBlank())
            ? optionalClientId.trim()
            : resolveMsClientId();
        launcherService.getAuthService().startDeviceCodeLogin(clientId, new MicrosoftAuthService.DeviceAuthListener() {
            @Override
            public void onDeviceCode(String userCode, String verificationUri, int expiresInSec) {
                emitEvent("ms-auth-code", Map.of(
                    "userCode", userCode,
                    "verificationUri", verificationUri,
                    "expiresInSec", expiresInSec
                ));
            }

            @Override
            public void onSuccess(LauncherData.AccountProfile profile) {
                launcherService.getData().accounts.removeIf(a -> a.id.equals(profile.id));
                launcherService.getData().accounts.add(profile);
                launcherService.getData().activeAccountId = profile.id;
                launcherService.save();
                emitEvent("ms-auth-success", profile);
                context.getNotificationManager().show("Microsoft Signed In", "Welcome, " + profile.username, NotificationManager.Type.SUCCESS);
            }

            @Override
            public void onError(String message) {
                emitEvent("ms-auth-error", Map.of("message", message));
                context.getNotificationManager().show("Sign-In Failed", message, NotificationManager.Type.ERROR);
            }
        });
        return true;
    }

    public void cancelMicrosoftLogin() {
        launcherService.getAuthService().cancelPendingLogin();
    }

    public void setActiveAccount(String id) {
        if (id != null && !id.isBlank()) {
            launcherService.getData().activeAccountId = id;
            launcherService.save();
        }
    }

    public boolean removeAccount(String id) {
        launcherService.getAuthService().removeTokens(id);
        List<LauncherData.AccountProfile> list = launcherService.getData().accounts;
        boolean removed = list.removeIf(a -> a.id.equals(id));
        if (removed) {
            if (id.equals(launcherService.getData().activeAccountId)) {
                launcherService.getData().activeAccountId = list.isEmpty() ? "" : list.get(0).id;
            }
            launcherService.save();
        }
        return removed;
    }

    // --- Real Minecraft Server List Ping (SLP TCP) ---

    public String getServers() {
        return JsonUtils.toJson(launcherService.getData().servers);
    }

    public String pingServer(String address) {
        MinecraftServerPinger.PingResult result = MinecraftServerPinger.ping(address);
        // Update stored entry if present
        for (LauncherData.ServerEntry srv : launcherService.getData().servers) {
            if (srv.address.equalsIgnoreCase(address)) {
                srv.online = result.online();
                srv.playersOnline = result.playersOnline();
                srv.playersMax = result.playersMax();
                srv.latencyMs = result.latencyMs();
                srv.motd = result.motd();
                srv.serverVersion = result.serverVersion();
                launcherService.save();
                break;
            }
        }
        return JsonUtils.toJson(result);
    }

    public boolean saveServer(String json) {
        try {
            LauncherData.ServerEntry srv = JsonUtils.fromJson(json, LauncherData.ServerEntry.class);
            if (srv == null || srv.address == null || srv.address.isBlank()) return false;
            launcherService.getData().servers.removeIf(s -> s.id.equals(srv.id));
            launcherService.getData().servers.add(0, srv);
            launcherService.save();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean deleteServer(String id) {
        boolean removed = launcherService.getData().servers.removeIf(s -> s.id.equals(id));
        if (removed) launcherService.save();
        return removed;
    }

    // --- Real Worlds Scanner & ZIP Backup/Restore ---

    public String getWorlds() {
        LauncherData.Installation inst = launcherService.getSelectedInstallation();
        if (inst == null) return "[]";
        if (launcherService.sanitizeInstallationPath(inst)) {
            launcherService.save();
        }
        return JsonUtils.toJson(launcherService.getWorldManager().scanWorlds(Path.of(inst.gameDir), inst.minecraftVersion));
    }

    public String scanWorlds(String installationId) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return "[]";
        if (launcherService.sanitizeInstallationPath(inst)) {
            launcherService.save();
        }
        return JsonUtils.toJson(launcherService.getWorldManager().scanWorlds(Path.of(inst.gameDir), inst.minecraftVersion));
    }

    public String backupWorld(String installationId, String worldFolderName) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return JsonUtils.toJson(Map.of("ok", false, "error", "No installation selected"));
        if (launcherService.sanitizeInstallationPath(inst)) {
            launcherService.save();
        }
        try {
            String backupName = launcherService.getWorldManager().createBackup(Path.of(inst.gameDir), worldFolderName);
            context.getNotificationManager().show("Backup Created", backupName, NotificationManager.Type.SUCCESS);
            return JsonUtils.toJson(Map.of("ok", true, "backup", backupName));
        } catch (IOException e) {
            return JsonUtils.toJson(Map.of("ok", false, "error", String.valueOf(e.getMessage())));
        }
    }

    public String restoreWorldBackup(String installationId, String worldFolderName, String backupFileName) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return JsonUtils.toJson(Map.of("ok", false, "error", "No installation selected"));
        if (launcherService.sanitizeInstallationPath(inst)) {
            launcherService.save();
        }
        try {
            launcherService.getWorldManager().restoreBackup(Path.of(inst.gameDir), worldFolderName, backupFileName);
            context.getNotificationManager().show("Backup Restored", worldFolderName, NotificationManager.Type.SUCCESS);
            return JsonUtils.toJson(Map.of("ok", true));
        } catch (IOException e) {
            return JsonUtils.toJson(Map.of("ok", false, "error", String.valueOf(e.getMessage())));
        }
    }

    public boolean deleteWorld(String installationId, String worldFolderName) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) return false;
        if (launcherService.sanitizeInstallationPath(inst)) {
            launcherService.save();
        }
        try {
            return launcherService.getWorldManager().deleteWorld(Path.of(inst.gameDir), worldFolderName);
        } catch (IOException e) {
            return false;
        }
    }

    // --- Skins & Folders ---

    public String getSkins() {
        return JsonUtils.toJson(launcherService.getData().skins);
    }

    public boolean saveSkin(String json) {
        if (json == null || json.length() > 1_048_576) return false;
        try {
            LauncherData.SkinEntry incoming = JsonUtils.fromJson(json, LauncherData.SkinEntry.class);
            if (incoming == null || incoming.id == null || incoming.id.isBlank()) return false;
            List<LauncherData.SkinEntry> list = launcherService.getData().skins;
            if (incoming.active) {
                for (LauncherData.SkinEntry s : list) s.active = false;
            }
            list.removeIf(s -> s.id.equals(incoming.id));
            list.add(incoming);
            launcherService.save();
            return true;
        } catch (Exception e) {
            context.getLogManager().warn("WebBridge", "Failed to persist skin: " + e.getMessage());
            return false;
        }
    }

    public boolean setActiveSkin(String id) {
        if (id == null || id.isBlank()) return false;
        List<LauncherData.SkinEntry> list = launcherService.getData().skins;
        boolean found = false;
        for (LauncherData.SkinEntry s : list) {
            boolean match = id.equals(s.id);
            s.active = match;
            if (match) found = true;
        }
        if (found) launcherService.save();
        return found;
    }

    public boolean deleteSkin(String id) {
        if (id == null || id.isBlank()) return false;
        List<LauncherData.SkinEntry> list = launcherService.getData().skins;
        boolean removed = list.removeIf(s -> s.id.equals(id));
        if (removed) {
            if (!list.isEmpty() && list.stream().noneMatch(s -> s.active)) {
                list.get(0).active = true;
            }
            launcherService.save();
        }
        return removed;
    }

    // --- KOMA Clothes (Cosmetic Profiles keyed by Player UUID) ---

    public String getCosmeticsDirectory() {
        try {
            Path dir = context.getAppPaths().getDataRoot().resolve("koma-cosmetics").toAbsolutePath().normalize();
            Files.createDirectories(dir);
            return dir.toString();
        } catch (IOException e) {
            return "";
        }
    }

    public String getCosmeticProfile(String playerUuid) {
        String safe = sanitizeUuidFileName(playerUuid);
        if (safe.isEmpty()) return "";
        try {
            Path file = context.getAppPaths().getDataRoot().resolve("koma-cosmetics").resolve(safe + ".json");
            if (Files.isRegularFile(file)) {
                return Files.readString(file);
            }
        } catch (IOException ignored) {
        }
        String fromDb = launcherService.getData().cosmeticProfiles.get(safe);
        return fromDb != null ? fromDb : "";
    }

    public boolean saveCosmeticProfile(String playerUuid, String json) {
        String safe = sanitizeUuidFileName(playerUuid);
        if (safe.isEmpty() || json == null || json.isBlank() || json.length() > 16_777_216) {
            return false;
        }
        try {
            Path dir = context.getAppPaths().getDataRoot().resolve("koma-cosmetics").toAbsolutePath().normalize();
            Files.createDirectories(dir);
            Path target = dir.resolve(safe + ".json");
            Path tmp = dir.resolve(safe + ".json.tmp");
            Files.writeString(tmp, json);
            try {
                Files.move(tmp, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException atomicFallback) {
                Files.move(tmp, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
            // Store compact reference in LauncherData (avoid bloating SQLite with multi-MB GLB blobs)
            if (json.length() <= 512_000) {
                launcherService.getData().cosmeticProfiles.put(safe, json);
                launcherService.save();
            }
            return true;
        } catch (Exception e) {
            context.getLogManager().warn("WebBridge", "Failed to save cosmetic profile: " + e.getMessage());
            return false;
        }
    }

    // --- Local Once-Only Cosmetic Asset Cache (koma-cosmetics/assets) ---

    private static final long MAX_COSMETIC_ASSET_BYTES = 8L * 1024L * 1024L;

    private Path getCosmeticAssetsDirectory() throws IOException {
        Path dir = context.getAppPaths().getDataRoot()
            .resolve("koma-cosmetics")
            .resolve("assets")
            .toAbsolutePath()
            .normalize();
        Files.createDirectories(dir);
        return dir;
    }

    private String sanitizeAssetId(String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim().replaceAll("[^a-zA-Z0-9_-]", "_");
        if (cleaned.length() > 96) cleaned = cleaned.substring(0, 96);
        return cleaned;
    }

    private String sanitizeAssetExt(String rawExt, String url) {
        String candidate = rawExt == null ? "" : rawExt.trim().toLowerCase().replace(".", "");
        if (candidate.isEmpty() && url != null) {
            String path = url;
            int qIdx = path.indexOf('?');
            if (qIdx >= 0) path = path.substring(0, qIdx);
            int dotIdx = path.lastIndexOf('.');
            if (dotIdx >= 0 && dotIdx < path.length() - 1) {
                candidate = path.substring(dotIdx + 1).toLowerCase();
            }
        }
        return switch (candidate) {
            case "webp", "png", "jpg", "jpeg", "glb", "gltf", "json" -> candidate;
            default -> "png";
        };
    }

    private String mimeForAssetExt(String ext) {
        return switch (ext == null ? "" : ext.toLowerCase()) {
            case "webp" -> "image/webp";
            case "png" -> "image/png";
            case "jpg", "jpeg" -> "image/jpeg";
            case "glb" -> "model/gltf-binary";
            case "gltf" -> "model/gltf+json";
            case "json" -> "application/json";
            default -> "application/octet-stream";
        };
    }

    private boolean isAllowedCosmeticAssetUrl(String url) {
        if (url == null || url.isBlank()) return false;
        try {
            java.net.URI uri = java.net.URI.create(url.trim());
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            if (host.isEmpty()) return false;
            if ("http".equals(scheme)) {
                return "localhost".equals(host) || "127.0.0.1".equals(host);
            }
            if (!"https".equals(scheme)) return false;
            return host.equals("mahdyuugglandy.github.io")
                || host.endsWith(".github.io")
                || host.endsWith(".githubusercontent.com")
                || host.endsWith(".appwrite.run")
                || host.endsWith(".appwrite.io");
        } catch (Exception e) {
            return false;
        }
    }

    private Path resolveSafeAssetFile(Path assetsDir, String fileName) {
        Path resolved = assetsDir.resolve(fileName).toAbsolutePath().normalize();
        if (!resolved.startsWith(assetsDir)) return null;
        return resolved;
    }

    private Map<String, Map<String, Object>> readCosmeticAssetManifest(Path assetsDir) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        Path manifestFile = assetsDir.resolve("manifest.json");
        if (!Files.isRegularFile(manifestFile)) return out;
        try {
            String raw = Files.readString(manifestFile);
            JsonNode root = JsonUtils.mapper().readTree(raw);
            if (root != null && root.isObject()) {
                var fields = root.fields();
                while (fields.hasNext()) {
                    var entry = fields.next();
                    String pid = sanitizeAssetId(entry.getKey());
                    JsonNode val = entry.getValue();
                    if (pid.isEmpty() || val == null || !val.isObject()) continue;
                    Map<String, Object> meta = new LinkedHashMap<>();
                    meta.put("productId", pid);
                    meta.put("fileName", val.path("fileName").asText(""));
                    meta.put("ext", val.path("ext").asText("png"));
                    meta.put("sourceUrl", val.path("sourceUrl").asText(""));
                    meta.put("sizeBytes", val.path("sizeBytes").asLong(0L));
                    meta.put("updatedAt", val.path("updatedAt").asText(""));
                    out.put(pid, meta);
                }
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    private void writeCosmeticAssetManifest(Path assetsDir, Map<String, Map<String, Object>> manifest) throws IOException {
        Path target = assetsDir.resolve("manifest.json");
        Path tmp = assetsDir.resolve("manifest.json.tmp");
        Files.writeString(tmp, JsonUtils.toJson(manifest));
        try {
            Files.move(tmp, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException atomicFallback) {
            Files.move(tmp, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        }
    }

    public String listCachedCosmeticAssets() {
        try {
            Path assetsDir = getCosmeticAssetsDirectory();
            Map<String, Map<String, Object>> manifest = readCosmeticAssetManifest(assetsDir);
            Map<String, Map<String, Object>> existing = new LinkedHashMap<>();
            for (var entry : manifest.entrySet()) {
                String fileName = String.valueOf(entry.getValue().getOrDefault("fileName", ""));
                Path file = fileName.isEmpty() ? null : resolveSafeAssetFile(assetsDir, fileName);
                if (file != null && Files.isRegularFile(file)) {
                    existing.put(entry.getKey(), entry.getValue());
                }
            }
            return JsonUtils.toJson(existing);
        } catch (Exception e) {
            return "{}";
        }
    }

    private Path ensurePngForWebp(Path assetsDir, String safeId, Path webpFile) {
        if (webpFile == null || !Files.isRegularFile(webpFile)) return null;
        Path pngFile = resolveSafeAssetFile(assetsDir, safeId + ".png");
        if (pngFile == null) return null;
        try {
            if (Files.isRegularFile(pngFile)
                && Files.size(pngFile) > 0
                && Files.getLastModifiedTime(pngFile).compareTo(Files.getLastModifiedTime(webpFile)) >= 0) {
                return pngFile;
            }
            java.awt.image.BufferedImage img = javax.imageio.ImageIO.read(webpFile.toFile());
            if (img == null) {
                context.getLogManager().warn("WebBridge", "No ImageIO WebP decoder returned an image for " + webpFile.getFileName());
                return null;
            }
            Path tmpPng = resolveSafeAssetFile(assetsDir, safeId + ".png.tmp");
            if (tmpPng == null) return null;
            boolean written = javax.imageio.ImageIO.write(img, "png", tmpPng.toFile());
            if (!written || !Files.isRegularFile(tmpPng) || Files.size(tmpPng) == 0) {
                Files.deleteIfExists(tmpPng);
                return null;
            }
            try {
                Files.move(tmpPng, pngFile, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException atomicFallback) {
                Files.move(tmpPng, pngFile, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
            return pngFile;
        } catch (Throwable err) {
            context.getLogManager().warn("WebBridge", "Failed to convert WebP to PNG for " + safeId + ": " + err.getMessage());
            return null;
        }
    }

    public String readCachedCosmeticAsset(String productId) {
        String safeId = sanitizeAssetId(productId);
        if (safeId.isEmpty()) return "";
        try {
            Path assetsDir = getCosmeticAssetsDirectory();
            Map<String, Map<String, Object>> manifest = readCosmeticAssetManifest(assetsDir);
            Map<String, Object> meta = manifest.get(safeId);
            if (meta == null) return "";
            String fileName = String.valueOf(meta.getOrDefault("fileName", ""));
            String ext = String.valueOf(meta.getOrDefault("ext", "png"));
            Path file = resolveSafeAssetFile(assetsDir, fileName);
            if (file == null || !Files.isRegularFile(file)) return "";
            // JavaFX WebView cannot decode image/webp data URLs; serve a cached decoded PNG companion instead.
            if ("webp".equalsIgnoreCase(ext)) {
                Path convertedPng = ensurePngForWebp(assetsDir, safeId, file);
                if (convertedPng != null && Files.isRegularFile(convertedPng)) {
                    file = convertedPng;
                    ext = "png";
                }
            }
            long size = Files.size(file);
            if (size <= 0 || size > MAX_COSMETIC_ASSET_BYTES) return "";
            byte[] bytes = Files.readAllBytes(file);
            String b64 = java.util.Base64.getEncoder().encodeToString(bytes);
            return "data:" + mimeForAssetExt(ext) + ";base64," + b64;
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * Synchronizes local cosmetic asset files against the player's current owned inventory:
     * - Downloads each owned asset ONCE (skips if already present locally with matching sourceUrl).
     * - Deletes any previously cached asset file whose productId is no longer owned.
     */
    public String syncCosmeticInventoryCache(String itemsJson) {
        Map<String, Object> result = new LinkedHashMap<>();
        int downloaded = 0;
        int skipped = 0;
        int removed = 0;
        int failed = 0;

        try {
            Path assetsDir = getCosmeticAssetsDirectory();
            Map<String, Map<String, Object>> manifest = readCosmeticAssetManifest(assetsDir);
            java.util.Set<String> keepIds = new java.util.HashSet<>();

            JsonNode listNode = JsonUtils.mapper().readTree(itemsJson == null || itemsJson.isBlank() ? "[]" : itemsJson);
            java.net.http.HttpClient http = java.net.http.HttpClient.newBuilder()
                .connectTimeout(java.time.Duration.ofSeconds(10))
                .followRedirects(java.net.http.HttpClient.Redirect.NORMAL)
                .build();

            if (listNode != null && listNode.isArray()) {
                for (JsonNode item : listNode) {
                    String safeId = sanitizeAssetId(item.path("productId").asText(""));
                    if (safeId.isEmpty()) continue;
                    keepIds.add(safeId);

                    String url = item.path("url").asText("").trim();
                    if (url.isEmpty()) continue;

                    String ext = sanitizeAssetExt(item.path("ext").asText(""), url);
                    String fileName = safeId + "." + ext;
                    Path target = resolveSafeAssetFile(assetsDir, fileName);
                    if (target == null) {
                        failed++;
                        continue;
                    }

                    Map<String, Object> prev = manifest.get(safeId);
                    boolean alreadyCached = prev != null
                        && url.equals(String.valueOf(prev.getOrDefault("sourceUrl", "")))
                        && fileName.equals(String.valueOf(prev.getOrDefault("fileName", "")))
                        && Files.isRegularFile(target)
                        && Files.size(target) > 0;
                    if (alreadyCached) {
                        if ("webp".equalsIgnoreCase(ext)) {
                            ensurePngForWebp(assetsDir, safeId, target);
                        }
                        skipped++;
                        continue;
                    }

                    if (!isAllowedCosmeticAssetUrl(url)) {
                        failed++;
                        continue;
                    }

                    try {
                        java.net.http.HttpRequest req = java.net.http.HttpRequest.newBuilder()
                            .uri(java.net.URI.create(url))
                            .timeout(java.time.Duration.ofSeconds(20))
                            .header("User-Agent", "KOMA-Launcher/1.0")
                            .GET()
                            .build();
                        java.net.http.HttpResponse<byte[]> resp = http.send(req, java.net.http.HttpResponse.BodyHandlers.ofByteArray());
                        byte[] body = resp.body();
                        if (resp.statusCode() < 200 || resp.statusCode() >= 300 || body == null || body.length == 0 || body.length > MAX_COSMETIC_ASSET_BYTES) {
                            failed++;
                            continue;
                        }
                        // Remove old file if extension changed
                        if (prev != null) {
                            String oldFileName = String.valueOf(prev.getOrDefault("fileName", ""));
                            if (!oldFileName.isEmpty() && !oldFileName.equals(fileName)) {
                                Path oldPath = resolveSafeAssetFile(assetsDir, oldFileName);
                                if (oldPath != null) Files.deleteIfExists(oldPath);
                            }
                        }
                        Path tmp = resolveSafeAssetFile(assetsDir, fileName + ".tmp");
                        if (tmp == null) {
                            failed++;
                            continue;
                        }
                        Files.write(tmp, body);
                        try {
                            Files.move(tmp, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
                        } catch (IOException atomicFallback) {
                            Files.move(tmp, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        }

                        if ("webp".equalsIgnoreCase(ext)) {
                            ensurePngForWebp(assetsDir, safeId, target);
                        }

                        Map<String, Object> meta = new LinkedHashMap<>();
                        meta.put("productId", safeId);
                        meta.put("fileName", fileName);
                        meta.put("ext", ext);
                        meta.put("sourceUrl", url);
                        meta.put("sizeBytes", (long) body.length);
                        meta.put("updatedAt", java.time.Instant.now().toString());
                        manifest.put(safeId, meta);
                        downloaded++;
                    } catch (Exception dlErr) {
                        failed++;
                        context.getLogManager().warn("WebBridge", "Failed to cache cosmetic " + safeId + ": " + dlErr.getMessage());
                    }
                }
            }

            // Delete any cached asset whose productId was removed from inventory
            java.util.List<String> toRemove = new java.util.ArrayList<>();
            for (var entry : manifest.entrySet()) {
                if (!keepIds.contains(entry.getKey())) {
                    String oldFileName = String.valueOf(entry.getValue().getOrDefault("fileName", ""));
                    Path oldPath = oldFileName.isEmpty() ? null : resolveSafeAssetFile(assetsDir, oldFileName);
                    if (oldPath != null && Files.deleteIfExists(oldPath)) {
                        removed++;
                    }
                    Path oldCompanionPng = resolveSafeAssetFile(assetsDir, entry.getKey() + ".png");
                    if (oldCompanionPng != null && !oldCompanionPng.equals(oldPath)) {
                        Files.deleteIfExists(oldCompanionPng);
                    }
                    toRemove.add(entry.getKey());
                }
            }
            for (String id : toRemove) manifest.remove(id);

            // Also prune any orphan files not referenced by manifest.json (keep companion .png for .webp assets)
            java.util.Set<String> validFiles = new java.util.HashSet<>();
            validFiles.add("manifest.json");
            for (var entry : manifest.entrySet()) {
                Map<String, Object> meta = entry.getValue();
                validFiles.add(String.valueOf(meta.getOrDefault("fileName", "")));
                String entryExt = String.valueOf(meta.getOrDefault("ext", ""));
                if ("webp".equalsIgnoreCase(entryExt)) {
                    validFiles.add(entry.getKey() + ".png");
                }
            }
            try (var stream = Files.list(assetsDir)) {
                for (Path p : stream.toList()) {
                    if (Files.isRegularFile(p) && !validFiles.contains(p.getFileName().toString())) {
                        if (Files.deleteIfExists(p)) removed++;
                    }
                }
            }

            writeCosmeticAssetManifest(assetsDir, manifest);
            result.put("ok", true);
            result.put("dir", assetsDir.toString());
            result.put("downloaded", downloaded);
            result.put("skipped", skipped);
            result.put("removed", removed);
            result.put("failed", failed);
            result.put("assets", manifest);
        } catch (Exception e) {
            result.put("ok", false);
            result.put("error", e.getMessage() != null ? e.getMessage() : "Cache sync failed");
            result.put("downloaded", downloaded);
            result.put("skipped", skipped);
            result.put("removed", removed);
            result.put("failed", failed);
        }
        return JsonUtils.toJson(result);
    }

    private String sanitizeUuidFileName(String uuid) {
        if (uuid == null) return "";
        return uuid.trim().toLowerCase().replaceAll("[^a-z0-9-]", "");
    }

    public boolean openFolder(String installationId, String subFolder) {
        try {
            LauncherData.Installation inst = findInstallation(installationId);
            if (inst == null) inst = launcherService.getSelectedInstallation();
            Path base = inst != null
                ? Path.of(inst.gameDir).toAbsolutePath().normalize()
                : context.getAppPaths().getInstancesDirectory();
            Path target = switch (subFolder == null ? "" : subFolder.toLowerCase()) {
                case "mods" -> base.resolve("mods");
                case "saves", "worlds" -> base.resolve("saves");
                case "resourcepacks" -> base.resolve("resourcepacks");
                case "shaderpacks" -> base.resolve("shaderpacks");
                case "cosmetics" -> context.getAppPaths().getDataRoot().resolve("koma-cosmetics");
                case "backups" -> context.getAppPaths().getBackupsDirectory();
                case "logs" -> context.getAppPaths().getLogsDirectory();
                default -> base;
            };
            Files.createDirectories(target);
            if (Desktop.isDesktopSupported()) {
                Desktop.getDesktop().open(target.toFile());
                return true;
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    // --- Real Minecraft Launching (ProcessBuilder) ---

    public String getLaunchState() {
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("launching", launcherService.getProcessRunner().isLaunching());
        state.put("running", launcherService.getProcessRunner().isRunning());
        state.put("status", launcherService.getProcessRunner().getStatus());
        state.put("pid", launcherService.getProcessRunner().getPid());
        state.put("lastCommand", launcherService.getProcessRunner().getLastCommand());
        return JsonUtils.toJson(state);
    }

    public String launchMinecraft(String installationId) {
        LauncherData.Installation inst = findInstallation(installationId);
        if (inst == null) inst = launcherService.getSelectedInstallation();
        if (inst == null) {
            emitEvent("launch-failed", Map.of("reason", "Create an installation profile before launching."));
            return "";
        }
        final LauncherData.Installation target = inst;
        if (launcherService.sanitizeInstallationPath(target)) {
            launcherService.save();
        }
        LauncherData.JavaRuntime java = launcherService.getJavaFor(target);
        if (java == null) {
            emitEvent("launch-failed", Map.of("reason", "No Java runtime found. Install Java 8, 17, 21, or 25 in Java Manager."));
            return "";
        }
        LauncherData.AccountProfile acc = launcherService.getActiveAccount();
        if (acc == null) {
            emitEvent("launch-failed", Map.of("reason", "No account selected. Add an offline or Microsoft account first."));
            return "";
        }
        String accessToken = launcherService.getAuthService().getAccessToken(acc.id);
        LauncherSettings settings = context.getSettingsManager().getSettings();

        launcherService.getProcessRunner().launchAsync(
            target,
            java,
            launcherService.getData().javaRuntimes,
            acc,
            accessToken,
            settings,
            new MinecraftProcessRunner.LaunchEvents() {
                @Override
                public void onStage(String stage, int progress) {
                    launcherService.launching = true;
                    launcherService.launchStatus = stage;
                    emitEvent("launch-stage", Map.of(
                        "stage", stage, "progress", progress, "installation", target.name
                    ));
                }

                @Override
                public void onStarted(long pid, String redactedCommand) {
                    launcherService.launching = false;
                    launcherService.running = true;
                    launcherService.lastCommand = redactedCommand;
                    launcherService.launchStatus = "Running " + target.name;
                    target.lastPlayed = "Today, " + LauncherService.nowTime().substring(0, 5);
                    launcherService.save();
                    emitEvent("launch-stage", Map.of(
                        "stage", "Running " + target.name + " (PID " + pid + ")",
                        "progress", 100, "running", true, "pid", pid, "command", redactedCommand
                    ));
                }

                @Override
                public void onLogLine(String level, String line) {
                    emitEvent("game-log", Map.of("level", level, "source", "Minecraft", "message", line));
                }

                @Override
                public void onExited(int exitCode, double sessionHours) {
                    launcherService.launching = false;
                    launcherService.running = false;
                    launcherService.launchStatus = "Ready";
                    target.playTimeHours = Math.round((target.playTimeHours + sessionHours) * 100.0) / 100.0;
                    launcherService.save();
                    emitEvent("launch-exited", Map.of(
                        "exitCode", exitCode,
                        "sessionHours", sessionHours,
                        "totalPlayTimeHours", target.playTimeHours,
                        "installationId", target.id
                    ));
                }

                @Override
                public void onFailed(String reason) {
                    launcherService.launching = false;
                    launcherService.running = false;
                    launcherService.launchStatus = "Ready";
                    emitEvent("launch-failed", Map.of("reason", reason));
                    context.getNotificationManager().show("Launch Failed", reason, NotificationManager.Type.ERROR);
                }
            }
        );
        return launcherService.buildLaunchCommand(target);
    }

    public void stopMinecraft() {
        launcherService.getProcessRunner().stop();
        launcherService.launching = false;
        launcherService.running = false;
        launcherService.launchStatus = "Ready";
        emitEvent("launch-stopped", Map.of("status", "Ready"));
    }

    public void showNotification(String title, String message, String type) {
        String safeTitle = sanitizeShort(title, "KOMA Launcher");
        String safeMsg = message == null ? "" : (message.length() > 300 ? message.substring(0, 300) : message);
        NotificationManager.Type notifType = switch (type == null ? "" : type.toLowerCase()) {
            case "success" -> NotificationManager.Type.SUCCESS;
            case "warning" -> NotificationManager.Type.WARNING;
            case "error" -> NotificationManager.Type.ERROR;
            default -> NotificationManager.Type.INFO;
        };
        context.getNotificationManager().show(safeTitle, safeMsg, notifType);
    }

    public String computeOfflineUuid(String username) {
        return HashUtils.offlineUuid(username);
    }

    public void windowMinimize() {
        Platform.runLater(onMinimize);
    }

    public void windowToggleMaximize() {
        Platform.runLater(onToggleMaximize);
    }

    public void windowToggleFullscreen() {
        Platform.runLater(onToggleFullscreen);
    }

    public void windowClose() {
        Platform.runLater(onClose);
    }

    // --- Safe Auto-Updater ---

    public String checkForUpdates(String optionalUrl) {
        String url = (optionalUrl != null && !optionalUrl.isBlank())
            ? optionalUrl.trim()
            : context.getSettingsManager().getSettings().getUpdateManifestUrl();
        if (url == null || url.isBlank()) {
            url = UpdateService.DEFAULT_MANIFEST_URL;
        }
        return JsonUtils.toJson(updateService.checkForUpdates(url));
    }

    public void checkForUpdatesAsync(String optionalUrl) {
        String url = (optionalUrl != null && !optionalUrl.isBlank())
            ? optionalUrl.trim()
            : context.getSettingsManager().getSettings().getUpdateManifestUrl();
        final String targetUrl = (url == null || url.isBlank()) ? UpdateService.DEFAULT_MANIFEST_URL : url;
        Thread.ofVirtual().name("koma-update-check").start(() -> {
            UpdateService.UpdateInfo info = updateService.checkForUpdates(targetUrl);
            if (info.updateAvailable) {
                Map<String, Object> payload = new LinkedHashMap<>();
                payload.put("currentVersion", info.currentVersion);
                payload.put("latestVersion", info.latestVersion);
                payload.put("mandatory", info.mandatory);
                payload.put("fileSizeLabel", info.fileSizeLabel);
                payload.put("name", info.name);
                emitEvent("update-available", payload);
                context.getNotificationManager().show(
                    "Update Available",
                    "KOMA Launcher " + info.latestVersion + " is available. Open About to update.",
                    NotificationManager.Type.INFO
                );
            }
        });
    }

    public boolean downloadUpdate() {
        return updateService.startDownloadAsync(this::emitEvent);
    }

    public void cancelUpdateDownload() {
        updateService.cancelDownload();
    }

    public boolean installUpdateAndRestart() {
        try {
            boolean scheduled = updateService.scheduleInstallAfterExit();
            if (scheduled) {
                Platform.runLater(onClose);
            }
            return scheduled;
        } catch (Exception e) {
            emitEvent("update-error", Map.of("status", "error", "error", String.valueOf(e.getMessage())));
            return false;
        }
    }

    // --- Startup Bootstrapper, Differential Updater & System Metrics ---

    public void runBootstrapChecks(String optionalManifestUrl, String optionalStatusUrl) {
        LauncherSettings s = context.getSettingsManager().getSettings();
        String manifestUrl = (optionalManifestUrl != null && !optionalManifestUrl.isBlank())
            ? optionalManifestUrl.trim()
            : DifferentialUpdateService.DEFAULT_MANIFEST_URL;
        String statusUrl = (optionalStatusUrl != null && !optionalStatusUrl.isBlank())
            ? optionalStatusUrl.trim()
            : s.getUpdateStatusUrl();
        diffUpdateService.configure(s.getDownloadConcurrency(), s.getDownloadRetryCount());
        bootstrapperService.runChecksAsync(manifestUrl, statusUrl, this::emitEvent);
    }

    public String checkDifferentialUpdates(String optionalManifestUrl, boolean forceRehash) {
        LauncherSettings s = context.getSettingsManager().getSettings();
        String manifestUrl = (optionalManifestUrl != null && !optionalManifestUrl.isBlank())
            ? optionalManifestUrl.trim()
            : DifferentialUpdateService.DEFAULT_MANIFEST_URL;
        diffUpdateService.configure(s.getDownloadConcurrency(), s.getDownloadRetryCount());
        return JsonUtils.toJson(diffUpdateService.computeUpdatePlan(manifestUrl, forceRehash));
    }

    public boolean startDifferentialUpdate() {
        return diffUpdateService.startUpdateAsync(this::emitEvent);
    }

    public void cancelDifferentialUpdate() {
        diffUpdateService.cancelDownload();
    }

    public boolean installDifferentialUpdateAndRestart() {
        try {
            boolean scheduled = diffUpdateService.scheduleInstallAfterExit();
            if (scheduled) {
                Platform.runLater(onClose);
            }
            return scheduled;
        } catch (Exception e) {
            emitEvent("update-error", Map.of("status", "error", "error", String.valueOf(e.getMessage())));
            return false;
        }
    }

    public String getSystemMetrics() {
        return JsonUtils.toJson(metricsService.snapshot());
    }

    private String resolveMsClientId() {
        String configured = context.getSettingsManager().getSettings().getMsClientId();
        if (configured != null && !configured.isBlank()) return configured.trim();
        String env = System.getenv("KOMA_MS_CLIENT_ID");
        return env == null ? "" : env.trim();
    }

    private LauncherData.Installation findInstallation(String id) {
        if (id == null || id.isBlank()) return null;
        LauncherData.Installation found = launcherService.getData().installations.stream()
            .filter(i -> i.id.equals(id))
            .findFirst()
            .orElse(null);
        if (found != null && launcherService.sanitizeInstallationPath(found)) {
            launcherService.save();
        }
        return found;
    }

    private static String mapCategory(String kind) {
        return switch (kind.toLowerCase()) {
            case "modpack" -> "Modpack";
            case "resourcepack" -> "Resource Pack";
            case "shader" -> "Shader Pack";
            default -> "Mod";
        };
    }

    private void emitEvent(String eventName, Object payload) {
        if (jsEventEmitter == null) return;
        String json = JsonUtils.toJson(payload);
        String escapedEvent = eventName.replace("'", "");
        String script = "if (window.__onKomaEvent) { window.__onKomaEvent('" + escapedEvent + "', " + json + "); }";
        jsEventEmitter.accept(script);
    }

    private static String sanitizeShort(String input, String fallback) {
        if (input == null || input.isBlank()) return fallback;
        String trimmed = input.trim();
        return trimmed.length() > 80 ? trimmed.substring(0, 80) : trimmed;
    }
}
