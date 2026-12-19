package com.koma.launcher.database;

import com.koma.launcher.logging.LogManager;
import com.koma.launcher.utils.AppPaths;

import java.nio.file.Files;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;

public final class DatabaseManager implements AutoCloseable {

    private final AppPaths appPaths;
    private final LogManager logManager;
    private Connection connection;

    public DatabaseManager(AppPaths appPaths, LogManager logManager) {
        this.appPaths = appPaths;
        this.logManager = logManager;
    }

    public synchronized void initialize() {
        try {
            Files.createDirectories(appPaths.getDatabaseDirectory());
            String jdbcUrl = "jdbc:sqlite:" + appPaths.getDatabaseFile().toAbsolutePath();
            connection = DriverManager.getConnection(jdbcUrl);
            try (Statement stmt = connection.createStatement()) {
                stmt.execute("PRAGMA journal_mode=WAL;");
                stmt.execute("PRAGMA foreign_keys=ON;");
                stmt.execute("PRAGMA synchronous=NORMAL;");
            }
            migrateSchema();
            logManager.info("Database", "SQLite initialized at " + appPaths.getDatabaseFile());
        } catch (Exception e) {
            throw new IllegalStateException("Failed to initialize KOMA SQLite database", e);
        }
    }

    private void migrateSchema() throws SQLException {
        try (Statement stmt = connection.createStatement()) {
            stmt.execute("""
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                """);

            stmt.execute("""
                CREATE TABLE IF NOT EXISTS accounts (
                    id TEXT PRIMARY KEY,
                    uuid TEXT NOT NULL UNIQUE,
                    username TEXT NOT NULL,
                    account_type TEXT NOT NULL,
                    avatar_url TEXT,
                    active INTEGER NOT NULL DEFAULT 0,
                    last_authenticated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                """);

            stmt.execute("""
                CREATE TABLE IF NOT EXISTS java_runtimes (
                    id TEXT PRIMARY KEY,
                    executable_path TEXT NOT NULL UNIQUE,
                    version TEXT NOT NULL,
                    major_version INTEGER NOT NULL,
                    vendor TEXT NOT NULL,
                    architecture TEXT NOT NULL,
                    managed INTEGER NOT NULL DEFAULT 0,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    discovered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                """);

            stmt.execute("""
                CREATE TABLE IF NOT EXISTS installations (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT,
                    minecraft_version TEXT NOT NULL,
                    loader_type TEXT NOT NULL DEFAULT 'VANILLA',
                    loader_version TEXT,
                    game_directory TEXT NOT NULL,
                    java_runtime_id TEXT,
                    min_memory_mb INTEGER NOT NULL DEFAULT 1024,
                    max_memory_mb INTEGER NOT NULL DEFAULT 4096,
                    jvm_args TEXT,
                    game_args TEXT,
                    icon_key TEXT,
                    last_played TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                """);

            stmt.execute("""
                CREATE TABLE IF NOT EXISTS download_history (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    source_url TEXT NOT NULL,
                    target_path TEXT NOT NULL,
                    expected_hash TEXT,
                    hash_algorithm TEXT,
                    total_bytes INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL,
                    error_message TEXT,
                    completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                """);

            stmt.execute("""
                CREATE TABLE IF NOT EXISTS servers (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    address TEXT NOT NULL,
                    group_name TEXT NOT NULL DEFAULT 'Default',
                    description TEXT,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                """);

            stmt.execute("""
                CREATE TABLE IF NOT EXISTS skins (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    model_type TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    sha256 TEXT NOT NULL,
                    active INTEGER NOT NULL DEFAULT 0,
                    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                """);
        }
    }

    public synchronized Connection getConnection() throws SQLException {
        if (connection == null || connection.isClosed()) {
            initialize();
        }
        return connection;
    }

    @Override
    public synchronized void close() {
        if (connection != null) {
            try {
                connection.close();
                logManager.info("Database", "SQLite connection closed cleanly");
            } catch (SQLException e) {
                logManager.error("Database", "Failed to close SQLite connection", e);
            }
        }
    }
}
