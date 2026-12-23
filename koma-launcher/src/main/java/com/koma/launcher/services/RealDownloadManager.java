package com.koma.launcher.services;

import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.utils.FileUtils;
import com.koma.launcher.utils.HashUtils;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

/**
 * Real streaming HTTP download engine with:
 * - Allowlisted HTTPS domains & IP SSRF protection
 * - True Range-based pause/resume via .part files
 * - Exact byte progress & monotonic MB/s speed measurement
 * - Real SHA-1 / SHA-256 / SHA-512 checksum verification
 * - Retries with exponential backoff
 */
public final class RealDownloadManager {

    private static final Set<String> ALLOWED_HOSTS = Set.of(
        "piston-meta.mojang.com",
        "piston-data.mojang.com",
        "launchermeta.mojang.com",
        "launcher.mojang.com",
        "resources.download.minecraft.net",
        "libraries.minecraft.net",
        "meta.fabricmc.net",
        "maven.fabricmc.net",
        "meta.quiltmc.org",
        "maven.quiltmc.org",
        "maven.neoforged.net",
        "maven.minecraftforge.net",
        "files.minecraftforge.net",
        "repo1.maven.org",
        "repo.maven.apache.org",
        "maven.architectury.dev",
        "maven.shedaniel.me",
        "maven.terraformersmc.com",
        "maven.creeperhost.net",
        "maven.blamejared.com",
        "api.modrinth.com",
        "cdn.modrinth.com",
        "cdn-raw.modrinth.com",
        "api.adoptium.net",
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    );

    private static final long DNS_CACHE_TTL_MS = 60_000L;
    private static final Map<String, Long> VALIDATED_HOSTS_CACHE = new ConcurrentHashMap<>();
    private static final Map<Path, Object> TARGET_LOCKS = new ConcurrentHashMap<>();

    public record DownloadSpec(
        String id,
        String title,
        String category,
        String source,
        String url,
        Path targetFile,
        long expectedSizeBytes,
        String expectedHashAlgorithm,
        String expectedHashHex
    ) {}

    private static final class ActiveTask {
        final DownloadSpec spec;
        final LauncherData.DownloadItem item;
        final AtomicBoolean paused = new AtomicBoolean(false);
        final AtomicBoolean cancelled = new AtomicBoolean(false);
        final Runnable onComplete;
        final Consumer<String> onError;

        ActiveTask(DownloadSpec spec, LauncherData.DownloadItem item, Runnable onComplete, Consumer<String> onError) {
            this.spec = spec;
            this.item = item;
            this.onComplete = onComplete;
            this.onError = onError;
        }
    }

    private final HttpClient httpClient = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .executor(Executors.newVirtualThreadPerTaskExecutor())
        .connectTimeout(Duration.ofSeconds(15))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

