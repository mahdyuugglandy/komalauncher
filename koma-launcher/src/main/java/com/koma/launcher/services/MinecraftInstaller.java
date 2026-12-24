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
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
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
            if (resolvedLoaderVer == null || resolvedLoaderVer.isBlank()) {
                throw new IOException("No " + cleanLoader + " loader version found for Minecraft " + resolvedMcVersion + ".");
            }
            JsonNode loaderProfile = loadOrDownloadFabricLikeProfile(cleanLoader, resolvedMcVersion, resolvedLoaderVer, cancelFlag);
            effectiveId = loaderProfile.path("id").asText(resolvedMcVersion + "-" + cleanLoader.toLowerCase(Locale.ROOT) + "-" + resolvedLoaderVer);
            effectiveJson = mergeVersionProfiles(vanillaJson, loaderProfile);
        } else if ("Forge".equalsIgnoreCase(cleanLoader)) {
            report(callback, "Resolving Forge " + resolvedMcVersion + " profile…", 8);
            String resolvedLoaderVer = resolveLoaderVersion("Forge", resolvedMcVersion, resolvedRequestedLoaderVer);
            if (resolvedLoaderVer == null || resolvedLoaderVer.isBlank()) {
                if (resolvedMcVersion.startsWith("1.8")) {
                    resolvedLoaderVer = KOMA_CLIENT_FORGE_VERSION;
                } else {
                    throw new IOException("Could not resolve a Forge version for Minecraft " + resolvedMcVersion + ".");
                }
            }
            // Ensure vanilla client.jar exists before modern Forge installer runs its processors
            if (!isLegacyForgeMcVersion(resolvedMcVersion)) {
                ensureVanillaClientJar(resolvedMcVersion, vanillaJson, cancelFlag, callback);
            }
            JsonNode forgeProfile = isLegacyForgeMcVersion(resolvedMcVersion)
                ? loadOrDownloadLegacyForgeProfile(resolvedMcVersion, resolvedLoaderVer, cancelFlag)
                : loadOrInstallModernForgeProfile("Forge", resolvedMcVersion, resolvedLoaderVer, vanillaJson, cancelFlag, callback);
            effectiveId = forgeProfile.path("id").asText(resolvedMcVersion + "-forge-" + stripMcPrefix(resolvedMcVersion, resolvedLoaderVer));
            effectiveJson = mergeVersionProfiles(vanillaJson, forgeProfile);
            // Sanity guard: never allow a Forge profile to launch Vanilla mainClass
            String mergedMain = effectiveJson.path("mainClass").asText("");
            if (mergedMain.isBlank() || "net.minecraft.client.main.Main".equals(mergedMain)) {
                throw new IOException("Forge profile for Minecraft " + resolvedMcVersion + " (" + resolvedLoaderVer + ") is missing its loader mainClass.");
            }
        } else if ("NeoForge".equalsIgnoreCase(cleanLoader)) {
            report(callback, "Resolving NeoForge " + resolvedMcVersion + " profile…", 8);
            String resolvedLoaderVer = resolveLoaderVersion("NeoForge", resolvedMcVersion, resolvedRequestedLoaderVer);
            if (resolvedLoaderVer == null || resolvedLoaderVer.isBlank()) {
                throw new IOException("Could not resolve a NeoForge version for Minecraft " + resolvedMcVersion + ".");
            }
            ensureVanillaClientJar(resolvedMcVersion, vanillaJson, cancelFlag, callback);
            JsonNode neoProfile = loadOrInstallModernForgeProfile("NeoForge", resolvedMcVersion, resolvedLoaderVer, vanillaJson, cancelFlag, callback);
            effectiveId = neoProfile.path("id").asText("neoforge-" + resolvedLoaderVer);
            effectiveJson = mergeVersionProfiles(vanillaJson, neoProfile);
            String mergedMain = effectiveJson.path("mainClass").asText("");
            if (mergedMain.isBlank() || "net.minecraft.client.main.Main".equals(mergedMain)) {
                throw new IOException("NeoForge profile for Minecraft " + resolvedMcVersion + " (" + resolvedLoaderVer + ") is missing its loader mainClass.");
            }
        }

        mcVersion = resolvedMcVersion;

        // Save merged profile JSON separately so the raw installer profile JSON (<effectiveId>.json) stays pristine
        Path effectiveDir = appPaths.getVersionsDirectory().resolve(effectiveId);
        Files.createDirectories(effectiveDir);
        String mergedFileName = effectiveId.equals(mcVersion) ? (effectiveId + ".json") : (effectiveId + ".merged.json");
        FileUtils.writeStringAtomic(effectiveDir.resolve(mergedFileName), JsonUtils.toJson(effectiveJson));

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

    private void ensureVanillaClientJar(
        String mcVersion,
        JsonNode vanillaJson,
        AtomicBoolean cancelFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        Path vanillaDir = appPaths.getVersionsDirectory().resolve(mcVersion);
        Files.createDirectories(vanillaDir);
        Path clientJar = vanillaDir.resolve(mcVersion + ".jar");
        JsonNode clientDl = vanillaJson.path("downloads").path("client");
        if (clientDl.has("url")) {
            report(callback, "Verifying Minecraft " + mcVersion + " client.jar…", 10);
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
    }

    private static boolean isLegacyForgeMcVersion(String mcVersion) {
        if (mcVersion == null) return false;
        String v = mcVersion.trim();
        return v.startsWith("1.7") || v.startsWith("1.8") || v.startsWith("1.9")
            || v.startsWith("1.10") || v.startsWith("1.11") || v.startsWith("1.12");
    }

    private static String stripMcPrefix(String mcVersion, String forgeVer) {
        String clean = forgeVer == null ? "" : forgeVer.trim();
        String prefix = mcVersion + "-";
        return clean.startsWith(prefix) ? clean.substring(prefix.length()) : clean;
    }

    /**
     * Installs modern Forge (1.13+, e.g. 1.20.1-47.3.0) or NeoForge using the official installer JAR
     * in headless mode (`--installClient <dataRoot>`), ensuring patched client JARs, SRG mappings,
     * ModLauncher/BootstrapLauncher, and fmlloader libraries are all properly generated.
     */
    private JsonNode loadOrInstallModernForgeProfile(
        String loader,
        String mcVersion,
        String requestedVer,
        JsonNode vanillaJson,
        AtomicBoolean cancelFlag,
        ProgressCallback callback
    ) throws IOException, InterruptedException {
        boolean isNeo = "NeoForge".equalsIgnoreCase(loader);
        String cleanVer = stripMcPrefix(mcVersion, requestedVer);
        boolean isLegacyNeo1201 = isNeo && "1.20.1".equals(mcVersion);
        String forgeFullVersion = mcVersion + "-" + cleanVer;

        String installerFileName;
        String installerUrl;
        String defaultProfileId;
        if (isNeo && !isLegacyNeo1201) {
            installerFileName = "neoforge-" + cleanVer + "-installer.jar";
            installerUrl = "https://maven.neoforged.net/releases/net/neoforged/neoforge/"
                + enc(cleanVer) + "/" + enc(installerFileName);
            defaultProfileId = "neoforge-" + cleanVer;
        } else if (isLegacyNeo1201) {
            installerFileName = "forge-" + forgeFullVersion + "-installer.jar";
            installerUrl = "https://maven.neoforged.net/releases/net/neoforged/forge/"
                + enc(forgeFullVersion) + "/" + enc(installerFileName);
            defaultProfileId = mcVersion + "-forge-" + cleanVer;
        } else {
            installerFileName = "forge-" + forgeFullVersion + "-installer.jar";
            installerUrl = "https://maven.minecraftforge.net/net/minecraftforge/forge/"
                + enc(forgeFullVersion) + "/" + enc(installerFileName);
            defaultProfileId = mcVersion + "-forge-" + cleanVer;
        }

        // Fast path: check if this exact loader profile is already installed AND complete on disk
        JsonNode cached = tryLoadCompleteModernForgeProfile(defaultProfileId, isNeo && !isLegacyNeo1201, cleanVer, forgeFullVersion);
        if (cached != null) {
            report(callback, loader + " " + cleanVer + " already installed and verified.", 15);
            return cached;
        }

        // Download official Forge / NeoForge installer JAR
        Path installerJar = appPaths.getDownloadsCacheDirectory().resolve(installerFileName);
        report(callback, "Downloading " + loader + " " + cleanVer + " installer…", 12);
        downloadManager.downloadFileVerified(installerUrl, installerJar, "", "", 0L, cancelFlag, null, null);

        // Read exact version.json profile ID directly from the installer ZIP before executing
        String exactProfileId = defaultProfileId;
        boolean hasModernVersionJson = false;
        try (java.util.zip.ZipFile zip = new java.util.zip.ZipFile(installerJar.toFile())) {
            java.util.zip.ZipEntry verEntry = zip.getEntry("version.json");
            if (verEntry != null) {
                hasModernVersionJson = true;
                try (var is = zip.getInputStream(verEntry)) {
                    JsonNode vJson = JsonUtils.mapper().readTree(is);
                    String id = vJson.path("id").asText("").trim();
                    if (!id.isBlank()) exactProfileId = id;
                }
            }
        }

        if (!hasModernVersionJson) {
            // Older installer format (install_profile.json with versionInfo)
            return loadOrDownloadLegacyForgeProfile(mcVersion, cleanVer, cancelFlag);
        }

        // Check again using the exact ID read from the installer archive
        cached = tryLoadCompleteModernForgeProfile(exactProfileId, isNeo && !isLegacyNeo1201, cleanVer, forgeFullVersion);
        if (cached != null) {
            return cached;
        }

        // Official Forge/NeoForge installer requires launcher_profiles.json inside the target directory
        Path dataRoot = appPaths.getDataRoot().toAbsolutePath().normalize();
        Files.createDirectories(dataRoot);
        Path launcherProfiles = dataRoot.resolve("launcher_profiles.json");
        if (!Files.isRegularFile(launcherProfiles) || Files.size(launcherProfiles) == 0L) {
            FileUtils.writeStringAtomic(launcherProfiles, "{\"profiles\":{},\"settings\":{},\"version\":3}");
        }

        // Pick a suitable console java.exe executable (Java 17/21 for MC 1.17+)
        int requiredJava = vanillaJson.path("javaVersion").path("majorVersion").asInt(17);
        String javaExe = resolveInstallerJavaExecutable(requiredJava);

        report(callback, "Running " + loader + " " + cleanVer + " installer (this may take 1-2 min)…", 14);
        logManager.info("ForgeInstaller", "Executing: " + javaExe + " -jar " + installerJar + " --installClient " + dataRoot);

        ProcessBuilder pb = new ProcessBuilder(
            javaExe,
            "-Djava.net.preferIPv4Stack=true",
            "-jar",
            installerJar.toAbsolutePath().normalize().toString(),
            "--installClient",
            dataRoot.toString()
        );
        pb.directory(dataRoot.toFile());
        pb.redirectErrorStream(true);

        Process proc = pb.start();
        StringBuilder tailOutput = new StringBuilder();
        try (var reader = new java.io.BufferedReader(new java.io.InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            int lineCount = 0;
            while ((line = reader.readLine()) != null) {
                if (cancelFlag != null && cancelFlag.get()) {
                    proc.destroyForcibly();
                    throw new InterruptedException(loader + " installation cancelled.");
                }
                lineCount++;
                String trimmed = line.trim();
                if (!trimmed.isEmpty()) {
                    logManager.debug("ForgeInstaller", trimmed);
                    if (tailOutput.length() > 1500) {
                        tailOutput.delete(0, tailOutput.length() - 1000);
                    }
                    tailOutput.append(trimmed).append('\n');
                    if (lineCount % 15 == 0) {
                        String shortMsg = trimmed.length() > 55 ? trimmed.substring(0, 55) + "…" : trimmed;
                        report(callback, loader + ": " + shortMsg, Math.min(20, 14 + lineCount / 40));
                    }
                }
            }
        }

        int exitCode = proc.waitFor();
        if (exitCode != 0) {
            throw new IOException(
                loader + " installer failed (exit code " + exitCode + "). "
                    + (tailOutput.isEmpty() ? "" : "Details: " + tailOutput.toString().trim())
            );
        }

        Path profileJsonPath = appPaths.getVersionsDirectory().resolve(exactProfileId).resolve(exactProfileId + ".json");
        if (!Files.isRegularFile(profileJsonPath)) {
            throw new IOException(loader + " installer finished but did not create profile JSON: " + profileJsonPath);
        }
        JsonNode installedProfile = JsonUtils.mapper().readTree(Files.readString(profileJsonPath));
        String mainClass = installedProfile.path("mainClass").asText("");
        if (mainClass.isBlank() || "net.minecraft.client.main.Main".equals(mainClass)) {
            throw new IOException(loader + " profile JSON has invalid mainClass: " + mainClass);
        }
        logManager.info("ForgeInstaller", "Successfully installed " + loader + " profile " + exactProfileId + " (mainClass=" + mainClass + ")");
        return installedProfile;
    }

    private JsonNode tryLoadCompleteModernForgeProfile(
        String profileId,
        boolean isModernNeoForge,
        String cleanVer,
        String forgeFullVersion
    ) {
        Path profileJsonPath = appPaths.getVersionsDirectory().resolve(profileId).resolve(profileId + ".json");
        if (!Files.isRegularFile(profileJsonPath)) return null;
        try {
            JsonNode json = JsonUtils.mapper().readTree(Files.readString(profileJsonPath));
            String mainClass = json.path("mainClass").asText("");
            if (mainClass.isBlank() || "net.minecraft.client.main.Main".equals(mainClass)) {
                return null;
            }
            if (!json.has("libraries") || !json.path("libraries").isArray() || json.path("libraries").isEmpty()) {
                return null;
            }
            // Verify key installer-generated Forge/NeoForge library exists so incomplete installs re-run cleanly
            String expectedClientRel = isModernNeoForge
                ? ("net/neoforged/neoforge/" + cleanVer + "/neoforge-" + cleanVer + "-client.jar")
                : ("net/minecraftforge/forge/" + forgeFullVersion + "/forge-" + forgeFullVersion + "-client.jar");
            Path clientPatchedJar = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), expectedClientRel);
            if (!Files.isRegularFile(clientPatchedJar) || Files.size(clientPatchedJar) == 0L) {
                // Also verify every blank-URL artifact in the profile exists on disk
                for (JsonNode lib : json.path("libraries")) {
                    JsonNode art = lib.path("downloads").path("artifact");
                    if (art.has("path") && art.path("url").asText("").isBlank()) {
                        Path p = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), art.path("path").asText());
                        if (!Files.isRegularFile(p) || Files.size(p) == 0L) {
                            return null;
                        }
                    }
                }
            }
            return json;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String resolveInstallerJavaExecutable(int requiredMajor) {
        boolean win = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
        // Prefer console java.exe (never javaw.exe) so installer stdout/stderr streams cleanly
        List<LauncherData.JavaRuntime> candidates = new ArrayList<>();
        try {
            candidates.addAll(JavaDetector.detectInstalledRuntimes(appPaths.getRuntimesDirectory()));
        } catch (Exception ignored) {
        }
        LauncherData.JavaRuntime best = null;
        for (LauncherData.JavaRuntime rt : candidates) {
            if (rt == null || rt.path == null || rt.path.isBlank()) continue;
            if (rt.major < Math.max(8, requiredMajor)) continue;
            if (best == null || rt.major < best.major) {
                best = rt;
            }
        }
        if (best != null) {
            Path p = Path.of(best.path);
            if (win && p.getFileName().toString().equalsIgnoreCase("javaw.exe")) {
                Path consoleJava = p.resolveSibling("java.exe");
                if (Files.isRegularFile(consoleJava)) return consoleJava.toAbsolutePath().normalize().toString();
            }
            return p.toAbsolutePath().normalize().toString();
        }
        // Fallback to the launcher's own bundled JDK 21 runtime
        String selfCmd = ProcessHandle.current().info().command().orElse("");
        if (!selfCmd.isBlank()) {
            Path p = Path.of(selfCmd);
            if (win && p.getFileName().toString().equalsIgnoreCase("javaw.exe")) {
                Path consoleJava = p.resolveSibling("java.exe");
                if (Files.isRegularFile(consoleJava)) return consoleJava.toAbsolutePath().normalize().toString();
            }
            if (Files.isRegularFile(p)) return p.toAbsolutePath().normalize().toString();
        }
        return win ? "java.exe" : "java";
    }

    /**
     * Legacy overload for KOMA Client 1.8.9 Forge.
     */
    public void syncKomaClientMods(Path gameDir) {
        syncKomaClientMods(gameDir, KOMA_CLIENT_BASE_MC, "Forge");
    }

    /**
     * Copies any bundled KOMA Cosmetics / Client mod JARs matching the instance's Minecraft version
     * and loader (`<mc>-<loader>`, e.g. `1.20.1-fabric`, `1.20.1-forge`, `1.8.9-forge`) into `<gameDir>/mods/`
     * without overwriting user-added mods.
     */
    private String[] normalizeKomaBucket(String mcVersion, String loader) {
        String cleanLoader = loader == null ? "vanilla" : loader.trim().toLowerCase(Locale.ROOT);
        String cleanMc = mcVersion == null ? "" : mcVersion.trim().toLowerCase(Locale.ROOT);
        if (KOMA_CLIENT_VERSION_ID.equalsIgnoreCase(cleanMc)
            || cleanMc.startsWith("1.8.9-forge")
            || cleanMc.startsWith("1.8.9 forge")) {
            cleanMc = KOMA_CLIENT_BASE_MC;
            cleanLoader = "forge";
        } else if (cleanMc.startsWith("1.8.9-") && cleanMc.contains("forge")) {
            cleanMc = KOMA_CLIENT_BASE_MC;
            cleanLoader = "forge";
        } else if (cleanLoader.contains("fabric")) {
            cleanLoader = "fabric";
        } else if (cleanLoader.contains("forge") && !cleanLoader.contains("neoforge")) {
            cleanLoader = "forge";
        }
        return new String[]{cleanMc, cleanLoader};
    }

    public void syncKomaClientMods(Path gameDir, String mcVersion, String loader) {
        if (gameDir == null) return;
        String[] normalized = normalizeKomaBucket(mcVersion, loader);
        String cleanMc = normalized[0];
        String cleanLoader = normalized[1];
        if ("vanilla".equals(cleanLoader) || cleanLoader.isBlank()) return;
        String targetBucket = cleanMc + "-" + cleanLoader; // e.g. "1.20.1-fabric", "1.20.1-forge", "1.8.9-forge"
        String resourcePrefix = "koma-client/mods/" + targetBucket + "/";
        boolean isLegacy189Forge = KOMA_CLIENT_BASE_MC.equals(cleanMc) && "forge".equals(cleanLoader);

        Path modsDir = gameDir.resolve("mods");
        try {
            Files.createDirectories(modsDir);
            Files.createDirectories(appPaths.getDataRoot().resolve("koma-client").resolve("mods").resolve(targetBucket));
        } catch (IOException ignored) {
        }

        // Clean up any mismatched koma-cosmetics-*.jar or koma-boombox*.jar meant for a different loader/version
        try (var stream = Files.list(modsDir)) {
            for (Path existing : stream.filter(Files::isRegularFile).toList()) {
                String lower = existing.getFileName().toString().toLowerCase(Locale.ROOT);
                boolean isCosmetics = lower.startsWith("koma-cosmetics-") && lower.endsWith(".jar");
                boolean isBoombox = (lower.startsWith("koma-boombox-") || lower.startsWith("koma_boombox-")) && lower.endsWith(".jar");
                if (!isCosmetics && !isBoombox) continue;
                boolean matches =
                    ("fabric".equals(cleanLoader) && lower.contains("fabric") && lower.contains(cleanMc))
                    || ("forge".equals(cleanLoader) && !lower.contains("fabric") && lower.contains(cleanMc));
                if (!matches) {
                    Files.deleteIfExists(existing);
                    logManager.info("KomaClient", "Removed mismatched KOMA mod " + existing.getFileName() + " for " + targetBucket);
                }
            }
        } catch (Exception ignored) {
        }

        // 1. Copy from classpath JAR resources (`koma-client/mods/<mc>-<loader>/*.jar`)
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
                            if (ze.isDirectory() || !name.toLowerCase(Locale.ROOT).endsWith(".jar")) continue;
                            String matchedFileName = null;
                            if (name.startsWith(resourcePrefix)) {
                                matchedFileName = name.substring(resourcePrefix.length());
                            } else if (isLegacy189Forge && name.startsWith("koma-client/mods/")
                                && name.substring("koma-client/mods/".length()).indexOf('/') < 0) {
                                matchedFileName = name.substring("koma-client/mods/".length());
                            }
                            if (matchedFileName == null || matchedFileName.isBlank() || matchedFileName.contains("/")) continue;
                            // Skip optional mods if user explicitly opted out via uninstall marker
                            if (isKomaModOptedOut(gameDir, matchedFileName)) continue;
                            String fileName = FileUtils.sanitizeFilename(matchedFileName);
                            Path dest = FileUtils.resolveSafe(modsDir, fileName);
                            if (!Files.isRegularFile(dest) || Files.size(dest) != ze.getSize()) {
                                try (var in = jar.getInputStream(ze)) {
                                    Files.copy(in, dest, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                                }
                                logManager.info("KomaClient", "Synced bundled mod (" + targetBucket + "): " + fileName);
                            }
                        }
                    }
                } else if (Files.isDirectory(location)) {
                    copyModJarsFromDir(location.resolve("koma-client").resolve("mods").resolve(targetBucket), modsDir, gameDir);
                    if (isLegacy189Forge) {
                        copyModJarsFromDir(location.resolve("koma-client").resolve("mods"), modsDir, gameDir);
                    }
                }
            }
        } catch (Exception ex) {
            logManager.warn("KomaClient", "Could not inspect bundled mods: " + ex.getMessage());
        }

        // 2. Copy from external drop-in folders for this exact version-loader bucket
        copyModJarsFromDir(appPaths.getDataRoot().resolve("koma-client").resolve("mods").resolve(targetBucket), modsDir, gameDir);
        copyModJarsFromDir(Path.of(System.getProperty("user.dir", ".")).resolve("koma-client").resolve("mods").resolve(targetBucket), modsDir, gameDir);
        if (isLegacy189Forge) {
            copyModJarsFromDir(appPaths.getDataRoot().resolve("koma-client").resolve("mods"), modsDir, gameDir);
            copyModJarsFromDir(Path.of(System.getProperty("user.dir", ".")).resolve("koma-client").resolve("mods"), modsDir, gameDir);
        }
    }

    private String resolveKomaModId(String fileName) {
        String lower = fileName == null ? "" : fileName.toLowerCase(Locale.ROOT);
        if (lower.contains("boombox")) return "koma-boombox";
        if (lower.contains("cosmetics")) return "koma-cosmetics";
        return "";
    }

    private Path getKomaOptOutFile(Path gameDir, String modId) {
        return gameDir.resolve(".koma-disabled-" + FileUtils.sanitizeFilename(modId));
    }

    private boolean isKomaModOptedOut(Path gameDir, String fileName) {
        String modId = resolveKomaModId(fileName);
        if (modId.isEmpty() || gameDir == null) return false;
        return Files.isRegularFile(getKomaOptOutFile(gameDir, modId));
    }

    private void copyModJarsFromDir(Path sourceDir, Path modsDir, Path gameDir) {
        if (!Files.isDirectory(sourceDir)) return;
        try (var stream = Files.list(sourceDir)) {
            for (Path src : stream.filter(Files::isRegularFile).toList()) {
                String name = src.getFileName().toString();
                if (!name.toLowerCase(Locale.ROOT).endsWith(".jar")) continue;
                if (isKomaModOptedOut(gameDir, name)) continue;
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

    public List<Map<String, Object>> listKomaModsForInstance(Path gameDir, String mcVersion, String loader) {
        String[] normalized = normalizeKomaBucket(mcVersion, loader);
        String cleanMc = normalized[0];
        String cleanLoader = normalized[1];
        String targetBucket = cleanMc + "-" + cleanLoader;
        Path modsDir = gameDir != null ? gameDir.resolve("mods") : null;

        List<String> availableModIds = findBundledKomaModIds(cleanMc, cleanLoader);
        List<Map<String, Object>> result = new ArrayList<>();
        for (String modId : List.of("koma-cosmetics", "koma-boombox")) {
            boolean compatible = "koma-cosmetics".equals(modId)
                ? ("1.20.1-fabric".equals(targetBucket) || "1.20.1-forge".equals(targetBucket) || "1.8.9-forge".equals(targetBucket))
                : ("1.20.1-forge".equals(targetBucket) || "1.20.1-fabric".equals(targetBucket));
            String installedFile = "";
            boolean enabled = false;
            if (modsDir != null && Files.isDirectory(modsDir)) {
                try (var stream = Files.list(modsDir)) {
                    for (Path p : stream.filter(Files::isRegularFile).toList()) {
                        String fn = p.getFileName().toString();
                        String lower = fn.toLowerCase(Locale.ROOT);
                        if (!lower.endsWith(".jar") && !lower.endsWith(".jar.disabled")) continue;
                        if (modId.equals(resolveKomaModId(lower))) {
                            installedFile = fn;
                            enabled = lower.endsWith(".jar");
                            break;
                        }
                    }
                } catch (Exception ignored) {}
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", modId);
            row.put("mcVersion", cleanMc);
            row.put("loader", cleanLoader);
            row.put("compatible", compatible);
            row.put("bundledAvailable", availableModIds.contains(modId));
            row.put("installed", !installedFile.isEmpty());
            row.put("enabled", enabled);
            row.put("fileName", installedFile);
            result.add(row);
        }
        return result;
    }

    private List<String> findBundledKomaModIds(String cleanMc, String cleanLoader) {
        Set<String> found = new HashSet<>();
        String targetBucket = cleanMc + "-" + cleanLoader;
        String resourcePrefix = "koma-client/mods/" + targetBucket + "/";
        boolean isLegacy189Forge = KOMA_CLIENT_BASE_MC.equals(cleanMc) && "forge".equals(cleanLoader);
        try {
            java.net.URL codeSource = getClass().getProtectionDomain().getCodeSource().getLocation();
            if (codeSource != null) {
                Path location = Path.of(codeSource.toURI());
                if (Files.isRegularFile(location) && location.toString().toLowerCase(Locale.ROOT).endsWith(".jar")) {
                    try (java.util.zip.ZipFile jar = new java.util.zip.ZipFile(location.toFile())) {
                        var entries = jar.entries();
                        while (entries.hasMoreElements()) {
                            String name = entries.nextElement().getName();
                            if (!name.toLowerCase(Locale.ROOT).endsWith(".jar")) continue;
                            String matched = null;
                            if (name.startsWith(resourcePrefix)) {
                                matched = name.substring(resourcePrefix.length());
                            } else if (isLegacy189Forge && name.startsWith("koma-client/mods/")
                                && name.substring("koma-client/mods/".length()).indexOf('/') < 0) {
                                matched = name.substring("koma-client/mods/".length());
                            }
                            if (matched != null && !matched.contains("/")) {
                                String id = resolveKomaModId(matched);
                                if (!id.isEmpty()) found.add(id);
                            }
                        }
                    }
                } else if (Files.isDirectory(location)) {
                    scanDirForKomaModIds(location.resolve("koma-client").resolve("mods").resolve(targetBucket), found);
                    if (isLegacy189Forge) scanDirForKomaModIds(location.resolve("koma-client").resolve("mods"), found);
                }
            }
        } catch (Exception ignored) {}
        scanDirForKomaModIds(appPaths.getDataRoot().resolve("koma-client").resolve("mods").resolve(targetBucket), found);
        scanDirForKomaModIds(Path.of(System.getProperty("user.dir", ".")).resolve("koma-client").resolve("mods").resolve(targetBucket), found);
        if (isLegacy189Forge) {
            scanDirForKomaModIds(appPaths.getDataRoot().resolve("koma-client").resolve("mods"), found);
            scanDirForKomaModIds(Path.of(System.getProperty("user.dir", ".")).resolve("koma-client").resolve("mods"), found);
        }
        return new ArrayList<>(found);
    }

    private void scanDirForKomaModIds(Path dir, Set<String> out) {
        if (!Files.isDirectory(dir)) return;
        try (var stream = Files.list(dir)) {
            for (Path p : stream.filter(Files::isRegularFile).toList()) {
                String name = p.getFileName().toString();
                if (!name.toLowerCase(Locale.ROOT).endsWith(".jar")) continue;
                String id = resolveKomaModId(name);
                if (!id.isEmpty()) out.add(id);
            }
        } catch (Exception ignored) {}
    }

    public boolean installBundledKomaMod(Path gameDir, String mcVersion, String loader, String modId) {
        if (gameDir == null || modId == null || modId.isBlank()) return false;
        String cleanLoader = loader == null ? "vanilla" : loader.trim().toLowerCase(Locale.ROOT);
        String cleanMc = mcVersion == null ? "" : mcVersion.trim().toLowerCase(Locale.ROOT);
        if (KOMA_CLIENT_VERSION_ID.equalsIgnoreCase(cleanMc)) {
            cleanMc = KOMA_CLIENT_BASE_MC;
            cleanLoader = "forge";
        }
        String targetBucket = cleanMc + "-" + cleanLoader;
        String resourcePrefix = "koma-client/mods/" + targetBucket + "/";
        boolean isLegacy189Forge = KOMA_CLIENT_BASE_MC.equals(cleanMc) && "forge".equals(cleanLoader);
        Path modsDir = gameDir.resolve("mods");
        try {
            Files.createDirectories(modsDir);
            Files.deleteIfExists(getKomaOptOutFile(gameDir, modId));
        } catch (IOException ignored) {}

        // 1. Copy from JAR classpath resources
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
                            if (ze.isDirectory() || !name.toLowerCase(Locale.ROOT).endsWith(".jar")) continue;
                            String matched = null;
                            if (name.startsWith(resourcePrefix)) {
                                matched = name.substring(resourcePrefix.length());
                            } else if (isLegacy189Forge && name.startsWith("koma-client/mods/")
                                && name.substring("koma-client/mods/".length()).indexOf('/') < 0) {
                                matched = name.substring("koma-client/mods/".length());
                            }
                            if (matched != null && !matched.contains("/") && modId.equals(resolveKomaModId(matched))) {
                                Path dest = FileUtils.resolveSafe(modsDir, FileUtils.sanitizeFilename(matched));
                                try (var in = jar.getInputStream(ze)) {
                                    Files.copy(in, dest, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                                }
                                logManager.info("KomaMods", "Installed " + modId + " (" + targetBucket + "): " + matched);
                                return true;
                            }
                        }
                    }
                } else if (Files.isDirectory(location)) {
                    if (copySingleKomaModFromDir(location.resolve("koma-client").resolve("mods").resolve(targetBucket), modsDir, modId)) return true;
                    if (isLegacy189Forge && copySingleKomaModFromDir(location.resolve("koma-client").resolve("mods"), modsDir, modId)) return true;
                }
            }
        } catch (Exception ex) {
            logManager.warn("KomaMods", "Failed installing " + modId + " from bundle: " + ex.getMessage());
        }

        // 2. Fallback to drop-in folders
        if (copySingleKomaModFromDir(appPaths.getDataRoot().resolve("koma-client").resolve("mods").resolve(targetBucket), modsDir, modId)) return true;
        if (copySingleKomaModFromDir(Path.of(System.getProperty("user.dir", ".")).resolve("koma-client").resolve("mods").resolve(targetBucket), modsDir, modId)) return true;
        if (isLegacy189Forge) {
            if (copySingleKomaModFromDir(appPaths.getDataRoot().resolve("koma-client").resolve("mods"), modsDir, modId)) return true;
            if (copySingleKomaModFromDir(Path.of(System.getProperty("user.dir", ".")).resolve("koma-client").resolve("mods"), modsDir, modId)) return true;
        }
        return false;
    }

    private boolean copySingleKomaModFromDir(Path sourceDir, Path modsDir, String modId) {
        if (!Files.isDirectory(sourceDir)) return false;
        try (var stream = Files.list(sourceDir)) {
            for (Path src : stream.filter(Files::isRegularFile).toList()) {
                String name = src.getFileName().toString();
                if (!name.toLowerCase(Locale.ROOT).endsWith(".jar")) continue;
                if (modId.equals(resolveKomaModId(name))) {
                    Path dest = FileUtils.resolveSafe(modsDir, FileUtils.sanitizeFilename(name));
                    Files.copy(src, dest, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                    logManager.info("KomaMods", "Installed " + modId + " from drop-in folder: " + name);
                    return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    public boolean uninstallBundledKomaMod(Path gameDir, String modId) {
        if (gameDir == null || modId == null || modId.isBlank()) return false;
        Path modsDir = gameDir.resolve("mods");
        boolean removedAny = false;
        try {
            Files.createDirectories(gameDir);
            Files.writeString(getKomaOptOutFile(gameDir, modId), "disabled");
        } catch (IOException ignored) {}
        if (!Files.isDirectory(modsDir)) return false;
        try (var stream = Files.list(modsDir)) {
            for (Path p : stream.filter(Files::isRegularFile).toList()) {
                String lower = p.getFileName().toString().toLowerCase(Locale.ROOT);
                if ((lower.endsWith(".jar") || lower.endsWith(".jar.disabled")) && modId.equals(resolveKomaModId(lower))) {
                    Files.deleteIfExists(p);
                    removedAny = true;
                    logManager.info("KomaMods", "Uninstalled " + modId + ": " + p.getFileName());
                }
            }
        } catch (Exception ignored) {}
        return removedAny;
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
                        String artifactPath = artifact.path("path").asText("").trim();
                        String artifactUrl = artifact.path("url").asText("").trim();
                        if (!artifactPath.isEmpty()) {
                            Path target = FileUtils.resolveSafe(appPaths.getLibrariesDirectory(), artifactPath);
                            if (!artifactUrl.isEmpty()) {
                                downloadManager.downloadFileVerified(
                                    artifactUrl,
                                    target,
                                    "SHA-1",
                                    artifact.path("sha1").asText(""),
                                    artifact.path("size").asLong(0L),
                                    cancelFlag,
                                    null,
                                    null
                                );
                            } else if (!Files.isRegularFile(target) || Files.size(target) == 0L) {
                                // Installer-generated artifact missing — attempt Maven mirror fallback before failing
                                downloadMavenArtifactWithMirrors(lib.path("url").asText(""), artifactPath, target, cancelFlag);
                            }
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
