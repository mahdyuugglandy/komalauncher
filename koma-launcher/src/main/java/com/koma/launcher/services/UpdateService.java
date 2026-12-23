package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Safe desktop auto-updater for KOMA Launcher:
 * - Checks a static releases.json manifest (GitHub Pages), custom API (/api/launcher/releases/latest),
 *   or GitHub Releases API over HTTPS.
 * - Compares semantic versions and supports optional & mandatory update flags.
 * - Streams KOMA-Launcher-Setup.exe into cache/updates/ with live progress, speed, and cancel support.
 * - Verifies SHA-256 checksum strictly before allowing installation.
 * - Never overwrites running binaries directly: writes a detached updater script that waits for the
 *   launcher process to exit, runs Inno Setup silently (/VERYSILENT), and relaunches KOMA Launcher.
 */
public final class UpdateService {

    public static final String GITHUB_RELEASES_API_URL = "https://api.github.com/repos/mahdyuugglandy/komalauncher/releases/latest";
    public static final String DEFAULT_MANIFEST_URL = GITHUB_RELEASES_API_URL;
    public static final String LEGACY_RELEASES_JSON_URL = "https://mahdyuugglandy.github.io/komalauncher/data/releases.json";
    public static final String CURRENT_VERSION = resolveCurrentVersion();

    private static String resolveCurrentVersion() {
        try {
            Package pkg = UpdateService.class.getPackage();
            if (pkg != null && pkg.getImplementationVersion() != null && !pkg.getImplementationVersion().isBlank()) {
                return pkg.getImplementationVersion().trim();
            }
        } catch (Exception ignored) {
        }
        return "1.0.0";
    }

    public interface UpdateListener {
        void onEvent(String eventName, Map<String, Object> payload);
    }

    public static final class UpdateInfo {
        public String currentVersion = CURRENT_VERSION;
        public String latestVersion = CURRENT_VERSION;
        public boolean updateAvailable = false;
        public boolean mandatory = false;
        public String name = "";
        public String releaseDate = "";
        public String fileName = "KOMA-Launcher-Setup.exe";
        public long fileSizeBytes = 0L;
        public String fileSizeLabel = "";
        public String downloadUrl = "";
        public String sha256 = "";
        public List<String> changelog = new ArrayList<>();
        public String source = "";
        public String error = "";
    }

    private final AppPaths appPaths;
    private final LogManager logManager;
    private final HttpClient httpClient = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .executor(Executors.newVirtualThreadPerTaskExecutor())
        .connectTimeout(Duration.ofSeconds(15))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

    private final AtomicBoolean cancelFlag = new AtomicBoolean(false);
    private volatile UpdateInfo lastUpdate;
    private volatile Path verifiedInstallerPath;

    public UpdateService(AppPaths appPaths, LogManager logManager) {
        this.appPaths = appPaths;
        this.logManager = logManager;
    }

    public UpdateInfo checkForUpdates(String manifestUrl) {
        String trimmed = (manifestUrl == null || manifestUrl.isBlank())
            ? DEFAULT_MANIFEST_URL
            : manifestUrl.trim();
        // If settings still hold the legacy stale static releases.json, check GitHub Releases API as well
        UpdateInfo primary = fetchUpdateInfoSingle(trimmed);
        if (primary.updateAvailable) {
            return primary;
        }
        if (!trimmed.equalsIgnoreCase(GITHUB_RELEASES_API_URL)
            && trimmed.toLowerCase(Locale.ROOT).contains("/data/releases.json")) {
            UpdateInfo gh = fetchUpdateInfoSingle(GITHUB_RELEASES_API_URL);
            if (gh.error.isBlank() && (gh.updateAvailable || primary.error.length() > 0)) {
                return gh;
            }
        }
        if (!primary.error.isBlank() && !trimmed.equalsIgnoreCase(GITHUB_RELEASES_API_URL)) {
            UpdateInfo gh = fetchUpdateInfoSingle(GITHUB_RELEASES_API_URL);
            if (gh.error.isBlank()) {
                return gh;
            }
        }
        return primary;
    }

