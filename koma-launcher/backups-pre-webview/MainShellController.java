package com.koma.launcher.ui.controller;

import com.koma.launcher.app.ApplicationContext;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.models.NavigationSection;
import com.koma.launcher.ui.components.KomaLogoView;
import com.koma.launcher.ui.components.WindowResizeHelper;
import com.koma.launcher.ui.views.SectionViewRegistry;
import javafx.animation.Interpolator;
import javafx.animation.KeyFrame;
import javafx.animation.KeyValue;
import javafx.animation.Timeline;
import javafx.application.Platform;
import javafx.fxml.FXML;
import javafx.geometry.Pos;
import javafx.scene.Node;
import javafx.scene.control.Button;
import javafx.scene.control.ContentDisplay;
import javafx.scene.control.Label;
import javafx.scene.control.Tooltip;
import javafx.scene.effect.GaussianBlur;
import javafx.scene.image.Image;
import javafx.scene.image.ImageView;
import javafx.scene.layout.HBox;
import javafx.scene.layout.StackPane;
import javafx.scene.layout.VBox;
import javafx.scene.shape.Rectangle;
import javafx.stage.Stage;
import javafx.util.Duration;

import java.io.File;
import java.util.EnumMap;
import java.util.Map;

public final class MainShellController {

    private static final double SIDEBAR_EXPANDED_WIDTH = 232.0;
    private static final double SIDEBAR_COLLAPSED_WIDTH = 68.0;

    @FXML private ImageView ambientBgView;
    @FXML private HBox titleBar;
    @FXML private StackPane titleLogoSlot;
    @FXML private Label titleSectionLabel;
    @FXML private Button sidebarToggleButton;
    @FXML private Button minimizeButton;
    @FXML private Button maximizeButton;
    @FXML private Button closeButton;

    @FXML private VBox sidebarContainer;
    @FXML private VBox navButtonsContainer;
    @FXML private HBox accountFooter;
    @FXML private StackPane contentHost;
    @FXML private VBox notificationContainer;

    private ApplicationContext context;
    private Stage stage;
    private SectionViewRegistry viewRegistry;
    private final Map<NavigationSection, Button> navButtons = new EnumMap<>(NavigationSection.class);
    private boolean sidebarCollapsed = false;

    private final double[] restoreBounds = new double[4];
    private final boolean[] maximizedFlag = new boolean[1];

    public void initializeShell(ApplicationContext context, Stage stage) {
        this.context = context;
        this.stage = stage;
        this.viewRegistry = new SectionViewRegistry(context, this::navigateTo, this::refreshAmbientBackground, this::refreshAccountFooter);

        context.getNotificationManager().attachContainer(notificationContainer);
        titleLogoSlot.getChildren().setAll(new KomaLogoView(22));

        ambientBgView.fitWidthProperty().bind(stage.widthProperty());
        ambientBgView.fitHeightProperty().bind(stage.heightProperty());
        ambientBgView.setEffect(new GaussianBlur(32));
        refreshAmbientBackground();

        buildSidebarNavigation();
        refreshAccountFooter();
        wireTitleBarControls();

        LauncherSettings settings = context.getSettingsManager().getSettings();
        this.sidebarCollapsed = settings.isSidebarCollapsed();
        applySidebarWidthImmediate(sidebarCollapsed);

        NavigationSection initialSection = NavigationSection.fromId(settings.getLastSelectedSection());
        navigateTo(initialSection);

        if (settings.getWindowBounds().isMaximized()) {
            maximizedFlag[0] = true;
            stage.getProperties().put("koma.maximized", true);
            maximizeButton.setText("❐");
        }
    }

    public void refreshAmbientBackground() {
        LauncherSettings s = context.getSettingsManager().getSettings();
        Image img = loadBackgroundImage(s);
        if (img != null) {
            ambientBgView.setImage(img);
        }
        if (contentHost.getScene() != null) {
            context.getThemeManager().applyTheme(contentHost.getScene(), s);
        }
    }

    public void refreshAccountFooter() {
        accountFooter.getChildren().clear();
        LauncherData.AccountProfile acc = context.getLauncherService().getActiveAccount();

        ImageView avatar = new ImageView();
        var url = getClass().getResource("/images/avatar_default.jpg");
        if (url != null) {
            avatar.setImage(new Image(url.toExternalForm(), 64, 64, true, true));
        }
        avatar.setFitWidth(32);
        avatar.setFitHeight(32);
        Rectangle clip = new Rectangle(32, 32);
        clip.setArcWidth(8);
        clip.setArcHeight(8);
        avatar.setClip(clip);

        accountFooter.getChildren().add(avatar);
        if (!sidebarCollapsed) {
            VBox meta = new VBox(1);
            Label name = new Label(acc.username);
            name.setStyle("-fx-text-fill: #F8FAFC; -fx-font-size: 12px; -fx-font-weight: bold;");
            Label type = new Label(acc.type);
            type.setStyle("-fx-text-fill: #94A3B8; -fx-font-size: 11px;");
            meta.getChildren().addAll(name, type);
            accountFooter.getChildren().add(meta);
            accountFooter.setAlignment(Pos.CENTER_LEFT);
        } else {
            accountFooter.setAlignment(Pos.CENTER);
        }
        accountFooter.setOnMouseClicked(e -> navigateTo(NavigationSection.ACCOUNTS));
    }

