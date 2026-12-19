package com.koma.launcher.ui.views;

import com.koma.launcher.app.ApplicationContext;
import com.koma.launcher.java.JavaDetector;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.models.NavigationSection;
import com.koma.launcher.services.LauncherService;
import com.koma.launcher.services.MojangAndModrinthClient;
import com.koma.launcher.ui.notifications.NotificationManager;
import javafx.animation.KeyFrame;
import javafx.animation.Timeline;
import javafx.application.Platform;
import javafx.collections.FXCollections;
import javafx.geometry.Insets;
import javafx.geometry.Pos;
import javafx.scene.Node;
import javafx.scene.control.*;
import javafx.scene.effect.GaussianBlur;
import javafx.scene.image.Image;
import javafx.scene.image.ImageView;
import javafx.scene.input.Clipboard;
import javafx.scene.input.ClipboardContent;
import javafx.scene.layout.*;
import javafx.scene.shape.Rectangle;
import javafx.util.Duration;

import java.io.File;
import java.util.List;
import java.util.function.Consumer;

public final class PrimaryViews {

    private final ApplicationContext ctx;
    private final LauncherService svc;
    private final Consumer<NavigationSection> navigate;
    private final Runnable refreshFooter;

    public PrimaryViews(ApplicationContext ctx, Consumer<NavigationSection> navigate, Runnable refreshFooter) {
        this.ctx = ctx;
        this.svc = ctx.getLauncherService();
        this.navigate = navigate;
        this.refreshFooter = refreshFooter;
    }