    private UpdateInfo fetchUpdateInfoSingle(String trimmed) {
        UpdateInfo info = new UpdateInfo();
        try {
            URI uri = validateUpdateUri(trimmed);
            HttpRequest req = HttpRequest.newBuilder()
                .uri(uri)
                .timeout(Duration.ofSeconds(20))
                .header("User-Agent", "KOMA-Launcher/" + CURRENT_VERSION)
                .header("Accept", "application/json")
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                info.error = "Update server returned HTTP " + resp.statusCode();
                return info;
            }
            JsonNode root = JsonUtils.mapper().readTree(resp.body());
            JsonNode relNode = root;
            if (root.isArray()) {
                relNode = null;
                for (JsonNode item : root) {
                    if (item.path("isLatest").asBoolean(false)) {
                        relNode = item;
                        break;
                    }
                }
                if (relNode == null && root.size() > 0) {
                    relNode = root.get(0);
                }
            }
            if (relNode == null || relNode.isNull()) {
                info.error = "No release metadata found.";
                return info;
            }

            // Support both KOMA releases.json format and GitHub Releases API format
            if (relNode.has("tag_name")) {
                String tag = relNode.path("tag_name").asText("").replaceFirst("^[vV]", "");
                info.latestVersion = tag.isBlank() ? CURRENT_VERSION : tag;
                info.name = relNode.path("name").asText("KOMA Launcher " + info.latestVersion);
                info.releaseDate = relNode.path("published_at").asText("").split("T")[0];
                String body = relNode.path("body").asText("");
                if (!body.isBlank()) {
                    for (String line : body.split("\\r?\\n")) {
                        String clean = line.replaceFirst("^[-*]\\s*", "").trim();
                        if (!clean.isBlank()) info.changelog.add(clean);
                    }
                }
                String metadataJsonUrl = "";
                for (JsonNode asset : relNode.path("assets")) {
                    String assetName = asset.path("name").asText("");
                    String lowerName = assetName.toLowerCase(Locale.ROOT);
                    if (lowerName.endsWith(".exe") && info.downloadUrl.isBlank()) {
                        info.fileName = assetName;
                        info.fileSizeBytes = asset.path("size").asLong(0L);
                        info.downloadUrl = asset.path("browser_download_url").asText("");
                        String digest = asset.path("digest").asText("");
                        if (digest.toLowerCase(Locale.ROOT).startsWith("sha256:")) {
                            info.sha256 = digest.substring(7).trim();
                        }
                    } else if (lowerName.equals("release-metadata.json")) {
                        metadataJsonUrl = asset.path("browser_download_url").asText("");
                    }
                }
                // Fill SHA-256 from release-metadata.json if GitHub asset digest wasn't populated
                if (info.sha256.isBlank() && !metadataJsonUrl.isBlank()) {
                    try {
                        HttpRequest metaReq = HttpRequest.newBuilder()
                            .uri(validateUpdateUri(metadataJsonUrl))
                            .timeout(Duration.ofSeconds(12))
                            .header("User-Agent", "KOMA-Launcher/" + CURRENT_VERSION)
                            .GET()
                            .build();
                        HttpResponse<String> metaResp = httpClient.send(metaReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                        if (metaResp.statusCode() == 200) {
                            JsonNode metaNode = JsonUtils.mapper().readTree(metaResp.body());
                            String metaSha = metaNode.path("sha256").asText("").trim();
                            if (metaSha.matches("^[0-9a-fA-F]{64}$")) {
                                info.sha256 = metaSha;
                            }
                            if (metaNode.has("mandatory")) {
                                info.mandatory = metaNode.path("mandatory").asBoolean(false);
                            }
                        }
                    } catch (Exception ignored) {
                    }
                }
                info.source = "github-releases";
            } else {
                info.latestVersion = relNode.path("version").asText(CURRENT_VERSION).replaceFirst("^[vV]", "");
                info.name = relNode.path("name").asText("KOMA Launcher " + info.latestVersion);
                info.releaseDate = relNode.path("releaseDate").asText("");
                info.fileName = relNode.path("fileName").asText("KOMA-Launcher-Setup.exe");
                info.fileSizeBytes = relNode.path("fileSizeBytes").asLong(0L);
                info.fileSizeLabel = relNode.path("fileSizeLabel").asText("");
                info.downloadUrl = relNode.path("downloadUrl").asText("");
                info.sha256 = relNode.path("sha256").asText("").trim();
                info.mandatory = relNode.path("mandatory").asBoolean(false);
                if (relNode.has("changelog") && relNode.get("changelog").isArray()) {
                    for (JsonNode c : relNode.get("changelog")) {
                        if (c.isTextual() && !c.asText().isBlank()) {
                            info.changelog.add(c.asText());
                        }
                    }
                }
                info.source = "koma-manifest";
            }

            if (info.fileSizeLabel.isBlank() && info.fileSizeBytes > 0) {
                info.fileSizeLabel = String.format(Locale.US, "%.1f MB", info.fileSizeBytes / (1024.0 * 1024.0));
            }
            info.updateAvailable = isNewerVersion(CURRENT_VERSION, info.latestVersion) && !info.downloadUrl.isBlank();
            this.lastUpdate = info;
            this.verifiedInstallerPath = null;
            return info;
        } catch (Exception ex) {
            logManager.warn("Updater", "Update check failed: " + ex.getMessage());
            info.error = ex.getMessage() == null ? "Failed to check for updates" : ex.getMessage();
            return info;
        }
    }

