package com.koma.launcher.app;

import com.koma.launcher.database.DatabaseManager;
import com.koma.launcher.database.repositories.SettingsRepository;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.services.LauncherService;
import com.koma.launcher.settings.SettingsManager;
import com.koma.launcher.settings.ThemeManager;
import com.koma.launcher.ui.notifications.NotificationManager;
import com.koma.launcher.utils.AppPaths;

import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class ApplicationContext implements AutoCloseable {

    private final AppPaths appPaths;
    private final LogManager logManager;
    private final DatabaseManager databaseManager;
    private final SettingsRepository settingsRepository;
    private final SettingsManager settingsManager;
    private final LauncherService launcherService;
    private final ThemeManager themeManager;
    private final NotificationManager notificationManager;
    private final ExecutorService backgroundExecutor;
    private final java.util.List<AutoCloseable> closeables = new java.util.concurrent.CopyOnWriteArrayList<>();

    private ApplicationContext(AppPaths appPaths) throws IOException {
        this.appPaths = appPaths;
        this.appPaths.ensureDirectories();

        this.logManager = new LogManager();
        this.databaseManager = new DatabaseManager(appPaths, logManager);
        this.databaseManager.initialize();

        this.settingsRepository = new SettingsRepository(databaseManager);
        this.settingsManager = new SettingsManager(settingsRepository, logManager);
        this.settingsManager.load();

        this.launcherService = new LauncherService(settingsRepository, appPaths, logManager);
        this.themeManager = new ThemeManager();
        this.notificationManager = new NotificationManager();
        this.backgroundExecutor = Executors.newVirtualThreadPerTaskExecutor();

        this.logManager.info("Lifecycle", "KOMA Launcher initialized cleanly");
    }

    public static ApplicationContext createDefault() throws IOException {
        return new ApplicationContext(new AppPaths());
    }

    public static ApplicationContext createForTests(AppPaths customPaths) throws IOException {
        return new ApplicationContext(customPaths);
    }

    public void registerCloseable(AutoCloseable resource) {
        if (resource != null) {
            closeables.add(resource);
        }
    }

    public AppPaths getAppPaths() {
        return appPaths;
    }

    public LogManager getLogManager() {
        return logManager;
    }

    public DatabaseManager getDatabaseManager() {
        return databaseManager;
    }

    public SettingsRepository getSettingsRepository() {
        return settingsRepository;
    }

    public SettingsManager getSettingsManager() {
        return settingsManager;
    }

    public LauncherService getLauncherService() {
        return launcherService;
    }

    public ThemeManager getThemeManager() {
        return themeManager;
    }

    public NotificationManager getNotificationManager() {
        return notificationManager;
    }

    public ExecutorService getBackgroundExecutor() {
        return backgroundExecutor;
    }

    @Override
    public void close() {
        for (AutoCloseable resource : closeables) {
            try {
                resource.close();
            } catch (Exception ignored) {
            }
        }
        settingsManager.save();
        launcherService.shutdown();
        backgroundExecutor.shutdownNow();
        databaseManager.close();
    }
}
