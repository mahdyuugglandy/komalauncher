package com.koma.launcher.models;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@JsonIgnoreProperties(ignoreUnknown = true)
public class LauncherData {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class Installation {
        public String id;
        public String name;
        public String description;
        public String minecraftVersion;
        public String loader;
        public String loaderVersion;
        public String gameDir;
        public String javaId;
        public int minRamMb = 2048;
        public int maxRamMb = 4096;
        public String jvmArgs = "-XX:+UseG1GC";
        public String gameArgs = "";
        public int resolutionW = 1920;
        public int resolutionH = 1080;
        public boolean fullscreen = false;
        public String iconColor = "#A855F7";
        public String lastPlayed = "Never";
        public double playTimeHours = 0.0;

        public Installation() {}

        public Installation(String id, String name, String description, String minecraftVersion,
                            String loader, String loaderVersion, String gameDir, String javaId,
                            int minRamMb, int maxRamMb, String jvmArgs, String iconColor,
                            String lastPlayed, double playTimeHours) {
            this.id = id;
            this.name = name;
            this.description = description;
            this.minecraftVersion = minecraftVersion;
            this.loader = loader;
            this.loaderVersion = loaderVersion;
            this.gameDir = gameDir;
            this.javaId = javaId;
            this.minRamMb = minRamMb;
            this.maxRamMb = maxRamMb;
            this.jvmArgs = jvmArgs;
            this.iconColor = iconColor;
            this.lastPlayed = lastPlayed;
            this.playTimeHours = playTimeHours;
        }