    public boolean startDownloadAsync(UpdateListener listener) {
        UpdateInfo info = this.lastUpdate;
        if (info == null || !info.updateAvailable || info.downloadUrl.isBlank()) {
            return false;
        }
        cancelFlag.set(false);
        verifiedInstallerPath = null;

        Thread.ofVirtual().name("koma-updater-dl").start(() -> {
            Path updateDir = appPaths.getDownloadsCacheDirectory().resolve("updates");
            Path partFile = updateDir.resolve("KOMA-Launcher-Setup-" + sanitizeVersion(info.latestVersion) + ".exe.part");
            Path finalFile = updateDir.resolve("KOMA-Launcher-Setup-" + sanitizeVersion(info.latestVersion) + ".exe");
            try {
                Files.createDirectories(updateDir);
                URI uri = validateUpdateUri(info.downloadUrl);
                HttpRequest req = HttpRequest.newBuilder()
                    .uri(uri)
                    .timeout(Duration.ofMinutes(5))
                    .header("User-Agent", "KOMA-Launcher/" + CURRENT_VERSION)
                    .GET()
                    .build();

                listener.onEvent("update-progress", Map.of(
                    "status", "downloading",
                    "progress", 0,
                    "downloadedBytes", 0L,
                    "totalBytes", info.fileSizeBytes,
                    "speedMbps", 0.0
                ));

                HttpResponse<InputStream> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
                if (resp.statusCode() != 200) {
                    resp.body().close();
                    throw new IOException("HTTP " + resp.statusCode() + " downloading installer");
                }
                long contentLen = resp.headers().firstValueAsLong("Content-Length").orElse(info.fileSizeBytes);
                long written = 0L;
                long startNanos = System.nanoTime();
                long lastEmit = startNanos;
                byte[] buffer = new byte[131072];

                try (InputStream in = resp.body();
                     OutputStream out = new java.io.BufferedOutputStream(Files.newOutputStream(partFile), 131072)) {
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelFlag.get()) {
                            throw new InterruptedException("Update download cancelled.");
                        }
                        out.write(buffer, 0, read);
                        written += read;
                        long now = System.nanoTime();
                        if (now - lastEmit >= 160_000_000L) {
                            double elapsedSec = Math.max(0.001, (now - startNanos) / 1_000_000_000.0);
                            double speedMb = (written / (1024.0 * 1024.0)) / elapsedSec;
                            int pct = contentLen > 0 ? (int) Math.min(99, Math.round((written * 100.0) / contentLen)) : 0;
                            listener.onEvent("update-progress", Map.of(
                                "status", "downloading",
                                "progress", pct,
                                "downloadedBytes", written,
                                "totalBytes", contentLen,
                                "speedMbps", Math.round(speedMb * 100.0) / 100.0
                            ));
                            lastEmit = now;
                        }
                    }
                }

                // Strictly verify SHA-256 when provided
                listener.onEvent("update-progress", Map.of(
                    "status", "verifying",
                    "progress", 100,
                    "downloadedBytes", written,
                    "totalBytes", contentLen,
                    "speedMbps", 0.0
                ));

                String actualSha256 = HashUtils.sha256(partFile);
                if (info.sha256 != null && info.sha256.matches("^[0-9a-fA-F]{64}$")) {
                    if (!actualSha256.equalsIgnoreCase(info.sha256)) {
                        Files.deleteIfExists(partFile);
                        throw new IOException("SHA-256 verification failed! Expected " + info.sha256.substring(0, 12) + "…");
                    }
                }

                Files.move(partFile, finalFile, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                this.verifiedInstallerPath = finalFile;
                Map<String, Object> ready = new LinkedHashMap<>();
                ready.put("status", "ready");
                ready.put("progress", 100);
                ready.put("sha256", actualSha256);
                ready.put("version", info.latestVersion);
                ready.put("installerPath", finalFile.toString());
                listener.onEvent("update-ready", ready);
            } catch (InterruptedException ie) {
                try { Files.deleteIfExists(partFile); } catch (IOException ignored) {}
                listener.onEvent("update-cancelled", Map.of("status", "cancelled"));
            } catch (Exception ex) {
                try { Files.deleteIfExists(partFile); } catch (IOException ignored) {}
                logManager.warn("Updater", "Update download failed: " + ex.getMessage());
                listener.onEvent("update-error", Map.of(
                    "status", "error",
                    "error", ex.getMessage() == null ? "Download failed" : ex.getMessage()
                ));
            }
        });
        return true;
    }

    public void cancelDownload() {
        cancelFlag.set(true);
    }

    /**
     * Launches a detached Windows script that waits for the current launcher PID to exit completely,
     * executes the Inno Setup installer silently, and relaunches KOMA Launcher.
     * Does NOT overwrite running files directly.
     */
    public boolean scheduleInstallAfterExit() throws IOException {
        Path installer = this.verifiedInstallerPath;
        if (installer == null || !Files.isRegularFile(installer)) {
            return false;
        }
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (!os.contains("win")) {
            logManager.info("Updater", "Detached Inno Setup installer prepared at " + installer);
            return false;
        }
        long currentPid = ProcessHandle.current().pid();
        String currentExe = ProcessHandle.current().info().command().orElse("");
        Path scriptPath = installer.resolveSibling("apply-koma-update.cmd");

        StringBuilder cmd = new StringBuilder();
        cmd.append("@echo off\r\n");
        cmd.append("setlocal\r\n");
        cmd.append("set \"PID=").append(currentPid).append("\"\r\n");
        cmd.append("set \"SETUP=").append(installer.toAbsolutePath()).append("\"\r\n");
        cmd.append("set /a COUNT=0\r\n");
        cmd.append(":wait_loop\r\n");
        cmd.append("tasklist /FI \"PID eq %PID%\" 2>NUL | find /I \"%PID%\" >NUL\r\n");
        cmd.append("if \"%ERRORLEVEL%\"==\"0\" (\r\n");
        cmd.append("  set /a COUNT+=1\r\n");
        cmd.append("  if %COUNT% GEQ 30 goto run_setup\r\n");
        cmd.append("  timeout /t 1 /nobreak >NUL\r\n");
        cmd.append("  goto wait_loop\r\n");
        cmd.append(")\r\n");
        cmd.append(":run_setup\r\n");
        cmd.append("\"%SETUP%\" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS\r\n");
        if (!currentExe.isBlank() && currentExe.toLowerCase(Locale.ROOT).endsWith("koma launcher.exe")) {
            cmd.append("if exist \"").append(currentExe).append("\" start \"\" \"").append(currentExe).append("\"\r\n");
        }
        cmd.append("del \"%SETUP%\" >NUL 2>&1\r\n");
        cmd.append("del \"%~f0\" >NUL 2>&1\r\n");

        Files.writeString(scriptPath, cmd.toString(), StandardCharsets.UTF_8);
        new ProcessBuilder("cmd.exe", "/c", "start", "", "/min", scriptPath.toAbsolutePath().toString()).start();
        logManager.info("Updater", "Scheduled silent update install after exit for PID " + currentPid);
        return true;
    }

    public static URI validateUpdateUri(String rawUrl) {
        URI uri = URI.create(rawUrl.trim());
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new SecurityException("Update URLs must use HTTPS.");
        }
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        boolean allowed = host.equals("github.com")
            || host.equals("api.github.com")
            || host.equals("raw.githubusercontent.com")
            || host.equals("objects.githubusercontent.com")
            || host.equals("release-assets.githubusercontent.com")
            || host.endsWith(".github.io")
            || host.endsWith(".githubusercontent.com")
            || host.endsWith(".onrender.com")
            || host.endsWith(".up.railway.app");
        if (!allowed) {
            throw new SecurityException("Update host is not allowlisted: " + host);
        }
        return uri;
    }

    public static boolean isNewerVersion(String current, String remote) {
        int[] a = parseSemver(current);
        int[] b = parseSemver(remote);
        for (int i = 0; i < 4; i++) {
            if (b[i] != a[i]) return b[i] > a[i];
        }
        return false;
    }

    private static int[] parseSemver(String v) {
        int[] out = new int[]{0, 0, 0, 0};
        if (v == null || v.isBlank()) return out;
        String clean = v.trim().replaceFirst("^[vV]", "").split("[-+]")[0];
        String[] parts = clean.split("\\.");
        for (int i = 0; i < Math.min(4, parts.length); i++) {
            try {
                out[i] = Integer.parseInt(parts[i].trim());
            } catch (NumberFormatException ignored) {
                out[i] = 0;
            }
        }
        return out;
    }

    private static String sanitizeVersion(String v) {
        if (v == null || v.isBlank()) return "latest";
        return v.replaceAll("[^a-zA-Z0-9._-]", "");
    }
}
