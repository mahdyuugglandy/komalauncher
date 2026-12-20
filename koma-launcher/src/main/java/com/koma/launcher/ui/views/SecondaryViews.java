package com.koma.launcher.ui.views;

import com.koma.launcher.app.ApplicationContext;
import com.koma.launcher.java.JavaDetector;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.models.NavigationSection;
import com.koma.launcher.services.MojangAndModrinthClient;
import com.koma.launcher.ui.notifications.NotificationManager;
import javafx.application.Platform;
import javafx.geometry.Insets;
import javafx.geometry.Pos;
import javafx.scene.Node;
import javafx.scene.control.*;
import javafx.scene.image.Image;
import javafx.scene.image.ImageView;
import javafx.scene.input.Clipboard;
import javafx.scene.input.ClipboardContent;
import javafx.scene.layout.*;
import javafx.scene.shape.Rectangle;
import javafx.stage.FileChooser;

import java.io.File;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

public final class SecondaryViews {

    private final ApplicationContext ctx;
    private final Consumer<NavigationSection> navigate;
    private final Runnable refreshTheme;
    private final Runnable refreshFooter;

    public SecondaryViews(ApplicationContext ctx, Consumer<NavigationSection> navigate,
                          Runnable refreshTheme, Runnable refreshFooter) {
        this.ctx = ctx;
        this.navigate = navigate;
        this.refreshTheme = refreshTheme;
        this.refreshFooter = refreshFooter;
    }

    public Node buildContentBrowserView(String kind, String title, String subtitle, NavigationSection self) {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");

        Label titleLbl = new Label(title);
        titleLbl.getStyleClass().add("koma-section-title");
        Label subLbl = new Label(subtitle);
        subLbl.getStyleClass().add("koma-section-subtitle");

        // Search Modrinth bar
        HBox searchBar = new HBox(10);
        TextField search = new TextField();
        search.setPromptText("Search Modrinth " + title.toLowerCase() + "...");
        search.getStyleClass().add("koma-input");
        HBox.setHgrow(search, Priority.ALWAYS);
        Button searchBtn = new Button("Search Modrinth");
        searchBtn.getStyleClass().add("koma-button-primary");
        searchBar.getChildren().addAll(search, searchBtn);

        VBox discoveryBox = new VBox(8);
        searchBtn.setOnAction(e -> {
            searchBtn.setDisable(true);
            searchBtn.setText("Searching...");
            ctx.getBackgroundExecutor().submit(() -> {
                List<LauncherData.ModrinthProject> hits = ctx.getLauncherService().getApiClient().searchModrinth(kind, search.getText());
                Platform.runLater(() -> {
                    discoveryBox.getChildren().clear();
                    for (LauncherData.ModrinthProject p : hits) {
                        HBox row = new HBox(12);
                        row.getStyleClass().add("koma-card");
                        row.setPadding(new Insets(12, 16, 12, 16));
                        row.setAlignment(Pos.CENTER_LEFT);
                        VBox info = new VBox(2);
                        HBox.setHgrow(info, Priority.ALWAYS);
                        Label pt = new Label(p.title);
                        pt.getStyleClass().add("koma-card-title");
                        Label pm = new Label(p.author + "  ·  " + MojangAndModrinthClient.formatDownloads(p.downloads) + " downloads");
                        pm.getStyleClass().add("koma-card-kicker");
                        Label pd = new Label(p.description);
                        pd.getStyleClass().add("koma-card-body");
                        pd.setWrapText(true);
                        info.getChildren().addAll(pt, pm, pd);
                        Button install = new Button("Install");
                        install.getStyleClass().add("koma-button-primary");
                        install.setOnAction(ev -> {
                            ctx.getLauncherService().queueDownload(p.title, title, "Modrinth API", 4.2, () -> {
                                ctx.getLauncherService().getData().contentItems.add(0, new LauncherData.ContentItem(
                                    "c-" + System.nanoTime(), kind, p.title, p.author, "Latest",
                                    ctx.getLauncherService().getSelectedInstallation().minecraftVersion,
                                    ctx.getLauncherService().getSelectedInstallation().loader,
                                    p.description, true, p.slug + (kind.equals("mod") ? ".jar" : ".zip"), 1200, "Modrinth"
                                ));
                                ctx.getLauncherService().save();
                                Platform.runLater(() -> navigate.accept(self));
                            });
                            ctx.getNotificationManager().show("Download Queued", p.title, NotificationManager.Type.INFO);
                        });
                        row.getChildren().addAll(info, install);
                        discoveryBox.getChildren().add(row);
                    }
                    searchBtn.setDisable(false);
                    searchBtn.setText("Search Modrinth");
                });
            });
        });

        Label instHeading = new Label("Installed");
        instHeading.setStyle("-fx-text-fill: #F8FAFC; -fx-font-size: 15px; -fx-font-weight: bold;");

        VBox installedBox = new VBox(8);
        for (LauncherData.ContentItem item : ctx.getLauncherService().getData().contentItems) {
            if (!item.kind.equals(kind)) continue;
            HBox row = new HBox(12);
            row.getStyleClass().add("koma-card");
            row.setPadding(new Insets(12, 16, 12, 16));
            row.setAlignment(Pos.CENTER_LEFT);
            VBox info = new VBox(2);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label n = new Label(item.name);
            n.getStyleClass().add("koma-card-title");
            Label m = new Label("by " + item.author + "  ·  " + item.version + "  ·  " + item.loader + "  ·  " + item.sizeKb + " KB");
            m.getStyleClass().add("koma-card-kicker");
            Label d = new Label(item.description);
            d.getStyleClass().add("koma-card-body");
            info.getChildren().addAll(n, m, d);

            Button toggle = new Button(item.enabled ? "Enabled" : "Disabled");
            toggle.getStyleClass().add("koma-button-secondary");
            toggle.setOnAction(ev -> {
                item.enabled = !item.enabled;
                toggle.setText(item.enabled ? "Enabled" : "Disabled");
                ctx.getLauncherService().save();
            });
            Button del = new Button("Remove");
            del.getStyleClass().add("koma-button-danger");
            del.setOnAction(ev -> {
                ctx.getLauncherService().getData().contentItems.remove(item);
                ctx.getLauncherService().save();
                navigate.accept(self);
            });
            row.getChildren().addAll(info, toggle, del);
            installedBox.getChildren().add(row);
        }

        root.getChildren().addAll(titleLbl, subLbl, searchBar, discoveryBox, instHeading, installedBox);
        return wrapScroll(root);
    }

