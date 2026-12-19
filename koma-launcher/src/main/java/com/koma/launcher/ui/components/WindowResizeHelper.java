package com.koma.launcher.ui.components;

import javafx.event.EventHandler;
import javafx.geometry.Rectangle2D;
import javafx.scene.Cursor;
import javafx.scene.Node;
import javafx.scene.Scene;
import javafx.scene.input.MouseEvent;
import javafx.stage.Screen;
import javafx.stage.Stage;

public final class WindowResizeHelper {

    private static final int BORDER = 6;

    private WindowResizeHelper() {
    }

    public static void enable(Stage stage, Scene scene, Node dragHeader, Runnable onBoundsChanged) {
        ResizeListener listener = new ResizeListener(stage, scene, onBoundsChanged);
        scene.addEventHandler(MouseEvent.MOUSE_MOVED, listener);
        scene.addEventHandler(MouseEvent.MOUSE_PRESSED, listener);
        scene.addEventHandler(MouseEvent.MOUSE_DRAGGED, listener);
        scene.addEventHandler(MouseEvent.MOUSE_RELEASED, listener);

        final double[] dragOffset = new double[2];
        dragHeader.setOnMousePressed(event -> {
            if (event.isPrimaryButtonDown() && !isMaximizedState(stage)) {
                dragOffset[0] = event.getSceneX();
                dragOffset[1] = event.getSceneY();
            }
        });
        dragHeader.setOnMouseDragged(event -> {
            if (event.isPrimaryButtonDown() && !isMaximizedState(stage)) {
                stage.setX(event.getScreenX() - dragOffset[0]);
                stage.setY(event.getScreenY() - dragOffset[1]);
                if (onBoundsChanged != null) {
                    onBoundsChanged.run();
                }
            }
        });
    }

    public static void toggleMaximize(Stage stage, double[] restoreBounds, boolean[] maximizedFlag) {
        if (maximizedFlag[0]) {
            maximizedFlag[0] = false;
            stage.setX(restoreBounds[0]);
            stage.setY(restoreBounds[1]);
            stage.setWidth(restoreBounds[2]);
            stage.setHeight(restoreBounds[3]);
        } else {
            restoreBounds[0] = stage.getX();
            restoreBounds[1] = stage.getY();
            restoreBounds[2] = stage.getWidth();
            restoreBounds[3] = stage.getHeight();
            maximizedFlag[0] = true;

            Rectangle2D visualBounds = Screen.getScreensForRectangle(
                stage.getX(), stage.getY(), stage.getWidth(), stage.getHeight()
            ).stream().findFirst().orElse(Screen.getPrimary()).getVisualBounds();

            stage.setX(visualBounds.getMinX());
            stage.setY(visualBounds.getMinY());
            stage.setWidth(visualBounds.getWidth());
            stage.setHeight(visualBounds.getHeight());
        }
    }

    private static boolean isMaximizedState(Stage stage) {
        return Boolean.TRUE.equals(stage.getProperties().get("koma.maximized"));
    }

    private static final class ResizeListener implements EventHandler<MouseEvent> {
        private final Stage stage;
        private final Scene scene;
        private final Runnable onBoundsChanged;
        private Cursor cursor = Cursor.DEFAULT;
        private double startX;
        private double startY;
        private double startStageX;
        private double startStageY;
        private double startStageW;
        private double startStageH;
        private boolean resizing;

        private ResizeListener(Stage stage, Scene scene, Runnable onBoundsChanged) {
            this.stage = stage;
            this.scene = scene;
            this.onBoundsChanged = onBoundsChanged;
        }

        @Override
        public void handle(MouseEvent event) {
            if (isMaximizedState(stage)) {
                scene.setCursor(Cursor.DEFAULT);
                return;
            }
            var type = event.getEventType();
            double mouseX = event.getSceneX();
            double mouseY = event.getSceneY();
            double sceneW = scene.getWidth();
            double sceneH = scene.getHeight();

            if (MouseEvent.MOUSE_MOVED.equals(type)) {
                boolean left = mouseX < BORDER;
                boolean right = mouseX > sceneW - BORDER;
                boolean top = mouseY < BORDER;
                boolean bottom = mouseY > sceneH - BORDER;

                if (left && top) cursor = Cursor.NW_RESIZE;
                else if (left && bottom) cursor = Cursor.SW_RESIZE;
                else if (right && top) cursor = Cursor.NE_RESIZE;
                else if (right && bottom) cursor = Cursor.SE_RESIZE;
                else if (left) cursor = Cursor.W_RESIZE;
                else if (right) cursor = Cursor.E_RESIZE;
                else if (top) cursor = Cursor.N_RESIZE;
                else if (bottom) cursor = Cursor.S_RESIZE;
                else cursor = Cursor.DEFAULT;

                scene.setCursor(cursor);
            } else if (MouseEvent.MOUSE_PRESSED.equals(type)) {
                if (!Cursor.DEFAULT.equals(cursor)) {
                    resizing = true;
                    startX = event.getScreenX();
                    startY = event.getScreenY();
                    startStageX = stage.getX();
                    startStageY = stage.getY();
                    startStageW = stage.getWidth();
                    startStageH = stage.getHeight();
                }
            } else if (MouseEvent.MOUSE_DRAGGED.equals(type) && resizing) {
                double dx = event.getScreenX() - startX;
                double dy = event.getScreenY() - startY;
                double minW = stage.getMinWidth() > 0 ? stage.getMinWidth() : 960;
                double minH = stage.getMinHeight() > 0 ? stage.getMinHeight() : 620;

                if (cursor == Cursor.E_RESIZE || cursor == Cursor.NE_RESIZE || cursor == Cursor.SE_RESIZE) {
                    stage.setWidth(Math.max(minW, startStageW + dx));
                }
                if (cursor == Cursor.S_RESIZE || cursor == Cursor.SE_RESIZE || cursor == Cursor.SW_RESIZE) {
                    stage.setHeight(Math.max(minH, startStageH + dy));
                }
                if (cursor == Cursor.W_RESIZE || cursor == Cursor.NW_RESIZE || cursor == Cursor.SW_RESIZE) {
                    double newW = Math.max(minW, startStageW - dx);
                    stage.setX(startStageX + (startStageW - newW));
                    stage.setWidth(newW);
                }
                if (cursor == Cursor.N_RESIZE || cursor == Cursor.NW_RESIZE || cursor == Cursor.NE_RESIZE) {
                    double newH = Math.max(minH, startStageH - dy);
                    stage.setY(startStageY + (startStageH - newH));
                    stage.setHeight(newH);
                }
                if (onBoundsChanged != null) {
                    onBoundsChanged.run();
                }
            } else if (MouseEvent.MOUSE_RELEASED.equals(type)) {
                resizing = false;
            }
        }
    }
}
