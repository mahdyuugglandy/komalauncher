package com.koma.launcher.settings;

import com.koma.launcher.database.repositories.SettingsRepository;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherSettings;
import com.koma.launcher.utils.JsonUtils;

import java.util.Optional;

public final class SettingsManager {

    private static final String SETTINGS_KEY = "launcher.settings.v1";

    private final SettingsRepository repository;
    private final LogManager logManager;
    private LauncherSettings currentSettings;

    public SettingsManager(SettingsRepository repository, LogManager logManager) {
        this.repository = repository;
        this.logManager = logManager;
        this.currentSettings = new LauncherSettings();
    }

    public synchronized LauncherSettings load() {
        try {
            Optional<String> raw = repository.findValue(SETTINGS_KEY);
            if (raw.isPresent() && !raw.get().isBlank()) {
                LauncherSettings parsed = JsonUtils.fromJson(raw.get(), LauncherSettings.class);
                this.currentSettings = parsed != null ? parsed : new LauncherSettings();
                logManager.info("Settings", "Loaded persisted launcher settings");
            } else {
                this.currentSettings = new LauncherSettings();
                save();
                logManager.info("Settings", "Initialized default launcher settings");
            }
        } catch (Exception e) {
            logManager.warn("Settings", "Corrupted or unreadable settings detected; restoring safe defaults");
            this.currentSettings = new LauncherSettings();
            save();
        }
        return currentSettings;
    }

    public synchronized LauncherSettings getSettings() {
        return currentSettings;
    }

    public synchronized void save() {
        try {
            String json = JsonUtils.toJson(currentSettings);
            repository.upsertValue(SETTINGS_KEY, json);
        } catch (Exception e) {
            logManager.error("Settings", "Failed to save launcher settings", e);
        }
    }

    public synchronized void resetToDefaults() {
        this.currentSettings = new LauncherSettings();
        save();
        logManager.info("Settings", "Reset launcher settings to defaults");
    }
}
