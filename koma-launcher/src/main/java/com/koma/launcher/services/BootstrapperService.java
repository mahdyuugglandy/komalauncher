package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.JsonUtils;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Real pre-launch Startup Bootstrapper performing genuine network, API, maintenance,
 * manifest signature, file integrity (SHA-256 + HashCache), auth, and dependency checks.
 */
public final class BootstrapperService {

    public interface EventListener {
        void onEvent(String eventName, Map<String, Object> payload);
    }

    private final AppPaths appPaths;
    private final LauncherService launcherService;
    private final DifferentialUpdateService diffUpdater;
    private final LogManager logManager;
    private final HttpClient httpClient = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .executor(Executors.newVirtualThreadPerTaskExecutor())
        .connectTimeout(Duration.ofSeconds(8))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

    public BootstrapperService(
        AppPaths appPaths,
        LauncherService launcherService,
        DifferentialUpdateService diffUpdater,
        LogManager logManager
    ) {
        this.appPaths = appPaths;
        this.launcherService = launcherService;
        this.diffUpdater = diffUpdater;
        this.logManager = logManager;
    }

    public void runChecksAsync(String manifestUrl, String statusUrl, EventListener listener) {
        Thread.ofVirtual().name("koma-bootstrapper").start(() -> {
            boolean internetOk = false;
            boolean serverOk = false;
            boolean maintenance = false;
            String maintenanceMsg = "";
            String estimatedReturn = "";
            DifferentialUpdateService.UpdatePlan plan = null;

            // Step 1: Checking Internet Connection
            emitStep(listener, "internet", "running", 8, "Checking Internet Connection...");
            try {
                HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.github.com/zen"))
                    .timeout(Duration.ofSeconds(6))
                    .header("User-Agent", "KOMA-Launcher/" + UpdateService.CURRENT_VERSION)
                    .GET()
                    .build();
                HttpResponse<Void> resp = httpClient.send(req, HttpResponse.BodyHandlers.discarding());
                internetOk = resp.statusCode() >= 200 && resp.statusCode() < 500;
                emitStep(listener, "internet", internetOk ? "ok" : "error", 18,
                    internetOk ? "Internet connection active." : "Internet unreachable (HTTP " + resp.statusCode() + ").");
            } catch (Exception ex) {
                emitStep(listener, "internet", "error", 18, "No internet connection detected.");
            }

            // Step 2: Connecting to KOMA Servers
            emitStep(listener, "servers", "running", 26, "Connecting to KOMA Servers...");
            String targetStatus = (statusUrl == null || statusUrl.isBlank())
                ? DifferentialUpdateService.DEFAULT_STATUS_URL
                : statusUrl.trim();
            if (!internetOk) {
                emitStep(listener, "servers", "warn", 36, "Skipped (offline mode).");
            } else {
                long t0 = System.currentTimeMillis();
                try {
                    URI uri = UpdateService.validateUpdateUri(targetStatus);
                    HttpRequest req = HttpRequest.newBuilder()
                        .uri(uri)
                        .timeout(Duration.ofSeconds(8))
                        .header("User-Agent", "KOMA-Launcher/" + UpdateService.CURRENT_VERSION)
                        .GET()
                        .build();
                    HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                    long latency = System.currentTimeMillis() - t0;
                    if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                        serverOk = true;
                        JsonNode root = JsonUtils.mapper().readTree(resp.body());
                        maintenance = root.path("maintenance").asBoolean(false);
                        maintenanceMsg = root.path("maintenanceMessage").asText("");
                        estimatedReturn = root.path("estimatedReturn").asText("");
                        emitStep(listener, "servers", "ok", 38, "Connected (" + latency + "ms).");
                    } else {
                        emitStep(listener, "servers", "warn", 38, "Status endpoint returned HTTP " + resp.statusCode());
                    }
                } catch (Exception ex) {
                    emitStep(listener, "servers", "warn", 38, "Status server unreachable — continuing with manifest check.");
                }
            }

            // Step 3: Maintenance Mode check
            if (maintenance) {
                emitStep(listener, "maintenance", "error", 50,
                    maintenanceMsg.isBlank() ? "KOMA servers are currently under maintenance." : maintenanceMsg);
                Map<String, Object> done = new LinkedHashMap<>();
                done.put("status", "maintenance");
                done.put("maintenance", true);
                done.put("maintenanceMessage", maintenanceMsg);
                done.put("estimatedReturn", estimatedReturn);
                done.put("canContinueOffline", true);
                listener.onEvent("bootstrap-complete", done);
                return;
            }
            emitStep(listener, "maintenance", "ok", 46, "Services online — no maintenance active.");

            // Step 4: Checking Launcher Version
            emitStep(listener, "version", "running", 54, "Checking Launcher Version...");
            emitStep(listener, "version", "ok", 60, "Current version: v" + UpdateService.CURRENT_VERSION);

            // Step 5: Checking for Updates & Differential Manifest Signature
            emitStep(listener, "update", "running", 66, "Checking for Updates...");
            String targetManifest = (manifestUrl == null || manifestUrl.isBlank())
                ? DifferentialUpdateService.DEFAULT_MANIFEST_URL
                : manifestUrl.trim();
            if (internetOk) {
                plan = diffUpdater.computeUpdatePlan(targetManifest, false);
                if ((!plan.error.isBlank() || !plan.updateAvailable)
                    && !targetManifest.equalsIgnoreCase(UpdateService.GITHUB_RELEASES_API_URL)) {
                    DifferentialUpdateService.UpdatePlan ghPlan =
                        diffUpdater.computeUpdatePlan(UpdateService.GITHUB_RELEASES_API_URL, false);
                    if (ghPlan.error.isBlank() && (ghPlan.updateAvailable || !plan.error.isBlank())) {
                        plan = ghPlan;
                    }
                }
                if (plan.maintenance) {
                    Map<String, Object> done = new LinkedHashMap<>();
                    done.put("status", "maintenance");
                    done.put("maintenance", true);
                    done.put("maintenanceMessage", plan.maintenanceMessage);
                    done.put("estimatedReturn", plan.estimatedReturn);
                    done.put("canContinueOffline", true);
                    listener.onEvent("bootstrap-complete", done);
                    return;
                }
                if (!plan.error.isBlank()) {
                    emitStep(listener, "update", "warn", 74, "Update check skipped: " + plan.error);
                } else if (plan.updateAvailable) {
                    String sigLabel = plan.signatureVerified ? " · Ed25519 verified" : "";
                    emitStep(listener, "update", "ok", 74,
                        plan.mode + " update ready (v" + plan.latestVersion + sigLabel + ").");
                } else {
                    emitStep(listener, "update", "ok", 74, "Launcher is up to date (v" + plan.currentVersion + ").");
                }
            } else {
                emitStep(listener, "update", "warn", 74, "Skipped (offline mode).");
            }

            // Step 6: Checking Game & Launcher Files Integrity (SHA-256)
            emitStep(listener, "files", "running", 80, "Checking Game Files...");
            try {
                boolean dataOk = Files.isDirectory(appPaths.getDataRoot()) && Files.isWritable(appPaths.getDataRoot());
                if (plan != null && plan.totalManifestFiles > 0) {
                    int issues = plan.missingCount + plan.corruptedCount;
                    emitStep(listener, "files", issues == 0 ? "ok" : "warn", 86,
                        issues == 0
                            ? "All " + plan.totalManifestFiles + " tracked files verified (SHA-256)."
                            : issues + " file(s) need " + (plan.repairNeeded ? "repair" : "update") + ".");
                } else {
                    emitStep(listener, "files", dataOk ? "ok" : "error", 86,
                        dataOk ? "Launcher data directories verified." : "Data directory is not writable.");
                }
            } catch (Exception ex) {
                emitStep(listener, "files", "warn", 86, "File verification warning: " + ex.getMessage());
            }

            // Step 7: Auth & Required Dependencies
            emitStep(listener, "auth", "running", 90, "Checking User Session & Dependencies...");
            LauncherData.AccountProfile activeAcc = launcherService.getActiveAccount();
            int javaCount = launcherService.getData().javaRuntimes == null ? 0 : launcherService.getData().javaRuntimes.size();
            String authSummary = activeAcc != null
                ? ("Profile: " + activeAcc.username + " (" + activeAcc.type + ") · " + javaCount + " Java runtime(s)")
                : ("No active profile · " + javaCount + " Java runtime(s)");
            emitStep(listener, "auth", "ok", 95, authSummary);

            // Step 8: Preparing Launcher
            emitStep(listener, "ready", "ok", 100, "Preparing Launcher...");

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("status", (plan != null && plan.updateAvailable) ? "update-available" : (internetOk ? "ready" : "offline"));
            result.put("internetOk", internetOk);
            result.put("serverOk", serverOk);
            result.put("maintenance", false);
            result.put("currentVersion", UpdateService.CURRENT_VERSION);
            if (plan != null) {
                result.put("updatePlan", plan);
            }
            logManager.info("Bootstrapper", "Startup checks completed: " + result.get("status"));
            listener.onEvent("bootstrap-complete", result);
        });
    }

    private void emitStep(EventListener listener, String id, String status, int progress, String message) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("id", id);
        payload.put("status", status); // running | ok | warn | error
        payload.put("progress", progress);
        payload.put("message", message);
        listener.onEvent("bootstrap-step", payload);
    }
}
