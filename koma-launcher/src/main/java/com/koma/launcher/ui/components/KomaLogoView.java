package com.koma.launcher.ui.components;

import javafx.scene.Group;
import javafx.scene.paint.Color;
import javafx.scene.paint.CycleMethod;
import javafx.scene.paint.LinearGradient;
import javafx.scene.paint.Stop;
import javafx.scene.shape.Polygon;
import javafx.scene.shape.Rectangle;
import javafx.scene.shape.SVGPath;

public final class KomaLogoView extends Group {

    public KomaLogoView(double size) {
        double scale = size / 32.0;

        Rectangle badge = new Rectangle(0, 0, 32, 32);
        badge.setArcWidth(8);
        badge.setArcHeight(8);
        badge.setFill(new LinearGradient(
            0, 0, 1, 1, true, CycleMethod.NO_CYCLE,
            new Stop(0, Color.web("#5B21B6")),
            new Stop(1, Color.web("#A855F7"))
        ));

        SVGPath kMark = new SVGPath();
        kMark.setContent("M 9 7 L 13 7 L 13 14.5 L 20 7 L 24.5 7 L 16.8 15.6 L 24.8 25 L 20 25 L 13 17 L 13 25 L 9 25 Z");
        kMark.setFill(Color.web("#F8FAFC"));

        Polygon facet = new Polygon(
            23.0, 4.0,
            28.0, 4.0,
            28.0, 9.0
        );
        facet.setFill(Color.web("#E9D5FF", 0.35));

        getChildren().addAll(badge, kMark, facet);
        setScaleX(scale);
        setScaleY(scale);
    }
}
