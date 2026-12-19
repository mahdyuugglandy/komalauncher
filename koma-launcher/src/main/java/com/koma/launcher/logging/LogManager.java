package com.koma.launcher.logging;

import javafx.application.Platform;
import javafx.collections.FXCollections;
import javafx.collections.ObservableList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.regex.Pattern;

public final class LogManager {

    public enum Level {
        DEBUG, INFO, WARN, ERROR
    }

    public record LogEntry(String timestamp, Level level, String source, String message) {
    }

    private static final int MAX_BUFFER_ENTRIES = 2000;
    private static final DateTimeFormatter TIME_FORMATTER =
        DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault());
    private static final Pattern TOKEN_REDACTION_PATTERN =
        Pattern.compile("(?i)(access_token|refresh_token|bearer|authorization|xsts|token)\\s*[:=]\\s*[^\\s,;]+");

    private final ObservableList<LogEntry> entries = FXCollections.observableArrayList();
    private final Logger rootLogger = LoggerFactory.getLogger("KOMA");

    public ObservableList<LogEntry> getEntries() {
        return entries;
    }

    public void info(String source, String message) {
        log(Level.INFO, source, message);
    }

    public void warn(String source, String message) {
        log(Level.WARN, source, message);
    }

    public void error(String source, String message, Throwable throwable) {
        String sanitized = sanitize(message);
        if (throwable != null) {
            rootLogger.error("[{}] {}", source, sanitized, throwable);
            appendEntry(Level.ERROR, source, sanitized + " (" + throwable.getClass().getSimpleName() + ")");
        } else {
            rootLogger.error("[{}] {}", source, sanitized);
            appendEntry(Level.ERROR, source, sanitized);
        }
    }

    public void debug(String source, String message) {
        log(Level.DEBUG, source, message);
    }

    public void log(Level level, String source, String message) {
        String sanitized = sanitize(message);
        switch (level) {
            case DEBUG -> rootLogger.debug("[{}] {}", source, sanitized);
            case INFO -> rootLogger.info("[{}] {}", source, sanitized);
            case WARN -> rootLogger.warn("[{}] {}", source, sanitized);
            case ERROR -> rootLogger.error("[{}] {}", source, sanitized);
        }
        appendEntry(level, source, sanitized);
    }

    private void appendEntry(Level level, String source, String message) {
        LogEntry entry = new LogEntry(TIME_FORMATTER.format(Instant.now()), level, source, message);
        Runnable appendTask = () -> {
            if (entries.size() >= MAX_BUFFER_ENTRIES) {
                entries.remove(0);
            }
            entries.add(entry);
        };
        if (Platform.isFxApplicationThread()) {
            appendTask.run();
        } else {
            try {
                Platform.runLater(appendTask);
            } catch (IllegalStateException ignored) {
                // JavaFX toolkit not started (e.g., unit tests)
                synchronized (entries) {
                    if (entries.size() >= MAX_BUFFER_ENTRIES) {
                        entries.remove(0);
                    }
                    entries.add(entry);
                }
            }
        }
    }

    public static String sanitize(String input) {
        if (input == null) {
            return "";
        }
        return TOKEN_REDACTION_PATTERN.matcher(input).replaceAll("$1=[REDACTED]");
    }
}
