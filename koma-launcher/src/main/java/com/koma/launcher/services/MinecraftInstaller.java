package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.koma.launcher.java.JavaDetector;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.FileUtils;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Real Minecraft installer:
 * - Official Mojang version_manifest_v2 + version JSON + OS/arch rule evaluation
 * - Client JAR, libraries, natives extraction (Zip-Slip protected), asset index & concurrent asset downloads
 * - Official Fabric & Quilt loader profile JSON merging & Maven artifact downloads
 * - Real NeoForge/Forge version metadata resolution
 * - Real Adoptium Eclipse Temurin JRE download, SHA-256 verification, and extraction
 */
public final class MinecraftInstaller {

    public static final String KOMA_CLIENT_INSTALLATION_ID = "koma-client-1.8.9";
    public static final String KOMA_CLIENT_VERSION_ID = "koma-Client 1.8.9";
    public static final String KOMA_CLIENT_BASE_MC = "1.8.9";
    public static final String KOMA_CLIENT_FORGE_VERSION = "11.15.1.2318-1.8.9";
    public static final String KOMA_CLIENT_FORGE_PROFILE_ID = "1.8.9-forge1.8.9-11.15.1.2318-1.8.9";

    public record InstallProgress(String stage, int percent) {}

    public record InstalledVersionPlan(
        String effectiveVersionId,
        String vanillaVersionId,
        String mainClass,
        String assetIndexId,
        String versionType,
        Path clientJar,
        Path nativesDir,
        List<Path> classpathJars,
        JsonNode versionJson
    ) {}

