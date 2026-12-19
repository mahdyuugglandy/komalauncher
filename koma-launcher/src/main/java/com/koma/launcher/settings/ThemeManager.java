package com.koma.launcher.settings;

import com.koma.launcher.models.LauncherSettings;
import javafx.scene.Scene;

public final class ThemeManager {

    private static final String BASE_STYLESHEET = "/css/koma-theme.css";

    public void applyTheme(Scene scene, LauncherSettings settings) {
        if (scene == null || settings == null) {
            return;
        }
        var cssUrl = getClass().getResource(BASE_STYLESHEET);
        if (cssUrl != null) {
            String external = cssUrl.toExternalForm();
            if (!scene.getStylesheets().contains(external)) {
                scene.getStylesheets().add(external);
            }
        }
        if (scene.getRoot() != null) {
            String accent = settings.getAccentColorHex();
            String secondary = settings.getSecondaryColorHex();
            scene.getRoot().setStyle(String.format(
                "-koma-accent: %s; -koma-royal: %s;",
                accent,
                secondary
            ));
        }
    }
}
