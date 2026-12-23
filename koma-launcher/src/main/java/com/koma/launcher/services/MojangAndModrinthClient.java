package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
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
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MojangAndModrinthClient {

    private final HttpClient httpClient = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .executor(java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor())
        .connectTimeout(Duration.ofSeconds(10))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

    private AppPaths appPaths;

    public MojangAndModrinthClient() {}

    public MojangAndModrinthClient(AppPaths appPaths) {
        this.appPaths = appPaths;
    }

    public void setAppPaths(AppPaths appPaths) {
        this.appPaths = appPaths;
    }

    public List<LauncherData.MinecraftVersionInfo> fetchVersions() {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"))
                .header("User-Agent", "KOMA-Launcher/1.0.0")
                .timeout(Duration.ofSeconds(12))
                .GET()
                .build();
            HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 200) {
                if (appPaths != null) {
                    try {
                        FileUtils.writeStringAtomic(
                            appPaths.getVersionsDirectory().resolve("version_manifest_v2.json"),
                            res.body()
                        );
                    } catch (IOException ignored) {
                    }
                }
                List<LauncherData.MinecraftVersionInfo> parsed = parseVersionManifest(res.body());
                if (!parsed.isEmpty()) return parsed;
            }
        } catch (Exception ignored) {
        }

        // Load locally cached Mojang manifest if offline
        if (appPaths != null) {
            Path cache = appPaths.getVersionsDirectory().resolve("version_manifest_v2.json");
            if (Files.isRegularFile(cache)) {
                try {
                    List<LauncherData.MinecraftVersionInfo> parsed = parseVersionManifest(Files.readString(cache));
                    if (!parsed.isEmpty()) return parsed;
                } catch (IOException ignored) {
                }
            }
        }
        return defaultVersions();
    }

    private List<LauncherData.MinecraftVersionInfo> parseVersionManifest(String json) throws IOException {
        JsonNode root = JsonUtils.mapper().readTree(json);
        JsonNode versions = root.path("versions");
        List<LauncherData.MinecraftVersionInfo> out = new ArrayList<>();
        out.add(komaClientVersionInfo());
        for (JsonNode v : versions) {
            String id = v.path("id").asText();
            if (MinecraftInstaller.KOMA_CLIENT_VERSION_ID.equals(id)) continue;
            String type = v.path("type").asText("release");
            String rel = v.path("releaseTime").asText("");
            if (rel.length() >= 10) rel = rel.substring(0, 10);
            String url = v.path("url").asText("");
            String sha1 = v.path("sha1").asText("");
            boolean installed = isVersionInstalledOnDisk(id);
            out.add(new LauncherData.MinecraftVersionInfo(id, type, rel, installed, url, sha1));
        }
        return out;
    }

    private LauncherData.MinecraftVersionInfo komaClientVersionInfo() {
        return new LauncherData.MinecraftVersionInfo(
            MinecraftInstaller.KOMA_CLIENT_VERSION_ID,
            "custom",
            "Custom Client",
            isVersionInstalledOnDisk(MinecraftInstaller.KOMA_CLIENT_VERSION_ID),
            "",
            ""
        );
    }

    public boolean isVersionInstalledOnDisk(String versionId) {
        if (appPaths == null || versionId == null || versionId.isBlank()) return false;
        if (MinecraftInstaller.KOMA_CLIENT_VERSION_ID.equalsIgnoreCase(versionId)) {
            Path forgeJson = appPaths.getVersionsDirectory()
                .resolve(MinecraftInstaller.KOMA_CLIENT_FORGE_PROFILE_ID)
                .resolve(MinecraftInstaller.KOMA_CLIENT_FORGE_PROFILE_ID + ".json");
            Path vanillaJar = appPaths.getVersionsDirectory()
                .resolve(MinecraftInstaller.KOMA_CLIENT_BASE_MC)
                .resolve(MinecraftInstaller.KOMA_CLIENT_BASE_MC + ".jar");
            return Files.isRegularFile(forgeJson) && Files.isRegularFile(vanillaJar);
        }
        Path versionJar = appPaths.getVersionsDirectory().resolve(versionId).resolve(versionId + ".jar");
        Path versionJson = appPaths.getVersionsDirectory().resolve(versionId).resolve(versionId + ".json");
        return Files.isRegularFile(versionJar) && Files.isRegularFile(versionJson);
    }

    public List<LauncherData.ModrinthProject> searchModrinth(String kind, String query) {
        return searchModrinth(kind, query, "downloads");
    }

    public List<LauncherData.ModrinthProject> searchModrinth(String kind, String query, String sort) {
        try {
            String q = URLEncoder.encode(query == null ? "" : query.trim(), StandardCharsets.UTF_8);
            String facets = URLEncoder.encode("[[\"project_type:" + kind + "\"]]", StandardCharsets.UTF_8);
            String safeSort = switch (sort == null ? "" : sort.toLowerCase(Locale.ROOT)) {
                case "relevance", "follows", "updated", "downloads" -> sort.toLowerCase(Locale.ROOT);
                default -> "downloads";
            };
            String url = "https://api.modrinth.com/v2/search?query=" + q + "&facets=" + facets + "&index=" + safeSort + "&limit=24";
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("User-Agent", "KOMA-Launcher/1.0.0")
                .timeout(Duration.ofSeconds(12))
                .GET()
                .build();
            HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 200) {
                JsonNode hits = JsonUtils.mapper().readTree(res.body()).path("hits");
                List<LauncherData.ModrinthProject> out = new ArrayList<>();
                for (JsonNode h : hits) {
                    LauncherData.ModrinthProject p = new LauncherData.ModrinthProject(
                        h.path("project_id").asText(),
                        h.path("slug").asText(),
                        h.path("title").asText(),
                        h.path("author").asText(),
                        h.path("description").asText(),
                        h.path("downloads").asLong(0),
                        kind
                    );
                    p.iconUrl = h.path("icon_url").asText("");
                    for (JsonNode cat : h.path("categories")) {
                        String c = cat.asText();
                        if (c.equals("fabric") || c.equals("forge") || c.equals("neoforge") || c.equals("quilt") || c.equals("iris") || c.equals("optifine")) {
                            p.loaders.add(c);
                        }
                    }
                    for (JsonNode gv : h.path("versions")) {
                        p.versions.add(gv.asText());
                    }
                    out.add(p);
                }
                return out;
            }
        } catch (Exception ignored) {
        }
        return defaultDiscovery(kind);
    }

    /**
     * Resolves the exact downloadable file, URL, byte size, SHA-1/SHA-512 checksum,
     * and required dependencies from Modrinth API v2 for a given MC version & loader.
     */
    public LauncherData.ModrinthFile resolveBestModrinthFile(
        String projectIdOrSlug,
        String kind,
        String mcVersion,
        String loader
    ) throws IOException, InterruptedException {
        if (projectIdOrSlug == null || projectIdOrSlug.isBlank()) {
            throw new IllegalArgumentException("Project ID must not be blank");
        }
        String safeId = URLEncoder.encode(projectIdOrSlug.trim(), StandardCharsets.UTF_8);
        StringBuilder url = new StringBuilder("https://api.modrinth.com/v2/project/").append(safeId).append("/version");

        List<String> params = new ArrayList<>();
        if (mcVersion != null && !mcVersion.isBlank()) {
            params.add("game_versions=" + URLEncoder.encode("[\"" + mcVersion.trim() + "\"]", StandardCharsets.UTF_8));
        }
        if (("mod".equals(kind) || "modpack".equals(kind)) && loader != null && !loader.isBlank() && !"vanilla".equalsIgnoreCase(loader)) {
            params.add("loaders=" + URLEncoder.encode("[\"" + loader.trim().toLowerCase(Locale.ROOT) + "\"]", StandardCharsets.UTF_8));
        }
        if (!params.isEmpty()) {
            url.append("?").append(String.join("&", params));
        }

        HttpResponse<String> res = sendGet(url.toString());
        JsonNode versions = res.statusCode() == 200 ? JsonUtils.mapper().readTree(res.body()) : JsonUtils.mapper().createArrayNode();

        // Fallback: relax filters if exact MC+loader returned no versions
        if (!versions.isArray() || versions.isEmpty()) {
            res = sendGet("https://api.modrinth.com/v2/project/" + safeId + "/version");
            if (res.statusCode() != 200) {
                throw new IOException("Modrinth API returned HTTP " + res.statusCode() + " for " + projectIdOrSlug);
            }
            versions = JsonUtils.mapper().readTree(res.body());
        }
        if (!versions.isArray() || versions.isEmpty()) {
            throw new IOException("No downloadable versions found on Modrinth for " + projectIdOrSlug);
        }

        JsonNode chosen = versions.get(0);
        // Prefer release versions matching the requested MC version
        for (JsonNode v : versions) {
            boolean versionMatches = mcVersion == null || mcVersion.isBlank() || arrayContains(v.path("game_versions"), mcVersion);
            boolean loaderMatches = loader == null || loader.isBlank() || "vanilla".equalsIgnoreCase(loader)
                || "resourcepack".equals(kind) || "shader".equals(kind)
                || arrayContains(v.path("loaders"), loader.toLowerCase(Locale.ROOT));
            if (versionMatches && loaderMatches) {
                chosen = v;
                if ("release".equalsIgnoreCase(v.path("version_type").asText())) {
                    break;
                }
            }
        }

        JsonNode files = chosen.path("files");
        if (!files.isArray() || files.isEmpty()) {
            throw new IOException("No files listed in Modrinth version " + chosen.path("version_number").asText());
        }
        JsonNode primaryFile = files.get(0);
        for (JsonNode f : files) {
            if (f.path("primary").asBoolean(false)) {
                primaryFile = f;
                break;
            }
        }

        LauncherData.ModrinthFile out = new LauncherData.ModrinthFile();
        out.projectId = chosen.path("project_id").asText(projectIdOrSlug);
        out.versionId = chosen.path("id").asText();
        out.versionNumber = chosen.path("version_number").asText();
        out.fileName = FileUtils.sanitizeFilename(primaryFile.path("filename").asText());
        out.url = primaryFile.path("url").asText();
        out.sizeBytes = primaryFile.path("size").asLong(0L);
        out.sha1 = primaryFile.path("hashes").path("sha1").asText("");
        out.sha512 = primaryFile.path("hashes").path("sha512").asText("");
        for (JsonNode gv : chosen.path("game_versions")) out.gameVersions.add(gv.asText());
        for (JsonNode l : chosen.path("loaders")) out.loaders.add(l.asText());
        for (JsonNode dep : chosen.path("dependencies")) {
            if ("required".equalsIgnoreCase(dep.path("dependency_type").asText())) {
                String depProjectId = dep.path("project_id").asText("");
                if (!depProjectId.isBlank()) out.requiredDependencies.add(depProjectId);
            }
        }
        return out;
    }

    public static final class MrpackMetadata {
        public String name = "Modpack";
        public String versionId = "";
        public String summary = "";
        public String minecraftVersion = "1.21.4";
        public String loader = "Vanilla";
        public String loaderVersion = "Official";
    }

    /**
     * Reads modrinth.index.json inside a .mrpack archive safely to determine
     * the modpack's exact name, Minecraft version, and mod loader.
     */
    public MrpackMetadata readMrpackMetadata(Path mrpackFile) throws IOException {
        MrpackMetadata meta = new MrpackMetadata();
        Path tempDir = Files.createTempDirectory("koma-mrpack-meta-");
        try {
            FileUtils.safeExtractZip(mrpackFile, tempDir, null, null);
            Path indexPath = tempDir.resolve("modrinth.index.json");
            if (!Files.isRegularFile(indexPath)) {
                throw new IOException("Invalid .mrpack archive: missing modrinth.index.json");
            }
            JsonNode index = JsonUtils.mapper().readTree(Files.readString(indexPath));
            String n = index.path("name").asText("").trim();
            if (!n.isEmpty()) meta.name = n;
            meta.versionId = index.path("versionId").asText("").trim();
            meta.summary = index.path("summary").asText("").trim();

            JsonNode deps = index.path("dependencies");
            if (deps.hasNonNull("minecraft")) {
                meta.minecraftVersion = deps.path("minecraft").asText(meta.minecraftVersion).trim();
            }
            if (deps.hasNonNull("fabric-loader")) {
                meta.loader = "Fabric";
                meta.loaderVersion = deps.path("fabric-loader").asText("Latest").trim();
            } else if (deps.hasNonNull("quilt-loader")) {
                meta.loader = "Quilt";
                meta.loaderVersion = deps.path("quilt-loader").asText("Latest").trim();
            } else if (deps.hasNonNull("neoforge")) {
                meta.loader = "NeoForge";
                meta.loaderVersion = deps.path("neoforge").asText("Latest").trim();
            } else if (deps.hasNonNull("forge")) {
                meta.loader = "Forge";
                meta.loaderVersion = deps.path("forge").asText("Latest").trim();
            }
            return meta;
        } finally {
            FileUtils.deleteRecursively(tempDir);
        }
    }

    /**
     * Extracts and installs a Modrinth .mrpack modpack into an instance directory:
     * verifies every listed file via SHA-512/SHA-1 and extracts overrides safely.
     */
    public int installMrpack(
        Path mrpackFile,
        Path instanceDir,
        RealDownloadManager downloadManager,
        ConsumerStatus statusCallback,
        AtomicBoolean cancelFlag
    ) throws IOException, InterruptedException {
        Path tempDir = Files.createTempDirectory("koma-mrpack-");
        try {
            FileUtils.safeExtractZip(mrpackFile, tempDir, null, null);
            Path indexPath = tempDir.resolve("modrinth.index.json");
            if (!Files.isRegularFile(indexPath)) {
                throw new IOException("Invalid .mrpack archive: missing modrinth.index.json");
            }
            JsonNode index = JsonUtils.mapper().readTree(Files.readString(indexPath));
            JsonNode files = index.path("files");
            List<JsonNode> clientFiles = new ArrayList<>();
            for (JsonNode f : files) {
                JsonNode envClient = f.path("env").path("client");
                if (envClient.isTextual() && "unsupported".equalsIgnoreCase(envClient.asText())) {
                    continue;
                }
                if (f.path("downloads").isArray() && !f.path("downloads").isEmpty()) {
                    clientFiles.add(f);
                }
            }
            int total = Math.max(1, clientFiles.size());
            java.util.concurrent.atomic.AtomicInteger doneCount = new java.util.concurrent.atomic.AtomicInteger(0);
            java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(8);
            List<java.util.concurrent.Future<?>> futures = new ArrayList<>();
            try {
                for (JsonNode f : clientFiles) {
                    futures.add(pool.submit(() -> {
                        if (cancelFlag != null && cancelFlag.get()) {
                            throw new RuntimeException(new InterruptedException("Modpack install cancelled"));
                        }
                        try {
                            String relPath = f.path("path").asText();
                            String downloadUrl = f.path("downloads").get(0).asText();
                            String sha512 = f.path("hashes").path("sha512").asText("");
                            String sha1 = f.path("hashes").path("sha1").asText("");
                            long size = f.path("fileSize").asLong(0L);

                            Path target = FileUtils.resolveSafe(instanceDir, relPath);
                            String alg = !sha512.isBlank() ? "SHA-512" : "SHA-1";
                            String expected = !sha512.isBlank() ? sha512 : sha1;

                            downloadManager.downloadFileVerified(downloadUrl, target, alg, expected, size, cancelFlag, null, null);
                            int cur = doneCount.incrementAndGet();
                            if (statusCallback != null && (cur % 2 == 0 || cur == total)) {
                                statusCallback.onStatus("Downloaded modpack file " + cur + "/" + total, (cur * 90) / total);
                            }
                        } catch (Exception ex) {
                            throw new RuntimeException(ex);
                        }
                    }));
                }
                for (java.util.concurrent.Future<?> fut : futures) {
                    try {
                        fut.get();
                    } catch (Exception ex) {
                        Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                        if (cause instanceof IOException io) throw io;
                        if (cause instanceof InterruptedException ie) throw ie;
                        throw new IOException("Modpack download failed: " + cause.getMessage(), cause);
                    }
                }
            } finally {
                pool.shutdownNow();
            }
            int installed = doneCount.get();

            // Copy overrides & client-overrides safely
            for (String overrideName : List.of("overrides", "client-overrides")) {
                Path overrideDir = tempDir.resolve(overrideName);
                if (Files.isDirectory(overrideDir)) {
                    try (var stream = Files.walk(overrideDir)) {
                        for (Path src : stream.filter(Files::isRegularFile).toList()) {
                            String rel = overrideDir.relativize(src).toString().replace('\\', '/');
                            Path dest = FileUtils.resolveSafe(instanceDir, rel);
                            Files.createDirectories(dest.getParent());
                            Files.copy(src, dest, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        }
                    }
                }
            }
            if (statusCallback != null) {
                statusCallback.onStatus("Modpack installed (" + installed + " files verified)", 100);
            }
            return installed;
        } finally {
            FileUtils.deleteRecursively(tempDir);
        }
    }

    /**
     * Scans real files on disk inside `<gameDir>/mods`, `resourcepacks`, or `shaderpacks`.
     */
    public List<LauncherData.ContentItem> scanContentDirectory(Path gameDir, String kind, String mcVersion, String loader) {
        Path folder = resolveContentFolder(gameDir, kind);
        List<LauncherData.ContentItem> items = new ArrayList<>();
        if (!Files.isDirectory(folder)) return items;

        try (var stream = Files.list(folder)) {
            List<Path> files = stream
                .filter(Files::isRegularFile)
                .sorted(Comparator.comparing(p -> p.getFileName().toString().toLowerCase(Locale.ROOT)))
                .toList();
            for (Path file : files) {
                String rawName = file.getFileName().toString();
                boolean enabled = !rawName.toLowerCase(Locale.ROOT).endsWith(".disabled");
                String baseName = enabled ? rawName : rawName.substring(0, rawName.length() - ".disabled".length());
                String lower = baseName.toLowerCase(Locale.ROOT);
                if (!lower.endsWith(".jar") && !lower.endsWith(".zip") && !lower.endsWith(".mrpack")) {
                    continue;
                }
                long sizeBytes = Files.size(file);
                String sha1 = "";
                if (sizeBytes <= 16L * 1024 * 1024) {
                    try {
                        sha1 = HashUtils.sha1(file);
                    } catch (IOException ignored) {
                    }
                }
                String displayName = baseName.replaceAll("\\.(jar|zip|mrpack)$", "");
                LauncherData.ContentItem item = new LauncherData.ContentItem(
                    kind + "-" + Math.abs(rawName.hashCode()),
                    kind,
                    displayName,
                    "Local File",
                    "On Disk",
                    mcVersion,
                    ("resourcepack".equals(kind) || "shader".equals(kind)) ? "Any" : loader,
                    "Stored at " + folder.resolve(rawName),
                    enabled,
                    rawName,
                    (int) Math.max(1, Math.round(sizeBytes / 1024.0)),
                    "Local Disk"
                );
                item.sha1 = sha1;
                items.add(item);
            }
        } catch (IOException ignored) {
        }
        return items;
    }

    public String toggleContentFile(Path gameDir, String kind, String fileName, boolean enabled) throws IOException {
        Path folder = resolveContentFolder(gameDir, kind);
        Path current = FileUtils.resolveSafe(folder, fileName);
        if (!Files.isRegularFile(current)) {
            throw new IOException("Content file not found: " + fileName);
        }
        String base = fileName.endsWith(".disabled")
            ? fileName.substring(0, fileName.length() - ".disabled".length())
            : fileName;
        String nextName = enabled ? base : base + ".disabled";
        Path target = FileUtils.resolveSafe(folder, nextName);
        if (!current.equals(target)) {
            FileUtils.moveAtomic(current, target);
        }
        return nextName;
    }

    public boolean deleteContentFile(Path gameDir, String kind, String fileName) throws IOException {
        Path folder = resolveContentFolder(gameDir, kind);
        Path target = FileUtils.resolveSafe(folder, fileName);
        return Files.deleteIfExists(target);
    }

    public static Path resolveContentFolder(Path gameDir, String kind) {
        return switch (kind == null ? "mod" : kind.toLowerCase(Locale.ROOT)) {
            case "resourcepack" -> gameDir.resolve("resourcepacks");
            case "shader" -> gameDir.resolve("shaderpacks");
            case "modpack" -> gameDir.resolve("modpacks");
            default -> gameDir.resolve("mods");
        };
    }

    private HttpResponse<String> sendGet(String url) throws IOException, InterruptedException {
        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create(url))
            .header("User-Agent", "KOMA-Launcher/1.0.0")
            .timeout(Duration.ofSeconds(15))
            .GET()
            .build();
        return httpClient.send(req, HttpResponse.BodyHandlers.ofString());
    }

    private static boolean arrayContains(JsonNode arr, String value) {
        if (!arr.isArray()) return false;
        for (JsonNode n : arr) {
            if (value.equalsIgnoreCase(n.asText())) return true;
        }
        return false;
    }

    public static List<LauncherData.MinecraftVersionInfo> defaultVersions() {
        return List.of(
            new LauncherData.MinecraftVersionInfo(MinecraftInstaller.KOMA_CLIENT_VERSION_ID, "custom", "Custom Client", false),
            new LauncherData.MinecraftVersionInfo("1.21.4", "release", "2024-12-03", false),
            new LauncherData.MinecraftVersionInfo("1.21.3", "release", "2024-10-23", false),
            new LauncherData.MinecraftVersionInfo("1.21.1", "release", "2024-08-08", false),
            new LauncherData.MinecraftVersionInfo("1.20.6", "release", "2024-04-29", false),
            new LauncherData.MinecraftVersionInfo("1.20.4", "release", "2023-12-07", false),
            new LauncherData.MinecraftVersionInfo("1.20.1", "release", "2023-06-12", false),
            new LauncherData.MinecraftVersionInfo("1.19.4", "release", "2023-03-14", false),
            new LauncherData.MinecraftVersionInfo("1.18.2", "release", "2022-02-28", false),
            new LauncherData.MinecraftVersionInfo("1.17.1", "release", "2021-07-06", false),
            new LauncherData.MinecraftVersionInfo("1.16.5", "release", "2021-01-15", false),
            new LauncherData.MinecraftVersionInfo("1.12.2", "release", "2017-09-18", false),
            new LauncherData.MinecraftVersionInfo("1.8.9", "release", "2015-12-09", false),
            new LauncherData.MinecraftVersionInfo("1.7.10", "release", "2014-06-26", false),
            new LauncherData.MinecraftVersionInfo("1.5.2", "release", "2013-05-02", false),
            new LauncherData.MinecraftVersionInfo("1.0", "release", "2011-11-18", false),
            new LauncherData.MinecraftVersionInfo("b1.7.3", "old_beta", "2011-07-08", false),
            new LauncherData.MinecraftVersionInfo("a1.2.6", "old_alpha", "2010-12-03", false)
        );
    }

    private static List<LauncherData.ModrinthProject> defaultDiscovery(String kind) {
        return switch (kind) {
            case "modpack" -> List.of(
                new LauncherData.ModrinthProject("mp-1", "fabulously-optimized", "Fabulously Optimized", "robotkoer", "Lightweight performance Fabric modpack with shader support.", 12900000, kind),
                new LauncherData.ModrinthProject("mp-2", "prominence-2", "Prominence II RPG", "LunaPixelStudios", "Action RPG campaign with quests and boss encounters.", 4800000, kind)
            );
            case "resourcepack" -> List.of(
                new LauncherData.ModrinthProject("rp-1", "fresh-animations", "Fresh Animations", "FreshLX", "Dynamic creature animations giving mobs expressive movement.", 18500000, kind)
            );
            case "shader" -> List.of(
                new LauncherData.ModrinthProject("sh-1", "bsl-shaders", "BSL Shaders", "capttatsu", "Real-time shadows, volumetric light, and clean atmosphere.", 24700000, kind),
                new LauncherData.ModrinthProject("sh-2", "complementary-reimagined", "Complementary Reimagined", "EminGT", "Balanced lighting preserving Minecraft visual identity.", 29100000, kind)
            );
            default -> List.of(
                new LauncherData.ModrinthProject("m-1", "sodium", "Sodium", "jellysquid3", "Modern rendering optimization mod for massive FPS gains.", 48200000, kind),
                new LauncherData.ModrinthProject("m-2", "fabric-api", "Fabric API", "modmuss50", "Essential hook layer required by most Fabric mods.", 72500000, kind),
                new LauncherData.ModrinthProject("m-3", "iris", "Iris Shaders", "coderbot", "Modern shader pack loader compatible with Sodium.", 31500000, kind)
            );
        };
    }

    public static String formatDownloads(long count) {
        if (count >= 1_000_000) return String.format("%.1fM", count / 1_000_000.0);
        if (count >= 1_000) return String.format("%.1fK", count / 1_000.0);
        return String.valueOf(count);
    }

    @FunctionalInterface
    public interface ConsumerStatus {
        void onStatus(String message, int progressPercent);
    }
}