    private final HttpClient httpClient = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofSeconds(15))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

    private final AppPaths appPaths;
    private final RealDownloadManager downloadManager;
    private final LogManager logManager;

    public MinecraftInstaller(AppPaths appPaths, RealDownloadManager downloadManager, LogManager logManager) {
        this.appPaths = appPaths;
        this.downloadManager = downloadManager;
        this.logManager = logManager;
    }

    public List<String> fetchLoaderVersions(String loader, String mcVersion) {
        List<String> versions = new ArrayList<>();
        String cleanLoader = loader == null ? "" : loader.toLowerCase(Locale.ROOT);
        try {
            if ("fabric".equals(cleanLoader)) {
                HttpResponse<String> res = get("https://meta.fabricmc.net/v2/versions/loader/" + enc(mcVersion));
                if (res.statusCode() == 200) {
                    for (JsonNode n : JsonUtils.mapper().readTree(res.body())) {
                        String v = n.path("loader").path("version").asText();
                        if (!v.isBlank()) versions.add(v);
                        if (versions.size() >= 25) break;
                    }
                }
            } else if ("quilt".equals(cleanLoader)) {
                HttpResponse<String> res = get("https://meta.quiltmc.org/v3/versions/loader/" + enc(mcVersion));
                if (res.statusCode() == 200) {
                    for (JsonNode n : JsonUtils.mapper().readTree(res.body())) {
                        String v = n.path("loader").path("version").asText();
                        if (!v.isBlank()) versions.add(v);
                        if (versions.size() >= 25) break;
                    }
                }
            } else if ("forge".equals(cleanLoader)) {
                HttpResponse<String> res = get("https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json");
                if (res.statusCode() == 200) {
                    JsonNode promos = JsonUtils.mapper().readTree(res.body()).path("promos");
                    String rec = promos.path(mcVersion + "-recommended").asText("");
                    String latest = promos.path(mcVersion + "-latest").asText("");
                    if (!rec.isBlank()) versions.add(rec);
                    if (!latest.isBlank() && !latest.equals(rec)) versions.add(latest);
                }
            } else if ("neoforge".equals(cleanLoader)) {
                HttpResponse<String> res = get("https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml");
                if (res.statusCode() == 200) {
                    // Match NeoForge versioning (e.g. 1.21.4 -> 21.4.x)
                    String prefix = mcVersion.startsWith("1.") ? mcVersion.substring(2) + "." : "";
                    java.util.regex.Matcher m = java.util.regex.Pattern.compile("<version>([^<]+)</version>").matcher(res.body());
                    List<String> matched = new ArrayList<>();
                    while (m.find()) {
                        String v = m.group(1);
                        if (prefix.isEmpty() || v.startsWith(prefix)) matched.add(v);
                    }
                    java.util.Collections.reverse(matched);
                    for (int i = 0; i < Math.min(25, matched.size()); i++) {
                        versions.add(matched.get(i));
                    }
                }
            }
        } catch (Exception e) {
            logManager.warn("Installer", "Could not fetch " + loader + " versions for " + mcVersion + ": " + e.getMessage());
        }
        return versions;
    }

    /**
     * Ensures Minecraft (and Fabric/Quilt loader when selected) is completely downloaded,
     * SHA-1 verified, natives extracted, and ready to launch.
     */
    public InstalledVersionPlan ensureInstalled(
        String mcVersion,
        String loader,
        String loaderVersion,
        int concurrency,
        AtomicBoolean cancelFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        String resolvedMcVersion = mcVersion == null ? "" : mcVersion.trim();
        String cleanLoader = loader == null ? "Vanilla" : loader.trim();
        String resolvedRequestedLoaderVer = loaderVersion;
        if (KOMA_CLIENT_VERSION_ID.equalsIgnoreCase(resolvedMcVersion)) {
            resolvedMcVersion = KOMA_CLIENT_BASE_MC;
            cleanLoader = "Forge";
            resolvedRequestedLoaderVer = KOMA_CLIENT_FORGE_VERSION;
        }

        report(callback, "Fetching Mojang version manifest…", 4);
        JsonNode vanillaJson = loadOrDownloadVanillaVersionJson(resolvedMcVersion, cancelFlag);

        JsonNode effectiveJson = vanillaJson;
        String effectiveId = resolvedMcVersion;

        if ("Fabric".equalsIgnoreCase(cleanLoader) || "Quilt".equalsIgnoreCase(cleanLoader)) {
            report(callback, "Resolving " + cleanLoader + " loader profile…", 10);
            String resolvedLoaderVer = resolveLoaderVersion(cleanLoader, resolvedMcVersion, resolvedRequestedLoaderVer);
            if (resolvedLoaderVer != null && !resolvedLoaderVer.isBlank()) {
                JsonNode loaderProfile = loadOrDownloadFabricLikeProfile(cleanLoader, resolvedMcVersion, resolvedLoaderVer, cancelFlag);
                effectiveId = loaderProfile.path("id").asText(resolvedMcVersion + "-" + cleanLoader.toLowerCase(Locale.ROOT) + "-" + resolvedLoaderVer);
                effectiveJson = mergeVersionProfiles(vanillaJson, loaderProfile);
            } else {
                logManager.warn("Installer", "No " + cleanLoader + " version available for " + resolvedMcVersion + "; falling back to Vanilla.");
            }
        } else if ("Forge".equalsIgnoreCase(cleanLoader) && resolvedMcVersion.startsWith("1.8")) {
            report(callback, "Installing Forge " + resolvedMcVersion + " profile…", 10);
            String resolvedLoaderVer = resolveLoaderVersion("Forge", resolvedMcVersion, resolvedRequestedLoaderVer);
            if (resolvedLoaderVer == null || resolvedLoaderVer.isBlank()) {
                resolvedLoaderVer = KOMA_CLIENT_FORGE_VERSION;
            }
            JsonNode forgeProfile = loadOrDownloadLegacyForgeProfile(resolvedMcVersion, resolvedLoaderVer, cancelFlag);
            effectiveId = forgeProfile.path("id").asText(resolvedMcVersion + "-forge" + resolvedMcVersion + "-" + resolvedLoaderVer);
            effectiveJson = mergeVersionProfiles(vanillaJson, forgeProfile);
        }

        mcVersion = resolvedMcVersion;

        // Save merged profile JSON locally
        Path effectiveDir = appPaths.getVersionsDirectory().resolve(effectiveId);
        Files.createDirectories(effectiveDir);
        FileUtils.writeStringAtomic(effectiveDir.resolve(effectiveId + ".json"), JsonUtils.toJson(effectiveJson));

        // 1. Download & verify client JAR
        Path vanillaDir = appPaths.getVersionsDirectory().resolve(mcVersion);
        Files.createDirectories(vanillaDir);
        Path clientJar = vanillaDir.resolve(mcVersion + ".jar");
        JsonNode clientDl = vanillaJson.path("downloads").path("client");
        if (clientDl.has("url")) {
            report(callback, "Downloading Minecraft " + mcVersion + " client.jar…", 16);
            downloadManager.downloadFileVerified(
                clientDl.path("url").asText(),
                clientJar,
                "SHA-1",
                clientDl.path("sha1").asText(""),
                clientDl.path("size").asLong(0L),
                cancelFlag,
                null,
                null
            );
        }

        // 2. Download & verify libraries + extract natives
        Path nativesDir = effectiveDir.resolve("natives");
        Files.createDirectories(nativesDir);
        List<Path> classpathJars = downloadAndCollectLibraries(effectiveJson, nativesDir, concurrency, cancelFlag, callback);
        classpathJars.add(clientJar);

        // 3. Download asset index & assets
        String assetIndexId = vanillaJson.path("assetIndex").path("id").asText(mcVersion);
        downloadAssets(vanillaJson, concurrency, cancelFlag, callback);

        String mainClass = effectiveJson.path("mainClass").asText("net.minecraft.client.main.Main");
        String versionType = vanillaJson.path("type").asText("release");
        report(callback, "All game files verified and ready.", 100);

        return new InstalledVersionPlan(
            effectiveId,
            mcVersion,
            mainClass,
            assetIndexId,
            versionType,
            clientJar,
            nativesDir,
            classpathJars,
            effectiveJson
        );
    }

    private JsonNode loadOrDownloadVanillaVersionJson(String mcVersion, AtomicBoolean cancelFlag)
        throws IOException, InterruptedException {
        Path localJson = appPaths.getVersionsDirectory().resolve(mcVersion).resolve(mcVersion + ".json");
        if (Files.isRegularFile(localJson)) {
            try {
                JsonNode existing = JsonUtils.mapper().readTree(Files.readString(localJson));
                if (existing.has("downloads") && existing.has("libraries")) {
                    return existing;
                }
            } catch (Exception ignored) {
            }
        }

        Path manifestPath = appPaths.getVersionsDirectory().resolve("version_manifest_v2.json");
        JsonNode manifest;
        try {
            HttpResponse<String> res = get("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json");
            if (res.statusCode() != 200) throw new IOException("HTTP " + res.statusCode());
            FileUtils.writeStringAtomic(manifestPath, res.body());
            manifest = JsonUtils.mapper().readTree(res.body());
        } catch (Exception ex) {
            if (Files.isRegularFile(manifestPath)) {
                manifest = JsonUtils.mapper().readTree(Files.readString(manifestPath));
            } else {
                throw new IOException("Unable to reach Mojang version manifest: " + ex.getMessage(), ex);
            }
        }

        for (JsonNode v : manifest.path("versions")) {
            if (mcVersion.equals(v.path("id").asText())) {
                String url = v.path("url").asText();
                String sha1 = v.path("sha1").asText("");
                downloadManager.downloadFileVerified(url, localJson, "SHA-1", sha1, 0L, cancelFlag, null, null);
                return JsonUtils.mapper().readTree(Files.readString(localJson));
            }
        }
        throw new IOException("Minecraft version not found in Mojang manifest: " + mcVersion);
    }

    private String resolveLoaderVersion(String loader, String mcVersion, String requested) {
        if (requested != null && !requested.isBlank()
            && !"Official".equalsIgnoreCase(requested)
            && !"Latest".equalsIgnoreCase(requested)) {
            return requested.trim();
        }
        List<String> versions = fetchLoaderVersions(loader, mcVersion);
        return versions.isEmpty() ? null : versions.get(0);
    }

    private JsonNode loadOrDownloadFabricLikeProfile(String loader, String mcVersion, String loaderVersion, AtomicBoolean cancelFlag)
        throws IOException, InterruptedException {
        boolean isQuilt = "Quilt".equalsIgnoreCase(loader);
        String profileId = (isQuilt ? "quilt-loader-" : "fabric-loader-") + loaderVersion + "-" + mcVersion;
        Path localProfile = appPaths.getVersionsDirectory().resolve(profileId).resolve(profileId + ".json");
        if (Files.isRegularFile(localProfile)) {
            try {
                return JsonUtils.mapper().readTree(Files.readString(localProfile));
            } catch (Exception ignored) {
            }
        }
        String url = isQuilt
            ? "https://meta.quiltmc.org/v3/versions/loader/" + enc(mcVersion) + "/" + enc(loaderVersion) + "/profile/json"
            : "https://meta.fabricmc.net/v2/versions/loader/" + enc(mcVersion) + "/" + enc(loaderVersion) + "/profile/json";
        downloadManager.downloadFileVerified(url, localProfile, "", "", 0L, cancelFlag, null, null);
        return JsonUtils.mapper().readTree(Files.readString(localProfile));
    }

    private JsonNode loadOrDownloadLegacyForgeProfile(String mcVersion, String forgeVersionRaw, AtomicBoolean cancelFlag)
        throws IOException, InterruptedException {
        String forgeFullVersion = forgeVersionRaw.startsWith(mcVersion + "-")
            ? forgeVersionRaw.trim()
            : mcVersion + "-" + forgeVersionRaw.trim();
        String profileId = mcVersion + "-forge" + forgeFullVersion;

        Path localProfile = appPaths.getVersionsDirectory().resolve(profileId).resolve(profileId + ".json");
        if (Files.isRegularFile(localProfile)) {
            try {
                JsonNode existing = JsonUtils.mapper().readTree(Files.readString(localProfile));
                if (existing.has("mainClass") && existing.has("libraries")) {
                    ensureLegacyForgeUniversalJar(forgeFullVersion, cancelFlag);
                    return existing;
                }
            } catch (Exception ignored) {
            }
        }

        // Reuse existing official .minecraft Forge profile if user already installed it on Windows
        String appData = System.getenv("APPDATA");
        if (appData != null && !appData.isBlank()) {
            Path officialProfile = Path.of(appData, ".minecraft", "versions", profileId, profileId + ".json");
            if (Files.isRegularFile(officialProfile)) {
                try {
                    String json = Files.readString(officialProfile);
                    JsonNode existing = JsonUtils.mapper().readTree(json);
                    if (existing.has("mainClass") && existing.has("libraries")) {
                        Files.createDirectories(localProfile.getParent());
                        FileUtils.writeStringAtomic(localProfile, json);
                        Path officialLib = Path.of(appData, ".minecraft", "libraries", mavenCoordinateToPath("net.minecraftforge:forge:" + forgeFullVersion));
                        Path targetLib = appPaths.getLibrariesDirectory().resolve(mavenCoordinateToPath("net.minecraftforge:forge:" + forgeFullVersion));
                        if (Files.isRegularFile(officialLib) && (!Files.isRegularFile(targetLib) || Files.size(targetLib) == 0L)) {
                            Files.createDirectories(targetLib.getParent());
                            Files.copy(officialLib, targetLib, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        } else {
                            ensureLegacyForgeUniversalJar(forgeFullVersion, cancelFlag);
                        }
                        return existing;
                    }
                } catch (Exception ignored) {
                }
            }
        }

        // Download official Forge installer JAR and extract install_profile.json + bundled universal JAR
        String installerFileName = "forge-" + forgeFullVersion + "-installer.jar";
        String installerUrl = "https://maven.minecraftforge.net/net/minecraftforge/forge/"
            + enc(forgeFullVersion) + "/" + enc(installerFileName);
        Path installerJar = appPaths.getDownloadsCacheDirectory().resolve(installerFileName);
        downloadManager.downloadFileVerified(installerUrl, installerJar, "", "", 0L, cancelFlag, null, null);

        JsonNode versionInfo = null;
        String universalEntryName = "forge-" + forgeFullVersion + "-universal.jar";
        String forgeLibCoord = "net.minecraftforge:forge:" + forgeFullVersion;
        String forgeRelPath = mavenCoordinateToPath(forgeLibCoord);
        Path forgeLibTarget = forgeRelPath != null
            ? FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), forgeRelPath)
            : null;

        try (java.util.zip.ZipFile zip = new java.util.zip.ZipFile(installerJar.toFile())) {
            java.util.zip.ZipEntry profileEntry = zip.getEntry("install_profile.json");
            if (profileEntry == null) {
                throw new IOException("Forge installer JAR is missing install_profile.json: " + installerFileName);
            }
            try (var is = zip.getInputStream(profileEntry)) {
                JsonNode installProfile = JsonUtils.mapper().readTree(is);
                if (installProfile.has("install")) {
                    String fp = installProfile.path("install").path("filePath").asText("");
                    if (!fp.isBlank()) universalEntryName = fp;
                    String coord = installProfile.path("install").path("path").asText("");
                    if (!coord.isBlank()) {
                        String rp = mavenCoordinateToPath(coord);
                        if (rp != null) {
                            forgeLibTarget = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), rp);
                        }
                    }
                }
                if (installProfile.has("versionInfo")) {
                    versionInfo = installProfile.get("versionInfo");
                }
            }
            if (versionInfo == null || !versionInfo.isObject()) {
                throw new IOException("Forge install_profile.json did not contain versionInfo.");
            }
            if (forgeLibTarget != null) {
                java.util.zip.ZipEntry universalEntry = zip.getEntry(universalEntryName);
                if (universalEntry == null) {
                    var entries = zip.entries();
                    while (entries.hasMoreElements()) {
                        java.util.zip.ZipEntry ze = entries.nextElement();
                        if (ze.getName().endsWith("-universal.jar")) {
                            universalEntry = ze;
                            break;
                        }
                    }
                }
                if (universalEntry != null) {
                    Files.createDirectories(forgeLibTarget.getParent());
                    try (var in = zip.getInputStream(universalEntry)) {
                        Files.copy(in, forgeLibTarget, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                    }
                }
            }
        }

        if (forgeLibTarget != null && (!Files.isRegularFile(forgeLibTarget) || Files.size(forgeLibTarget) == 0L)) {
            ensureLegacyForgeUniversalJar(forgeFullVersion, cancelFlag);
        }

        Files.createDirectories(localProfile.getParent());
        FileUtils.writeStringAtomic(localProfile, JsonUtils.toJson(versionInfo));
        return versionInfo;
    }

    private void ensureLegacyForgeUniversalJar(String forgeFullVersion, AtomicBoolean cancelFlag)
        throws IOException, InterruptedException {
        String relPath = mavenCoordinateToPath("net.minecraftforge:forge:" + forgeFullVersion);
        if (relPath == null) return;
        Path target = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), relPath);
        if (Files.isRegularFile(target) && Files.size(target) > 0L) return;
        String universalUrl = "https://maven.minecraftforge.net/net/minecraftforge/forge/"
            + enc(forgeFullVersion) + "/forge-" + enc(forgeFullVersion) + "-universal.jar";
        downloadManager.downloadFileVerified(universalUrl, target, "", "", 0L, cancelFlag, null, null);
    }

    /**
     * Copies any bundled KOMA Client mod JARs into `<gameDir>/mods/` without overwriting user-added mods.
     * Supports:
     * 1. Packaged launcher resources under `koma-client/mods/*.jar`
     * 2. External drop-in folder `<dataRoot>/koma-client/mods/*.jar`
     * 3. App-directory drop-in folder `<user.dir>/koma-client/mods/*.jar`
     */
    public void syncKomaClientMods(Path gameDir) {
        if (gameDir == null) return;
        Path modsDir = gameDir.resolve("mods");
        try {
            Files.createDirectories(modsDir);
            Files.createDirectories(appPaths.getDataRoot().resolve("koma-client").resolve("mods"));
        } catch (IOException ignored) {
        }

        // 1. Copy from classpath JAR resources (`koma-client/mods/*.jar`)
        try {
            java.net.URL codeSource = getClass().getProtectionDomain().getCodeSource().getLocation();
            if (codeSource != null) {
                Path location = Path.of(codeSource.toURI());
                if (Files.isRegularFile(location) && location.toString().toLowerCase(Locale.ROOT).endsWith(".jar")) {
                    try (java.util.zip.ZipFile jar = new java.util.zip.ZipFile(location.toFile())) {
                        var entries = jar.entries();
                        while (entries.hasMoreElements()) {
                            java.util.zip.ZipEntry ze = entries.nextElement();
                            String name = ze.getName();
                            if (!ze.isDirectory() && name.startsWith("koma-client/mods/") && name.toLowerCase(Locale.ROOT).endsWith(".jar")) {
                                String fileName = FileUtils.sanitizeFilename(name.substring("koma-client/mods/".length()));
                                Path dest = FileUtils.resolveSafe(modsDir, fileName);
                                if (!Files.isRegularFile(dest) || Files.size(dest) != ze.getSize()) {
                                    try (var in = jar.getInputStream(ze)) {
                                        Files.copy(in, dest, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                                    }
                                    logManager.info("KomaClient", "Synced bundled mod: " + fileName);
                                }
                            }
                        }
                    }
                } else if (Files.isDirectory(location)) {
                    copyModJarsFromDir(location.resolve("koma-client").resolve("mods"), modsDir);
                }
            }
        } catch (Exception ex) {
            logManager.warn("KomaClient", "Could not inspect bundled mods: " + ex.getMessage());
        }

        // 2. Copy from external drop-in folders if user placed mods there
        copyModJarsFromDir(appPaths.getDataRoot().resolve("koma-client").resolve("mods"), modsDir);
        copyModJarsFromDir(Path.of(System.getProperty("user.dir", ".")).resolve("koma-client").resolve("mods"), modsDir);
    }

    private void copyModJarsFromDir(Path sourceDir, Path modsDir) {
        if (!Files.isDirectory(sourceDir)) return;
        try (var stream = Files.list(sourceDir)) {
            for (Path src : stream.filter(Files::isRegularFile).toList()) {
                String name = src.getFileName().toString();
                if (!name.toLowerCase(Locale.ROOT).endsWith(".jar")) continue;
                Path dest = FileUtils.resolveSafe(modsDir, FileUtils.sanitizeFilename(name));
                if (!Files.isRegularFile(dest) || Files.size(dest) != Files.size(src)) {
                    Files.copy(src, dest, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                    logManager.info("KomaClient", "Synced mod to instance: " + name);
                }
            }
        } catch (Exception ex) {
            logManager.warn("KomaClient", "Failed copying mods from " + sourceDir + ": " + ex.getMessage());
        }
    }

    private JsonNode mergeVersionProfiles(JsonNode base, JsonNode overlay) {
        ObjectNode merged = base.deepCopy();
        if (overlay.has("id")) merged.set("id", overlay.get("id"));
        if (overlay.has("mainClass")) merged.set("mainClass", overlay.get("mainClass"));
        if (overlay.has("minecraftArguments")) merged.set("minecraftArguments", overlay.get("minecraftArguments"));

        ArrayNode libraries = JsonUtils.mapper().createArrayNode();
        if (overlay.path("libraries").isArray()) {
            overlay.path("libraries").forEach(libraries::add);
        }
        if (base.path("libraries").isArray()) {
            base.path("libraries").forEach(libraries::add);
        }
        merged.set("libraries", libraries);

        if (overlay.has("arguments") && base.has("arguments")) {
            ObjectNode mergedArgs = base.get("arguments").deepCopy();
            for (String key : List.of("jvm", "game")) {
                if (overlay.path("arguments").path(key).isArray()) {
                    ArrayNode arr = mergedArgs.path(key).isArray()
                        ? mergedArgs.get(key).deepCopy()
                        : JsonUtils.mapper().createArrayNode();
                    overlay.path("arguments").path(key).forEach(arr::add);
                    mergedArgs.set(key, arr);
                }
            }
            merged.set("arguments", mergedArgs);
        }
        return merged;
    }

    private List<Path> downloadAndCollectLibraries(
        JsonNode versionJson,
        Path nativesDir,
        int concurrency,
        AtomicBoolean cancelFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        JsonNode libs = versionJson.path("libraries");
        String osKey = currentMojangOs();
        Map<Integer, Path> orderedClasspath = new ConcurrentHashMap<>();
        List<JsonNode> toDownload = new ArrayList<>();
        java.util.Set<String> seenCoords = new java.util.HashSet<>();
        java.util.Set<String> seenPaths = new java.util.HashSet<>();
        for (JsonNode lib : libs) {
            if (!rulesAllow(lib.path("rules"))) {
                continue;
            }
            if (lib.has("clientreq") && !lib.path("clientreq").asBoolean(true)) {
                continue;
            }
            // Keep overlay (Fabric/Quilt/Forge) libraries first and skip older duplicate coordinates.
            // Keep native-only entries distinct from regular JAR entries of the same coordinate.
            String baseCoordKey = mavenGroupArtifactClassifier(lib.path("name").asText(""));
            boolean isNativeOnly = lib.has("natives") && !lib.path("downloads").has("artifact");
            String coordKey = baseCoordKey.isEmpty() ? "" : (baseCoordKey + (isNativeOnly ? ":natives" : ""));
            if (!coordKey.isEmpty() && !seenCoords.add(coordKey)) {
                continue;
            }
            String relArtifactPath = lib.path("downloads").path("artifact").path("path").asText("");
            if (!relArtifactPath.isBlank() && !seenPaths.add(relArtifactPath.toLowerCase(Locale.ROOT))) {
                continue;
            }
            toDownload.add(lib);
        }

        int total = Math.max(1, toDownload.size());
        AtomicInteger done = new AtomicInteger(0);
        ExecutorService pool = Executors.newFixedThreadPool(Math.max(4, Math.min(16, concurrency)));
        List<Future<?>> futures = new ArrayList<>();

        try {
            for (int i = 0; i < toDownload.size(); i++) {
                final int index = i;
                final JsonNode lib = toDownload.get(i);
                final String libLabel = lib.path("name").asText("unknown-library");
                futures.add(pool.submit(() -> {
                    if (cancelFlag != null && cancelFlag.get()) {
                        throw new RuntimeException(new InterruptedException("Cancelled"));
                    }
                    try {
                        JsonNode artifact = lib.path("downloads").path("artifact");
                        boolean hasDownloadsBlock = lib.has("downloads") && lib.path("downloads").isObject();
                        boolean hasNativesBlock = lib.has("natives") && lib.path("natives").isObject();
                        if (artifact.has("url") && artifact.has("path")) {
                            Path target = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), artifact.path("path").asText());
                            downloadManager.downloadFileVerified(
                                artifact.path("url").asText(),
                                target,
                                "SHA-1",
                                artifact.path("sha1").asText(""),
                                artifact.path("size").asLong(0L),
                                cancelFlag,
                                null,
                                null
                            );
                            orderedClasspath.put(index, target);
                        } else if (lib.has("name") && !hasDownloadsBlock && !hasNativesBlock) {
                            // Maven-style coordinate used by Fabric / Quilt / Forge loader libraries.
                            // Never run this for native-only libraries (e.g. jinput-platform, lwjgl-platform)
                            // that only provide downloads.classifiers.
                            String coord = lib.path("name").asText();
                            String relPath = mavenCoordinateToPath(coord);
                            if (relPath != null) {
                                Path target = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), relPath);
                                if (!Files.isRegularFile(target) || Files.size(target) == 0L) {
                                    downloadMavenArtifactWithMirrors(lib.path("url").asText(""), relPath, target, cancelFlag);
                                }
                                orderedClasspath.put(index, target);
                            }
                        }

                        // Native classifiers (legacy Mojang format: jinput-platform, lwjgl-platform, etc.)
                        JsonNode nativesNode = lib.path("natives");
                        if (nativesNode.has(osKey)) {
                            String archBits = System.getProperty("os.arch", "amd64").contains("64") ? "64" : "32";
                            String classifierKey = nativesNode.path(osKey).asText().replace("${arch}", archBits);
                            JsonNode nativeArtifact = lib.path("downloads").path("classifiers").path(classifierKey);
                            Path nativeJar = null;
                            if (nativeArtifact.has("url") && nativeArtifact.has("path")) {
                                nativeJar = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), nativeArtifact.path("path").asText());
                                downloadManager.downloadFileVerified(
                                    nativeArtifact.path("url").asText(),
                                    nativeJar,
                                    "SHA-1",
                                    nativeArtifact.path("sha1").asText(""),
                                    nativeArtifact.path("size").asLong(0L),
                                    cancelFlag,
                                    null,
                                    null
                                );
                            } else if (lib.has("name") && !classifierKey.isBlank()) {
                                String nativeCoord = lib.path("name").asText() + ":" + classifierKey;
                                String relNativePath = mavenCoordinateToPath(nativeCoord);
                                if (relNativePath != null) {
                                    nativeJar = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), relNativePath);
                                    if (!Files.isRegularFile(nativeJar) || Files.size(nativeJar) == 0L) {
                                        downloadMavenArtifactWithMirrors(lib.path("url").asText(""), relNativePath, nativeJar, cancelFlag);
                                    }
                                }
                            }
                            if (nativeJar != null && Files.isRegularFile(nativeJar)) {
                                FileUtils.safeExtractZip(
                                    nativeJar,
                                    nativesDir,
                                    name -> !name.startsWith("META-INF/") && (name.endsWith(".dll") || name.endsWith(".so") || name.endsWith(".dylib") || name.endsWith(".jnilib")),
                                    null
                                );
                            }
                        }

                        int current = done.incrementAndGet();
                        if (current % 5 == 0 || current == total) {
                            report(callback, "Verifying libraries (" + current + "/" + total + ")…", 20 + (current * 35) / total);
                        }
                    } catch (Exception ex) {
                        throw new RuntimeException(new IOException("Library " + libLabel + " failed: " + ex.getMessage(), ex));
                    }
                }));
            }
            for (Future<?> f : futures) {
                try {
                    f.get();
                } catch (Exception ex) {
                    Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                    if (cause instanceof IOException io) throw io;
                    if (cause instanceof InterruptedException ie) throw ie;
                    throw new IOException("Library download failed: " + cause.getMessage(), cause);
                }
            }
        } finally {
            pool.shutdownNow();
        }

        List<Path> ordered = new ArrayList<>();
        for (int i = 0; i < toDownload.size(); i++) {
            Path p = orderedClasspath.get(i);
            if (p != null) ordered.add(p);
        }
        return ordered;
    }

    private void downloadMavenArtifactWithMirrors(
        String primaryBaseUrl,
        String relPath,
        Path target,
        AtomicBoolean cancelFlag
    ) throws IOException, InterruptedException {
        List<String> mirrors = new ArrayList<>();
        if (primaryBaseUrl != null && !primaryBaseUrl.isBlank()) {
            String normalizedBase = primaryBaseUrl.trim();
            if (normalizedBase.toLowerCase(Locale.ROOT).startsWith("http://")) {
                normalizedBase = "https://" + normalizedBase.substring("http://".length());
            }
            mirrors.add(normalizedBase.endsWith("/") ? normalizedBase : normalizedBase + "/");
        }
        for (String fallback : List.of(
            "https://maven.minecraftforge.net/",
            "https://maven.fabricmc.net/",
            "https://maven.quiltmc.org/repository/release/",
            "https://libraries.minecraft.net/",
            "https://repo1.maven.org/maven2/",
            "https://maven.neoforged.net/releases/"
        )) {
            if (!mirrors.contains(fallback)) {
                mirrors.add(fallback);
            }
        }

        IOException lastError = null;
        for (String base : mirrors) {
            try {
                downloadManager.downloadFileVerified(base + relPath, target, "", "", 0L, cancelFlag, null, null);
                return;
            } catch (RealDownloadManager.HttpStatusException hse) {
                lastError = hse;
                if (hse.getStatusCode() != 404 && hse.getStatusCode() != 403 && hse.getStatusCode() != 410) {
                    throw hse;
                }
            } catch (IOException io) {
                lastError = io;
            }
        }
        throw lastError != null ? lastError : new IOException("Could not download Maven library: " + relPath);
    }

    private void downloadAssets(
        JsonNode versionJson,
        int concurrency,
        AtomicBoolean cancelFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        JsonNode assetIndex = versionJson.path("assetIndex");
        if (!assetIndex.has("url") || !assetIndex.has("id")) return;

        String indexId = assetIndex.path("id").asText();
        Path indexFile = FileUtils.resolveSafe(appPaths.getAssetsDirectory().resolve("indexes"), indexId + ".json");
        report(callback, "Downloading asset index " + indexId + "…", 58);
        downloadManager.downloadFileVerified(
            assetIndex.path("url").asText(),
            indexFile,
            "SHA-1",
            assetIndex.path("sha1").asText(""),
            assetIndex.path("size").asLong(0L),
            cancelFlag,
            null,
            null
        );

        JsonNode objects = JsonUtils.mapper().readTree(Files.readString(indexFile)).path("objects");
        List<JsonNode> entries = new ArrayList<>();
        Iterator<JsonNode> it = objects.elements();
        while (it.hasNext()) {
            entries.add(it.next());
        }

        Path objectsRoot = appPaths.getAssetsDirectory().resolve("objects");
        List<JsonNode> missing = new ArrayList<>();
        java.util.Set<String> seenHashes = new java.util.HashSet<>();
        for (JsonNode obj : entries) {
            String hash = obj.path("hash").asText();
            if (hash.length() < 2 || !seenHashes.add(hash)) continue;
            Path target = objectsRoot.resolve(hash.substring(0, 2)).resolve(hash);
            if (!Files.isRegularFile(target) || Files.size(target) != obj.path("size").asLong(-1L)) {
                missing.add(obj);
            }
        }

        if (missing.isEmpty()) {
            report(callback, "All " + entries.size() + " game assets already verified.", 94);
            return;
        }

        int total = missing.size();
        AtomicInteger done = new AtomicInteger(0);
        ExecutorService pool = Executors.newFixedThreadPool(Math.max(8, Math.min(24, concurrency * 2)));
        List<Future<?>> futures = new ArrayList<>();
        try {
            for (JsonNode obj : missing) {
                futures.add(pool.submit(() -> {
                    String hash = obj.path("hash").asText();
                    long size = obj.path("size").asLong(0L);
                    String prefix = hash.substring(0, 2);
                    Path target = FileUtils.resolveSafe(objectsRoot, prefix + "/" + hash);
                    String url = "https://resources.download.minecraft.net/" + prefix + "/" + hash;
                    try {
                        downloadManager.downloadFileVerified(url, target, "SHA-1", hash, size, cancelFlag, null, null);
                        int cur = done.incrementAndGet();
                        if (cur % 20 == 0 || cur == total) {
                            report(callback, "Downloading assets (" + cur + "/" + total + ")…", 60 + (cur * 35) / total);
                        }
                    } catch (Exception ex) {
                        throw new RuntimeException(ex);
                    }
                }));
            }
            for (Future<?> f : futures) {
                try {
                    f.get();
                } catch (Exception ex) {
                    Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                    if (cause instanceof IOException io) throw io;
                    if (cause instanceof InterruptedException ie) throw ie;
                    throw new IOException("Asset download failed: " + cause.getMessage(), cause);
                }
            }
        } finally {
            pool.shutdownNow();
        }
    }

    /**
     * Downloads, SHA-256 verifies, extracts, and probes a real Eclipse Temurin JRE from Adoptium API v3.
     */
    public LauncherData.JavaRuntime installManagedTemurinJava(
        int major,
        AtomicBoolean cancelFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        String os = currentAdoptiumOs();
        String arch = currentAdoptiumArch();
        String apiUrl = "https://api.adoptium.net/v3/assets/latest/" + major
            + "/hotspot?architecture=" + arch + "&image_type=jre&os=" + os + "&vendor=eclipse";

        report(callback, "Querying Adoptium API for Temurin " + major + "…", 8);
        HttpResponse<String> res = get(apiUrl);
        if (res.statusCode() != 200) {
            throw new IOException("Adoptium API returned HTTP " + res.statusCode());
        }
        JsonNode arr = JsonUtils.mapper().readTree(res.body());
        if (!arr.isArray() || arr.isEmpty()) {
            throw new IOException("No Temurin " + major + " build found for " + os + "/" + arch);
        }
        JsonNode pkg = arr.get(0).path("binary").path("package");
        String downloadUrl = pkg.path("link").asText();
        String fileName = FileUtils.sanitizeFilename(pkg.path("name").asText("temurin-" + major + ".zip"));
        String sha256 = pkg.path("checksum").asText("");
        long size = pkg.path("size").asLong(0L);

        Path archivePath = appPaths.getDownloadsCacheDirectory().resolve(fileName);
        report(callback, "Downloading " + fileName + "…", 18);
        downloadManager.downloadFileVerified(
            downloadUrl,
            archivePath,
            "SHA-256",
            sha256,
            size,
            cancelFlag,
            null,
            (done, total, speedMb) -> {
                if (total > 0) {
                    int pct = 18 + (int) Math.round((done * 65.0) / total);
                    report(callback, String.format("Downloading Temurin %d (%.1f MB/s)…", major, speedMb), pct);
                }
            }
        );

        Path installDir = appPaths.getRuntimesDirectory().resolve("temurin-" + major);
        if (Files.exists(installDir)) {
            FileUtils.deleteRecursively(installDir);
        }
        Files.createDirectories(installDir);

        report(callback, "Extracting Eclipse Temurin " + major + "…", 88);
        if (fileName.toLowerCase(Locale.ROOT).endsWith(".zip")) {
            FileUtils.safeExtractZip(archivePath, installDir, null, null);
        } else {
            throw new IOException("Downloaded archive " + fileName + " is not a ZIP; please extract manually on Unix/macOS.");
        }

        // Locate actual javaw.exe / java executable inside extracted directory
        Path javaExe = findJavaExecutable(installDir);
        if (javaExe == null) {
            throw new IOException("Could not locate Java executable inside extracted archive.");
        }
        JavaDetector.JavaProbeResult probe = JavaDetector.probeRuntime(javaExe.toString());
        if (!probe.ok()) {
            throw new IOException("Extracted Java runtime failed self-test: " + probe.rawOutput());
        }
        report(callback, "Eclipse Temurin " + probe.version() + " installed and verified.", 100);

        return new LauncherData.JavaRuntime(
            "java-managed-" + major + "-" + System.currentTimeMillis(),
            "Eclipse Temurin " + major + " LTS (Managed)",
            probe.version(),
            probe.major(),
            probe.vendor(),
            probe.arch(),
            javaExe.toAbsolutePath().normalize().toString(),
            false,
            true
        );
    }

    private Path findJavaExecutable(Path root) throws IOException {
        boolean win = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
        try (var stream = Files.walk(root, 4)) {
            return stream
                .filter(Files::isRegularFile)
                .filter(p -> {
                    String name = p.getFileName().toString().toLowerCase(Locale.ROOT);
                    String parent = p.getParent() != null ? p.getParent().getFileName().toString().toLowerCase(Locale.ROOT) : "";
                    if (!"bin".equals(parent)) return false;
                    return win ? (name.equals("javaw.exe") || name.equals("java.exe")) : name.equals("java");
                })
                .sorted((a, b) -> a.getFileName().toString().equalsIgnoreCase("javaw.exe") ? -1 : 1)
                .findFirst()
                .orElse(null);
        }
    }

    public static boolean rulesAllow(JsonNode rules) {
        if (rules == null || !rules.isArray() || rules.isEmpty()) {
            return true;
        }
        String os = currentMojangOs();
        String arch = System.getProperty("os.arch", "").toLowerCase(Locale.ROOT);
        boolean allowed = false;
        for (JsonNode rule : rules) {
            String action = rule.path("action").asText("allow");
            boolean matches = true;
            if (rule.has("os")) {
                JsonNode osRule = rule.get("os");
                if (osRule.has("name") && !os.equalsIgnoreCase(osRule.path("name").asText())) {
                    matches = false;
                }
                if (osRule.has("arch")) {
                    String expectedArch = osRule.path("arch").asText().toLowerCase(Locale.ROOT);
                    if ("x86".equals(expectedArch) && arch.contains("64")) matches = false;
                    if ("arm64".equals(expectedArch) && !arch.contains("aarch64") && !arch.contains("arm64")) matches = false;
                }
            }
            if (rule.has("features")) {
                // Skip optional demo/custom-resolution feature rules unless explicitly handled
                matches = false;
            }
            if (matches) {
                allowed = "allow".equalsIgnoreCase(action);
            }
        }
        return allowed;
    }

    private static String mavenGroupArtifactClassifier(String coord) {
        if (coord == null || coord.isBlank()) return "";
        String clean = coord;
        int atIdx = clean.indexOf('@');
        if (atIdx >= 0) clean = clean.substring(0, atIdx);
        String[] parts = clean.split(":");
        if (parts.length < 3) return "";
        String classifier = parts.length >= 4 ? parts[3] : "";
        return (parts[0] + ":" + parts[1] + ":" + classifier).toLowerCase(Locale.ROOT);
    }

    private static String mavenCoordinateToPath(String coord) {
        if (coord == null || coord.isBlank()) return null;
        String ext = "jar";
        String clean = coord.trim();
        int atIdx = clean.indexOf('@');
        if (atIdx >= 0) {
            ext = clean.substring(atIdx + 1).trim();
            if (ext.isEmpty()) ext = "jar";
            clean = clean.substring(0, atIdx);
        }
        String[] parts = clean.split(":");
        if (parts.length < 3) return null;
        String groupPath = parts[0].replace('.', '/');
        String artifact = parts[1];
        String version = parts[2];
        String classifier = (parts.length >= 4 && !parts[3].isBlank()) ? "-" + parts[3] : "";
        return groupPath + "/" + artifact + "/" + version + "/" + artifact + "-" + version + classifier + "." + ext;
    }

    private HttpResponse<String> get(String url) throws IOException, InterruptedException {
        URI uri = RealDownloadManager.validateAllowedHttpsUri(url);
        HttpRequest req = HttpRequest.newBuilder()
            .uri(uri)
            .header("User-Agent", "KOMA-Launcher/1.0.0")
            .timeout(Duration.ofSeconds(15))
            .GET()
            .build();
        return httpClient.send(req, HttpResponse.BodyHandlers.ofString());
    }

    public static String currentMojangOs() {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (os.contains("win")) return "windows";
        if (os.contains("mac")) return "osx";
        return "linux";
    }

    private static String currentAdoptiumOs() {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (os.contains("win")) return "windows";
        if (os.contains("mac")) return "mac";
        return "linux";
    }

    private static String currentAdoptiumArch() {
        String arch = System.getProperty("os.arch", "amd64").toLowerCase(Locale.ROOT);
        if (arch.contains("aarch64") || arch.contains("arm64")) return "aarch64";
        return "x64";
    }

    private static String enc(String val) {
        return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8);
    }

    private static void report(ProgressCallback cb, String stage, int percent) {
        if (cb != null) cb.onProgress(stage, Math.max(0, Math.min(100, percent)));
    }

    @FunctionalInterface
    public interface ProgressCallback {
        void onProgress(String stage, int percent);
    }
}