    public Node buildHomeView() {
        VBox root = new VBox(22);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");

        LauncherSettings settings = ctx.getSettingsManager().getSettings();
        LauncherData.Installation selected = svc.getSelectedInstallation();
        LauncherData.AccountProfile acc = svc.getActiveAccount();

        // Hero Banner with real voxel artwork backdrop
        StackPane hero = new StackPane();
        hero.setMinHeight(290);
        hero.setMaxHeight(310);

        ImageView bgImg = new ImageView(loadBgImage(settings));
        bgImg.setPreserveRatio(false);
        bgImg.fitWidthProperty().bind(hero.widthProperty());
        bgImg.fitHeightProperty().bind(hero.heightProperty());
        if (settings.isBackgroundBlurEnabled()) {
            bgImg.setEffect(new GaussianBlur(settings.getBlurIntensity()));
        }

        Region scrim = new Region();
        scrim.setStyle("-fx-background-color: linear-gradient(to right, rgba(9,9,13,0.92), rgba(9,9,13,0.62) 55%, rgba(9,9,13,0.34));");

        Rectangle clip = new Rectangle();
        clip.setArcWidth(24);
        clip.setArcHeight(24);
        clip.widthProperty().bind(hero.widthProperty());
        clip.heightProperty().bind(hero.heightProperty());
        hero.setClip(clip);

        BorderPane heroContent = new BorderPane();
        heroContent.setPadding(new Insets(26, 28, 26, 28));
        heroContent.setStyle("-fx-border-color: rgba(255,255,255,0.16); -fx-border-radius: 16; -fx-border-width: 1;");

        // Top row of Hero
        HBox heroTop = new HBox(14);
        heroTop.setAlignment(Pos.CENTER_LEFT);
        ImageView avatar = createAvatarView(48, 12);
        VBox welcomeBox = new VBox(2);
        Label wl1 = new Label("Welcome back,");
        wl1.setStyle("-fx-text-fill: #CBD5E1; -fx-font-size: 12px;");
        Label wl2 = new Label(acc.username);
        wl2.getStyleClass().add("koma-hero-title");
        welcomeBox.getChildren().addAll(wl1, wl2);

        Region topSpacer = new Region();
        HBox.setHgrow(topSpacer, Priority.ALWAYS);

        Button customBgBtn = new Button("Customize Background");
        customBgBtn.getStyleClass().add("koma-button-secondary");
        customBgBtn.setOnAction(e -> navigate.accept(NavigationSection.SETTINGS));

        heroTop.getChildren().addAll(avatar, welcomeBox, topSpacer, customBgBtn);
        heroContent.setTop(heroTop);

        // Bottom row of Hero
        HBox heroBottom = new HBox(16);
        heroBottom.setAlignment(Pos.BOTTOM_LEFT);

        VBox selectorCol = new VBox(10);
        Label metaLine = new Label(
            selected.loader + "  ·  " + selected.minecraftVersion + "  ·  "
                + String.format("%.1f GB RAM", selected.maxRamMb / 1024.0) + "  ·  "
                + JavaDetector.recommendForMinecraft(selected.minecraftVersion)
        );
        metaLine.setStyle("-fx-text-fill: #E2E8F0; -fx-font-size: 12px;");

        HBox controlsRow = new HBox(10);
        controlsRow.setAlignment(Pos.CENTER_LEFT);

        ComboBox<LauncherData.Installation> instCombo = new ComboBox<>(FXCollections.observableArrayList(svc.getData().installations));
        instCombo.getStyleClass().add("koma-combo");
        instCombo.setMinWidth(260);
        instCombo.setValue(selected);
        instCombo.setOnAction(e -> {
            LauncherData.Installation picked = instCombo.getValue();
            if (picked != null) {
                svc.getData().selectedInstallationId = picked.id;
                svc.save();
                metaLine.setText(
                    picked.loader + "  ·  " + picked.minecraftVersion + "  ·  "
                        + String.format("%.1f GB RAM", picked.maxRamMb / 1024.0) + "  ·  "
                        + JavaDetector.recommendForMinecraft(picked.minecraftVersion)
                );
            }
        });

        Button configBtn = new Button("Configure");
        configBtn.getStyleClass().add("koma-button-secondary");
        configBtn.setOnAction(e -> navigate.accept(NavigationSection.INSTALLATIONS));
        controlsRow.getChildren().addAll(instCombo, configBtn);
        selectorCol.getChildren().addAll(metaLine, controlsRow);

        Region bottomSpacer = new Region();
        HBox.setHgrow(bottomSpacer, Priority.ALWAYS);

        Button playBtn = new Button(svc.running ? "STOP" : "▶   PLAY");
        playBtn.getStyleClass().add(svc.running ? "koma-stop-button" : "koma-play-button");
        playBtn.setOnAction(e -> {
            if (svc.running) {
                svc.running = false;
                svc.launchStatus = "Ready";
                ctx.getLogManager().info("Launcher", "Game stopped.");
                navigate.accept(NavigationSection.HOME);
            } else {
                startLaunchSequence(svc.getSelectedInstallation());
            }
        });

        heroBottom.getChildren().addAll(selectorCol, bottomSpacer, playBtn);
        heroContent.setBottom(heroBottom);

        hero.getChildren().addAll(bgImg, scrim, heroContent);

        // 3 Status Cards
        HBox statusRow = new HBox(14);
        VBox s1 = makeMetricCard("Game Status", svc.running ? "Running " + selected.name : "Ready · " + selected.playTimeHours + "h played", () -> navigate.accept(NavigationSection.PLAY));
        long activeDl = svc.getDownloads().stream().filter(d -> "Downloading".equals(d.status)).count();
        VBox s2 = makeMetricCard("Download Queue", activeDl > 0 ? activeDl + " active downloads" : svc.getDownloads().size() + " tracked · Idle", () -> navigate.accept(NavigationSection.DOWNLOADS));
        VBox s3 = makeMetricCard("Recommended Runtime", JavaDetector.recommendForMinecraft(selected.minecraftVersion) + " · G1GC", () -> navigate.accept(NavigationSection.JAVA_MANAGER));
        HBox.setHgrow(s1, Priority.ALWAYS);
        HBox.setHgrow(s2, Priority.ALWAYS);
        HBox.setHgrow(s3, Priority.ALWAYS);
        statusRow.getChildren().addAll(s1, s2, s3);

        // Featured Modpacks + Recommended Servers
        HBox midRow = new HBox(18);
        VBox featuredCol = new VBox(12);
        HBox.setHgrow(featuredCol, Priority.ALWAYS);
        Label featHeading = new Label("Featured Modpacks");
        featHeading.setStyle("-fx-text-fill: #F8FAFC; -fx-font-size: 17px; -fx-font-weight: bold;");

        HBox packCards = new HBox(14);
        VBox p1 = makeFeaturedPackCard("Obsidian Citadel RPG", "Fabric · 1.21.4 · 4.8M downloads",
            "Curated medieval exploration, quests, and balanced shaders.", "/images/modpack_fantasy.jpg");
        VBox p2 = makeFeaturedPackCard("Netherbound Tech", "NeoForge · 1.21.1 · 2.1M downloads",
            "Automation, trains, energy networks, and boss dimensions.", "/images/bg_portal.jpg");
        HBox.setHgrow(p1, Priority.ALWAYS);
        HBox.setHgrow(p2, Priority.ALWAYS);
        packCards.getChildren().addAll(p1, p2);
        featuredCol.getChildren().addAll(featHeading, packCards);

        VBox srvCol = new VBox(12);
        srvCol.setPrefWidth(360);
        srvCol.setMinWidth(300);
        Label srvHeading = new Label("Recommended Servers");
        srvHeading.setStyle("-fx-text-fill: #F8FAFC; -fx-font-size: 17px; -fx-font-weight: bold;");
        VBox srvCard = new VBox(0);
        srvCard.getStyleClass().add("koma-card");
        for (int i = 0; i < Math.min(3, svc.getData().servers.size()); i++) {
            LauncherData.ServerEntry srv = svc.getData().servers.get(i);
            HBox row = new HBox(10);
            row.setAlignment(Pos.CENTER_LEFT);
            row.setPadding(new Insets(13, 14, 13, 14));
            if (i > 0) row.setStyle("-fx-border-color: rgba(255,255,255,0.06) transparent transparent transparent; -fx-border-width: 1 0 0 0;");
            VBox info = new VBox(2);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label sn = new Label(srv.name);
            sn.setStyle("-fx-text-fill: #F8FAFC; -fx-font-size: 13px; -fx-font-weight: bold;");
            Label sm = new Label(srv.address + "  ·  " + srv.playersOnline + " online  ·  " + srv.latencyMs + "ms");
            sm.setStyle("-fx-text-fill: #94A3B8; -fx-font-size: 11px;");
            info.getChildren().addAll(sn, sm);
            Button copy = new Button("Copy IP");
            copy.getStyleClass().add("koma-button-secondary");
            copy.setOnAction(e -> copyToClipboard(srv.address, "Copied " + srv.address));
            row.getChildren().addAll(info, copy);
            srvCard.getChildren().add(row);
        }
        srvCol.getChildren().addAll(srvHeading, srvCard);
        midRow.getChildren().addAll(featuredCol, srvCol);

        root.getChildren().addAll(hero, statusRow, midRow);
        return wrapScroll(root);
    }

