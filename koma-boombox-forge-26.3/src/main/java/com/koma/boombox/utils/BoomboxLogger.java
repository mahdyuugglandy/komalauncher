package com.koma.boombox.utils;

import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Lightweight logging facade decoupled from Minecraft classes for Forge/Fabric portability.
 */
public final class BoomboxLogger {
    private static final Logger LOGGER = Logger.getLogger("KOMA-Boombox");
    private static volatile boolean debugEnabled = false;

    private BoomboxLogger() {}

    public static void setDebugEnabled(boolean enabled) {
        debugEnabled = enabled;
    }

    public static boolean isDebugEnabled() {
        return debugEnabled;
    }

    public static void info(String msg) {
        LOGGER.info("[KOMA Boombox] " + msg);
    }

    public static void debug(String msg) {
        if (debugEnabled) {
            LOGGER.info("[KOMA Boombox][DEBUG] " + msg);
        }
    }

    public static void warn(String msg) {
        LOGGER.warning("[KOMA Boombox] " + msg);
    }

    public static void error(String msg, Throwable t) {
        LOGGER.log(Level.SEVERE, "[KOMA Boombox] " + msg, t);
    }
}
