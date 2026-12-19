package com.koma.launcher.java;

import com.koma.launcher.models.LauncherData;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class JavaDetector {

    private static final Pattern VERSION_QUOTED = Pattern.compile("version \"([^\"]+)\"");
    private static final Pattern MAJOR_PATTERN = Pattern.compile("^(\\d+)");

    private JavaDetector() {}

    public record JavaProbeResult(boolean ok, String version, int major, String vendor, String arch, String rawOutput) {}

    public static List<LauncherData.JavaRuntime> detectInstalledRuntimes() {
        return detectInstalledRuntimes(null);
    }

    public static List<LauncherData.JavaRuntime> detectInstalledRuntimes(Path managedRuntimesDir) {
        Set<Path> candidates = new LinkedHashSet<>();

        // 1. KOMA-managed downloaded runtimes
        if (managedRuntimesDir != null && Files.isDirectory(managedRuntimesDir)) {
            scanDirectoryTreeForJava(managedRuntimesDir, candidates, 3);
        }

        // 2. Current running JDK
        String javaHome = System.getProperty("java.home");
        if (javaHome != null && !javaHome.isBlank()) {
            addJavaBinaryFromHome(candidates, Paths.get(javaHome));
        }

        // 3. JAVA_HOME env var
        String envHome = System.getenv("JAVA_HOME");
        if (envHome != null && !envHome.isBlank()) {
            addJavaBinaryFromHome(candidates, Paths.get(envHome));
        }

        // 4. Common system locations across Windows / Linux / macOS
        List<Path> commonRoots = new ArrayList<>();
        commonRoots.add(Paths.get("C:\\Program Files\\Eclipse Adoptium"));
        commonRoots.add(Paths.get("C:\\Program Files\\Java"));
        commonRoots.add(Paths.get("C:\\Program Files\\Microsoft"));
        commonRoots.add(Paths.get("C:\\Program Files\\Zulu"));
        commonRoots.add(Paths.get("C:\\Program Files\\BellSoft"));
        commonRoots.add(Paths.get("C:\\Program Files\\Amazon Corretto"));
        commonRoots.add(Paths.get("/usr/lib/jvm"));
        commonRoots.add(Paths.get("/Library/Java/JavaVirtualMachines"));

        String localAppData = System.getenv("LOCALAPPDATA");
        if (localAppData != null && !localAppData.isBlank()) {
            commonRoots.add(Paths.get(localAppData, "Packages", "Microsoft.4297127D64EC6_8wekyb3d8bbwe", "LocalCache", "Local", "runtime"));
        }

        for (Path root : commonRoots) {
            if (Files.isDirectory(root)) {
                scanDirectoryTreeForJava(root, candidates, 3);
            }
        }

        List<LauncherData.JavaRuntime> found = new ArrayList<>();
        Set<String> seenCanonical = new LinkedHashSet<>();
        int index = 0;

        for (Path exe : candidates) {
            Path normalized = exe.toAbsolutePath().normalize();
            String pathStr = normalized.toString();
            if (!seenCanonical.add(pathStr.toLowerCase(Locale.ROOT))) {
                continue;
            }
            JavaProbeResult probe = probeRuntime(pathStr);
            if (!probe.ok()) {
                continue;
            }
            boolean isManaged = managedRuntimesDir != null
                && normalized.startsWith(managedRuntimesDir.toAbsolutePath().normalize());
            String label = buildLabel(probe, normalized, isManaged);
            found.add(new LauncherData.JavaRuntime(
                (isManaged ? "java-managed-" : "java-detected-") + (++index),
                label,
                probe.version(),
                probe.major(),
                probe.vendor(),
                probe.arch(),
                pathStr,
                index == 1,
                isManaged
            ));
        }

        // Prefer Java 21 as default if present
        if (found.size() > 1) {
            boolean setDefault = false;
            for (LauncherData.JavaRuntime rt : found) {
                if (rt.major == 21 && !setDefault) {
                    rt.isDefault = true;
                    setDefault = true;
                } else {
                    rt.isDefault = false;
                }
            }
            if (!setDefault) {
                found.get(0).isDefault = true;
            }
        }

        if (found.isEmpty()) {
            String currentVersion = System.getProperty("java.version", "21");
            int major = parseMajor(currentVersion);
            String fallbackExe = Paths.get(System.getProperty("java.home", ""), "bin",
                isWindows() ? "javaw.exe" : "java").toString();
            found.add(new LauncherData.JavaRuntime(
                "java-current",
                "System Java " + currentVersion,
                currentVersion,
                major,
                System.getProperty("java.vendor", "Java"),
                normalizeArch(System.getProperty("os.arch", "x64")),
                fallbackExe,
                true,
                false
            ));
        }
        return found;
    }

    /**
     * Truly executes `<javaPath> -version` (without a shell) and parses exact version, major, vendor, and architecture.
     */
    public static JavaProbeResult probeRuntime(String executablePath) {
        if (executablePath == null || executablePath.isBlank()) {
            return new JavaProbeResult(false, "", 0, "", "", "Empty Java path");
        }
        Path exe = Paths.get(executablePath);
        if (!Files.isRegularFile(exe)) {
            return new JavaProbeResult(false, "", 0, "", "", "File does not exist: " + executablePath);
        }
        // On Windows, prefer java.exe next to javaw.exe when probing -version so stdout/stderr is captured
        Path probeExe = exe;
        if (exe.getFileName().toString().equalsIgnoreCase("javaw.exe")) {
            Path consoleJava = exe.getParent().resolve("java.exe");
            if (Files.isRegularFile(consoleJava)) {
                probeExe = consoleJava;
            }
        }
        try {
            ProcessBuilder pb = new ProcessBuilder(probeExe.toString(), "-version");
            pb.redirectErrorStream(true);
            Process process = pb.start();
            StringBuilder output = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null && output.length() < 2048) {
                    if (!output.isEmpty()) output.append('\n');
                    output.append(line);
                }
            }
            boolean finished = process.waitFor(4, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                return new JavaProbeResult(false, "", 0, "", "", "Timed out probing Java runtime");
            }
            if (process.exitValue() != 0) {
                return new JavaProbeResult(false, "", 0, "", "", "Exit code " + process.exitValue() + ": " + output);
            }
            String text = output.toString();
            String version = extractVersion(text);
            int major = parseMajor(version);
            String vendor = inferVendor(text + " " + executablePath);
            String arch = text.toLowerCase(Locale.ROOT).contains("aarch64") || text.toLowerCase(Locale.ROOT).contains("arm64")
                ? "aarch64"
                : text.toLowerCase(Locale.ROOT).contains("64-bit") ? "x64" : "x86";
            return new JavaProbeResult(true, version, major, vendor, arch, text);
        } catch (Exception e) {
            return new JavaProbeResult(false, "", 0, "", "", "Probe failed: " + e.getMessage());
        }
    }

    public static int requiredMajorForMinecraft(String mcVersion) {
        if (mcVersion == null || mcVersion.isBlank()) return 21;
        Matcher m = Pattern.compile("^1\\.(\\d+)(?:\\.(\\d+))?").matcher(mcVersion.trim());
        if (m.find()) {
            int minor = Integer.parseInt(m.group(1));
            int patch = m.group(2) != null ? Integer.parseInt(m.group(2)) : 0;
            if (minor > 20 || (minor == 20 && patch >= 5)) return 21;
            if (minor >= 17) return 17;
            return 8;
        }
        return 21;
    }

    public static String recommendForMinecraft(String mcVersion) {
        int major = requiredMajorForMinecraft(mcVersion);
        return major == 8 ? "Java 8" : "Java " + major + " LTS";
    }

    private static void scanDirectoryTreeForJava(Path root, Set<Path> candidates, int maxDepth) {
        if (maxDepth < 0 || !Files.isDirectory(root)) return;
        addJavaBinaryFromHome(candidates, root);
        try (var stream = Files.list(root)) {
            stream.filter(Files::isDirectory).forEach(child -> {
                addJavaBinaryFromHome(candidates, child);
                if (maxDepth > 0) {
                    scanDirectoryTreeForJava(child, candidates, maxDepth - 1);
                }
            });
        } catch (Exception ignored) {
        }
    }

    private static void addJavaBinaryFromHome(Set<Path> set, Path home) {
        if (isWindows()) {
            Path javaw = home.resolve("bin").resolve("javaw.exe");
            Path javaExe = home.resolve("bin").resolve("java.exe");
            if (Files.isRegularFile(javaw)) {
                set.add(javaw.toAbsolutePath().normalize());
            } else if (Files.isRegularFile(javaExe)) {
                set.add(javaExe.toAbsolutePath().normalize());
            }
        } else {
            Path javaUnix = home.resolve("bin").resolve("java");
            if (Files.isRegularFile(javaUnix) && Files.isExecutable(javaUnix)) {
                set.add(javaUnix.toAbsolutePath().normalize());
            }
        }
    }

    private static String extractVersion(String output) {
        Matcher m = VERSION_QUOTED.matcher(output);
        if (m.find()) return m.group(1);
        return "21";
    }

    public static int parseMajor(String version) {
        if (version == null || version.isBlank()) return 21;
        String clean = version.trim();
        if (clean.startsWith("1.")) {
            String[] parts = clean.split("\\.");
            if (parts.length >= 2) {
                try {
                    return Integer.parseInt(parts[1]);
                } catch (NumberFormatException ignored) {
                }
            }
        }
        Matcher m = MAJOR_PATTERN.matcher(clean);
        if (m.find()) {
            try {
                return Integer.parseInt(m.group(1));
            } catch (NumberFormatException ignored) {
            }
        }
        return 21;
    }

    private static String buildLabel(JavaProbeResult probe, Path exe, boolean managed) {
        String base = probe.vendor() + " Java " + probe.major();
        if (managed) {
            return base + " (Managed)";
        }
        return base + " (" + probe.version() + ")";
    }

    private static String inferVendor(String text) {
        String lower = text.toLowerCase(Locale.ROOT);
        if (lower.contains("temurin") || lower.contains("adoptium")) return "Eclipse Temurin";
        if (lower.contains("zulu") || lower.contains("azul")) return "Azul Zulu";
        if (lower.contains("corretto") || lower.contains("amazon")) return "Amazon Corretto";
        if (lower.contains("liberica") || lower.contains("bellsoft")) return "BellSoft Liberica";
        if (lower.contains("graalvm")) return "GraalVM";
        if (lower.contains("microsoft")) return "Microsoft";
        if (lower.contains("oracle") || lower.contains("java(tm)")) return "Oracle";
        return "OpenJDK";
    }

    private static String normalizeArch(String arch) {
        String lower = arch.toLowerCase(Locale.ROOT);
        if (lower.contains("aarch64") || lower.contains("arm64")) return "aarch64";
        if (lower.contains("64")) return "x64";
        return "x86";
    }

    private static boolean isWindows() {
        return System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
    }
}