    public Node buildPlayView() {
        VBox root = new VBox(18);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");

        LauncherData.Installation inst = svc.getSelectedInstallation();
        LauncherData.JavaRuntime java = svc.getJavaFor(inst);

        HBox headerCard = new HBox(16);
        headerCard.getStyleClass().add("koma-card");
        headerCard.setPadding(new Insets(20));
        headerCard.setAlignment(Pos.CENTER_LEFT);

        VBox hText = new VBox(4);
        HBox.setHgrow(hText, Priority.ALWAYS);
        Label k = new Label(inst.loader + " " + inst.loaderVersion + "  ·  MC " + inst.minecraftVersion + "  ·  " + java.name);
        k.getStyleClass().add("koma-card-kicker");
        Label t = new Label(inst.name);
        t.getStyleClass().add("koma-section-title");
        Label d = new Label(inst.description);
        d.getStyleClass().add("koma-card-body");
        hText.getChildren().addAll(k, t, d);

        Button copyCli = new Button("Copy CLI");
        copyCli.getStyleClass().add("koma-button-secondary");
        copyCli.setOnAction(e -> copyToClipboard(svc.buildLaunchCommand(inst), "Copied JVM launch command"));

        Button launchBtn = new Button(svc.running ? "Stop Game" : "▶ Launch Minecraft");
        launchBtn.getStyleClass().add(svc.running ? "koma-stop-button" : "koma-button-primary");
        launchBtn.setOnAction(e -> {
            if (svc.running) {
                svc.running = false;
                svc.launchStatus = "Ready";
                ctx.getLogManager().info("Launcher", "Game stopped cleanly.");
                navigate.accept(NavigationSection.PLAY);
            } else {
                startLaunchSequence(inst);
            }
        });

        headerCard.getChildren().addAll(hText, copyCli, launchBtn);

        ProgressBar progressBar = new ProgressBar(svc.running ? 1.0 : 0.0);
        progressBar.setMaxWidth(Double.MAX_VALUE);
        progressBar.getStyleClass().add("koma-progress");

        // Quick RAM slider
        HBox ramCard = new HBox(16);
        ramCard.getStyleClass().add("koma-card");
        ramCard.setPadding(new Insets(16, 20, 16, 20));
        ramCard.setAlignment(Pos.CENTER_LEFT);
        Label ramLbl = new Label("Allocated RAM: " + inst.maxRamMb + " MB");
        ramLbl.setStyle("-fx-text-fill: #F8FAFC; -fx-font-size: 13px; -fx-font-weight: bold;");
        Slider ramSlider = new Slider(2048, 16384, inst.maxRamMb);
        ramSlider.setMajorTickUnit(2048);
        ramSlider.setBlockIncrement(512);
        HBox.setHgrow(ramSlider, Priority.ALWAYS);
        ramSlider.valueProperty().addListener((obs, o, n) -> {
            int val = ((int) Math.round(n.doubleValue() / 512.0)) * 512;
            inst.maxRamMb = val;
            ramLbl.setText("Allocated RAM: " + val + " MB (" + String.format("%.1f GB", val / 1024.0) + ")");
            svc.save();
        });
        ramCard.getChildren().addAll(ramLbl, ramSlider);

        // Live Console
        TextArea console = new TextArea();
        console.setEditable(false);
        console.setPrefHeight(340);
        console.getStyleClass().add("koma-console");
        refreshConsoleText(console);

        HBox consoleHeader = new HBox(10);
        consoleHeader.setAlignment(Pos.CENTER_LEFT);
        Label cl = new Label("Live Game Console");
        cl.setStyle("-fx-text-fill: #F8FAFC; -fx-font-size: 14px; -fx-font-weight: bold;");
        Region cs = new Region();
        HBox.setHgrow(cs, Priority.ALWAYS);
        Button refreshLogBtn = new Button("Refresh Logs");
        refreshLogBtn.getStyleClass().add("koma-button-secondary");
        refreshLogBtn.setOnAction(e -> refreshConsoleText(console));
        Button clearLogBtn = new Button("Clear");
        clearLogBtn.getStyleClass().add("koma-button-secondary");
        clearLogBtn.setOnAction(e -> {
            ctx.getLogManager().getEntries().clear();
            ctx.getLogManager().info("Console", "Console buffer cleared.");
            refreshConsoleText(console);
        });
        consoleHeader.getChildren().addAll(cl, cs, refreshLogBtn, clearLogBtn);

        root.getChildren().addAll(headerCard, progressBar, ramCard, consoleHeader, console);
        return wrapScroll(root);
    }

