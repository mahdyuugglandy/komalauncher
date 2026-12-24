package com.koma.launcher.app;

import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.models.WindowBounds;
import com.koma.launcher.ui.components.WindowResizeHelper;
import com.koma.launcher.ui.controller.MainShellController;
import javafx.application.Application;
import javafx.fxml.FXMLLoader;
import javafx.geometry.Rectangle2D;
import javafx.scene.Parent;
import javafx.scene.Scene;
import javafx.scene.input.KeyCode;
import javafx.scene.input.KeyEvent;
import javafx.stage.Screen;
import javafx.stage.Stage;
import javafx.stage.StageStyle;

import java.io.IOException;

public final class LauncherApplication extends Application {

    private ApplicationContext context;

    public static void launchApp(String[] args) {
        launch(LauncherApplication.class, args);
    }

    @Override
    public void init() throws Exception {
        this.context = ApplicationContext.createDefault();
    }

    @Override
    public void start(Stage primaryStage) throws IOException {
        FXMLLoader loader = new FXMLLoader(getClass().getResource("/fxml/main_shell.fxml"));
        Parent root = loader.load();
        MainShellController controller = loader.getController();

        LauncherSettings settings = context.getSettingsManager().getSettings();
        WindowBounds bounds = settings.getWindowBounds();

        Scene scene = new Scene(root, bounds.getWidth(), bounds.getHeight());
        context.getThemeManager().applyTheme(scene, settings);

        primaryStage.initStyle(StageStyle.UNDECORATED);
        primaryStage.setTitle("KOMA Launcher");
        try (java.io.InputStream iconStream = getClass().getResourceAsStream("/icons/koma-icon.png")) {
            if (iconStream != null) {
                primaryStage.getIcons().add(new javafx.scene.image.Image(iconStream));
            }
        } catch (Exception ignored) {
        }
        primaryStage.setMinWidth(960);
        primaryStage.setMinHeight(620);
        primaryStage.setScene(scene);

        restoreWindowBounds(primaryStage, bounds);

        controller.initializeShell(context, primaryStage);
        WindowResizeHelper.enable(
            primaryStage,
            scene,
            controller.getTitleBar(),
            () -> persistWindowBounds(primaryStage)
        );

        scene.addEventFilter(KeyEvent.KEY_PRESSED, event -> {
            if (event.getCode() == KeyCode.F11) {
                primaryStage.setFullScreen(!primaryStage.isFullScreen());
                event.consume();
            }
        });

        primaryStage.xProperty().addListener((obs, o, n) -> persistWindowBounds(primaryStage));
        primaryStage.yProperty().addListener((obs, o, n) -> persistWindowBounds(primaryStage));
        primaryStage.widthProperty().addListener((obs, o, n) -> persistWindowBounds(primaryStage));
        primaryStage.heightProperty().addListener((obs, o, n) -> persistWindowBounds(primaryStage));

        primaryStage.show();
    }

    private void restoreWindowBounds(Stage stage, WindowBounds bounds) {
        stage.setWidth(bounds.getWidth());
        stage.setHeight(bounds.getHeight());

        if (bounds.isMaximized()) {
            Rectangle2D visual = Screen.getPrimary().getVisualBounds();
            stage.setX(visual.getMinX());
            stage.setY(visual.getMinY());
            stage.setWidth(visual.getWidth());
            stage.setHeight(visual.getHeight());
            return;
        }

        if (bounds.hasValidPosition()) {
            boolean visibleOnAnyScreen = Screen.getScreens().stream()
                .map(Screen::getVisualBounds)
                .anyMatch(screen -> screen.intersects(bounds.getX(), bounds.getY(), 200, 120));
            if (visibleOnAnyScreen) {
                stage.setX(bounds.getX());
                stage.setY(bounds.getY());
                return;
            }
        }
        stage.centerOnScreen();
    }

    private void persistWindowBounds(Stage stage) {
        if (context == null || stage.isFullScreen() || stage.isIconified()) {
            return;
        }
        if (Boolean.TRUE.equals(stage.getProperties().get("koma.maximized"))) {
            return;
        }
        WindowBounds bounds = context.getSettingsManager().getSettings().getWindowBounds();
        bounds.setX(stage.getX());
        bounds.setY(stage.getY());
        bounds.setWidth(stage.getWidth());
        bounds.setHeight(stage.getHeight());
    }

    @Override
    public void stop() {
        if (context != null) {
            context.close();
        }
    }
}