    private Image loadBackgroundImage(LauncherSettings s) {
        try {
            if (s.getCustomBackgroundPath() != null && !s.getCustomBackgroundPath().isBlank()) {
                File f = new File(s.getCustomBackgroundPath());
                if (f.isFile()) return new Image(f.toURI().toString(), 1280, 720, true, true);
            }
            var url = getClass().getResource("/images/" + s.getBackgroundId() + ".jpg");
            if (url != null) return new Image(url.toExternalForm(), 1280, 720, true, true);
        } catch (Exception ignored) {
        }
        var fallback = getClass().getResource("/images/hero_amethyst.jpg");
        return fallback != null ? new Image(fallback.toExternalForm(), 1280, 720, true, true) : null;
    }

    public HBox getTitleBar() {
        return titleBar;
    }

    private void buildSidebarNavigation() {
        navButtonsContainer.getChildren().clear();
        navButtons.clear();

        for (NavigationSection section : NavigationSection.values()) {
            Button btn = new Button(section.getTitle());
            btn.getStyleClass().add("koma-nav-button");
            btn.setMaxWidth(Double.MAX_VALUE);
            btn.setAlignment(Pos.CENTER_LEFT);
            btn.setContentDisplay(ContentDisplay.LEFT);
            btn.setGraphicTextGap(11);

            Label badge = new Label(resolveGlyph(section));
            badge.getStyleClass().add("koma-nav-glyph");
            btn.setGraphic(badge);

            Tooltip.install(btn, new Tooltip(section.getTitle() + " — " + section.getSubtitle()));
            btn.setOnAction(e -> navigateTo(section));

            navButtons.put(section, btn);
            navButtonsContainer.getChildren().add(btn);
        }
    }

    private void wireTitleBarControls() {
        sidebarToggleButton.setOnAction(e -> toggleSidebar());
        minimizeButton.setOnAction(e -> stage.setIconified(true));
        maximizeButton.setOnAction(e -> handleToggleMaximize());
        closeButton.setOnAction(e -> Platform.exit());
        titleBar.setOnMouseClicked(event -> {
            if (event.getClickCount() == 2) handleToggleMaximize();
        });
    }

    private void handleToggleMaximize() {
        WindowResizeHelper.toggleMaximize(stage, restoreBounds, maximizedFlag);
        stage.getProperties().put("koma.maximized", maximizedFlag[0]);
        maximizeButton.setText(maximizedFlag[0] ? "❐" : "□");
        context.getSettingsManager().getSettings().getWindowBounds().setMaximized(maximizedFlag[0]);
        context.getSettingsManager().save();
    }

    private void toggleSidebar() {
        sidebarCollapsed = !sidebarCollapsed;
        context.getSettingsManager().getSettings().setSidebarCollapsed(sidebarCollapsed);
        context.getSettingsManager().save();

        double targetWidth = sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH;
        Timeline timeline = new Timeline(
            new KeyFrame(Duration.millis(180),
                new KeyValue(sidebarContainer.prefWidthProperty(), targetWidth, Interpolator.EASE_BOTH),
                new KeyValue(sidebarContainer.minWidthProperty(), targetWidth, Interpolator.EASE_BOTH),
                new KeyValue(sidebarContainer.maxWidthProperty(), targetWidth, Interpolator.EASE_BOTH)
            )
        );
        timeline.play();
        updateNavButtonDisplay();
        refreshAccountFooter();
    }

    private void applySidebarWidthImmediate(boolean collapsed) {
        double width = collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH;
        sidebarContainer.setPrefWidth(width);
        sidebarContainer.setMinWidth(width);
        sidebarContainer.setMaxWidth(width);
        updateNavButtonDisplay();
    }

    private void updateNavButtonDisplay() {
        for (Map.Entry<NavigationSection, Button> entry : navButtons.entrySet()) {
            Button btn = entry.getValue();
            if (sidebarCollapsed) {
                btn.setText("");
                btn.setAlignment(Pos.CENTER);
            } else {
                btn.setText(entry.getKey().getTitle());
                btn.setAlignment(Pos.CENTER_LEFT);
            }
        }
        sidebarToggleButton.setText(sidebarCollapsed ? "»" : "«");
    }

    public void navigateTo(NavigationSection section) {
        for (Map.Entry<NavigationSection, Button> entry : navButtons.entrySet()) {
            Button btn = entry.getValue();
            btn.getStyleClass().remove("koma-nav-active");
            if (entry.getKey() == section) {
                btn.getStyleClass().add("koma-nav-active");
            }
        }
        titleSectionLabel.setText(section.getTitle());
        Node view = viewRegistry.createView(section);
        contentHost.getChildren().setAll(view);

        context.getSettingsManager().getSettings().setLastSelectedSection(section.getId());
        context.getSettingsManager().save();
    }

    private static String resolveGlyph(NavigationSection section) {
        return switch (section) {
            case HOME -> "⌂";
            case PLAY -> "▶";
            case INSTALLATIONS -> "▣";
            case VERSIONS -> "◈";
            case MODS -> "❖";
            case MODPACKS -> "▤";
            case RESOURCE_PACKS -> "◫";
            case SHADER_PACKS -> "✦";
            case WORLDS -> "◎";
            case SERVERS -> "☍";
            case SKINS -> "♟";
            case ACCOUNTS -> "◉";
            case JAVA_MANAGER -> "☕";
            case DOWNLOADS -> "⬇";
            case NEWS -> "▤";
            case SETTINGS -> "⚙";
            case ABOUT -> "ⓘ";
        };
    }
}