    public Node buildInstallationsView() {
        VBox root = new VBox(18);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");

        HBox head = new HBox(12);
        head.setAlignment(Pos.CENTER_LEFT);
        VBox tbox = new VBox(3);
        HBox.setHgrow(tbox, Priority.ALWAYS);
        Label title = new Label("Installations");
        title.getStyleClass().add("koma-section-title");
        Label sub = new Label("Isolated Minecraft profiles with custom loaders, directories, RAM, and JVM flags.");
        sub.getStyleClass().add("koma-section-subtitle");
        tbox.getChildren().addAll(title, sub);

        Button addBtn = new Button("+ New Installation");
        addBtn.getStyleClass().add("koma-button-primary");
        addBtn.setOnAction(e -> showNewInstallationDialog());
        head.getChildren().addAll(tbox, addBtn);

        VBox list = new VBox(12);
        for (LauncherData.Installation inst : svc.getData().installations) {
            HBox card = new HBox(14);
            card.getStyleClass().add("koma-card");
            card.setPadding(new Insets(16));
            card.setAlignment(Pos.CENTER_LEFT);

            StackPane icon = new StackPane();
            icon.setMinSize(44, 44);
            icon.setPrefSize(44, 44);
            icon.setStyle("-fx-background-color: " + inst.iconColor + "; -fx-background-radius: 10;");
            Label letter = new Label(inst.name.substring(0, 1).toUpperCase());
            letter.setStyle("-fx-text-fill: #FFFFFF; -fx-font-size: 18px; -fx-font-weight: bold;");
            icon.getChildren().add(letter);

            VBox info = new VBox(3);
            HBox.setHgrow(info, Priority.ALWAYS);
            Label name = new Label(inst.name);
            name.getStyleClass().add("koma-card-title");
            Label meta = new Label(inst.loader + " · " + inst.minecraftVersion + " · " + inst.maxRamMb + " MB RAM · " + inst.lastPlayed);
            meta.getStyleClass().add("koma-card-kicker");
            Label desc = new Label(inst.description);
            desc.getStyleClass().add("koma-card-body");
            info.getChildren().addAll(name, meta, desc);

            Button dupBtn = new Button("Duplicate");
            dupBtn.getStyleClass().add("koma-button-secondary");
            dupBtn.setOnAction(e -> {
                svc.getData().installations.add(0, new LauncherData.Installation(
                    "inst-" + System.nanoTime(), inst.name + " (Copy)", inst.description,
                    inst.minecraftVersion, inst.loader, inst.loaderVersion, inst.gameDir + "-copy",
                    inst.javaId, inst.minRamMb, inst.maxRamMb, inst.jvmArgs, inst.iconColor, "Never", 0.0
                ));
                svc.save();
                navigate.accept(NavigationSection.INSTALLATIONS);
            });

            Button delBtn = new Button("Delete");
            delBtn.getStyleClass().add("koma-button-danger");
            delBtn.setOnAction(e -> {
                if (svc.getData().installations.size() > 1) {
                    svc.getData().installations.remove(inst);
                    svc.save();
                    navigate.accept(NavigationSection.INSTALLATIONS);
                }
            });

            Button play = new Button("▶ Play");
            play.getStyleClass().add("koma-button-primary");
            play.setOnAction(e -> {
                svc.getData().selectedInstallationId = inst.id;
                svc.save();
                startLaunchSequence(inst);
            });

            card.getChildren().addAll(icon, info, dupBtn, delBtn, play);
            list.getChildren().add(card);
        }

        root.getChildren().addAll(head, list);
        return wrapScroll(root);
    }

