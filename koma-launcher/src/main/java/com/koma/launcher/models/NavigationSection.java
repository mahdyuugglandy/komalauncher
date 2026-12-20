package com.koma.launcher.models;

public enum NavigationSection {
    HOME("home", "Home", "Overview, active installation, news, and quick launch"),
    PLAY("play", "Play", "Launch console and active instance controls"),
    INSTALLATIONS("installations", "Installations", "Manage isolated Minecraft profiles and directories"),
    VERSIONS("versions", "Versions", "Official Minecraft releases, snapshots, and historical builds"),
    MODS("mods", "Mods", "Installed mods, Modrinth, and CurseForge discovery"),
    MODPACKS("modpacks", "Modpacks", "Modrinth .mrpack, CurseForge, and MultiMC packs"),
    RESOURCE_PACKS("resource-packs", "Resource Packs", "Manage and preview texture and resource packs"),
    SHADER_PACKS("shader-packs", "Shader Packs", "Iris and OptiFine shader pack management"),
    WORLDS("worlds", "Worlds", "Local saves, world backups, and restoration"),
    SERVERS("servers", "Servers", "Multiplayer server list and live status checks"),
    CLOTHES("clothes", "Clothes", "3D character viewer, skins, capes, and cosmetics studio"),
    ACCOUNTS("accounts", "Accounts", "Microsoft OAuth 2.0 accounts and profile switching"),
    JAVA_MANAGER("java-manager", "Java Manager", "Detect, validate, and configure Java 8, 17, and 21 runtimes"),
    DOWNLOADS("downloads", "Downloads", "Multi-threaded download queue and integrity verification"),
    NEWS("news", "News", "Official Minecraft changelogs and community announcements"),
    SETTINGS("settings", "Settings", "General, appearance, memory, downloads, and advanced options"),
    ABOUT("about", "About KOMA", "Version info, updates, diagnostics, and open-source licenses");

    private final String id;
    private final String title;
    private final String subtitle;

    NavigationSection(String id, String title, String subtitle) {
        this.id = id;
        this.title = title;
        this.subtitle = subtitle;
    }

    public String getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public String getSubtitle() {
        return subtitle;
    }

    public static NavigationSection fromId(String id) {
        if (id == null || id.isBlank()) {
            return HOME;
        }
        if ("skins".equalsIgnoreCase(id)) {
            return CLOTHES;
        }
        for (NavigationSection section : values()) {
            if (section.id.equalsIgnoreCase(id)) {
                return section;
            }
        }
        return HOME;
    }
}
