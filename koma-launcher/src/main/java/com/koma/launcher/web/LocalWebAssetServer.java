package com.koma.launcher.web;

import com.koma.launcher.logging.LogManager;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Serves packaged React production assets from classpath:/web/ over a loopback-only
 * ephemeral port (127.0.0.1:0). Prevents jar:/file: ES-module CORS issues inside
 * JavaFX WebView while remaining 100% offline with zero dependency on Vite or Node.js.
 */
public final class LocalWebAssetServer implements AutoCloseable {

    private static final String RESOURCE_ROOT = "/web";
    private static final Map<String, String> MIME_TYPES = Map.ofEntries(
        Map.entry("html", "text/html; charset=utf-8"),
        Map.entry("htm", "text/html; charset=utf-8"),
        Map.entry("js", "application/javascript; charset=utf-8"),
        Map.entry("mjs", "application/javascript; charset=utf-8"),
        Map.entry("css", "text/css; charset=utf-8"),
        Map.entry("json", "application/json; charset=utf-8"),
        Map.entry("svg", "image/svg+xml"),
        Map.entry("png", "image/png"),
        Map.entry("jpg", "image/jpeg"),
        Map.entry("jpeg", "image/jpeg"),
        Map.entry("webp", "image/webp"),
        Map.entry("gif", "image/gif"),
        Map.entry("ico", "image/x-icon"),
        Map.entry("woff", "font/woff"),
        Map.entry("woff2", "font/woff2"),
        Map.entry("ttf", "font/ttf"),
        Map.entry("txt", "text/plain; charset=utf-8")
    );

    private final LogManager logManager;
    private HttpServer server;
    private int port = -1;

    public LocalWebAssetServer(LogManager logManager) {
        this.logManager = logManager;
    }

    public synchronized String start() throws IOException {
        if (server != null) {
            return getBaseUrl();
        }
        InetAddress loopbackAddr = InetAddress.getLoopbackAddress();
        IOException lastBindError = null;
        for (int candidate = 47210; candidate <= 47229; candidate++) {
            try {
                server = HttpServer.create(new InetSocketAddress(loopbackAddr, candidate), 0);
                break;
            } catch (IOException ex) {
                lastBindError = ex;
            }
        }
        if (server == null) {
            if (lastBindError != null) {
                logManager.warn("WebHost", "Preferred loopback ports busy; falling back to ephemeral port.");
            }
            server = HttpServer.create(new InetSocketAddress(loopbackAddr, 0), 0);
        }
        server.createContext("/", this::handleRequest);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
        this.port = server.getAddress().getPort();
        logManager.info("WebHost", "Embedded UI server bound strictly to " + getBaseUrl());
        return getBaseUrl();
    }

    public String getBaseUrl() {
        return "http://127.0.0.1:" + port + "/";
    }

    private void handleRequest(HttpExchange exchange) throws IOException {
        try {
            String method = exchange.getRequestMethod();
            if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
                sendPlain(exchange, 405, "Method Not Allowed");
                return;
            }

            String rawPath = exchange.getRequestURI().getRawPath();
            String decoded = URLDecoder.decode(rawPath == null ? "/" : rawPath, StandardCharsets.UTF_8);
            String safePath = sanitizePath(decoded);
            if (safePath == null) {
                sendPlain(exchange, 403, "Forbidden");
                return;
            }

            String resourcePath = RESOURCE_ROOT + safePath;
            byte[] payload = readClasspathResource(resourcePath);

            // Desktop WebView defaults to /launcher.html when dual-entry build is present
            if ("/index.html".equals(safePath)) {
                byte[] launcherHtml = readClasspathResource(RESOURCE_ROOT + "/launcher.html");
                if (launcherHtml != null) {
                    resourcePath = RESOURCE_ROOT + "/launcher.html";
                    payload = launcherHtml;
                }
            }

            // SPA fallback for client routes without file extensions
            if (payload == null && !hasFileExtension(safePath)) {
                byte[] launcherHtml = readClasspathResource(RESOURCE_ROOT + "/launcher.html");
                if (launcherHtml != null) {
                    resourcePath = RESOURCE_ROOT + "/launcher.html";
                    payload = launcherHtml;
                } else {
                    resourcePath = RESOURCE_ROOT + "/index.html";
                    payload = readClasspathResource(resourcePath);
                }
            }

            if (payload == null) {
                sendPlain(exchange, 404, "Not Found");
                return;
            }

            String mime = resolveMimeType(resourcePath);
            Headers headers = exchange.getResponseHeaders();
            headers.set("Content-Type", mime);
            headers.set("X-Content-Type-Options", "nosniff");
            headers.set("X-Frame-Options", "DENY");
            if (resourcePath.endsWith("/index.html") || resourcePath.endsWith("/launcher.html")) {
                headers.set("Cache-Control", "no-cache");
            } else {
                headers.set("Cache-Control", "public, max-age=3600");
            }

            if ("HEAD".equalsIgnoreCase(method)) {
                exchange.sendResponseHeaders(200, -1);
                return;
            }

            exchange.sendResponseHeaders(200, payload.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(payload);
            }
        } catch (Exception e) {
            logManager.error("WebHost", "Error serving embedded asset", e);
            try {
                sendPlain(exchange, 500, "Internal Server Error");
            } catch (IOException ignored) {
            }
        } finally {
            exchange.close();
        }
    }

    private byte[] readClasspathResource(String path) throws IOException {
        try (InputStream in = LocalWebAssetServer.class.getResourceAsStream(path)) {
            if (in == null) {
                return null;
            }
            return in.readAllBytes();
        }
    }

    private String sanitizePath(String path) {
        if (path == null || path.contains("\0") || path.contains("\\")) {
            return null;
        }
        String normalized = path.trim();
        if (normalized.isEmpty() || "/".equals(normalized)) {
            return "/index.html";
        }
        if (!normalized.startsWith("/")) {
            normalized = "/" + normalized;
        }
        String[] segments = normalized.split("/");
        StringBuilder out = new StringBuilder();
        for (String seg : segments) {
            if (seg.isEmpty() || ".".equals(seg)) {
                continue;
            }
            if ("..".equals(seg)) {
                return null;
            }
            out.append('/').append(seg);
        }
        return out.isEmpty() ? "/index.html" : out.toString();
    }

    private boolean hasFileExtension(String path) {
        int lastSlash = path.lastIndexOf('/');
        int lastDot = path.lastIndexOf('.');
        return lastDot > lastSlash;
    }

    private String resolveMimeType(String path) {
        int dot = path.lastIndexOf('.');
        if (dot < 0 || dot == path.length() - 1) {
            return "application/octet-stream";
        }
        String ext = path.substring(dot + 1).toLowerCase();
        return MIME_TYPES.getOrDefault(ext, "application/octet-stream");
    }

    private void sendPlain(HttpExchange exchange, int code, String message) throws IOException {
        byte[] bytes = message.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
        exchange.sendResponseHeaders(code, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    @Override
    public synchronized void close() {
        if (server != null) {
            server.stop(0);
            server = null;
            port = -1;
            logManager.info("WebHost", "Embedded UI server stopped");
        }
    }
}
