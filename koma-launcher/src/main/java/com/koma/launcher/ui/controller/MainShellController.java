package com.koma.launcher.ui.controller;

import com.koma.launcher.app.ApplicationContext;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.ui.components.KomaLogoView;
import com.koma.launcher.ui.components.WindowResizeHelper;
import com.koma.launcher.ui.notifications.NotificationManager;
import com.koma.launcher.web.KomaWebBridge;
import com.koma.launcher.web.LocalWebAssetServer;
import javafx.application.Platform;
import javafx.concurrent.Worker;
import javafx.fxml.FXML;
import javafx.scene.control.Button;
import javafx.scene.layout.HBox;
import javafx.scene.layout.StackPane;
import javafx.scene.layout.VBox;
import javafx.scene.paint.Color;
import javafx.scene.web.WebEngine;
import javafx.scene.web.WebView;
import javafx.stage.Stage;
import netscape.javascript.JSObject;

import java.io.IOException;

public final class MainShellController {

    @FXML private HBox titleBar;
    @FXML private StackPane titleLogoSlot;
    @FXML private Button minimizeButton;
    @FXML private Button maximizeButton;
    @FXML private Button closeButton;

    @FXML private StackPane contentHost;
    @FXML private WebView webView;
    @FXML private VBox notificationContainer;

    private ApplicationContext context;
    private Stage stage;
    private LocalWebAssetServer assetServer;
    // Keep a strong reference so GC never reclaims the JSObject bridge member
    private KomaWebBridge webBridge;

    private final double[] restoreBounds = new double[4];
    private final boolean[] maximizedFlag = new boolean[1];

    public void initializeShell(ApplicationContext context, Stage stage) {
        this.context = context;
        this.stage = stage;

        context.getNotificationManager().attachContainer(notificationContainer);
        titleLogoSlot.getChildren().setAll(new KomaLogoView(18));

        wireTitleBarControls();

        LauncherSettings settings = context.getSettingsManager().getSettings();
        if (settings.getWindowBounds().isMaximized()) {
            maximizedFlag[0] = true;
            stage.getProperties().put("koma.maximized", true);
            maximizeButton.setText("❐");
        }

        setupEmbeddedReactWebView();
    }

    private void setupEmbeddedReactWebView() {
        webView.setContextMenuEnabled(false);
        webView.setPageFill(Color.web("#09090D"));

        WebEngine engine = webView.getEngine();
        engine.setJavaScriptEnabled(true);

        this.webBridge = new KomaWebBridge(
            context,
            () -> stage.setIconified(true),
            this::handleToggleMaximize,
            Platform::exit,
            () -> stage.setFullScreen(!stage.isFullScreen()),
            script -> Platform.runLater(() -> {
                try {
                    engine.executeScript(script);
                } catch (Exception ignored) {
                }
            })
        );

        engine.getLoadWorker().stateProperty().addListener((obs, oldState, newState) -> {
            if (newState == Worker.State.SUCCEEDED) {
                injectBridge(engine);
            } else if (newState == Worker.State.FAILED) {
                Throwable ex = engine.getLoadWorker().getException();
                context.getLogManager().error("WebView", "Failed to load embedded React UI", ex);
                context.getNotificationManager().show(
                    "UI Load Error",
                    "Could not load packaged React assets from /web/index.html.",
                    NotificationManager.Type.ERROR
                );
            }
        });

        try {
            this.assetServer = new LocalWebAssetServer(context.getLogManager());
            context.registerCloseable(this.assetServer);
            String url = this.assetServer.start();
            engine.load(url);
        } catch (IOException e) {
            context.getLogManager().error("WebView", "Failed to start embedded asset server", e);
            engine.loadContent(
                "<html><body style='background:#09090D;color:#F8FAFC;font-family:sans-serif;padding:40px;'>"
                + "<h2>KOMA Launcher failed to start local UI host</h2>"
                + "<p>Check logs in " + context.getAppPaths().getLogsDirectory() + "</p>"
                + "</body></html>"
            );
        }
    }

    private void injectBridge(WebEngine engine) {
        try {
            JSObject window = (JSObject) engine.executeScript("window");
            window.setMember("komaBridge", webBridge);
            engine.executeScript(
                "window.__KOMA_DESKTOP__ = true;"
                + "window.dispatchEvent(new Event('koma-bridge-ready'));"
            );
            context.getLogManager().info("WebBridge", "Injected window.komaBridge into JavaFX WebEngine");
        } catch (Exception e) {
            context.getLogManager().error("WebBridge", "Failed to inject JavaScript bridge", e);
        }
    }

    public HBox getTitleBar() {
        return titleBar;
    }

    private void wireTitleBarControls() {
        minimizeButton.setOnAction(e -> stage.setIconified(true));
        maximizeButton.setOnAction(e -> handleToggleMaximize());
        closeButton.setOnAction(e -> Platform.exit());
        titleBar.setOnMouseClicked(event -> {
            if (event.getClickCount() == 2) {
                handleToggleMaximize();
            }
        });
    }

    private void handleToggleMaximize() {
        WindowResizeHelper.toggleMaximize(stage, restoreBounds, maximizedFlag);
        stage.getProperties().put("koma.maximized", maximizedFlag[0]);
        maximizeButton.setText(maximizedFlag[0] ? "❐" : "□");
        context.getSettingsManager().getSettings().getWindowBounds().setMaximized(maximizedFlag[0]);
        context.getSettingsManager().save();
    }
}