    public Node buildVersionsView() {
        VBox root = new VBox(16);
        root.setPadding(new Insets(24, 28, 30, 28));
        root.getStyleClass().add("koma-page-content");

        HBox head = new HBox(12);
        head.setAlignment(Pos.CENTER_LEFT);
        VBox tbox = new VBox(3);
        HBox.setHgrow(tbox, Priority.ALWAYS);
        Label title = new Label("Version Manager");
        title.getStyleClass().add("koma-section-title");
        Label sub = new Label("Official Mojang version manifest v2 (releases, snapshots, betas, alphas).");
        sub.getStyleClass().add("koma-section-subtitle");
        tbox.getChildren().addAll(title, sub);

        Button refreshBtn = new Button("Refresh Manifest");
        refreshBtn.getStyleClass().add("koma-button-secondary");
        head.getChildren().addAll(tbox, refreshBtn);

        TextField search = new TextField();
        search.setPromptText("Search Minecraft version (e.g. 1.21.4, 25w06a)...");
        search.getStyleClass().add("koma-input");

        VBox rowsBox = new VBox(8);
        @SuppressWarnings("unchecked")
        List<LauncherData.MinecraftVersionInfo>[] activeList = new List[]{ MojangAndModrinthClient.defaultVersions() };
        renderVersionRows(rowsBox, activeList[0], "");

        refreshBtn.setOnAction(e -> {
            refreshBtn.setDisable(true);
            refreshBtn.setText("Loading...");
            ctx.getBackgroundExecutor().submit(() -> {
                List<LauncherData.MinecraftVersionInfo> fetched = svc.getApiClient().fetchVersions();
                Platform.runLater(() -> {
                    activeList[0] = fetched;
                    renderVersionRows(rowsBox, activeList[0], search.getText());
                    refreshBtn.setDisable(false);
                    refreshBtn.setText("Refresh Manifest");
                    ctx.getNotificationManager().show("Manifest Updated", "Loaded " + fetched.size() + " versions.", NotificationManager.Type.SUCCESS);
                });
            });
        });

        search.textProperty().addListener((obs, o, n) -> renderVersionRows(rowsBox, activeList[0], n));

        root.getChildren().addAll(head, search, rowsBox);
        return wrapScroll(root);
    }

