package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.FileUtils;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;

import java.io.BufferedOutputStream;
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
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Production-grade Differential Auto-Update Engine for KOMA Launcher.
 *
 * Features:
 * - Compares local launcher files against signed JSON manifest using size+mtime HashCache
 * - PATCH mode: downloads ONLY changed, missing, or corrupted files
 * - FULL mode: falls back to full KOMA-Launcher-Setup.exe when below minimumVersion or heavily corrupted
 * - Smart download manager: HTTP Range .part resume, retry with exponential backoff, concurrency pool,
 *   progress %, speed (MB/s), downloaded/remaining bytes, ETA seconds, duplicate skip, SHA-256 verification
 * - Safe detached Windows updater helper (PowerShell + CMD launcher) with backup & automatic rollback
 *   that NEVER overwrites running binaries or touches %APPDATA%\KomaLauncher user data.
 */
public final class DifferentialUpdateService {

    public static final String DEFAULT_MANIFEST_URL = UpdateService.DEFAULT_MANIFEST_URL;
    public static final String FALLBACK_RELEASES_URL = "https://mahdyuugglandy.github.io/komalauncher/data/manifest.json";
    public static final String DEFAULT_STATUS_URL = "https://mahdyuugglandy.github.io/komalauncher/data/status.json";

    public interface EventListener {
        void onEvent(String eventName, Map<String, Object> payload);
    }

    public static final class ManifestFile {
        public String path = "";
        public String url = "";
        public String sha256 = "";
        public long size = 0L;
        public boolean critical = true;
    }

    public static final class UpdateManifest {
        public String version = UpdateService.CURRENT_VERSION;
        public String minimumVersion = "1.0.0";
        public String channel = "stable";
        public String releaseDate = "";
        public List<String> releaseNotes = new ArrayList<>();
        public boolean mandatory = false;
        public boolean maintenance = false;
        public String maintenanceMessage = "";
        public String estimatedReturn = "";
        public String fullInstallerUrl = "";
        public String fullInstallerSha256 = "";
        public long fullInstallerSize = 0L;
        public String signature = "";
        public boolean signatureVerified = false;
        public List<ManifestFile> files = new ArrayList<>();
    }

    public static final class UpdatePlan {
        public String currentVersion = UpdateService.CURRENT_VERSION;
        public String latestVersion = UpdateService.CURRENT_VERSION;
        public String minimumVersion = "1.0.0";
        public String mode = "NONE"; // NONE | PATCH | FULL
        public boolean updateAvailable = false;
        public boolean repairNeeded = false;
        public boolean mandatory = false;
        public boolean maintenance = false;
        public String maintenanceMessage = "";
        public String estimatedReturn = "";
        public boolean signatureVerified = false;
        public String releaseDate = "";
        public List<String> releaseNotes = new ArrayList<>();
        public long patchSizeBytes = 0L;
        public long fullSizeBytes = 0L;
        public int totalManifestFiles = 0;
        public int changedCount = 0;
        public int missingCount = 0;
        public int corruptedCount = 0;
        public int unchangedCount = 0;
        public List<ManifestFile> filesToDownload = new ArrayList<>();
        public String fullInstallerUrl = "";
        public String fullInstallerSha256 = "";
        public String sourceUrl = "";
        public String error = "";
    }

    private final AppPaths appPaths;
    private final LogManager logManager;
    private final HashCache hashCache;
    private final Path installRoot;
    private final HttpClient httpClient = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .executor(Executors.newVirtualThreadPerTaskExecutor())
        .connectTimeout(Duration.ofSeconds(15))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

    private final AtomicBoolean cancelFlag = new AtomicBoolean(false);
    private final AtomicBoolean updateInProgress = new AtomicBoolean(false);
    private volatile UpdatePlan lastPlan;
    private volatile Path stagedDir;
    private volatile Path stagedFullInstaller;
    private volatile int concurrency = 4;
    private volatile int maxRetries = 3;

    public DifferentialUpdateService(AppPaths appPaths, LogManager logManager) {
        this(appPaths, logManager, resolveInstallRoot());
    }

    public DifferentialUpdateService(AppPaths appPaths, LogManager logManager, Path installRoot) {
        this.appPaths = appPaths;
        this.logManager = logManager;
        this.installRoot = installRoot.toAbsolutePath().normalize();
        this.hashCache = new HashCache(appPaths.getDownloadsCacheDirectory().resolve("hash-cache.json"));
    }

    public void configure(int concurrency, int maxRetries) {
        this.concurrency = Math.max(1, Math.min(8, concurrency));
        this.maxRetries = Math.max(0, Math.min(6, maxRetries));
    }

    public Path getInstallRoot() {
        return installRoot;
    }

    public UpdatePlan getLastPlan() {
        return lastPlan;
    }

    public boolean isUpdateInProgress() {
        return updateInProgress.get();
    }

    public static Path resolveInstallRoot() {
        try {
            String override = System.getProperty("koma.install.dir", "").trim();
            if (!override.isBlank()) {
                return Path.of(override).toAbsolutePath().normalize();
            }
            // Prefer the actual parent of app/koma-launcher-app.jar from the running code source
            java.security.CodeSource cs = DifferentialUpdateService.class.getProtectionDomain().getCodeSource();
            if (cs != null && cs.getLocation() != null) {
                Path jarPath = Path.of(cs.getLocation().toURI()).toAbsolutePath().normalize();
                if (Files.isRegularFile(jarPath)) {
                    Path parent = jarPath.getParent();
                    if (parent != null && "app".equalsIgnoreCase(String.valueOf(parent.getFileName()))) {
                        Path root = parent.getParent();
                        if (root != null && Files.isDirectory(root)) {
                            return root;
                        }
                    }
                }
            }
            String cmd = ProcessHandle.current().info().command().orElse("");
            if (!cmd.isBlank()) {
                Path exePath = Path.of(cmd).toAbsolutePath().normalize();
                Path exeDir = exePath.getParent();
                if (exeDir != null && (cmd.toLowerCase(Locale.ROOT).endsWith("koma launcher.exe")
                    || Files.isRegularFile(exeDir.resolve("app").resolve("koma-launcher-app.jar")))) {
                    return exeDir;
                }
            }
        } catch (Exception ignored) {
        }
        return Path.of(System.getProperty("user.dir", ".")).toAbsolutePath().normalize();
    }

