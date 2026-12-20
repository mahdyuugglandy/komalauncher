package com.koma.launcher.services;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryMXBean;
import java.lang.management.OperatingSystemMXBean;
import java.lang.management.RuntimeMXBean;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Lightweight real JVM + OS metrics provider for Developer Mode Performance Monitor.
 */
public final class SystemMetricsService {

    private final MemoryMXBean memoryMXBean = ManagementFactory.getMemoryMXBean();
    private final RuntimeMXBean runtimeMXBean = ManagementFactory.getRuntimeMXBean();
    private final OperatingSystemMXBean osMXBean = ManagementFactory.getOperatingSystemMXBean();

    public Map<String, Object> snapshot() {
        Runtime rt = Runtime.getRuntime();
        long usedHeapBytes = Math.max(0L, rt.totalMemory() - rt.freeMemory());
        long maxHeapBytes = Math.max(1L, rt.maxMemory());
        long nonHeapBytes = 0L;
        try {
            nonHeapBytes = Math.max(0L, memoryMXBean.getNonHeapMemoryUsage().getUsed());
        } catch (Exception ignored) {
        }

        double processCpuPct = -1.0;
        double systemCpuPct = -1.0;
        long totalPhysicalBytes = 0L;
        long freePhysicalBytes = 0L;

        if (osMXBean instanceof com.sun.management.OperatingSystemMXBean sunOs) {
            double pLoad = sunOs.getProcessCpuLoad();
            if (pLoad >= 0.0) {
                processCpuPct = Math.round(pLoad * 1000.0) / 10.0;
            }
            double sLoad = sunOs.getCpuLoad();
            if (sLoad >= 0.0) {
                systemCpuPct = Math.round(sLoad * 1000.0) / 10.0;
            }
            totalPhysicalBytes = sunOs.getTotalMemorySize();
            freePhysicalBytes = sunOs.getFreeMemorySize();
        }

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("jvmHeapUsedMb", Math.round((usedHeapBytes / (1024.0 * 1024.0)) * 10.0) / 10.0);
        m.put("jvmHeapMaxMb", Math.round((maxHeapBytes / (1024.0 * 1024.0)) * 10.0) / 10.0);
        m.put("jvmNonHeapMb", Math.round((nonHeapBytes / (1024.0 * 1024.0)) * 10.0) / 10.0);
        m.put("processCpuPct", processCpuPct);
        m.put("systemCpuPct", systemCpuPct);
        m.put("systemRamTotalMb", Math.round(totalPhysicalBytes / (1024.0 * 1024.0)));
        m.put("systemRamFreeMb", Math.round(freePhysicalBytes / (1024.0 * 1024.0)));
        m.put("availableProcessors", rt.availableProcessors());
        m.put("uptimeSeconds", Math.round(runtimeMXBean.getUptime() / 1000.0));
        return m;
    }
}