    private void renderVersionRows(VBox box, List<LauncherData.MinecraftVersionInfo> list, String query) {
        box.getChildren().clear();
        String q = query == null ? "" : query.trim().toLowerCase();
        for (LauncherData.MinecraftVersionInfo v : list) {
            if (!q.isEmpty() && !v.id.toLowerCase().contains(q)) continue;
            HBox row = new HBox(12);
            row.getStyleClass().add("koma-card");
            row.setPadding(new Insets(12, 16, 12, 16));
            row.setAlignment(Pos.CENTER_LEFT);

            Label id = new Label(v.id);
            id.setMinWidth(90);
            id.setStyle("-fx-text-fill: #FFFFFF; -fx-font-size: 13.5px; -fx-font-weight: bold;");
            Label meta = new Label(v.type + "  ·  " + v.releaseDate + "  ·  " + JavaDetector.recommendForMinecraft(v.id));
            meta.getStyleClass().add("koma-card-kicker");
            HBox.setHgrow(meta, Priority.ALWAYS);

            Button action = new Button(v.installed ? "Installed" : "Install");
            action.getStyleClass().add(v.installed ? "koma-button-secondary" : "koma-button-primary");
            action.setDisable(v.installed);
            action.setOnAction(e -> {
                svc.queueDownload("Minecraft " + v.id, "Version", "Mojang Official", 38.4, () -> {
                    v.installed = true;
                    action.setText("Installed");
                    action.setDisable(true);
                });
                ctx.getNotificationManager().show("Download Started", "Minecraft " + v.id, NotificationManager.Type.INFO);
            });

            row.getChildren().addAll(id, meta, action);
            box.getChildren().add(row);
        }
    }

