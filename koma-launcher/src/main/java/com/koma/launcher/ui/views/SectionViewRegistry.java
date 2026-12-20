package com.koma.launcher.ui.views;

import com.koma.launcher.app.ApplicationContext;
import com.koma.launcher.models.NavigationSection;
import javafx.scene.Node;

import java.util.function.Consumer;

public final class SectionViewRegistry {

    private final PrimaryViews primary;
    private final SecondaryViews secondary;

    public SectionViewRegistry(ApplicationContext context, Consumer<NavigationSection> navigator,
                               Runnable refreshTheme, Runnable refreshFooter) {
        this.primary = new PrimaryViews(context, navigator, refreshFooter);
        this.secondary = new SecondaryViews(context, navigator, refreshTheme, refreshFooter);
    }

    public Node createView(NavigationSection section) {
        return switch (section) {
            case HOME -> primary.buildHomeView();
            case PLAY -> primary.buildPlayView();
            case INSTALLATIONS -> primary.buildInstallationsView();
            case VERSIONS -> primary.buildVersionsView();
            case MODS -> secondary.buildContentBrowserView("mod", "Mods", "Installed mods and live Modrinth discovery.", NavigationSection.MODS);
            case MODPACKS -> secondary.buildContentBrowserView("modpack", "Modpacks", "Browse and install .mrpack modpacks.", NavigationSection.MODPACKS);
            case RESOURCE_PACKS -> secondary.buildContentBrowserView("resourcepack", "Resource Packs", "Manage textures and resource packs.", NavigationSection.RESOURCE_PACKS);
            case SHADER_PACKS -> secondary.buildContentBrowserView("shader", "Shader Packs", "Iris and OptiFine compatible shaders.", NavigationSection.SHADER_PACKS);
            case WORLDS -> secondary.buildWorldsView();
            case SERVERS -> secondary.buildServersView();
            case CLOTHES -> secondary.buildSkinsView();
            case ACCOUNTS -> secondary.buildAccountsView();
            case JAVA_MANAGER -> secondary.buildJavaManagerView();
            case DOWNLOADS -> secondary.buildDownloadsView();
            case NEWS -> secondary.buildNewsView();
            case SETTINGS -> secondary.buildSettingsView();
            case ABOUT -> secondary.buildAboutView();
        };
    }
}