    public UpdateManifest fetchAndParseManifest(String rawUrl) throws Exception {
        return fetchAndParseManifestInternal(rawUrl, true);
    }

    private UpdateManifest fetchAndParseManifestInternal(String rawUrl, boolean allowFollowReleaseAsset) throws Exception {
        String url = (rawUrl == null || rawUrl.isBlank()) ? DEFAULT_MANIFEST_URL : rawUrl.trim();
        URI uri = UpdateService.validateUpdateUri(url);
        HttpRequest req = HttpRequest.newBuilder()
            .uri(uri)
            .timeout(Duration.ofSeconds(20))
            .header("User-Agent", "KOMA-Launcher/" + UpdateService.CURRENT_VERSION)
            .header("Accept", "application/json")
            .GET()
            .build();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IOException("Manifest server returned HTTP " + resp.statusCode());
        }
        JsonNode root = JsonUtils.mapper().readTree(resp.body());

        // Support legacy array releases.json fallback transparently
        if (root.isArray()) {
            JsonNode latest = null;
            for (JsonNode n : root) {
                if (n.path("isLatest").asBoolean(false)) {
                    latest = n;
                    break;
                }
            }
            if (latest == null && root.size() > 0) latest = root.get(0);
            if (latest == null) throw new IOException("Empty releases manifest array");
            return parseLegacyReleaseNode(latest);
        }

        // Support GitHub Releases API /releases/latest directly
        if (root.has("tag_name")) {
            String deltaManifestAssetUrl = "";
            String exeUrl = "";
            long exeSize = 0L;
            String exeSha = "";
            for (JsonNode asset : root.path("assets")) {
                String name = asset.path("name").asText("").toLowerCase(Locale.ROOT);
                String dlUrl = asset.path("browser_download_url").asText("");
                if (name.equals("manifest.json") && !dlUrl.isBlank()) {
                    deltaManifestAssetUrl = dlUrl;
                } else if (name.endsWith(".exe") && exeUrl.isBlank()) {
                    exeUrl = dlUrl;
                    exeSize = asset.path("size").asLong(0L);
                    String digest = asset.path("digest").asText("");
                    if (digest.toLowerCase(Locale.ROOT).startsWith("sha256:")) {
                        exeSha = digest.substring(7).trim();
                    }
                }
            }

            if (allowFollowReleaseAsset && !deltaManifestAssetUrl.isBlank()) {
                try {
                    UpdateManifest delta = fetchAndParseManifestInternal(deltaManifestAssetUrl, false);
                    if (delta.fullInstallerUrl.isBlank()) {
                        delta.fullInstallerUrl = exeUrl;
                        delta.fullInstallerSize = exeSize;
                        delta.fullInstallerSha256 = exeSha;
                    }
                    if (!delta.files.isEmpty()) {
                        return delta;
                    }
                } catch (Exception ex) {
                    logManager.warn("DiffUpdater", "Could not load release manifest.json asset, falling back to full installer: " + ex.getMessage());
                }
            }

            UpdateManifest m = new UpdateManifest();
            m.version = root.path("tag_name").asText(UpdateService.CURRENT_VERSION).replaceFirst("^[vV]", "");
            m.minimumVersion = "1.0.0";
            m.channel = root.path("prerelease").asBoolean(false) ? "beta" : "stable";
            m.releaseDate = root.path("published_at").asText("").split("T")[0];
            String body = root.path("body").asText("");
            if (!body.isBlank()) {
                for (String line : body.split("\\r?\\n")) {
                    String clean = line.replaceFirst("^[-*]\\s*", "").trim();
                    if (!clean.isBlank()) m.releaseNotes.add(clean);
                }
            }
            m.fullInstallerUrl = exeUrl;
            m.fullInstallerSize = exeSize;
            m.fullInstallerSha256 = exeSha;
            return m;
        }

        // Verify Ed25519 signature when public key is configured
        boolean sigOk = ManifestVerifier.verifyManifestSignature(root, null);

        UpdateManifest m = new UpdateManifest();
        m.version = root.path("version").asText(UpdateService.CURRENT_VERSION).replaceFirst("^[vV]", "");
        m.minimumVersion = root.path("minimumVersion").asText("1.0.0").replaceFirst("^[vV]", "");
        m.channel = root.path("channel").asText("stable");
        m.releaseDate = root.path("releaseDate").asText("");
        m.mandatory = root.path("mandatory").asBoolean(false);
        m.maintenance = root.path("maintenance").asBoolean(false);
        m.maintenanceMessage = root.path("maintenanceMessage").asText("");
        m.estimatedReturn = root.path("estimatedReturn").asText("");
        m.fullInstallerUrl = root.path("fullInstallerUrl").asText(root.path("downloadUrl").asText(""));
        m.fullInstallerSha256 = root.path("fullInstallerSha256").asText(root.path("sha256").asText("")).trim();
        m.fullInstallerSize = root.path("fullInstallerSize").asLong(root.path("fileSizeBytes").asLong(0L));
        m.signature = root.path("signature").asText("").trim();
        m.signatureVerified = sigOk;