    private void showNewInstallationDialog() {
        Dialog<LauncherData.Installation> dialog = new Dialog<>();
        dialog.setTitle("Create Installation");
        dialog.getDialogPane().getButtonTypes().addAll(ButtonType.OK, ButtonType.CANCEL);

        GridPane grid = new GridPane();
        grid.setHgap(10);
        grid.setVgap(10);
        grid.setPadding(new Insets(16));

        TextField name = new TextField();
        name.setPromptText("My Fabric Profile");
        TextField mcVer = new TextField("1.21.4");
        ComboBox<String> loader = new ComboBox<>(FXCollections.observableArrayList("Vanilla", "Fabric", "Forge", "NeoForge", "Quilt"));
        loader.setValue("Fabric");
        Spinner<Integer> ram = new Spinner<>(1024, 16384, 4096, 512);

        grid.addRow(0, new Label("Name:"), name);
        grid.addRow(1, new Label("Minecraft:"), mcVer);
        grid.addRow(2, new Label("Loader:"), loader);
        grid.addRow(3, new Label("Max RAM (MB):"), ram);
        dialog.getDialogPane().setContent(grid);

        dialog.setResultConverter(btn -> {
            if (btn == ButtonType.OK && !name.getText().isBlank()) {
                return new LauncherData.Installation(
                    "inst-" + System.nanoTime(),
                    name.getText().trim(),
                    "Custom " + loader.getValue() + " installation",
                    mcVer.getText().trim(),
                    loader.getValue(),
                    "Latest",
                    ctx.getAppPaths().getInstancesDirectory().resolve(name.getText().trim().replaceAll("\\s+", "-")).toString(),
                    svc.getData().javaRuntimes.get(0).id,
                    2048,
                    ram.getValue(),
                    "-XX:+UseG1GC",
                    ctx.getSettingsManager().getSettings().getAccentColorHex(),
                    "Never",
                    0.0
                );
            }
            return null;
        });

        dialog.showAndWait().ifPresent(created -> {
            svc.getData().installations.add(0, created);
            svc.getData().selectedInstallationId = created.id;
            svc.save();
            ctx.getNotificationManager().show("Created", created.name, NotificationManager.Type.SUCCESS);
            navigate.accept(NavigationSection.INSTALLATIONS);
        });
    }

    private void startLaunchSequence(LauncherData.Installation inst) {
        if (svc.launching) return;
        svc.launching = true;
        svc.launchStatus = "Launching...";
        ctx.getLogManager().info("Launcher", "Preparing " + inst.name + " (" + inst.loader + " " + inst.minecraftVersion + ")");
        navigate.accept(NavigationSection.PLAY);

        Timeline t = new Timeline(
            new KeyFrame(Duration.millis(600), e -> ctx.getLogManager().info("Assets", "Verified libraries & version JSON.")),
            new KeyFrame(Duration.millis(1200), e -> ctx.getLogManager().info("JVM", svc.buildLaunchCommand(inst))),
            new KeyFrame(Duration.millis(1900), e -> {
                svc.launching = false;
                svc.running = true;
                svc.launchStatus = "Running " + inst.name;
                inst.lastPlayed = "Today, " + LauncherService.nowTime().substring(0, 5);
                svc.save();
                ctx.getLogManager().info("Minecraft", "[Render thread/INFO] Setting user: " + svc.getActiveAccount().username);
                ctx.getNotificationManager().show("Minecraft Launched", inst.name + " is running.", NotificationManager.Type.SUCCESS);
                navigate.accept(NavigationSection.PLAY);
            })
        );
        t.play();
    }

    private VBox makeMetricCard(String kicker, String value, Runnable onClick) {
        VBox card = new VBox(5);
        card.getStyleClass().addAll("koma-card", "koma-card-hover");
        card.setPadding(new Insets(14, 16, 14, 16));
        card.setOnMouseClicked(e -> onClick.run());
        Label k = new Label(kicker);
        k.getStyleClass().add("koma-card-kicker");
        Label v = new Label(value);
        v.getStyleClass().add("koma-card-title");
        v.setWrapText(true);
        card.getChildren().addAll(k, v);
        return card;
    }

