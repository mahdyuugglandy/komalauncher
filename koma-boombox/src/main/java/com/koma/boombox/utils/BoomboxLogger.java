package com.koma.boombox.utils;

import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Lightweight logging facade decoupled from Minecraft classes for future version portability.
 */
public final class BoomboxLogger {
    private static final Logger LOGGER = Logger.getLogger("KOMA-Boombox");

    private BoomboxLogger() {}

    public static void info(String msg) {
        LOGGER.info("[KOMA Boombox] " + msg);
    }

    public static void warn(String msg) {
        LOGGER.warning("[KOMA Boombox] " + msg);
    }

    public static void error(String msg, Throwable t) {
        LOGGER.log(Level.SEVERE, "[KOMA Boombox] " + msg, t);
    }
}
