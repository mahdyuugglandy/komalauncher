package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.java.JavaDetector;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.utils.AppPaths;
import com.koma.launcher.utils.HashUtils;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.Collectors;

/**
 * Real Minecraft process runner:
 * - Verifies/installs Minecraft + Fabric/Quilt loader via MinecraftInstaller
 * - Builds real ProcessBuilder argument arrays (no shell!) supporting both modern and legacy JSON formats
 * - Streams real stdout/stderr lines live
 * - Redacts access tokens from logs and UI command previews
 * - Accurately tracks PID, elapsed playtime hours, and exit codes
 */
public final class MinecraftProcessRunner {

    public interface LaunchEvents {
        void onStage(String stage, int progress);
        void onStarted(long pid, String redactedCommand);
        void onLogLine(String level, String line);
        void onExited(int exitCode, double sessionHours);
        void onFailed(String reason);
    }

    private final AppPaths appPaths;
    private final MinecraftInstaller installer;
    private final LogManager logManager;

    private volatile Process activeProcess;
    private volatile long startedAtNanos;
    private volatile boolean launching;
    private volatile String lastRedactedCommand = "";
    private volatile String currentStatus = "Ready";
    private final AtomicBoolean cancelLaunch = new AtomicBoolean(false);

    public MinecraftProcessRunner(AppPaths appPaths, MinecraftInstaller installer, LogManager logManager) {
        this.appPaths = appPaths;
        this.installer = installer;
        this.logManager = logManager;
    }

    public boolean isLaunching() {
        return launching;
    }

    public boolean isRunning() {
        Process p = activeProcess;
        return p != null && p.isAlive();
    }

    public String getLastCommand() {
        return lastRedactedCommand;
    }

    public String getStatus() {
        return currentStatus;
    }

    public long getPid() {
        Process p = activeProcess;
        return (p != null && p.isAlive()) ? p.pid() : -1L;
    }

    public void launchAsync(
        LauncherData.Installation inst,
        LauncherData.JavaRuntime javaRuntime,
        LauncherData.AccountProfile account,
        String accessToken,
        LauncherSettings settings,
        LaunchEvents events
    ) {
        launchAsync(inst, javaRuntime, javaRuntime == null ? List.of() : List.of(javaRuntime), account, accessToken, settings, events);
    }