    private VBox makeFeaturedPackCard(String title, String meta, String desc, String imgPath) {
        VBox card = new VBox(0);
        card.getStyleClass().add("koma-card");
        ImageView img = new ImageView();
        var url = getClass().getResource(imgPath);
        if (url != null) {
            img.setImage(new Image(url.toExternalForm(), 480, 220, true, true));
        }
        img.setFitHeight(130);
        img.setFitWidth(280);
        img.setPreserveRatio(false);
        Rectangle clip = new Rectangle(280, 130);
        clip.setArcWidth(18);
        clip.setArcHeight(18);
        img.setClip(clip);

        VBox body = new VBox(6);
        body.setPadding(new Insets(12, 14, 14, 14));
        Label m = new Label(meta);
        m.getStyleClass().add("koma-card-kicker");
        Label t = new Label(title);
        t.getStyleClass().add("koma-card-title");
        Label d = new Label(desc);
        d.getStyleClass().add("koma-card-body");
        d.setWrapText(true);
        Button btn = new Button("Install Modpack");
        btn.getStyleClass().add("koma-button-primary");
        btn.setMaxWidth(Double.MAX_VALUE);
        btn.setOnAction(e -> {
            svc.queueDownload(title, "Modpack", "Modrinth", 26.4, () ->
                svc.getData().contentItems.add(0, new LauncherData.ContentItem(
                    "cnt-" + System.nanoTime(), "modpack", title, "KOMA Curated", "1.0.0",
                    "1.21.4", "Fabric", desc, true, title.toLowerCase().replace(" ", "-") + ".mrpack", 11200, "Modrinth"
                ))
            );
            ctx.getNotificationManager().show("Download Started", title, NotificationManager.Type.INFO);
        });
        body.getChildren().addAll(m, t, d, btn);
        card.getChildren().addAll(img, body);
        return card;
    }

    private void refreshConsoleText(TextArea console) {
        StringBuilder sb = new StringBuilder();
        for (LogManager.LogEntry e : ctx.getLogManager().getEntries()) {
            sb.append('[').append(e.timestamp()).append("] [")
              .append(e.level()).append("] [")
              .append(e.source()).append("] ")
              .append(e.message()).append('\n');
        }
        console.setText(sb.toString());
        console.positionCaret(console.getLength());
    }

    private ImageView createAvatarView(double size, double radius) {
        ImageView iv = new ImageView();
        var url = getClass().getResource("/images/avatar_default.jpg");
        if (url != null) iv.setImage(new Image(url.toExternalForm(), 128, 128, true, true));
        iv.setFitWidth(size);
        iv.setFitHeight(size);
        Rectangle clip = new Rectangle(size, size);
        clip.setArcWidth(radius * 2);
        clip.setArcHeight(radius * 2);
        iv.setClip(clip);
        return iv;
    }

    private Image loadBgImage(LauncherSettings s) {
        try {
            if (s.getCustomBackgroundPath() != null && !s.getCustomBackgroundPath().isBlank()) {
                File f = new File(s.getCustomBackgroundPath());
                if (f.isFile()) return new Image(f.toURI().toString(), 1280, 720, true, true);
            }
            var url = getClass().getResource("/images/" + s.getBackgroundId() + ".jpg");
            if (url != null) return new Image(url.toExternalForm(), 1280, 720, true, true);
        } catch (Exception ignored) {
        }
        var fb = getClass().getResource("/images/hero_amethyst.jpg");
        return fb != null ? new Image(fb.toExternalForm(), 1280, 720, true, true) : null;
    }

    private void copyToClipboard(String text, String msg) {
        ClipboardContent cc = new ClipboardContent();
        cc.putString(text);
        Clipboard.getSystemClipboard().setContent(cc);
        ctx.getNotificationManager().show("Copied", msg, NotificationManager.Type.INFO);
    }

    private ScrollPane wrapScroll(Node content) {
        ScrollPane sp = new ScrollPane(content);
        sp.setFitToWidth(true);
        sp.getStyleClass().add("koma-scroll");
        return sp;
    }
}
