package com.koma.launcher.models;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public class LauncherSettings {
    private String language = "en-US";
    private String themeMode = "KOMA_DARK";
    private String accentColorHex = "#A855F7";
    private String secondaryColorHex = "#5B21B6";
    private boolean sidebarCollapsed = false;
    private String lastSelectedSection = NavigationSection.HOME.getId();
    private String lastSelectedInstallationId = "";
    private String backgroundId = "hero_amethyst";
    private String customBackgroundPath = "";
    private double backgroundOpacity = 0.25;
    private boolean backgroundBlurEnabled = false;
    private double blurIntensity = 10.0;
    private int defaultMinMemoryMb = 1024;
    private int defaultMaxMemoryMb = 4096;
    private int downloadConcurrency = 6;
    private int downloadRetryCount = 3;
    private int bandwidthLimitMbps = 0;
    private boolean confirmBeforeDelete = true;
    private boolean checkForUpdatesOnStartup = true;
    private boolean debugLogging = false;
    private boolean showConsoleOnLaunch = true;
    private String gcType = "G1GC";
    private boolean vsync = true;
    private int fpsLimit = 144;
    private String msClientId = "";
    private String updateManifestUrl = "https://api.github.com/repos/mahdyuugglandy/komalauncher/releases/latest";
    private String updateStatusUrl = "https://mahdyuugglandy.github.io/komalauncher/data/status.json";
    private boolean developerMode = false;
    private String defaultMcDir = "";
    private boolean minimizeToTray = false;
    private WindowBounds windowBounds = new WindowBounds();

    public String getLanguage() {
        return language;
    }

    public void setLanguage(String language) {
        this.language = (language == null || language.isBlank()) ? "en-US" : language;
    }

    public String getThemeMode() {
        return themeMode;
    }

    public void setThemeMode(String themeMode) {
        this.themeMode = (themeMode == null || themeMode.isBlank()) ? "KOMA_DARK" : themeMode;
    }

    public String getAccentColorHex() {
        return accentColorHex;
    }

    public void setAccentColorHex(String accentColorHex) {
        this.accentColorHex = isValidHex(accentColorHex) ? accentColorHex : "#A855F7";
    }

    public String getSecondaryColorHex() {
        return secondaryColorHex;
    }

    public void setSecondaryColorHex(String secondaryColorHex) {
        this.secondaryColorHex = isValidHex(secondaryColorHex) ? secondaryColorHex : "#5B21B6";
    }

    public boolean isSidebarCollapsed() {
        return sidebarCollapsed;
    }

    public void setSidebarCollapsed(boolean sidebarCollapsed) {
        this.sidebarCollapsed = sidebarCollapsed;
    }

    public String getLastSelectedSection() {
        return lastSelectedSection;
    }

    public void setLastSelectedSection(String lastSelectedSection) {
        this.lastSelectedSection = NavigationSection.fromId(lastSelectedSection).getId();
    }

    public String getLastSelectedInstallationId() {
        return lastSelectedInstallationId;
    }

    public void setLastSelectedInstallationId(String lastSelectedInstallationId) {
        this.lastSelectedInstallationId = lastSelectedInstallationId == null ? "" : lastSelectedInstallationId;
    }

    public String getBackgroundId() {
        return (backgroundId == null || backgroundId.isBlank()) ? "hero_amethyst" : backgroundId;
    }

    public void setBackgroundId(String backgroundId) {
        this.backgroundId = (backgroundId == null || backgroundId.isBlank()) ? "hero_amethyst" : backgroundId;
    }

    public String getCustomBackgroundPath() {
        return customBackgroundPath;
    }

    public void setCustomBackgroundPath(String customBackgroundPath) {
        this.customBackgroundPath = customBackgroundPath == null ? "" : customBackgroundPath;
    }

    public double getBackgroundOpacity() {
        return backgroundOpacity;
    }

    public void setBackgroundOpacity(double backgroundOpacity) {
        this.backgroundOpacity = Math.clamp(backgroundOpacity, 0.0, 1.0);
    }

    public boolean isBackgroundBlurEnabled() {
        return backgroundBlurEnabled;
    }

    public void setBackgroundBlurEnabled(boolean backgroundBlurEnabled) {
        this.backgroundBlurEnabled = backgroundBlurEnabled;
    }

    public double getBlurIntensity() {
        return blurIntensity;
    }

    public void setBlurIntensity(double blurIntensity) {
        this.blurIntensity = Math.clamp(blurIntensity, 0.0, 40.0);
    }

    public int getDefaultMinMemoryMb() {
        return defaultMinMemoryMb;
    }

    public void setDefaultMinMemoryMb(int defaultMinMemoryMb) {
        this.defaultMinMemoryMb = Math.max(512, defaultMinMemoryMb);
    }

    public int getDefaultMaxMemoryMb() {
        return defaultMaxMemoryMb;
    }

    public void setDefaultMaxMemoryMb(int defaultMaxMemoryMb) {
        this.defaultMaxMemoryMb = Math.max(this.defaultMinMemoryMb, defaultMaxMemoryMb);
    }

    public int getDownloadConcurrency() {
        return downloadConcurrency;
    }

    public void setDownloadConcurrency(int downloadConcurrency) {
        this.downloadConcurrency = Math.clamp(downloadConcurrency, 1, 16);
    }

    public int getDownloadRetryCount() {
        return downloadRetryCount;
    }

    public void setDownloadRetryCount(int downloadRetryCount) {
        this.downloadRetryCount = Math.clamp(downloadRetryCount, 0, 10);
    }

    public int getBandwidthLimitMbps() {
        return bandwidthLimitMbps;
    }

    public void setBandwidthLimitMbps(int bandwidthLimitMbps) {
        this.bandwidthLimitMbps = Math.clamp(bandwidthLimitMbps, 0, 10_000);
    }

    public boolean isConfirmBeforeDelete() {
        return confirmBeforeDelete;
    }

    public void setConfirmBeforeDelete(boolean confirmBeforeDelete) {
        this.confirmBeforeDelete = confirmBeforeDelete;
    }

    public boolean isCheckForUpdatesOnStartup() {
        return checkForUpdatesOnStartup;
    }

    public void setCheckForUpdatesOnStartup(boolean checkForUpdatesOnStartup) {
        this.checkForUpdatesOnStartup = checkForUpdatesOnStartup;
    }

    public boolean isDebugLogging() {
        return debugLogging;
    }

    public void setDebugLogging(boolean debugLogging) {
        this.debugLogging = debugLogging;
    }

    public boolean isShowConsoleOnLaunch() {
        return showConsoleOnLaunch;
    }

    public void setShowConsoleOnLaunch(boolean showConsoleOnLaunch) {
        this.showConsoleOnLaunch = showConsoleOnLaunch;
    }

    public String getGcType() {
        return (gcType == null || gcType.isBlank()) ? "G1GC" : gcType;
    }

    public void setGcType(String gcType) {
        if ("ZGC".equalsIgnoreCase(gcType)) this.gcType = "ZGC";
        else if ("Shenandoah".equalsIgnoreCase(gcType)) this.gcType = "Shenandoah";
        else this.gcType = "G1GC";
    }

    public boolean isVsync() {
        return vsync;
    }

    public void setVsync(boolean vsync) {
        this.vsync = vsync;
    }

    public int getFpsLimit() {
        return fpsLimit;
    }

    public void setFpsLimit(int fpsLimit) {
        this.fpsLimit = Math.clamp(fpsLimit, 30, 1000);
    }

    public String getMsClientId() {
        return msClientId == null ? "" : msClientId;
    }

    public void setMsClientId(String msClientId) {
        this.msClientId = msClientId == null ? "" : msClientId.trim();
    }

    public String getUpdateManifestUrl() {
        return (updateManifestUrl == null || updateManifestUrl.isBlank())
            ? "https://api.github.com/repos/mahdyuugglandy/komalauncher/releases/latest"
            : updateManifestUrl;
    }

    public void setUpdateManifestUrl(String updateManifestUrl) {
        this.updateManifestUrl = updateManifestUrl == null ? "" : updateManifestUrl.trim();
    }

    public String getUpdateStatusUrl() {
        return (updateStatusUrl == null || updateStatusUrl.isBlank())
            ? "https://mahdyuugglandy.github.io/komalauncher/data/status.json"
            : updateStatusUrl;
    }

    public void setUpdateStatusUrl(String updateStatusUrl) {
        this.updateStatusUrl = updateStatusUrl == null ? "" : updateStatusUrl.trim();
    }

    public boolean isDeveloperMode() {
        return developerMode;
    }

    public void setDeveloperMode(boolean developerMode) {
        this.developerMode = developerMode;
    }

    public String getDefaultMcDir() {
        return defaultMcDir == null ? "" : defaultMcDir;
    }

    public void setDefaultMcDir(String defaultMcDir) {
        this.defaultMcDir = defaultMcDir == null ? "" : defaultMcDir.trim();
    }

    public boolean isMinimizeToTray() {
        return minimizeToTray;
    }

    public void setMinimizeToTray(boolean minimizeToTray) {
        this.minimizeToTray = minimizeToTray;
    }

    public WindowBounds getWindowBounds() {
        if (windowBounds == null) {
            windowBounds = new WindowBounds();
        }
        return windowBounds;
    }

    public void setWindowBounds(WindowBounds windowBounds) {
        this.windowBounds = windowBounds == null ? new WindowBounds() : windowBounds;
    }

    private static boolean isValidHex(String value) {
        return value != null && value.matches("^#[0-9A-Fa-f]{6}$");
    }
}