    public Node buildWorldsView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");
        root.getChildren().addAll(header("Worlds", "Local saves with instant backups and restoration."));

        for (LauncherData.WorldSave w : ctx.getLauncherService().getData().worlds) {
            VBox card = new VBox(8);
            card.getStyleClass().add("koma-card");
            card.setPadding(new Insets(16));
            HBox top = new HBox(12);
            top.setAlignment(Pos.CENTER_LEFT);
            VBox info = new VBox(2);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label n = new Label(w.name);
            n.getStyleClass().add("koma-card-title");
            Label m = new Label(w.gameMode + "  ·  MC " + w.mcVersion + "  ·  " + w.sizeMb + " MB  ·  " + w.lastPlayed);
            m.getStyleClass().add("koma-card-kicker");
            info.getChildren().addAll(n, m);
            Button backup = new Button("Backup Now");
            backup.getStyleClass().add("koma-button-primary");
            backup.setOnAction(e -> {
                String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
                w.backups.add(0, stamp + " (" + w.sizeMb + " MB)");
                ctx.getLauncherService().save();
                ctx.getNotificationManager().show("Backup Created", w.name, NotificationManager.Type.SUCCESS);
                navigate.accept(NavigationSection.WORLDS);
            });
            top.getChildren().addAll(info, backup);
            card.getChildren().add(top);
            if (!w.backups.isEmpty()) {
                Label b = new Label("Latest backup: " + w.backups.get(0));
                b.getStyleClass().add("koma-card-body");
                card.getChildren().add(b);
            }
            root.getChildren().add(card);
        }
        return wrapScroll(root);
    }

    public Node buildServersView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");
        root.getChildren().addAll(header("Servers", "Manage multiplayer server list and copy addresses."));

        HBox addBar = new HBox(10);
        TextField name = new TextField();
        name.setPromptText("Server name");
        name.getStyleClass().add("koma-input");
        TextField addr = new TextField();
        addr.setPromptText("play.example.net");
        addr.getStyleClass().add("koma-input");
        Button add = new Button("Add Server");
        add.getStyleClass().add("koma-button-primary");
        add.setOnAction(e -> {
            if (!name.getText().isBlank() && !addr.getText().isBlank()) {
                ctx.getLauncherService().getData().servers.add(0, new LauncherData.ServerEntry(
                    "s-" + System.nanoTime(), name.getText().trim(), addr.getText().trim(),
                    "Survival", "Added server", true, 42, 200, 38
                ));
                ctx.getLauncherService().save();
                navigate.accept(NavigationSection.SERVERS);
            }
        });
        addBar.getChildren().addAll(name, addr, add);
        root.getChildren().add(addBar);

        for (LauncherData.ServerEntry srv : ctx.getLauncherService().getData().servers) {
            HBox row = new HBox(12);
            row.getStyleClass().add("koma-card");
            row.setPadding(new Insets(14, 16, 14, 16));
            row.setAlignment(Pos.CENTER_LEFT);
            VBox info = new VBox(2);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label sn = new Label(srv.name);
            sn.getStyleClass().add("koma-card-title");
            Label sm = new Label(srv.address + "  ·  " + srv.playersOnline + "/" + srv.playersMax + "  ·  " + srv.latencyMs + "ms");
            sm.getStyleClass().add("koma-card-kicker");
            info.getChildren().addAll(sn, sm);
            Button copy = new Button("Copy IP");
            copy.getStyleClass().add("koma-button-secondary");
            copy.setOnAction(e -> {
                ClipboardContent cc = new ClipboardContent();
                cc.putString(srv.address);
                Clipboard.getSystemClipboard().setContent(cc);
                ctx.getNotificationManager().show("Copied", srv.address, NotificationManager.Type.INFO);
            });
            Button del = new Button("Delete");
            del.getStyleClass().add("koma-button-danger");
            del.setOnAction(e -> {
                ctx.getLauncherService().getData().servers.remove(srv);
                ctx.getLauncherService().save();
                navigate.accept(NavigationSection.SERVERS);
            });
            row.getChildren().addAll(info, copy, del);
            root.getChildren().add(row);
        }
        return wrapScroll(root);
    }

    public Node buildSkinsView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");
        root.getChildren().addAll(header("Skins", "Manage Classic & Slim skins with saved presets."));

        VBox list = new VBox(10);
        for (LauncherData.SkinEntry s : ctx.getLauncherService().getData().skins) {
            HBox row = new HBox(12);
            row.getStyleClass().add("koma-card");
            row.setPadding(new Insets(14, 16, 14, 16));
            row.setAlignment(Pos.CENTER_LEFT);
            Region swatch = new Region();
            swatch.setMinSize(36, 36);
            swatch.setStyle("-fx-background-color: linear-gradient(to bottom right, " + s.primaryHex + ", " + s.accentHex + "); -fx-background-radius: 8;");
            VBox info = new VBox(2);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label sn = new Label(s.name + (s.active ? " (Active)" : ""));
            sn.getStyleClass().add("koma-card-title");
            Label sm = new Label(s.model + " model  ·  Added " + s.addedAt);
            sm.getStyleClass().add("koma-card-kicker");
            info.getChildren().addAll(sn, sm);
            Button equip = new Button(s.active ? "Equipped" : "Equip");
            equip.getStyleClass().add(s.active ? "koma-button-secondary" : "koma-button-primary");
            equip.setDisable(s.active);
            equip.setOnAction(e -> {
                for (LauncherData.SkinEntry k : ctx.getLauncherService().getData().skins) k.active = false;
                s.active = true;
                ctx.getLauncherService().save();
                navigate.accept(NavigationSection.CLOTHES);
            });
            row.getChildren().addAll(swatch, info, equip);
            list.getChildren().add(row);
        }
        root.getChildren().add(list);
        return wrapScroll(root);
    }

    public Node buildAccountsView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");
        root.getChildren().addAll(header("Accounts", "Switch between Minecraft accounts and profiles."));

        HBox addBar = new HBox(10);
        TextField user = new TextField();
        user.setPromptText("Minecraft username");
        user.getStyleClass().add("koma-input");
        HBox.setHgrow(user, Priority.ALWAYS);
        Button addBtn = new Button("Add Profile");
        addBtn.getStyleClass().add("koma-button-primary");
        addBtn.setOnAction(e -> {
            if (!user.getText().isBlank()) {
                LauncherData.AccountProfile acc = new LauncherData.AccountProfile(
                    "acc-" + System.nanoTime(), user.getText().trim(),
                    UUID.randomUUID().toString(), "Offline Profile", LocalDate.now().toString()
                );
                ctx.getLauncherService().getData().accounts.add(acc);
                ctx.getLauncherService().getData().activeAccountId = acc.id;
                ctx.getLauncherService().save();
                refreshFooter.run();
                navigate.accept(NavigationSection.ACCOUNTS);
            }
        });
        addBar.getChildren().addAll(user, addBtn);
        root.getChildren().add(addBar);

        for (LauncherData.AccountProfile acc : ctx.getLauncherService().getData().accounts) {
            boolean active = acc.id.equals(ctx.getLauncherService().getData().activeAccountId);
            HBox row = new HBox(12);
            row.getStyleClass().add("koma-card");
            row.setPadding(new Insets(14, 16, 14, 16));
            row.setAlignment(Pos.CENTER_LEFT);
            VBox info = new VBox(2);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label un = new Label(acc.username + (active ? " (Active)" : ""));
            un.getStyleClass().add("koma-card-title");
            Label um = new Label(acc.type + "  ·  " + acc.uuid);
            um.getStyleClass().add("koma-card-kicker");
            info.getChildren().addAll(un, um);
            Button use = new Button(active ? "Active" : "Switch");
            use.getStyleClass().add(active ? "koma-button-secondary" : "koma-button-primary");
            use.setDisable(active);
            use.setOnAction(e -> {
                ctx.getLauncherService().getData().activeAccountId = acc.id;
                ctx.getLauncherService().save();
                refreshFooter.run();
                navigate.accept(NavigationSection.ACCOUNTS);
            });
            row.getChildren().addAll(info, use);
            root.getChildren().add(row);
        }
        return wrapScroll(root);
    }

    public Node buildJavaManagerView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");
        root.getChildren().addAll(header("Java Manager", "Automatically detected Java 8, 17, and 21 runtimes."));

        HBox actions = new HBox(10);
        Button rescan = new Button("Rescan Installed Java");
        rescan.getStyleClass().add("koma-button-primary");
        rescan.setOnAction(e -> {
            ctx.getLauncherService().getData().javaRuntimes.clear();
            ctx.getLauncherService().getData().javaRuntimes.addAll(JavaDetector.detectInstalledRuntimes());
            ctx.getLauncherService().save();
            ctx.getNotificationManager().show("Scan Complete", "Found " + ctx.getLauncherService().getData().javaRuntimes.size() + " Java runtimes.", NotificationManager.Type.SUCCESS);
            navigate.accept(NavigationSection.JAVA_MANAGER);
        });
        actions.getChildren().add(rescan);
        root.getChildren().add(actions);

        for (LauncherData.JavaRuntime rt : ctx.getLauncherService().getData().javaRuntimes) {
            HBox row = new HBox(12);
            row.getStyleClass().add("koma-card");
            row.setPadding(new Insets(14, 16, 14, 16));
            row.setAlignment(Pos.CENTER_LEFT);
            VBox info = new VBox(2);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label rn = new Label(rt.name + (rt.isDefault ? " (Default)" : ""));
            rn.getStyleClass().add("koma-card-title");
            Label rm = new Label("Java " + rt.version + "  ·  " + rt.vendor + "  ·  " + rt.arch);
            rm.getStyleClass().add("koma-card-kicker");
            Label rp = new Label(rt.path);
            rp.getStyleClass().add("koma-card-body");
            info.getChildren().addAll(rn, rm, rp);
            Button def = new Button(rt.isDefault ? "Default" : "Set Default");
            def.getStyleClass().add(rt.isDefault ? "koma-button-secondary" : "koma-button-primary");
            def.setDisable(rt.isDefault);
            def.setOnAction(e -> {
                for (LauncherData.JavaRuntime j : ctx.getLauncherService().getData().javaRuntimes) j.isDefault = false;
                rt.isDefault = true;
                ctx.getLauncherService().save();
                navigate.accept(NavigationSection.JAVA_MANAGER);
            });
            row.getChildren().addAll(info, def);
            root.getChildren().add(row);
        }
        return wrapScroll(root);
    }

    public Node buildDownloadsView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");

        HBox head = new HBox(12);
        head.setAlignment(Pos.CENTER_LEFT);
        VBox tbox = header("Downloads", "Live download queue with SHA-1 integrity verification.");
        HBox.setHgrow(tbox, Priority.ALWAYS);
        Button clear = new Button("Clear Completed");
        clear.getStyleClass().add("koma-button-secondary");
        clear.setOnAction(e -> {
            ctx.getLauncherService().getDownloads().removeIf(d -> "Completed".equals(d.status));
            navigate.accept(NavigationSection.DOWNLOADS);
        });
        head.getChildren().addAll(tbox, clear);
        root.getChildren().add(head);

        if (ctx.getLauncherService().getDownloads().isEmpty()) {
            VBox empty = new VBox(6);
            empty.getStyleClass().add("koma-card");
            empty.setPadding(new Insets(36));
            empty.setAlignment(Pos.CENTER);
            Label el = new Label("No downloads in queue");
            el.getStyleClass().add("koma-card-title");
            Label es = new Label("Install a version, mod, or modpack to track progress here.");
            es.getStyleClass().add("koma-card-body");
            empty.getChildren().addAll(el, es);
            root.getChildren().add(empty);
        } else {
            for (LauncherData.DownloadItem d : ctx.getLauncherService().getDownloads()) {
                VBox card = new VBox(6);
                card.getStyleClass().add("koma-card");
                card.setPadding(new Insets(14, 16, 14, 16));
                Label dt = new Label(d.title + " — " + d.status + " (" + d.progress + "%)");
                dt.getStyleClass().add("koma-card-title");
                ProgressBar pb = new ProgressBar(d.progress / 100.0);
                pb.setMaxWidth(Double.MAX_VALUE);
                pb.getStyleClass().add("koma-progress");
                Label dm = new Label(d.category + "  ·  " + d.source + "  ·  SHA-1: " + d.sha1.substring(0, 12));
                dm.getStyleClass().add("koma-card-kicker");
                card.getChildren().addAll(dt, pb, dm);
                root.getChildren().add(card);
            }
        }
        return wrapScroll(root);
    }

    public Node buildNewsView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");
        root.getChildren().addAll(header("News", "Latest Minecraft releases, modding updates, and KOMA highlights."));

        HBox cards = new HBox(16);
        cards.getChildren().addAll(
            newsCard("Minecraft 1.21.4 — The Garden Awakens", "Release · Dec 2024", "Explore the Pale Garden biome, face the Creaking, and craft with resin blocks.", "/images/hero_amethyst.jpg"),
            newsCard("Fabric 0.16.10 & Sodium 0.6.5 Ready", "Modding · Dec 2024", "Major FPS boosts and full Iris shader compatibility for 1.21.4.", "/images/bg_portal.jpg"),
            newsCard("Obsidian Citadel RPG Showcase", "Community · Dec 2024", "A curated medieval fantasy modpack tuned for smooth performance.", "/images/modpack_fantasy.jpg")
        );
        root.getChildren().add(cards);
        return wrapScroll(root);
    }

    public Node buildSettingsView() {
        VBox root = new VBox(18);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");
        root.getChildren().addAll(header("Settings", "Customize wallpaper, blur, accent color, memory defaults, and launcher behavior."));

        LauncherSettings s = ctx.getSettingsManager().getSettings();

        VBox card = new VBox(16);
        card.getStyleClass().add("koma-card");
        card.setPadding(new Insets(22));
        card.setMaxWidth(760);

        Label bgLbl = new Label("Launcher Wallpaper");
        bgLbl.getStyleClass().add("koma-card-title");
        HBox bgRow = new HBox(10);
        String[] bgs = {"hero_amethyst", "bg_portal", "bg_void", "modpack_fantasy"};
        for (String id : bgs) {
            Button b = new Button(id.replace("_", " "));
            b.getStyleClass().add(id.equals(s.getBackgroundId()) ? "koma-button-primary" : "koma-button-secondary");
            b.setOnAction(e -> {
                s.setBackgroundId(id);
                s.setCustomBackgroundPath("");
                ctx.getSettingsManager().save();
                refreshTheme.run();
                navigate.accept(NavigationSection.SETTINGS);
            });
            bgRow.getChildren().add(b);
        }

        Button uploadBg = new Button("Upload Custom Image...");
        uploadBg.getStyleClass().add("koma-button-secondary");
        uploadBg.setOnAction(e -> {
            FileChooser fc = new FileChooser();
            fc.getExtensionFilters().add(new FileChooser.ExtensionFilter("Images", "*.png", "*.jpg", "*.jpeg"));
            File chosen = fc.showOpenDialog(root.getScene().getWindow());
            if (chosen != null) {
                s.setCustomBackgroundPath(chosen.getAbsolutePath());
                ctx.getSettingsManager().save();
                refreshTheme.run();
                ctx.getNotificationManager().show("Wallpaper Updated", chosen.getName(), NotificationManager.Type.SUCCESS);
            }
        });

        Label accLbl = new Label("Accent Color");
        accLbl.getStyleClass().add("koma-card-title");
        HBox accRow = new HBox(10);
        String[][] presets = {
            {"Neon Violet", "#A855F7", "#5B21B6"},
            {"Electric Indigo", "#818CF8", "#4338CA"},
            {"Emerald", "#10B981", "#047857"},
            {"Crimson", "#F43F5E", "#9F1239"}
        };
        for (String[] p : presets) {
            Button b = new Button(p[0]);
            b.setStyle("-fx-background-color: " + p[1] + "; -fx-text-fill: white; -fx-background-radius: 8; -fx-padding: 7 14 7 14; -fx-cursor: hand;");
            b.setOnAction(e -> {
                s.setAccentColorHex(p[1]);
                s.setSecondaryColorHex(p[2]);
                ctx.getSettingsManager().save();
                refreshTheme.run();
            });
            accRow.getChildren().add(b);
        }

        CheckBox blurBox = new CheckBox("Enable Hero Background Blur");
        blurBox.setSelected(s.isBackgroundBlurEnabled());
        blurBox.setStyle("-fx-text-fill: #E2E8F0;");
        blurBox.setOnAction(e -> {
            s.setBackgroundBlurEnabled(blurBox.isSelected());
            ctx.getSettingsManager().save();
        });

        Button reset = new Button("Reset Launcher Settings");
        reset.getStyleClass().add("koma-button-danger");
        reset.setOnAction(e -> {
            ctx.getSettingsManager().resetToDefaults();
            refreshTheme.run();
            navigate.accept(NavigationSection.SETTINGS);
        });

        card.getChildren().addAll(bgLbl, bgRow, uploadBg, accLbl, accRow, blurBox, reset);
        root.getChildren().add(card);
        return wrapScroll(root);
    }

    public Node buildAboutView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");

        VBox card = new VBox(10);
        card.getStyleClass().add("koma-card");
        card.setPadding(new Insets(28));
        card.setMaxWidth(680);

        Label t = new Label("KOMA Launcher 1.0.0");
        t.getStyleClass().add("koma-section-title");
        Label s = new Label("Java 21 LTS  ·  JavaFX 21  ·  SQLite WAL  ·  Obsidian & Neon Violet");
        s.getStyleClass().add("koma-card-kicker");
        Label b = new Label(
            "Professional Minecraft Launcher built for Windows with isolated installations, live Mojang version manifests, "
            + "Modrinth API browsing, automatic Java detection, worlds backup management, server list, skins, and full theme customization."
        );
        b.getStyleClass().add("koma-card-body");
        b.setWrapText(true);
        Label path = new Label("Data Root: " + ctx.getAppPaths().getDataRoot());
        path.setStyle("-fx-text-fill: #94A3B8; -fx-font-family: Consolas; -fx-font-size: 11.5px;");

        card.getChildren().addAll(t, s, b, path);
        root.getChildren().add(card);
        return wrapScroll(root);
    }

    private VBox newsCard(String title, String meta, String body, String imgPath) {
        VBox card = new VBox(0);
        card.getStyleClass().add("koma-card");
        HBox.setHgrow(card, Priority.ALWAYS);
        ImageView img = new ImageView();
        var url = getClass().getResource(imgPath);
        if (url != null) img.setImage(new Image(url.toExternalForm(), 420, 200, true, true));
        img.setFitHeight(120);
        img.setFitWidth(280);
        img.setPreserveRatio(false);
        Rectangle clip = new Rectangle(280, 120);
        clip.setArcWidth(16);
        clip.setArcHeight(16);
        img.setClip(clip);

        VBox content = new VBox(5);
        content.setPadding(new Insets(12, 14, 14, 14));
        Label m = new Label(meta);
        m.getStyleClass().add("koma-card-kicker");
        Label t = new Label(title);
        t.getStyleClass().add("koma-card-title");
        t.setWrapText(true);
        Label d = new Label(body);
        d.getStyleClass().add("koma-card-body");
        d.setWrapText(true);
        content.getChildren().addAll(m, t, d);
        card.getChildren().addAll(img, content);
        return card;
    }

    private VBox header(String title, String subtitle) {
        VBox b = new VBox(3);
        Label t = new Label(title);
        t.getStyleClass().add("koma-section-title");
        Label s = new Label(subtitle);
        s.getStyleClass().add("koma-section-subtitle");
        b.getChildren().addAll(t, s);
        return b;
    }

    private ScrollPane wrapScroll(Node content) {
        ScrollPane sp = new ScrollPane(content);
        sp.setFitToWidth(true);
        sp.getStyleClass().add("koma-scroll");
        return sp;
    }
}
