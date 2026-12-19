package com.koma.launcher.utils;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.function.Predicate;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

public final class FileUtils {

    private static final int MAX_ZIP_ENTRIES = 25_000;
    private static final long DEFAULT_MAX_EXTRACT_BYTES = 2L * 1024 * 1024 * 1024; // 2 GB

    private FileUtils() {
    }

    public static Path resolveSafe(Path baseDir, String relativePath) {
        if (baseDir == null) {
            throw new IllegalArgumentException("Base directory must not be null");
        }
        if (relativePath == null || relativePath.isBlank()) {
            throw new IllegalArgumentException("Relative path must not be blank");
        }
        Path normalizedBase = baseDir.toAbsolutePath().normalize();
        Path resolved = normalizedBase.resolve(relativePath).normalize();
        if (!resolved.startsWith(normalizedBase)) {
            throw new SecurityException("Blocked path traversal attempt: " + relativePath);
        }
        return resolved;
    }

    public static String sanitizeFilename(String name) {
        if (name == null || name.isBlank()) {
            return "unnamed";
        }
        String sanitized = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (sanitized.equals(".") || sanitized.equals("..") || sanitized.isBlank()) {
            return "unnamed";
        }
        return sanitized;
    }

    public static void writeStringAtomic(Path target, String content) throws IOException {
        Path parent = target.toAbsolutePath().normalize().getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        Path tempFile = Files.createTempFile(parent, "koma-", ".tmp");
        try {
            Files.writeString(tempFile, content);
            moveAtomic(tempFile, target);
        } finally {
            Files.deleteIfExists(tempFile);
        }
    }

    public static void moveAtomic(Path source, Path target) throws IOException {
        Path parent = target.toAbsolutePath().normalize().getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        IOException lastError = null;
        for (int attempt = 1; attempt <= 5; attempt++) {
            try {
                try {
                    Files.move(source, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                } catch (AtomicMoveNotSupportedException ex) {
                    Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
                }
                return;
            } catch (IOException ex) {
                lastError = ex;
                if (attempt < 5) {
                    try {
                        Thread.sleep(60L * attempt);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        throw ex;
                    }
                }
            }
        }
        throw lastError;
    }

    public static long directorySizeBytes(Path directory) {
        if (directory == null || !Files.isDirectory(directory)) {
            return 0L;
        }
        final long[] total = {0L};
        try {
            Files.walkFileTree(directory, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (attrs.isRegularFile() && !attrs.isSymbolicLink()) {
                        total[0] += attrs.size();
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFileFailed(Path file, IOException exc) {
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
        }
        return total[0];
    }

    public static void deleteRecursively(Path target) throws IOException {
        if (target == null || !Files.exists(target)) {
            return;
        }
        Files.walkFileTree(target, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                Files.deleteIfExists(file);
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult postVisitDirectory(Path dir, IOException exc) throws IOException {
                Files.deleteIfExists(dir);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    /**
     * Safely extracts a ZIP archive with Zip-Slip path traversal and zip-bomb limits.
     *
     * @param zipFile     Archive file to extract
     * @param destination Target directory
     * @param entryFilter Optional predicate receiving the entry name; return false to skip
     * @param stripPrefix Optional leading path prefix inside archive (e.g. "overrides/")
     */
    public static int safeExtractZip(
        Path zipFile,
        Path destination,
        Predicate<String> entryFilter,
        String stripPrefix
    ) throws IOException {
        return safeExtractZip(zipFile, destination, entryFilter, stripPrefix, DEFAULT_MAX_EXTRACT_BYTES);
    }

    public static int safeExtractZip(
        Path zipFile,
        Path destination,
        Predicate<String> entryFilter,
        String stripPrefix,
        long maxTotalBytes
    ) throws IOException {
        Path normalizedDest = destination.toAbsolutePath().normalize();
        Files.createDirectories(normalizedDest);
        int count = 0;
        long totalWritten = 0L;
        byte[] buffer = new byte[16384];

        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(zipFile))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (++count > MAX_ZIP_ENTRIES) {
                    throw new IOException("ZIP archive exceeds maximum allowed entry count");
                }
                String entryName = entry.getName().replace('\\', '/');
                if (entryFilter != null && !entryFilter.test(entryName)) {
                    zis.closeEntry();
                    continue;
                }
                if (stripPrefix != null && !stripPrefix.isEmpty()) {
                    if (!entryName.startsWith(stripPrefix)) {
                        zis.closeEntry();
                        continue;
                    }
                    entryName = entryName.substring(stripPrefix.length());
                    if (entryName.isEmpty()) {
                        zis.closeEntry();
                        continue;
                    }
                }
                Path outPath = resolveSafe(normalizedDest, entryName);
                if (entry.isDirectory()) {
                    Files.createDirectories(outPath);
                } else {
                    Path parent = outPath.getParent();
                    if (parent != null) {
                        Files.createDirectories(parent);
                    }
                    try (OutputStream os = Files.newOutputStream(outPath)) {
                        int read;
                        while ((read = zis.read(buffer)) != -1) {
                            totalWritten += read;
                            if (totalWritten > maxTotalBytes) {
                                throw new IOException("ZIP archive exceeded maximum extracted size limit");
                            }
                            os.write(buffer, 0, read);
                        }
                    }
                }
                zis.closeEntry();
            }
        }
        return count;
    }

    /**
     * Compresses a directory into a ZIP file, skipping symlinks and entries rejected by skipPredicate.
     */
    public static long zipDirectory(Path sourceDir, Path zipTarget, Predicate<String> skipRelativePath) throws IOException {
        Path normalizedSrc = sourceDir.toAbsolutePath().normalize();
        Path parent = zipTarget.toAbsolutePath().normalize().getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        Path tempZip = Files.createTempFile(parent, "koma-bkp-", ".tmp");
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(tempZip))) {
            byte[] buffer = new byte[16384];
            Files.walkFileTree(normalizedSrc, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                    if (!attrs.isRegularFile() || attrs.isSymbolicLink()) {
                        return FileVisitResult.CONTINUE;
                    }
                    String rel = normalizedSrc.relativize(file).toString().replace('\\', '/');
                    if (skipRelativePath != null && skipRelativePath.test(rel)) {
                        return FileVisitResult.CONTINUE;
                    }
                    ZipEntry entry = new ZipEntry(rel);
                    entry.setTime(attrs.lastModifiedTime().toMillis());
                    zos.putNextEntry(entry);
                    try (InputStream in = Files.newInputStream(file)) {
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            zos.write(buffer, 0, read);
                        }
                    }
                    zos.closeEntry();
                    return FileVisitResult.CONTINUE;
                }
            });
            zos.finish();
            long size = Files.size(tempZip);
            moveAtomic(tempZip, zipTarget);
            return size;
        } finally {
            Files.deleteIfExists(tempZip);
        }
    }
}