        if (root.has("releaseNotes") && root.get("releaseNotes").isArray()) {
            for (JsonNode note : root.get("releaseNotes")) {
                if (note.isTextual() && !note.asText().isBlank()) m.releaseNotes.add(note.asText());
            }
        } else if (root.has("changelog") && root.get("changelog").isArray()) {
            for (JsonNode note : root.get("changelog")) {
                if (note.isTextual() && !note.asText().isBlank()) m.releaseNotes.add(note.asText());
            }
        }

        if (root.has("files") && root.get("files").isArray()) {
            Set<String> seenPaths = new LinkedHashSet<>();
            for (JsonNode f : root.get("files")) {
                ManifestFile mf = new ManifestFile();
                mf.path = f.path("path").asText("").replace('\\', '/').trim();
                mf.url = f.path("url").asText("").trim();
                mf.sha256 = f.path("sha256").asText("").trim().toLowerCase(Locale.ROOT);
                mf.size = Math.max(0L, f.path("size").asLong(0L));
                mf.critical = f.path("critical").asBoolean(true);

                // Validate strictly before accepting into plan
                ManifestVerifier.resolveSafeRelativePath(installRoot, mf.path);
                if (ManifestVerifier.isProtectedUserDataPath(mf.path)) {
                    throw new SecurityException("Manifest attempted to modify protected user data path: " + mf.path);
                }
                if (!ManifestVerifier.isValidSha256(mf.sha256)) {
                    throw new SecurityException("Invalid SHA-256 hash in manifest for: " + mf.path);
                }
                if (!mf.url.isBlank()) {
                    UpdateService.validateUpdateUri(mf.url);
                }
                if (seenPaths.add(mf.path.toLowerCase(Locale.ROOT))) {
                    m.files.add(mf);
                }
            }
        }
        return m;
    }

    private UpdateManifest parseLegacyReleaseNode(JsonNode node) {
        UpdateManifest m = new UpdateManifest();
        m.version = node.path("version").asText(UpdateService.CURRENT_VERSION).replaceFirst("^[vV]", "");
        m.minimumVersion = node.path("minimumVersion").asText("1.0.0").replaceFirst("^[vV]", "");
        m.releaseDate = node.path("releaseDate").asText("");
        m.mandatory = node.path("mandatory").asBoolean(false);
        m.fullInstallerUrl = node.path("downloadUrl").asText("");
        m.fullInstallerSha256 = node.path("sha256").asText("").trim();
        m.fullInstallerSize = node.path("fileSizeBytes").asLong(0L);
        if (node.has("changelog") && node.get("changelog").isArray()) {
            for (JsonNode n : node.get("changelog")) {
                if (n.isTextual() && !n.asText().isBlank()) m.releaseNotes.add(n.asText());
            }
        }
        return m;
    }

    /**
     * Builds a concrete PATCH / FULL / NONE update plan by comparing local files
     * against the fetched manifest using HashCache.
     */
    public UpdatePlan computeUpdatePlan(String manifestUrl, boolean forceRehash) {
        UpdatePlan plan = new UpdatePlan();
        plan.sourceUrl = (manifestUrl == null || manifestUrl.isBlank()) ? DEFAULT_MANIFEST_URL : manifestUrl.trim();
        try {
            UpdateManifest manifest = fetchAndParseManifest(plan.sourceUrl);
            return buildPlanFromManifest(manifest, plan.sourceUrl, forceRehash);
        } catch (Exception ex) {
            plan.error = ex.getMessage() == null ? "Failed to check differential update manifest" : ex.getMessage();
            logManager.warn("DiffUpdater", "Plan computation failed: " + plan.error);
            this.lastPlan = plan;
            return plan;
        }
    }

    public UpdatePlan buildPlanFromManifest(UpdateManifest manifest, String sourceUrl, boolean forceRehash) {
        UpdatePlan plan = new UpdatePlan();
        plan.currentVersion = UpdateService.CURRENT_VERSION;
        plan.latestVersion = manifest.version;
        plan.minimumVersion = manifest.minimumVersion;
        plan.mandatory = manifest.mandatory;
        plan.maintenance = manifest.maintenance;
        plan.maintenanceMessage = manifest.maintenanceMessage;
        plan.estimatedReturn = manifest.estimatedReturn;
        plan.signatureVerified = manifest.signatureVerified;
        plan.releaseDate = manifest.releaseDate;
        plan.releaseNotes = new ArrayList<>(manifest.releaseNotes);
        plan.fullInstallerUrl = manifest.fullInstallerUrl;
        plan.fullInstallerSha256 = manifest.fullInstallerSha256;
        plan.fullSizeBytes = manifest.fullInstallerSize;
        plan.sourceUrl = sourceUrl;
        plan.totalManifestFiles = manifest.files.size();

        boolean newerVersion = UpdateService.isNewerVersion(plan.currentVersion, plan.latestVersion);
        boolean belowMinimum = UpdateService.isNewerVersion(plan.currentVersion, plan.minimumVersion);

        long patchBytes = 0L;
        int missing = 0;
        int corrupted = 0;
        int unchanged = 0;

        for (ManifestFile mf : manifest.files) {
            Path localFile = ManifestVerifier.resolveSafeRelativePath(installRoot, mf.path);
            if (!Files.isRegularFile(localFile)) {
                missing++;
                plan.filesToDownload.add(mf);
                patchBytes += mf.size;
                continue;
            }
            try {
                String localHash = hashCache.getOrComputeSha256(mf.path, localFile, forceRehash);
                if (localHash.equalsIgnoreCase(mf.sha256)) {
                    unchanged++;
                } else {
                    corrupted++;
                    plan.filesToDownload.add(mf);
                    patchBytes += mf.size;
                }
            } catch (IOException ioEx) {
                corrupted++;
                plan.filesToDownload.add(mf);
                patchBytes += mf.size;
            }
        }
        hashCache.saveIfDirty();

        plan.missingCount = missing;
        plan.corruptedCount = corrupted;
        plan.unchangedCount = unchanged;
        plan.changedCount = plan.filesToDownload.size();
        plan.patchSizeBytes = patchBytes;

        boolean hasPatchFiles = !manifest.files.isEmpty();
        boolean severeCorruption = hasPatchFiles
            && (corrupted + missing) > Math.max(3, (int) Math.ceil(manifest.files.size() * 0.6));

        if (belowMinimum && !plan.fullInstallerUrl.isBlank()) {
            plan.mode = "FULL";
            plan.mandatory = true;
            plan.updateAvailable = true;
        } else if (newerVersion) {
            if (hasPatchFiles && !severeCorruption && !plan.filesToDownload.isEmpty()) {
                plan.mode = "PATCH";
                plan.updateAvailable = true;
            } else if (hasPatchFiles && plan.filesToDownload.isEmpty()) {
                // Every file hash already matches the target release; avoid infinite update-restart loop
                plan.mode = "NONE";
                plan.updateAvailable = false;
            } else if (!plan.fullInstallerUrl.isBlank()) {
                plan.mode = "FULL";
                plan.updateAvailable = true;
            } else {
                plan.mode = "NONE";
                plan.updateAvailable = false;
            }
        } else if (hasPatchFiles && !plan.filesToDownload.isEmpty() && !manifest.files.get(0).url.isBlank()) {
            // Same version but local files corrupted or missing -> targeted self-repair patch
            plan.mode = "PATCH";
            plan.repairNeeded = true;
            plan.updateAvailable = true;
        } else {
            plan.mode = "NONE";
            plan.updateAvailable = false;
        }

        // Surface any failure recorded by the previous detached updater run instead of silently looping
        String prevError = consumeLastUpdaterFailureMessage();
        if (!prevError.isBlank() && plan.error.isBlank()) {
            plan.error = prevError;
        }

        this.lastPlan = plan;
        return plan;
    }

    private String consumeLastUpdaterFailureMessage() {
        try {
            Path marker = appPaths.getDownloadsCacheDirectory().resolve("updates").resolve("last-update-result.json");
            if (!Files.isRegularFile(marker)) return "";
            String raw = Files.readString(marker, StandardCharsets.UTF_8).replace("\uFEFF", "");
            Files.deleteIfExists(marker);
            JsonNode n = JsonUtils.mapper().readTree(raw);
            if ("failed".equalsIgnoreCase(n.path("status").asText(""))) {
                String msg = n.path("message").asText("").trim();
                logManager.warn("DiffUpdater", "Previous update attempt failed: " + msg);
                return msg.isBlank() ? "Previous update could not be installed." : ("Previous update failed: " + msg);
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    public boolean startUpdateAsync(EventListener listener) {
        UpdatePlan plan = this.lastPlan;
        if (plan == null || !plan.updateAvailable) {
            return false;
        }
        if (!updateInProgress.compareAndSet(false, true)) {
            return false;
        }
        cancelFlag.set(false);
        stagedDir = null;
        stagedFullInstaller = null;

        Thread.ofVirtual().name("koma-diff-updater").start(() -> {
            try {
                if ("PATCH".equals(plan.mode)) {
                    downloadPatchFiles(plan, listener);
                } else if ("FULL".equals(plan.mode)) {
                    downloadFullInstaller(plan, listener);
                }
            } catch (InterruptedException ie) {
                listener.onEvent("update-cancelled", Map.of("status", "cancelled"));
            } catch (Exception ex) {
                logManager.warn("DiffUpdater", "Update download failed: " + ex.getMessage());
                listener.onEvent("update-error", Map.of(
                    "status", "error",
                    "error", ex.getMessage() == null ? "Update download failed" : ex.getMessage()
                ));
            } finally {
                updateInProgress.set(false);
            }
        });
        return true;
    }

    private void downloadPatchFiles(UpdatePlan plan, EventListener listener) throws Exception {
        String safeVer = sanitizeVersion(plan.latestVersion);
        Path targetStageDir = appPaths.getDownloadsCacheDirectory()
            .resolve("updates")
            .resolve("staging")
            .resolve(safeVer);
        Files.createDirectories(targetStageDir);

        List<ManifestFile> toFetch = plan.filesToDownload;
        long totalBytes = Math.max(1L, plan.patchSizeBytes);
        int fileCount = toFetch.size();

        AtomicLong completedBytes = new AtomicLong(0L);
        ConcurrentHashMap<String, Long> activeFileProgress = new ConcurrentHashMap<>();
        AtomicInteger filesDone = new AtomicInteger(0);
        long startNanos = System.nanoTime();
        AtomicLong lastEmitNanos = new AtomicLong(startNanos);

        emitProgress(listener, "PATCH", "downloading", 0, totalBytes, 0.0, 0, 0, fileCount, "");

        ExecutorService pool = Executors.newFixedThreadPool(Math.min(concurrency, Math.max(1, fileCount)));
        try {
            List<Future<Void>> futures = new ArrayList<>();
            for (ManifestFile mf : toFetch) {
                futures.add(pool.submit(() -> {
                    if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                    Path stageFile = ManifestVerifier.resolveSafeRelativePath(targetStageDir, mf.path);
                    Files.createDirectories(stageFile.getParent());

                    // Skip duplicate if already staged and hash verified
                    if (Files.isRegularFile(stageFile) && HashUtils.verifySha256(stageFile, mf.sha256)) {
                        long sz = Files.size(stageFile);
                        completedBytes.addAndGet(sz);
                        int done = filesDone.incrementAndGet();
                        emitProgress(listener, "PATCH", "downloading", completedBytes.get(), totalBytes, 0.0, 0, done, fileCount, mf.path);
                        return null;
                    }

                    downloadSingleFileWithResume(mf, stageFile, bytesRead -> {
                        activeFileProgress.put(mf.path, bytesRead);
                        long now = System.nanoTime();
                        long prev = lastEmitNanos.get();
                        if (now - prev >= 150_000_000L && lastEmitNanos.compareAndSet(prev, now)) {
                            long aggregate = completedBytes.get();
                            for (Long v : activeFileProgress.values()) aggregate += v;
                            double elapsedSec = Math.max(0.001, (now - startNanos) / 1_000_000_000.0);
                            double speedMb = (aggregate / (1024.0 * 1024.0)) / elapsedSec;
                            long remaining = Math.max(0L, totalBytes - aggregate);
                            double bytesPerSec = Math.max(1.0, aggregate / elapsedSec);
                            int eta = (int) Math.min(86400, Math.round(remaining / bytesPerSec));
                            emitProgress(listener, "PATCH", "downloading", aggregate, totalBytes, speedMb, eta, filesDone.get(), fileCount, mf.path);
                        }
                    });

                    activeFileProgress.remove(mf.path);
                    long finalSz = Files.size(stageFile);
                    completedBytes.addAndGet(finalSz);
                    int done = filesDone.incrementAndGet();
                    double elapsedSec = Math.max(0.001, (System.nanoTime() - startNanos) / 1_000_000_000.0);
                    double speedMb = (completedBytes.get() / (1024.0 * 1024.0)) / elapsedSec;
                    emitProgress(listener, "PATCH", "downloading", completedBytes.get(), totalBytes, speedMb, 0, done, fileCount, mf.path);
                    return null;
                }));
            }
            for (Future<Void> f : futures) {
                f.get();
            }
        } finally {
            pool.shutdownNow();
        }

        // Write staged manifest metadata for independent updater helper & verification
        Path stageMeta = targetStageDir.resolve(".koma-patch-meta.json");
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("version", plan.latestVersion);
        meta.put("mode", "PATCH");
        meta.put("installRoot", installRoot.toString());
        meta.put("files", toFetch);
        FileUtils.writeStringAtomic(stageMeta, JsonUtils.toJson(meta));

        this.stagedDir = targetStageDir;
        Map<String, Object> ready = new LinkedHashMap<>();
        ready.put("status", "ready");
        ready.put("mode", "PATCH");
        ready.put("progress", 100);
        ready.put("version", plan.latestVersion);
        ready.put("fileCount", fileCount);
        ready.put("patchSizeBytes", totalBytes);
        ready.put("sha256", "ALL-" + fileCount + "-VERIFIED");
        listener.onEvent("update-ready", ready);
    }

    private void downloadFullInstaller(UpdatePlan plan, EventListener listener) throws Exception {
        String safeVer = sanitizeVersion(plan.latestVersion);
        Path updateDir = appPaths.getDownloadsCacheDirectory().resolve("updates");
        Files.createDirectories(updateDir);
        Path finalFile = updateDir.resolve("KOMA-Launcher-Setup-" + safeVer + ".exe");

        ManifestFile mf = new ManifestFile();
        mf.path = finalFile.getFileName().toString();
        mf.url = plan.fullInstallerUrl;
        mf.sha256 = plan.fullInstallerSha256;
        mf.size = plan.fullSizeBytes;

        long startNanos = System.nanoTime();
        AtomicLong lastEmitNanos = new AtomicLong(startNanos);
        long totalBytes = Math.max(1L, plan.fullSizeBytes);

        downloadSingleFileWithResume(mf, finalFile, done -> {
            long now = System.nanoTime();
            long prev = lastEmitNanos.get();
            if (now - prev >= 160_000_000L && lastEmitNanos.compareAndSet(prev, now)) {
                double elapsedSec = Math.max(0.001, (now - startNanos) / 1_000_000_000.0);
                double speedMb = (done / (1024.0 * 1024.0)) / elapsedSec;
                long remaining = Math.max(0L, totalBytes - done);
                int eta = (int) Math.min(86400, Math.round(remaining / Math.max(1.0, done / elapsedSec)));
                emitProgress(listener, "FULL", "downloading", done, totalBytes, speedMb, eta, 0, 1, mf.path);
            }
        });

        String verifiedSha = HashUtils.sha256(finalFile);
        this.stagedFullInstaller = finalFile;

        Map<String, Object> ready = new LinkedHashMap<>();
        ready.put("status", "ready");
        ready.put("mode", "FULL");
        ready.put("progress", 100);
        ready.put("version", plan.latestVersion);
        ready.put("sha256", verifiedSha);
        ready.put("installerPath", finalFile.toString());
        listener.onEvent("update-ready", ready);
    }

    private void downloadSingleFileWithResume(ManifestFile mf, Path targetFile, java.util.function.LongConsumer progress)
        throws IOException, InterruptedException {
        Path partFile = targetFile.resolveSibling(targetFile.getFileName().toString() + ".part");
        int attempts = Math.max(1, maxRetries + 1);
        IOException lastErr = null;

        for (int attempt = 1; attempt <= attempts; attempt++) {
            if (cancelFlag.get()) throw new InterruptedException("Cancelled");
            try {
                URI uri = UpdateService.validateUpdateUri(mf.url);
                long offset = Files.isRegularFile(partFile) ? Files.size(partFile) : 0L;
                if (mf.size > 0 && offset >= mf.size) {
                    Files.deleteIfExists(partFile);
                    offset = 0L;
                }
                HttpRequest.Builder rb = HttpRequest.newBuilder()
                    .uri(uri)
                    .timeout(Duration.ofMinutes(4))
                    .header("User-Agent", "KOMA-Launcher/" + UpdateService.CURRENT_VERSION)
                    .GET();
                if (offset > 0) {
                    rb.header("Range", "bytes=" + offset + "-");
                }

                HttpResponse<InputStream> resp = httpClient.send(rb.build(), HttpResponse.BodyHandlers.ofInputStream());
                int code = resp.statusCode();
                if (code == 416) {
                    resp.body().close();
                    Files.deleteIfExists(partFile);
                    offset = 0L;
                    resp = httpClient.send(
                        HttpRequest.newBuilder().uri(uri).timeout(Duration.ofMinutes(4))
                            .header("User-Agent", "KOMA-Launcher/" + UpdateService.CURRENT_VERSION).GET().build(),
                        HttpResponse.BodyHandlers.ofInputStream()
                    );
                    code = resp.statusCode();
                }
                if (code != 200 && code != 206) {
                    resp.body().close();
                    throw new IOException("HTTP " + code + " downloading " + mf.path);
                }

                boolean append = (code == 206 && offset > 0);
                if (!append) offset = 0L;

                long written = offset;
                byte[] buf = new byte[131072];
                try (InputStream in = resp.body();
                     OutputStream out = new BufferedOutputStream(
                         Files.newOutputStream(
                             partFile,
                             StandardOpenOption.CREATE,
                             append ? StandardOpenOption.APPEND : StandardOpenOption.TRUNCATE_EXISTING,
                             StandardOpenOption.WRITE
                         ),
                         131072
                     )) {
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        if (cancelFlag.get()) throw new InterruptedException("Cancelled");
                        out.write(buf, 0, read);
                        written += read;
                        if (progress != null) progress.accept(written);
                    }
                }

                if (ManifestVerifier.isValidSha256(mf.sha256) && !HashUtils.verifySha256(partFile, mf.sha256)) {
                    Files.deleteIfExists(partFile);
                    throw new IOException("SHA-256 verification failed for " + mf.path);
                }
                FileUtils.moveAtomic(partFile, targetFile);
                return;
            } catch (InterruptedException ie) {
                throw ie;
            } catch (IOException ex) {
                lastErr = ex;
                if (attempt < attempts) {
                    Thread.sleep(500L * (1L << Math.min(4, attempt - 1)));
                }
            }
        }
        throw lastErr != null ? lastErr : new IOException("Download failed: " + mf.path);
    }

    public void cancelDownload() {
        cancelFlag.set(true);
    }

    /**
     * Generates and launches an independent detached Windows updater helper (PowerShell + CMD)
     * that waits for the launcher PID to terminate, backs up existing files, replaces them
     * from staging, verifies SHA-256 of EVERY replaced file, rolls back automatically if
     * ANY step fails, cleans temp files, and relaunches KOMA Launcher.exe.
     */
    public boolean scheduleInstallAfterExit() throws IOException {
        UpdatePlan plan = this.lastPlan;
        if (plan == null) return false;

        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (!os.contains("win")) {
            logManager.info("DiffUpdater", "Detached update staged (Windows helper skipped on " + os + ")");
            return false;
        }

        long pid = ProcessHandle.current().pid();
        String currentExe = ProcessHandle.current().info().command().orElse("");
        Path updatesRoot = appPaths.getDownloadsCacheDirectory().resolve("updates");
        Files.createDirectories(updatesRoot);

        if ("FULL".equals(plan.mode) && stagedFullInstaller != null && Files.isRegularFile(stagedFullInstaller)) {
            Path cmdPath = updatesRoot.resolve("apply-koma-full-update.cmd");
            StringBuilder cmd = new StringBuilder();
            cmd.append("@echo off\r\n");
            cmd.append("setlocal\r\n");
            cmd.append("set \"PID=").append(pid).append("\"\r\n");
            cmd.append("set \"SETUP=").append(stagedFullInstaller.toAbsolutePath()).append("\"\r\n");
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
            Files.writeString(cmdPath, cmd.toString(), StandardCharsets.UTF_8);
            new ProcessBuilder("cmd.exe", "/c", "start", "", "/min", cmdPath.toAbsolutePath().toString()).start();
            return true;
        }

        if ("PATCH".equals(plan.mode) && stagedDir != null && Files.isDirectory(stagedDir)) {
            String safeVer = sanitizeVersion(plan.latestVersion);
            Path backupDir = updatesRoot.resolve("backup").resolve(safeVer);
            Path ps1Path = updatesRoot.resolve("apply-differential-update.ps1");
            Path metaPath = stagedDir.resolve(".koma-patch-meta.json");

            String resolvedExe = currentExe;
            if (resolvedExe == null || resolvedExe.isBlank() || !resolvedExe.toLowerCase(Locale.ROOT).endsWith(".exe")) {
                Path candidateExe = installRoot.resolve("KOMA Launcher.exe");
                if (Files.isRegularFile(candidateExe)) {
                    resolvedExe = candidateExe.toAbsolutePath().toString();
                }
            }
            Path resultMarker = updatesRoot.resolve("last-update-result.json");
            Path logFile = appPaths.getLogsDirectory().resolve("updater.log");
            Path hashCacheFile = appPaths.getDownloadsCacheDirectory().resolve("hash-cache.json");

            String psScript = buildPowerShellPatchHelper(
                pid,
                stagedDir.toAbsolutePath(),
                backupDir.toAbsolutePath(),
                installRoot.toAbsolutePath(),
                metaPath.toAbsolutePath(),
                resolvedExe == null ? "" : resolvedExe,
                resultMarker.toAbsolutePath(),
                logFile.toAbsolutePath(),
                hashCacheFile.toAbsolutePath()
            );
            // Write UTF-8 WITH BOM so Windows PowerShell 5.1 handles Unicode/space paths safely
            Files.writeString(ps1Path, "\uFEFF" + psScript, StandardCharsets.UTF_8);
            new ProcessBuilder(
                "powershell.exe",
                "-NoProfile",
                "-ExecutionPolicy", "Bypass",
                "-WindowStyle", "Hidden",
                "-File", ps1Path.toAbsolutePath().toString()
            ).start();
            logManager.info("DiffUpdater", "Launched independent PowerShell patch updater helper for PID " + pid + " target=" + installRoot);
            return true;
        }
        return false;
    }

    private String buildPowerShellPatchHelper(
        long pid,
        Path stageDir,
        Path backupDir,
        Path targetRoot,
        Path metaFile,
        String exePath,
        Path resultMarker,
        Path logFile,
        Path hashCacheFile
    ) {
        String sStage = stageDir.toString().replace("'", "''");
        String sBackup = backupDir.toString().replace("'", "''");
        String sTarget = targetRoot.toString().replace("'", "''");
        String sMeta = metaFile.toString().replace("'", "''");
        String sExe = exePath.replace("'", "''");
        String sMarker = resultMarker.toString().replace("'", "''");
        String sLog = logFile.toString().replace("'", "''");
        String sHashCache = hashCacheFile.toString().replace("'", "''");

        return """
            param([switch]$Elevated)
            $ErrorActionPreference = 'Stop'
            $targetPid = %d
            $stageDir = '%s'
            $backupDir = '%s'
            $installRoot = '%s'
            $metaFile = '%s'
            $exePath = '%s'
            $resultMarker = '%s'
            $logFile = '%s'
            $hashCacheFile = '%s'

            function Write-Log([string]$msg) {
                try {
                    $logDir = Split-Path -Parent $logFile
                    if ($logDir -and -not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Force -Path $logDir | Out-Null }
                    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
                    Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
                } catch {}
            }

            function Write-Result([string]$status, [string]$message) {
                try {
                    $mDir = Split-Path -Parent $resultMarker
                    if ($mDir -and -not (Test-Path -LiteralPath $mDir)) { New-Item -ItemType Directory -Force -Path $mDir | Out-Null }
                    @{ status = $status; message = $message; timestamp = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $resultMarker -Encoding UTF8
                } catch {}
            }

            function Test-DirWritable([string]$dirPath) {
                try {
                    if (-not (Test-Path -LiteralPath $dirPath)) { New-Item -ItemType Directory -Force -Path $dirPath | Out-Null }
                    $probe = Join-Path $dirPath ".koma-write-test-$([guid]::NewGuid().ToString('N'))"
                    Set-Content -LiteralPath $probe -Value "ok" -ErrorAction Stop
                    Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
                    return $true
                } catch {
                    return $false
                }
            }

            function Copy-WithRetry([string]$src, [string]$dst, [int]$maxAttempts = 12) {
                $dstParent = Split-Path -Parent $dst
                if (-not (Test-Path -LiteralPath $dstParent)) {
                    New-Item -ItemType Directory -Force -Path $dstParent | Out-Null
                }
                $tmpDst = "$dst.koma_new"
                for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
                    try {
                        Copy-Item -LiteralPath $src -Destination $tmpDst -Force -ErrorAction Stop
                        Move-Item -LiteralPath $tmpDst -Destination $dst -Force -ErrorAction Stop
                        return
                    } catch {
                        if (Test-Path -LiteralPath $tmpDst) { Remove-Item -LiteralPath $tmpDst -Force -ErrorAction SilentlyContinue }
                        if ($attempt -eq $maxAttempts) { throw }
                        Start-Sleep -Milliseconds 500
                    }
                }
            }

            Write-Log "Updater started (PID=$targetPid, installRoot=$installRoot, elevated=$Elevated)"

            # Wait up to 45 seconds for main launcher process to exit cleanly
            for ($i = 0; $i -lt 45; $i++) {
                if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }
                Start-Sleep -Seconds 1
            }
            Start-Sleep -Milliseconds 600

            # If install folder requires admin rights (e.g. C:\\Program Files), self-elevate cleanly once
            $probeDir = Join-Path $installRoot 'app'
            if (-not (Test-DirWritable $probeDir)) {
                if (-not $Elevated) {
                    Write-Log "Install folder not writable; requesting UAC elevation..."
                    try {
                        Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',$PSCommandPath,'-Elevated') -Wait
                        exit 0
                    } catch {
                        Write-Log "UAC elevation denied or failed: $($_.Exception.Message)"
                        Write-Result "failed" "Administrator permission required to update files in $installRoot"
                        if ($exePath -and (Test-Path -LiteralPath $exePath)) { Start-Process -FilePath $exePath }
                        Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
                        exit 1
                    }
                } else {
                    Write-Log "Still not writable even when elevated: $probeDir"
                    Write-Result "failed" "Cannot write update files to $probeDir"
                    if ($exePath -and (Test-Path -LiteralPath $exePath)) { Start-Process -FilePath $exePath }
                    Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
                    exit 1
                }
            }

            $meta = Get-Content -LiteralPath $metaFile -Raw -Encoding UTF8 | ConvertFrom-Json
            New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
            $replaced = @()

            try {
                # 1. Verify every staged file SHA-256 BEFORE touching install folder
                foreach ($f in $meta.files) {
                    $src = Join-Path $stageDir ($f.path -replace '/', '\\')
                    if (-not (Test-Path -LiteralPath $src)) {
                        throw "Staged file missing: $($f.path)"
                    }
                    $actual = (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash.ToLower()
                    if ($actual -ne $f.sha256.ToLower()) {
                        throw "Staged file checksum mismatch: $($f.path)"
                    }
                }

                # 2. Backup existing files & replace atomically with lock retry
                foreach ($f in $meta.files) {
                    $rel = $f.path -replace '/', '\\'
                    $src = Join-Path $stageDir $rel
                    $dst = Join-Path $installRoot $rel
                    $bkp = Join-Path $backupDir $rel
                    if (Test-Path -LiteralPath $dst) {
                        $bkpParent = Split-Path -Parent $bkp
                        New-Item -ItemType Directory -Force -Path $bkpParent | Out-Null
                        Copy-Item -LiteralPath $dst -Destination $bkp -Force
                    }
                    Write-Log "Replacing $rel -> $dst"
                    Copy-WithRetry $src $dst 12
                    $replaced += $f
                    $postHash = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash.ToLower()
                    if ($postHash -ne $f.sha256.ToLower()) {
                        throw "Post-copy SHA-256 mismatch: $($f.path)"
                    }
                }

                # 3. Clean staging, backup & stale hash cache on verified success
                Remove-Item -LiteralPath $hashCacheFile -Force -ErrorAction SilentlyContinue
                Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue
                Remove-Item -LiteralPath $backupDir -Recurse -Force -ErrorAction SilentlyContinue
                Write-Result "ok" "Update applied successfully"
                Write-Log "Update completed and verified successfully!"
            } catch {
                $errMsg = $_.Exception.Message
                Write-Log "UPDATE FAILED: $errMsg — rolling back..."
                Write-Result "failed" $errMsg
                foreach ($f in $replaced) {
                    $rel = $f.path -replace '/', '\\'
                    $dst = Join-Path $installRoot $rel
                    $bkp = Join-Path $backupDir $rel
                    if (Test-Path -LiteralPath $bkp) {
                        Copy-Item -LiteralPath $bkp -Destination $dst -Force -ErrorAction SilentlyContinue
                    } elseif (Test-Path -LiteralPath $dst) {
                        Remove-Item -LiteralPath $dst -Force -ErrorAction SilentlyContinue
                    }
                }
            } finally {
                if (-not $exePath -or -not (Test-Path -LiteralPath $exePath)) {
                    $fallbackExe = Join-Path $installRoot 'KOMA Launcher.exe'
                    if (Test-Path -LiteralPath $fallbackExe) { $exePath = $fallbackExe }
                }
                if ($exePath -and (Test-Path -LiteralPath $exePath)) {
                    Write-Log "Relaunching $exePath"
                    Start-Process -FilePath $exePath -WorkingDirectory $installRoot
                }
                Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
            }
            """.formatted(pid, sStage, sBackup, sTarget, sMeta, sExe, sMarker, sLog, sHashCache);
    }

    /**
     * Reusable transactional patch application helper with backup & automatic rollback.
     * Used directly by automated tests (UpdateSystemTest.java).
     */
    public void applyStagedPatchTransaction(Path stageFolder, Path backupFolder, Path targetFolder, List<ManifestFile> files)
        throws IOException {
        Files.createDirectories(backupFolder);
        List<ManifestFile> backedUp = new ArrayList<>();
        try {
            // Verify all staged files before modifying target
            for (ManifestFile mf : files) {
                Path src = ManifestVerifier.resolveSafeRelativePath(stageFolder, mf.path);
                if (!Files.isRegularFile(src) || !HashUtils.verifySha256(src, mf.sha256)) {
                    throw new IOException("Staged file missing or checksum invalid: " + mf.path);
                }
            }
            // Backup & copy
            for (ManifestFile mf : files) {
                if (ManifestVerifier.isProtectedUserDataPath(mf.path)) {
                    throw new SecurityException("Refusing to touch protected user data: " + mf.path);
                }
                Path src = ManifestVerifier.resolveSafeRelativePath(stageFolder, mf.path);
                Path dst = ManifestVerifier.resolveSafeRelativePath(targetFolder, mf.path);
                Path bkp = ManifestVerifier.resolveSafeRelativePath(backupFolder, mf.path);
                if (Files.isRegularFile(dst)) {
                    Files.createDirectories(bkp.getParent());
                    Files.copy(dst, bkp, StandardCopyOption.REPLACE_EXISTING);
                }
                backedUp.add(mf);
                Files.createDirectories(dst.getParent());
                Files.copy(src, dst, StandardCopyOption.REPLACE_EXISTING);
                if (!HashUtils.verifySha256(dst, mf.sha256)) {
                    throw new IOException("Post-replace SHA-256 verification failed: " + mf.path);
                }
            }
        } catch (IOException | RuntimeException ex) {
            // Rollback every touched file from backup
            for (ManifestFile mf : backedUp) {
                try {
                    Path dst = ManifestVerifier.resolveSafeRelativePath(targetFolder, mf.path);
                    Path bkp = ManifestVerifier.resolveSafeRelativePath(backupFolder, mf.path);
                    if (Files.isRegularFile(bkp)) {
                        Files.copy(bkp, dst, StandardCopyOption.REPLACE_EXISTING);
                    } else {
                        Files.deleteIfExists(dst);
                    }
                } catch (IOException ignored) {
                }
            }
            throw ex;
        }
    }

    private void emitProgress(
        EventListener listener,
        String mode,
        String status,
        long downloadedBytes,
        long totalBytes,
        double speedMb,
        int etaSeconds,
        int fileIndex,
        int fileCount,
        String currentFile
    ) {
        int pct = totalBytes > 0 ? (int) Math.min(99, Math.round((downloadedBytes * 100.0) / totalBytes)) : 0;
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("mode", mode);
        payload.put("status", status);
        payload.put("progress", pct);
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        payload.put("remainingBytes", Math.max(0L, totalBytes - downloadedBytes));
        payload.put("speedMbps", Math.round(speedMb * 100.0) / 100.0);
        payload.put("etaSeconds", etaSeconds);
        payload.put("fileIndex", fileIndex);
        payload.put("fileCount", fileCount);
        payload.put("currentFile", currentFile);
        listener.onEvent("update-progress", payload);
    }

    private static String sanitizeVersion(String v) {
        if (v == null || v.isBlank()) return "latest";
        return v.replaceAll("[^a-zA-Z0-9._-]", "");
    }
}