    public void launchAsync(
        LauncherData.Installation inst,
        LauncherData.JavaRuntime javaRuntime,
        List<LauncherData.JavaRuntime> availableRuntimes,
        LauncherData.AccountProfile account,
        String accessToken,
        LauncherSettings settings,
        LaunchEvents events
    ) {
        if (launching || isRunning()) {
            events.onFailed("A Minecraft session is already starting or running.");
            return;
        }
        launching = true;
        cancelLaunch.set(false);
        currentStatus = "Preparing " + inst.name;

        Thread.ofVirtual().name("koma-mc-launch").start(() -> {
            try {
                // 1. Validate Java executable
                Path javaExe = Path.of(javaRuntime.path);
                if (!Files.isRegularFile(javaExe)) {
                    throw new IOException("Java executable not found: " + javaRuntime.path);
                }
                JavaDetector.JavaProbeResult probe = JavaDetector.probeRuntime(javaRuntime.path);
                if (!probe.ok()) {
                    throw new IOException("Selected Java runtime failed verification: " + probe.rawOutput());
                }
                events.onStage("Verified Java " + probe.version() + " (" + probe.vendor() + ")", 3);

                // 2. Ensure game directory exists (defensively remap legacy hardcoded C:\Users\Player paths)
                String rawGameDir = inst.gameDir == null ? "" : inst.gameDir.trim();
                String lowerDir = rawGameDir.toLowerCase(java.util.Locale.ROOT).replace('/', '\\');
                if (rawGameDir.isBlank() || lowerDir.startsWith("c:\\users\\player\\") || lowerDir.equals("c:\\users\\player") || lowerDir.startsWith("\\instances\\")) {
                    String slug = com.koma.launcher.utils.FileUtils.sanitizeFilename(
                        (inst.name != null && !inst.name.isBlank()) ? inst.name : inst.minecraftVersion
                    ).toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9._-]+", "-");
                    if (slug.isBlank() || "-".equals(slug)) slug = "instance";
                    rawGameDir = appPaths.getInstancesDirectory().resolve(slug).toAbsolutePath().normalize().toString();
                    inst.gameDir = rawGameDir;
                    logManager.info("Paths", "Remapped game directory to writable location: " + rawGameDir);
                }
                Path gameDir = Path.of(rawGameDir).toAbsolutePath().normalize();
                Files.createDirectories(gameDir);
                Files.createDirectories(gameDir.resolve("mods"));
                Files.createDirectories(gameDir.resolve("saves"));
                Files.createDirectories(gameDir.resolve("resourcepacks"));
                Files.createDirectories(gameDir.resolve("shaderpacks"));

                // Sync version- & loader-specific KOMA Cosmetics mod into all modded instances (Fabric 1.20.1, Forge 1.20.1, Forge 1.8.9, etc.)
                if (inst.loader != null && !"Vanilla".equalsIgnoreCase(inst.loader.trim())) {
                    installer.syncKomaClientMods(gameDir, inst.minecraftVersion, inst.loader);
                }

                // 3. Install/verify version, loader, libraries, natives, and assets
                MinecraftInstaller.InstalledVersionPlan plan = installer.ensureInstalled(
                    inst.minecraftVersion,
                    inst.loader,
                    inst.loaderVersion,
                    settings.getDownloadConcurrency(),
                    cancelLaunch,
                    (stage, pct) -> {
                        currentStatus = stage;
                        events.onStage(stage, Math.min(95, pct));
                    }
                );

                // 3b. Verify exact Java major version required by version.json (prevents UnsupportedClassVersionError!)
                int requiredMajor = plan.versionJson() != null
                    ? plan.versionJson().path("javaVersion").path("majorVersion").asInt(0)
                    : 0;
                if (requiredMajor > 0 && probe.major() < requiredMajor) {
                    events.onStage("Checking installed Java runtimes for Java " + requiredMajor + "…", 95);
                    List<LauncherData.JavaRuntime> candidates = new ArrayList<>();
                    if (availableRuntimes != null) candidates.addAll(availableRuntimes);
                    try {
                        candidates.addAll(JavaDetector.detectInstalledRuntimes(appPaths.getRuntimesDirectory()));
                    } catch (Exception ignored) {
                    }
                    LauncherData.JavaRuntime switched = null;
                    JavaDetector.JavaProbeResult switchedProbe = null;
                    for (LauncherData.JavaRuntime rt : candidates) {
                        if (rt == null || rt.path == null || rt.path.isBlank()) continue;
                        if (rt.major < requiredMajor) continue;
                        Path candidateExe = Path.of(rt.path);
                        if (!Files.isRegularFile(candidateExe)) continue;
                        JavaDetector.JavaProbeResult cp = JavaDetector.probeRuntime(rt.path);
                        if (cp.ok() && cp.major() >= requiredMajor) {
                            if (switched == null || cp.major() < switchedProbe.major()) {
                                switched = rt;
                                switchedProbe = cp;
                                if (cp.major() == requiredMajor) break;
                            }
                        }
                    }
                    if (switched != null && switchedProbe != null) {
                        javaExe = Path.of(switched.path);
                        probe = switchedProbe;
                        inst.javaId = switched.id;
                        logManager.info("Java", "Auto-switched Minecraft " + inst.minecraftVersion
                            + " from older Java to Java " + probe.version() + " (" + switched.path + ")");
                        events.onStage("Auto-switched to Java " + probe.version() + " (required: Java " + requiredMajor + ")", 96);
                    } else {
                        throw new IOException(
                            "Minecraft " + inst.minecraftVersion + " requires Java " + requiredMajor
                                + " (class file version " + (44 + requiredMajor) + ".0), but only Java "
                                + probe.major() + " is selected/installed. Open Java Manager and download Java "
                                + requiredMajor + "."
                        );
                    }
                }

                // 4. Resolve safe player identity
                boolean isMicrosoft = "Microsoft".equalsIgnoreCase(account.type) && accessToken != null && !accessToken.isBlank();
                String uuid = isMicrosoft
                    ? account.uuid
                    : HashUtils.offlineUuid(account.username);
                String token = isMicrosoft ? accessToken : "0";
                String userType = isMicrosoft ? "msa" : "legacy";

                // 5. Build real ProcessBuilder command array (zero shell invocation)
                List<String> cmd = buildCommandArgs(inst, javaExe.toString(), plan, gameDir, account.username, uuid, token, userType, settings);
                Path tempArgFile = null;
                String envClasspath = null;
                String launchMode = "direct";

                // Collect & remove any -cp / -classpath / -Djava.class.path entries so duplicates can never bloat CreateProcess
                List<String> extractedCpParts = new ArrayList<>();
                int firstCpInsertIdx = -1;
                List<String> filteredCmd = new ArrayList<>(cmd.size());
                for (int i = 0; i < cmd.size(); i++) {
                    String a = cmd.get(i);
                    if (("-cp".equals(a) || "-classpath".equals(a)) && i + 1 < cmd.size()) {
                        if (firstCpInsertIdx < 0) firstCpInsertIdx = filteredCmd.size();
                        extractedCpParts.add(cmd.get(i + 1));
                        i++; // skip value
                    } else if (a.startsWith("-cp ") || a.startsWith("-classpath ")) {
                        if (firstCpInsertIdx < 0) firstCpInsertIdx = filteredCmd.size();
                        extractedCpParts.add(a.substring(a.indexOf(' ') + 1).trim());
                    } else if (a.startsWith("-Djava.class.path=")) {
                        if (firstCpInsertIdx < 0) firstCpInsertIdx = filteredCmd.size();
                        extractedCpParts.add(a.substring("-Djava.class.path=".length()));
                    } else {
                        filteredCmd.add(a);
                    }
                }
                if (!extractedCpParts.isEmpty()) {
                    java.util.LinkedHashSet<String> dedupCp = new java.util.LinkedHashSet<>();
                    for (String part : extractedCpParts) {
                        for (String entry : part.split(java.util.regex.Pattern.quote(File.pathSeparator))) {
                            if (!entry.isBlank()) dedupCp.add(entry);
                        }
                    }
                    String mergedCp = String.join(File.pathSeparator, dedupCp);
                    if (probe.major() >= 9 && mergedCp.length() > 512) {
                        Path argDir = appPaths.getDownloadsCacheDirectory();
                        Files.createDirectories(argDir);
                        tempArgFile = Files.createTempFile(argDir, "koma-cp-", ".args");
                        String safeCp = mergedCp.replace('\\', '/').replace("\"", "\\\"");
                        Files.writeString(tempArgFile, "-cp\n\"" + safeCp + "\"\n", StandardCharsets.UTF_8);
                        int insertAt = firstCpInsertIdx >= 0 ? Math.min(firstCpInsertIdx, filteredCmd.size()) : 1;
                        filteredCmd.add(insertAt, "@" + tempArgFile.toAbsolutePath().normalize());
                        launchMode = "argfile(" + mergedCp.length() + "c)";
                    } else if (probe.major() < 9 && mergedCp.length() > 12_000) {
                        envClasspath = mergedCp;
                        launchMode = "env-classpath(" + mergedCp.length() + "c)";
                    } else {
                        int insertAt = firstCpInsertIdx >= 0 ? Math.min(firstCpInsertIdx, filteredCmd.size()) : 1;
                        filteredCmd.add(insertAt, "-cp");
                        filteredCmd.add(insertAt + 1, mergedCp);
                        launchMode = "direct(" + mergedCp.length() + "c)";
                    }
                    cmd = filteredCmd;
                }

                long estimatedCmdLen = 0L;
                int maxArgLen = 0;
                for (String a : cmd) {
                    estimatedCmdLen += a.length() + 3L;
                    if (a.length() > maxArgLen) maxArgLen = a.length();
                }

                String redactedCmd = redactCommand(cmd, token);
                lastRedactedCommand = redactedCmd;

                logManager.info("Launcher", "Spawning Minecraft [" + launchMode + ", cmdLen=" + estimatedCmdLen + "]: " + redactedCmd);
                events.onStage("Starting Minecraft JVM [" + launchMode + ", cmdLen=" + estimatedCmdLen + ", Java " + probe.major() + "]…", 97);

                ProcessBuilder pb = new ProcessBuilder(cmd);
                pb.directory(gameDir.toFile());
                pb.redirectErrorStream(true);
                if (envClasspath != null) {
                    pb.environment().put("CLASSPATH", envClasspath);
                }

                final Path cleanupArgFile = tempArgFile;
                Process proc;
                try {
                    proc = pb.start();
                } catch (Exception startEx) {
                    if (cleanupArgFile != null) {
                        try { Files.deleteIfExists(cleanupArgFile); } catch (IOException ignored) {}
                    }
                    String em = String.valueOf(startEx.getMessage());
                    if (em.contains("error=206")) {
                        throw new IOException(
                            em + " [mode=" + launchMode + ", cmdLen=" + estimatedCmdLen
                                + ", maxArgLen=" + maxArgLen + ", args=" + cmd.size()
                                + ", javaMajor=" + probe.major() + "]",
                            startEx
                        );
                    }
                    throw startEx;
                }
                this.activeProcess = proc;
                this.startedAtNanos = System.nanoTime();
                this.launching = false;
                this.currentStatus = "Running " + inst.name;
                events.onStarted(proc.pid(), redactedCmd);

                // Stream live game stdout/stderr
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        String cleanLine = LogManager.sanitize(line);
                        if (token.length() > 8) {
                            cleanLine = cleanLine.replace(token, "[REDACTED]");
                        }
                        String level = inferLevel(cleanLine);
                        events.onLogLine(level, cleanLine);
                        if ("ERROR".equals(level)) {
                            logManager.warn("Minecraft", cleanLine);
                        } else {
                            logManager.debug("Minecraft", cleanLine);
                        }
                    }
                }

                int exitCode = proc.waitFor();
                if (cleanupArgFile != null) {
                    try { Files.deleteIfExists(cleanupArgFile); } catch (IOException ignored) {}
                }
                double elapsedHours = (System.nanoTime() - startedAtNanos) / 3_600_000_000_000.0;
                this.activeProcess = null;
                this.currentStatus = "Ready";
                events.onExited(exitCode, Math.round(elapsedHours * 100.0) / 100.0);
            } catch (InterruptedException ie) {
                this.launching = false;
                this.currentStatus = "Ready";
                events.onFailed("Launch cancelled.");
            } catch (java.nio.file.AccessDeniedException ade) {
                this.launching = false;
                this.currentStatus = "Ready";
                String msg = "Permission denied accessing folder: " + ade.getMessage() + " (Update Game Directory in Installation settings)";
                logManager.error("Launcher", msg, ade);
                events.onFailed(msg);
            } catch (Exception ex) {
                this.launching = false;
                this.currentStatus = "Ready";
                String msg = ex.getMessage() == null ? ex.getClass().getSimpleName() : ex.getMessage();
                logManager.error("Launcher", "Failed to launch Minecraft: " + msg, ex);
                events.onFailed(msg);
            }
        });
    }

    public void stop() {
        cancelLaunch.set(true);
        Process p = activeProcess;
        if (p != null && p.isAlive()) {
            p.destroy();
            Thread.ofVirtual().start(() -> {
                try {
                    if (!p.waitFor(5, TimeUnit.SECONDS)) {
                        p.destroyForcibly();
                    }
                } catch (InterruptedException ignored) {
                    p.destroyForcibly();
                }
            });
        }
        launching = false;
        currentStatus = "Ready";
    }

    private List<String> buildCommandArgs(
        LauncherData.Installation inst,
        String javaExePath,
        MinecraftInstaller.InstalledVersionPlan plan,
        Path gameDir,
        String username,
        String uuid,
        String accessToken,
        String userType,
        LauncherSettings settings
    ) {
        // Deduplicate classpath JARs preserving order and relativize against gameDir when on same root
        // so Windows command lines stay compact and avoid non-ASCII username issues.
        java.util.LinkedHashSet<Path> uniqueJars = new java.util.LinkedHashSet<>();
        for (Path jar : plan.classpathJars()) {
            if (jar != null) uniqueJars.add(jar.toAbsolutePath().normalize());
        }
        Path normalizedGameDir = gameDir.toAbsolutePath().normalize();
        String classpath = uniqueJars.stream()
            .map(jar -> {
                try {
                    if (jar.getRoot() != null && jar.getRoot().equals(normalizedGameDir.getRoot())) {
                        return normalizedGameDir.relativize(jar).toString();
                    }
                } catch (IllegalArgumentException ignored) {
                }
                return jar.toString();
            })
            .collect(Collectors.joining(File.pathSeparator));

        Map<String, String> vars = new LinkedHashMap<>();
        vars.put("auth_player_name", username);
        vars.put("version_name", plan.effectiveVersionId());
        vars.put("game_directory", gameDir.toString());
        vars.put("assets_root", appPaths.getAssetsDirectory().toString());
        vars.put("assets_index_name", plan.assetIndexId());
        vars.put("auth_uuid", uuid);
        vars.put("auth_access_token", accessToken);
        vars.put("auth_session", accessToken);
        vars.put("user_properties", "{}");
        vars.put("game_assets", appPaths.getAssetsDirectory().resolve("virtual").resolve("legacy").toString());
        vars.put("clientid", "KOMA-Launcher");
        vars.put("auth_xuid", "0");
        vars.put("user_type", userType);
        vars.put("version_type", plan.versionType());
        vars.put("resolution_width", String.valueOf(inst.resolutionW));
        vars.put("resolution_height", String.valueOf(inst.resolutionH));
        vars.put("natives_directory", plan.nativesDir().toString());
        vars.put("library_directory", appPaths.getLibrariesDirectory().toAbsolutePath().normalize().toString().replace('\\', '/'));
        vars.put("classpath_separator", File.pathSeparator);
        vars.put("launcher_name", "KOMA-Launcher");
        vars.put("launcher_version", "1.0.0");
        vars.put("classpath", classpath);

        List<String> cmd = new ArrayList<>();
        cmd.add(javaExePath);

        int minRam = Math.max(512, Math.min(inst.minRamMb, inst.maxRamMb));
        int maxRam = Math.max(minRam, inst.maxRamMb);
        cmd.add("-Xms" + minRam + "M");
        cmd.add("-Xmx" + maxRam + "M");

        // GC choice from settings
        switch (settings.getGcType()) {
            case "ZGC" -> cmd.add("-XX:+UseZGC");
            case "Shenandoah" -> cmd.add("-XX:+UseShenandoahGC");
            default -> cmd.add("-XX:+UseG1GC");
        }

        // KOMA Cosmetics mod integration: share exact launcher data root & player UUID for instant live edits
        cmd.add("-Dkoma.data.dir=" + appPaths.getDataRoot().toAbsolutePath().normalize());
        if (uuid != null && !uuid.isBlank()) {
            cmd.add("-Dkoma.player.uuid=" + uuid);
        }

        // User-supplied JVM args (split safely without shell)
        if (inst.jvmArgs != null && !inst.jvmArgs.isBlank()) {
            for (String token : splitArgs(inst.jvmArgs)) {
                if (!token.startsWith("-Xms") && !token.startsWith("-Xmx") && !token.startsWith("-XX:+UseG1GC")
                    && !token.startsWith("-XX:+UseZGC") && !token.startsWith("-XX:+UseShenandoahGC")) {
                    cmd.add(token);
                }
            }
        }

        JsonNode argsNode = plan.versionJson().path("arguments");
        if (argsNode.isObject() && argsNode.path("jvm").isArray()) {
            for (JsonNode item : argsNode.get("jvm")) {
                appendConditionalArg(cmd, item, vars);
            }
        } else {
            cmd.add("-Djava.library.path=" + plan.nativesDir());
            cmd.add("-cp");
            cmd.add(classpath);
        }

        // Prevent JPMS duplicate module conflicts between vanilla <mc>.jar and patched Forge/NeoForge jars
        if (plan.mainClass() != null
            && (plan.mainClass().contains("bootstraplauncher") || plan.mainClass().contains("modlauncher"))
            && plan.vanillaVersionId() != null
            && !plan.vanillaVersionId().equals(plan.effectiveVersionId())) {
            String vanillaJarName = plan.vanillaVersionId() + ".jar";
            for (int i = 0; i < cmd.size(); i++) {
                String arg = cmd.get(i);
                if (arg.startsWith("-DignoreList=") && !arg.contains(vanillaJarName)) {
                    cmd.set(i, arg + "," + vanillaJarName);
                }
            }
        }

        cmd.add(plan.mainClass());

        if (argsNode.isObject() && argsNode.path("game").isArray()) {
            for (JsonNode item : argsNode.get("game")) {
                appendConditionalArg(cmd, item, vars);
            }
        } else if (plan.versionJson().has("minecraftArguments")) {
            String legacy = plan.versionJson().path("minecraftArguments").asText();
            for (String part : splitArgs(legacy)) {
                cmd.add(substitute(part, vars));
            }
        }

        if (inst.resolutionW > 0 && inst.resolutionH > 0 && !cmd.contains("--width")) {
            cmd.add("--width");
            cmd.add(String.valueOf(inst.resolutionW));
            cmd.add("--height");
            cmd.add(String.valueOf(inst.resolutionH));
        }
        if (inst.fullscreen && !cmd.contains("--fullscreen")) {
            cmd.add("--fullscreen");
        }
        if (inst.gameArgs != null && !inst.gameArgs.isBlank()) {
            cmd.addAll(splitArgs(inst.gameArgs));
        }

        return cmd;
    }

    private void appendConditionalArg(List<String> out, JsonNode node, Map<String, String> vars) {
        if (node.isTextual()) {
            out.add(substitute(node.asText(), vars));
        } else if (node.isObject() && MinecraftInstaller.rulesAllow(node.path("rules"))) {
            JsonNode val = node.get("value");
            if (val != null) {
                if (val.isTextual()) {
                    out.add(substitute(val.asText(), vars));
                } else if (val.isArray()) {
                    for (JsonNode v : val) {
                        if (v.isTextual()) out.add(substitute(v.asText(), vars));
                    }
                }
            }
        }
    }

    private static String substitute(String template, Map<String, String> vars) {
        String out = template;
        for (Map.Entry<String, String> e : vars.entrySet()) {
            out = out.replace("${" + e.getKey() + "}", e.getValue());
        }
        return out;
    }

    private static List<String> splitArgs(String raw) {
        List<String> result = new ArrayList<>();
        if (raw == null || raw.isBlank()) return result;
        StringBuilder current = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c == '"') {
                inQuotes = !inQuotes;
            } else if (Character.isWhitespace(c) && !inQuotes) {
                if (!current.isEmpty()) {
                    result.add(current.toString());
                    current.setLength(0);
                }
            } else {
                current.append(c);
            }
        }
        if (!current.isEmpty()) result.add(current.toString());
        return result;
    }

    private static String redactCommand(List<String> cmd, String token) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < cmd.size(); i++) {
            if (i > 0) sb.append(' ');
            String part = cmd.get(i);
            if (token != null && token.length() > 6 && part.equals(token)) {
                sb.append("[REDACTED]");
            } else if (i > 0 && "--accessToken".equals(cmd.get(i - 1))) {
                sb.append("[REDACTED]");
            } else if (part.contains(" ")) {
                sb.append('"').append(part).append('"');
            } else {
                sb.append(part);
            }
        }
        return sb.toString();
    }

    private static String inferLevel(String line) {
        if (line.contains("/ERROR]") || line.contains("[ERROR]") || line.contains("Exception") || line.contains("FATAL")) {
            return "ERROR";
        }
        if (line.contains("/WARN]") || line.contains("[WARN]")) {
            return "WARN";
        }
        return "INFO";
    }
}
