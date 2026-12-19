package com.koma.launcher.ui.notifications;

import javafx.animation.FadeTransition;
import javafx.animation.PauseTransition;
import javafx.animation.SequentialTransition;
import javafx.animation.TranslateTransition;
import javafx.application.Platform;
import javafx.geometry.Insets;
import javafx.geometry.Pos;
import javafx.scene.control.Button;
import javafx.scene.control.Label;
import javafx.scene.layout.HBox;
import javafx.scene.layout.Priority;
import javafx.scene.layout.VBox;
import javafx.util.Duration;

public final class NotificationManager {

    public enum Type {
        INFO("notification-info"),
        SUCCESS("notification-success"),
        WARNING("notification-warning"),
        ERROR("notification-error");

        private final String styleClass;

        Type(String styleClass) {
            this.styleClass = styleClass;
        }

        public String getStyleClass() {
            return styleClass;
        }
    }

    private VBox container;

    public void attachContainer(VBox container) {
        this.container = container;
    }

    public void show(String title, String message, Type type) {
        if (container == null) {
            return;
        }
        Runnable task = () -> renderToast(title, message, type);
        if (Platform.isFxApplicationThread()) {
            task.run();
        } else {
            Platform.runLater(task);
        }
    }

    private void renderToast(String title, String message, Type type) {
        HBox card = new HBox(12);
        card.setAlignment(Pos.CENTER_LEFT);
        card.setPadding(new Insets(12, 14, 12, 14));
        card.setMaxWidth(340);
        card.getStyleClass().addAll("koma-notification", type.getStyleClass());

        VBox textBox = new VBox(3);
        HBox.setHgrow(textBox, Priority.ALWAYS);

        Label titleLabel = new Label(title);
        titleLabel.getStyleClass().add("koma-notification-title");
        titleLabel.setWrapText(true);

        Label messageLabel = new Label(message);
        messageLabel.getStyleClass().add("koma-notification-message");
        messageLabel.setWrapText(true);

        textBox.getChildren().addAll(titleLabel, messageLabel);

        Button dismissBtn = new Button("×");
        dismissBtn.getStyleClass().add("koma-notification-dismiss");
        dismissBtn.setOnAction(e -> removeCard(card));

        card.getChildren().addAll(textBox, dismissBtn);
        card.setOpacity(0);
        card.setTranslateX(24);
        container.getChildren().add(0, card);

        FadeTransition fadeIn = new FadeTransition(Duration.millis(180), card);
        fadeIn.setFromValue(0);
        fadeIn.setToValue(1);

        TranslateTransition slideIn = new TranslateTransition(Duration.millis(180), card);
        slideIn.setFromX(24);
        slideIn.setToX(0);

        fadeIn.play();
        slideIn.play();

        PauseTransition pause = new PauseTransition(Duration.seconds(4.5));
        FadeTransition fadeOut = new FadeTransition(Duration.millis(220), card);
        fadeOut.setFromValue(1);
        fadeOut.setToValue(0);
        fadeOut.setOnFinished(e -> container.getChildren().remove(card));

        SequentialTransition autoDismiss = new SequentialTransition(pause, fadeOut);
        autoDismiss.play();
    }

    private void removeCard(HBox card) {
        FadeTransition fadeOut = new FadeTransition(Duration.millis(140), card);
        fadeOut.setToValue(0);
        fadeOut.setOnFinished(e -> container.getChildren().remove(card));
        fadeOut.play();
    }
}