        @Override
        public String toString() {
            return name + " (" + minecraftVersion + ")";
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class AccountProfile {
        public String id;
        public String username;
        public String uuid;
        public String type;
        public String addedAt;
        public boolean verified;
        public String skinUrl = "";
        public String capeUrl = "";

        public AccountProfile() {}

        public AccountProfile(String id, String username, String uuid, String type, String addedAt) {
            this.id = id;
            this.username = username;
            this.uuid = uuid;
            this.type = type;
            this.addedAt = addedAt;
            this.verified = "Microsoft".equalsIgnoreCase(type);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class JavaRuntime {
        public String id;
        public String name;
        public String version;
        public int major;
        public String vendor;
        public String arch;
        public String path;
        public boolean isDefault;
        public boolean managed;

        public JavaRuntime() {}

        public JavaRuntime(String id, String name, String version, int major, String vendor,
                           String arch, String path, boolean isDefault, boolean managed) {
            this.id = id;
            this.name = name;
            this.version = version;
            this.major = major;
            this.vendor = vendor;
            this.arch = arch;
            this.path = path;
            this.isDefault = isDefault;
            this.managed = managed;
        }

        @Override
        public String toString() {
            return name + " (" + version + ")";
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ContentItem {
        public String id;
        public String kind; // mod, modpack, resourcepack, shader
        public String name;
        public String author;
        public String version;
        public String mcVersion;
        public String loader;
        public String description;
        public boolean enabled = true;
        public String fileName;
        public int sizeKb;
        public String source;
        public String sha1 = "";
        public String iconUrl = "";

        public ContentItem() {}

        public ContentItem(String id, String kind, String name, String author, String version,
                           String mcVersion, String loader, String description, boolean enabled,
                           String fileName, int sizeKb, String source) {
            this.id = id;
            this.kind = kind;
            this.name = name;
            this.author = author;
            this.version = version;
            this.mcVersion = mcVersion;
            this.loader = loader;
            this.description = description;
            this.enabled = enabled;
            this.fileName = fileName;
            this.sizeKb = sizeKb;
            this.source = source;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class WorldSave {
        public String id;
        public String name;
        public String folderName;
        public String mcVersion;
        public String gameMode;
        public String lastPlayed;
        public double sizeMb;
        public List<String> backups = new ArrayList<>();

        public WorldSave() {}

        public WorldSave(String id, String name, String mcVersion, String gameMode,
                         String lastPlayed, double sizeMb) {
            this.id = id;
            this.name = name;
            this.folderName = name;
            this.mcVersion = mcVersion;
            this.gameMode = gameMode;
            this.lastPlayed = lastPlayed;
            this.sizeMb = sizeMb;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ServerEntry {
        public String id;
        public String name;
        public String address;
        public String group;
        public String description;
        public boolean online = false;
        public int playersOnline;
        public int playersMax;
        public int latencyMs;
        public String motd = "";
        public String serverVersion = "";

        public ServerEntry() {}

        public ServerEntry(String id, String name, String address, String group, String description,
                           boolean online, int playersOnline, int playersMax, int latencyMs) {
            this.id = id;
            this.name = name;
            this.address = address;
            this.group = group;
            this.description = description;
            this.online = online;
            this.playersOnline = playersOnline;
            this.playersMax = playersMax;
            this.latencyMs = latencyMs;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class SkinEntry {
        public String id;
        public String name;
        public String model;
        public String primaryHex;
        public String accentHex;
        public String primaryColor = "#9333EA";
        public String secondaryColor = "#3B0764";
        public String accentColor = "#E879F9";
        public String imageDataUrl = "";
        public boolean active;
        public String addedAt;

        public SkinEntry() {}

        public SkinEntry(String id, String name, String model, String primaryHex,
                         String accentHex, boolean active, String addedAt) {
            this.id = id;
            this.name = name;
            this.model = model;
            this.primaryHex = primaryHex;
            this.accentHex = accentHex;
            this.primaryColor = primaryHex != null ? primaryHex : "#9333EA";
            this.accentColor = accentHex != null ? accentHex : "#E879F9";
            this.active = active;
            this.addedAt = addedAt;
        }
    }

    public static class MinecraftVersionInfo {
        public String id;
        public String type;
        public String releaseDate;
        public boolean installed;
        public String url = "";
        public String sha1 = "";

        public MinecraftVersionInfo(String id, String type, String releaseDate, boolean installed) {
            this.id = id;
            this.type = type;
            this.releaseDate = releaseDate;
            this.installed = installed;
        }

        public MinecraftVersionInfo(String id, String type, String releaseDate, boolean installed, String url, String sha1) {
            this(id, type, releaseDate, installed);
            this.url = url == null ? "" : url;
            this.sha1 = sha1 == null ? "" : sha1;
        }
    }

    public static class ModrinthProject {
        public String id;
        public String slug;
        public String title;
        public String author;
        public String description;
        public long downloads;
        public String kind;
        public String iconUrl = "";
        public List<String> loaders = new ArrayList<>();
        public List<String> versions = new ArrayList<>();

        public ModrinthProject(String id, String slug, String title, String author,
                               String description, long downloads, String kind) {
            this.id = id;
            this.slug = slug;
            this.title = title;
            this.author = author;
            this.description = description;
            this.downloads = downloads;
            this.kind = kind;
        }
    }

    public static class ModrinthFile {
        public String projectId;
        public String versionId;
        public String versionNumber;
        public String fileName;
        public String url;
        public long sizeBytes;
        public String sha1;
        public String sha512;
        public List<String> gameVersions = new ArrayList<>();
        public List<String> loaders = new ArrayList<>();
        public List<String> requiredDependencies = new ArrayList<>();
    }

    public static class DownloadItem {
        public final String id;
        public final String title;
        public final String category;
        public final String source;
        public volatile double sizeMb;
        public volatile long totalBytes;
        public volatile long downloadedBytes;
        public volatile double downloadedMb;
        public volatile double speedMbps;
        public volatile int progress;
        public volatile String status; // Queued, Downloading, Paused, Verifying, Completed, Failed, Cancelled
        public volatile String sha1;
        public volatile String errorMessage = "";
        public volatile String targetPath = "";

        public DownloadItem(String id, String title, String category, String source,
                            double sizeMb, String sha1) {
            this.id = id;
            this.title = title;
            this.category = category;
            this.source = source;
            this.sizeMb = Math.max(0.01, sizeMb);
            this.totalBytes = Math.max(1L, Math.round(this.sizeMb * 1024.0 * 1024.0));
            this.sha1 = sha1 == null ? "" : sha1;
            this.status = "Queued";
        }
    }

    public String selectedInstallationId = "";
    public String activeAccountId = "";
    public boolean komaClientSeeded = false;
    public List<Installation> installations = new ArrayList<>();
    public List<AccountProfile> accounts = new ArrayList<>();
    public List<JavaRuntime> javaRuntimes = new ArrayList<>();
    public List<ContentItem> contentItems = new ArrayList<>();
    public List<WorldSave> worlds = new ArrayList<>();
    public List<ServerEntry> servers = new ArrayList<>();
    public List<SkinEntry> skins = new ArrayList<>();
    public Map<String, String> cosmeticProfiles = new LinkedHashMap<>();
}