    private final LogManager logManager;
    private final Consumer<LauncherData.DownloadItem> progressListener;
    private final Map<String, ActiveTask> tasks = new ConcurrentHashMap<>();
    private final ScheduledExecutorService stallWatchdog = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "koma-dl-watchdog");
        t.setDaemon(true);
        return t;
    });
    private volatile ExecutorService pool;
    private volatile int currentConcurrency;
    private volatile int maxRetries = 3;
    private volatile int bandwidthLimitMbps = 0;

    public RealDownloadManager(LogManager logManager, int concurrency, Consumer<LauncherData.DownloadItem> progressListener) {
        this.logManager = logManager;
        this.progressListener = progressListener;
        this.currentConcurrency = Math.max(2, Math.min(16, concurrency));
        this.pool = Executors.newFixedThreadPool(this.currentConcurrency);
    }

    public synchronized void configure(int maxRetries, int bandwidthLimitMbps) {
        this.maxRetries = Math.max(0, Math.min(10, maxRetries));
        this.bandwidthLimitMbps = Math.max(0, bandwidthLimitMbps);
    }

    public synchronized void setConcurrency(int concurrency) {
        int clamped = Math.max(2, Math.min(16, concurrency));
        if (clamped != this.currentConcurrency) {
            ExecutorService old = this.pool;
            this.currentConcurrency = clamped;
            this.pool = Executors.newFixedThreadPool(clamped);
            old.shutdown();
        }
    }

    public static URI validateAllowedHttpsUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new SecurityException("Download URL must not be blank");
        }
        URI uri = URI.create(rawUrl.trim());
        String scheme = uri.getScheme();
        if (scheme == null || !scheme.equalsIgnoreCase("https")) {
            throw new SecurityException("Only HTTPS downloads are permitted: " + rawUrl);
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new SecurityException("Missing host in download URL");
        }
        String lowerHost = host.toLowerCase(Locale.ROOT);
        if (!ALLOWED_HOSTS.contains(lowerHost)
            && !lowerHost.endsWith(".githubusercontent.com")
            && !lowerHost.endsWith(".mojang.com")
            && !lowerHost.endsWith(".minecraft.net")
            && !lowerHost.endsWith(".fabricmc.net")
            && !lowerHost.endsWith(".quiltmc.org")
            && !lowerHost.endsWith(".neoforged.net")
            && !lowerHost.endsWith(".minecraftforge.net")
            && !lowerHost.endsWith(".maven.org")
            && !lowerHost.endsWith(".modrinth.com")
            && !lowerHost.endsWith(".adoptium.net")) {
            throw new SecurityException("Host not in KOMA download allowlist: " + lowerHost);
        }
        long now = System.currentTimeMillis();
        Long cachedExpiry = VALIDATED_HOSTS_CACHE.get(lowerHost);
        if (cachedExpiry != null && cachedExpiry > now) {
            return uri;
        }
        try {
            for (InetAddress addr : InetAddress.getAllByName(lowerHost)) {
                if (addr.isLoopbackAddress() || addr.isAnyLocalAddress()
                    || addr.isLinkLocalAddress() || addr.isSiteLocalAddress()) {
                    throw new SecurityException("Blocked private/loopback address for host: " + lowerHost);
                }
            }
            VALIDATED_HOSTS_CACHE.put(lowerHost, now + DNS_CACHE_TTL_MS);
        } catch (IOException e) {
            throw new IllegalStateException("DNS lookup failed for " + lowerHost + ": " + e.getMessage(), e);
        }
        return uri;
    }

    /**
     * Direct synchronous file download with real streaming, SHA verification, and retry backoff.
     * Used by MinecraftInstaller, Adoptium downloader, and Modrinth .mrpack installers.
     */
    public Path downloadFileVerified(
        String url,
        Path targetFile,
        String hashAlgorithm,
        String expectedHash,
        long expectedSize,
        AtomicBoolean cancelFlag,
        AtomicBoolean pauseFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        Path normalizedTarget = targetFile.toAbsolutePath().normalize();
        Object lock = TARGET_LOCKS.computeIfAbsent(normalizedTarget, k -> new Object());
        synchronized (lock) {
            try {
                return downloadFileVerifiedLocked(
                    url,
                    normalizedTarget,
                    hashAlgorithm,
                    expectedHash,
                    expectedSize,
                    cancelFlag,
                    pauseFlag,
                    callback
                );
            } finally {
                // Keep lock map bounded once file settles
                TARGET_LOCKS.remove(normalizedTarget, lock);
            }
        }
    }

    private Path downloadFileVerifiedLocked(
        String url,
        Path targetFile,
        String hashAlgorithm,
        String expectedHash,
        long expectedSize,
        AtomicBoolean cancelFlag,
        AtomicBoolean pauseFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        // Reuse already-verified non-empty file on disk
        if (Files.isRegularFile(targetFile) && Files.size(targetFile) > 0) {
            if (expectedHash != null && !expectedHash.isBlank()
                && HashUtils.verifyHash(targetFile, hashAlgorithm, expectedHash)) {
                long size = Files.size(targetFile);
                if (callback != null) callback.onProgress(size, size, 0.0);
                return targetFile;
            }
            if ((expectedHash == null || expectedHash.isBlank()) && expectedSize > 0
                && Files.size(targetFile) == expectedSize) {
                if (callback != null) callback.onProgress(expectedSize, expectedSize, 0.0);
                return targetFile;
            }
        }

        Path parent = targetFile.getParent();
        if (parent != null) Files.createDirectories(parent);
        Path partFile = targetFile.resolveSibling(targetFile.getFileName().toString() + ".part");

        IOException lastError = null;
        int attempts = Math.max(1, maxRetries + 1);

        for (int attempt = 1; attempt <= attempts; attempt++) {
            if (cancelFlag != null && cancelFlag.get()) {
                throw new InterruptedException("Download cancelled");
            }
            try {
                // Validate URI inside retry loop so transient DNS glitches can retry
                URI uri = validateAllowedHttpsUri(url);

                long existingOffset = Files.isRegularFile(partFile) ? Files.size(partFile) : 0L;
                HttpRequest.Builder reqBuilder = HttpRequest.newBuilder()
                    .uri(uri)
                    .timeout(Duration.ofSeconds(45))
                    .header("User-Agent", "KOMA-Launcher/1.0.0")
                    .GET();
                if (existingOffset > 0 && (expectedSize <= 0 || existingOffset < expectedSize)) {
                    reqBuilder.header("Range", "bytes=" + existingOffset + "-");
                } else if (existingOffset > 0) {
                    Files.deleteIfExists(partFile);
                    existingOffset = 0L;
                }

                HttpResponse<InputStream> response = httpClient.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofInputStream());
                int status = response.statusCode();

                if (status == 416) {
                    // Range not satisfiable; restart fresh
                    response.body().close();
                    Files.deleteIfExists(partFile);
                    existingOffset = 0L;
                    HttpRequest freshReq = HttpRequest.newBuilder()
                        .uri(uri)
                        .timeout(Duration.ofSeconds(45))
                        .header("User-Agent", "KOMA-Launcher/1.0.0")
                        .GET()
                        .build();
                    response = httpClient.send(freshReq, HttpResponse.BodyHandlers.ofInputStream());
                    status = response.statusCode();
                }

                if (status != 200 && status != 206) {
                    response.body().close();
                    throw new HttpStatusException(status, "HTTP " + status + " downloading " + url);
                }

                // If server ignored Range and sent 200, overwrite .part from byte 0
                boolean append = (status == 206 && existingOffset > 0);
                if (!append) {
                    existingOffset = 0L;
                }

                long contentLength = response.headers().firstValueAsLong("Content-Length").orElse(-1L);
                long totalBytes = contentLength > 0 ? existingOffset + contentLength : Math.max(expectedSize, 0L);

                long writtenTotal = existingOffset;
                long startNanos = System.nanoTime();
                long lastEmitNanos = startNanos;
                long bytesSinceStart = 0L;
                byte[] buffer = new byte[131072];

                AtomicLong lastReadNanos = new AtomicLong(System.nanoTime());
                AtomicBoolean stalledOut = new AtomicBoolean(false);
                try (InputStream in = response.body();
                     OutputStream out = new java.io.BufferedOutputStream(
                         Files.newOutputStream(
                             partFile,
                             StandardOpenOption.CREATE,
                             append ? StandardOpenOption.APPEND : StandardOpenOption.TRUNCATE_EXISTING,
                             StandardOpenOption.WRITE
                         ),
                         131072
                     )) {
                    ScheduledFuture<?> watchdogTask = stallWatchdog.scheduleAtFixedRate(() -> {
                        if ((cancelFlag != null && cancelFlag.get()) || (pauseFlag != null && pauseFlag.get())) {
                            try { in.close(); } catch (IOException ignored) {}
                            return;
                        }
                        if ((System.nanoTime() - lastReadNanos.get()) > 20_000_000_000L) {
                            stalledOut.set(true);
                            try { in.close(); } catch (IOException ignored) {}
                        }
                    }, 5, 5, TimeUnit.SECONDS);
                    try {
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            lastReadNanos.set(System.nanoTime());
                            if (cancelFlag != null && cancelFlag.get()) {
                                throw new InterruptedException("Download cancelled");
                            }
                            if (pauseFlag != null && pauseFlag.get()) {
                                throw new PausedException();
                            }
                            out.write(buffer, 0, read);
                            writtenTotal += read;
                            bytesSinceStart += read;

                            // Optional bandwidth throttle (MB/s)
                            if (bandwidthLimitMbps > 0) {
                                double targetBytesPerSec = bandwidthLimitMbps * 1024.0 * 1024.0;
                                double elapsedSec = (System.nanoTime() - startNanos) / 1_000_000_000.0;
                                double expectedSec = bytesSinceStart / targetBytesPerSec;
                                if (expectedSec > elapsedSec) {
                                    long sleepMs = (long) ((expectedSec - elapsedSec) * 1000.0);
                                    if (sleepMs > 0) Thread.sleep(Math.min(sleepMs, 250));
                                }
                            }

                            long now = System.nanoTime();
                            if (callback != null && (now - lastEmitNanos) >= 180_000_000L) {
                                double elapsedSec = Math.max(0.001, (now - startNanos) / 1_000_000_000.0);
                                double speedMbPerSec = (bytesSinceStart / (1024.0 * 1024.0)) / elapsedSec;
                                callback.onProgress(writtenTotal, totalBytes, speedMbPerSec);
                                lastEmitNanos = now;
                            }
                        }
                    } catch (IOException ioEx) {
                        if (cancelFlag != null && cancelFlag.get()) {
                            throw new InterruptedException("Download cancelled");
                        }
                        if (pauseFlag != null && pauseFlag.get()) {
                            throw new PausedException();
                        }
                        if (stalledOut.get()) {
                            throw new IOException("Connection stalled (no data received for 20s) — retrying", ioEx);
                        }
                        throw ioEx;
                    } finally {
                        watchdogTask.cancel(false);
                    }
                }

                // Real cryptographic checksum verification
                if (expectedHash != null && !expectedHash.isBlank()) {
                    if (!HashUtils.verifyHash(partFile, hashAlgorithm, expectedHash)) {
                        Files.deleteIfExists(partFile);
                        throw new IOException("Checksum mismatch (" + hashAlgorithm + ") for " + targetFile.getFileName());
                    }
                } else if (Files.size(partFile) == 0L) {
                    Files.deleteIfExists(partFile);
                    throw new IOException("Received empty file downloading " + url);
                }

                FileUtils.moveAtomic(partFile, targetFile);
                long finalSize = Files.size(targetFile);
                if (callback != null) {
                    callback.onProgress(finalSize, finalSize, 0.0);
                }
                return targetFile;
            } catch (PausedException pe) {
                throw pe;
            } catch (InterruptedException ie) {
                throw ie;
            } catch (HttpStatusException hse) {
                int code = hse.getStatusCode();
                if (code == 400 || code == 401 || code == 403 || code == 404 || code == 410) {
                    Files.deleteIfExists(partFile);
                    throw hse;
                }
                lastError = hse;
                if (attempt < attempts) {
                    Thread.sleep(600L * attempt);
                }
            } catch (IllegalStateException dnsEx) {
                // Transient DNS lookup failure from validateAllowedHttpsUri
                lastError = new IOException(dnsEx.getMessage(), dnsEx);
                if (attempt < attempts) {
                    Thread.sleep(600L * attempt);
                }
            } catch (IOException ex) {
                lastError = ex;
                if (attempt < attempts) {
                    Thread.sleep(600L * attempt);
                }
            }
        }
        throw lastError != null ? lastError : new IOException("Download failed: " + url);
    }

    public LauncherData.DownloadItem enqueue(DownloadSpec spec, Runnable onComplete, Consumer<String> onError) {
        long size = Math.max(1L, spec.expectedSizeBytes());
        double sizeMb = Math.max(0.01, size / (1024.0 * 1024.0));
        LauncherData.DownloadItem item = new LauncherData.DownloadItem(
            spec.id(),
            spec.title(),
            spec.category(),
            spec.source(),
            round2(sizeMb),
            spec.expectedHashHex()
        );
        item.totalBytes = size;
        item.targetPath = spec.targetFile().toString();
        ActiveTask task = new ActiveTask(spec, item, onComplete, onError);
        tasks.put(item.id, task);
        emit(item);
        submitTask(task);
        return item;
    }

    public boolean pause(String id) {
        ActiveTask task = tasks.get(id);
        if (task == null) return false;
        task.paused.set(true);
        task.item.status = "Paused";
        task.item.speedMbps = 0;
        emit(task.item);
        return true;
    }

    public boolean resume(String id) {
        ActiveTask task = tasks.get(id);
        if (task == null || (!"Paused".equals(task.item.status) && !"Failed".equals(task.item.status))) {
            return false;
        }
        task.paused.set(false);
        task.cancelled.set(false);
        task.item.status = "Queued";
        task.item.errorMessage = "";
        emit(task.item);
        submitTask(task);
        return true;
    }

    public boolean cancel(String id) {
        ActiveTask task = tasks.get(id);
        if (task == null) return false;
        task.cancelled.set(true);
        task.paused.set(false);
        task.item.status = "Cancelled";
        task.item.speedMbps = 0;
        emit(task.item);
        try {
            Path partFile = task.spec.targetFile().resolveSibling(task.spec.targetFile().getFileName().toString() + ".part");
            Files.deleteIfExists(partFile);
        } catch (IOException ignored) {
        }
        return true;
    }

    private void submitTask(ActiveTask task) {
        pool.submit(() -> {
            LauncherData.DownloadItem item = task.item;
            item.status = "Downloading";
            emit(item);
            try {
                downloadFileVerified(
                    task.spec.url(),
                    task.spec.targetFile(),
                    task.spec.expectedHashAlgorithm(),
                    task.spec.expectedHashHex(),
                    task.spec.expectedSizeBytes(),
                    task.cancelled,
                    task.paused,
                    (done, total, speedMb) -> {
                        item.downloadedBytes = done;
                        if (total > 0) {
                            item.totalBytes = total;
                            item.sizeMb = round2(total / (1024.0 * 1024.0));
                            item.progress = (int) Math.min(99, Math.round((done * 100.0) / total));
                        }
                        item.downloadedMb = round2(done / (1024.0 * 1024.0));
                        item.speedMbps = round2(speedMb);
                        emit(item);
                    }
                );
                // Populate real computed SHA-1 if none was provided by server
                if (item.sha1 == null || item.sha1.isBlank()) {
                    item.sha1 = HashUtils.sha1(task.spec.targetFile());
                }
                item.downloadedBytes = item.totalBytes;
                item.downloadedMb = item.sizeMb;
                item.speedMbps = 0;
                item.progress = 100;
                item.status = "Completed";
                logManager.info("Downloads", "Verified " + task.spec.expectedHashAlgorithm() + " for " + item.title + " (" + item.sha1.substring(0, Math.min(8, item.sha1.length())) + ")");
                emit(item);
                if (task.onComplete != null) task.onComplete.run();
            } catch (PausedException pe) {
                item.status = "Paused";
                item.speedMbps = 0;
                emit(item);
            } catch (InterruptedException ie) {
                item.status = "Cancelled";
                item.speedMbps = 0;
                emit(item);
            } catch (Exception ex) {
                item.status = "Failed";
                item.speedMbps = 0;
                item.errorMessage = ex.getMessage() == null ? ex.getClass().getSimpleName() : ex.getMessage();
                logManager.warn("Downloads", "Failed " + item.title + ": " + item.errorMessage);
                emit(item);
                if (task.onError != null) task.onError.accept(item.errorMessage);
            }
        });
    }

    private void emit(LauncherData.DownloadItem item) {
        if (progressListener != null) {
            progressListener.accept(item);
        }
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    @FunctionalInterface
    public interface ProgressCallback {
        void onProgress(long downloadedBytes, long totalBytes, double speedMbPerSec);
    }

    public static final class PausedException extends IOException {
        public PausedException() {
            super("Download paused");
        }
    }

    public static final class HttpStatusException extends IOException {
        private final int statusCode;

        public HttpStatusException(int statusCode, String message) {
            super(message);
            this.statusCode = statusCode;
        }

        public int getStatusCode() {
            return statusCode;
        }
    }

    public void shutdown() {
        tasks.values().forEach(t -> t.cancelled.set(true));
        stallWatchdog.shutdownNow();
        pool.shutdownNow();
    }
}
