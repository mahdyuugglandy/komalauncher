package com.koma.boombox.audio;

/**
 * Version-agnostic 3D spatial audio attenuation and stereo panning calculations.
 */
public final class SpatialAudioMath {
    private SpatialAudioMath() {}

    public record SpatialMix(float gain, float pan) {}

    /**
     * Computes smooth distance-attenuated gain [0..1] and stereo pan [-1..1] relative to listener yaw.
     *
     * @param listenerX listener X
     * @param listenerY listener Y
     * @param listenerZ listener Z
     * @param listenerYawDeg Minecraft player yaw in degrees (0 = south +Z, 90 = west -X)
     * @param sourceX Boombox X
     * @param sourceY Boombox Y
     * @param sourceZ Boombox Z
     * @param maxDistance max hearing radius in blocks
     * @param sourceVolume per-Boombox volume [0..1]
     * @param masterVolume global user Boombox volume [0..1]
     * @param spatialEnabled whether 3D distance/panning is active
     */
    public static SpatialMix compute(
        double listenerX, double listenerY, double listenerZ, float listenerYawDeg,
        double sourceX, double sourceY, double sourceZ,
        double maxDistance, float sourceVolume, float masterVolume, boolean spatialEnabled
    ) {
        float baseGain = clamp01(sourceVolume) * clamp01(masterVolume);
        if (!spatialEnabled || baseGain <= 0.0001f) {
            return new SpatialMix(baseGain, 0f);
        }
        double dx = sourceX - listenerX;
        double dy = sourceY - listenerY;
        double dz = sourceZ - listenerZ;
        double dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        double maxD = Math.max(4.0, maxDistance);
        if (dist >= maxD) {
            return new SpatialMix(0f, 0f);
        }
        // Smooth inverse-quadratic rolloff for natural drop-off without sudden cutoffs
        double norm = Math.max(0.0, 1.0 - (dist / maxD));
        float distGain = (float) (norm * norm);

        // Compute listener's right-hand unit vector in horizontal XZ plane
        double yawRad = Math.toRadians(listenerYawDeg);
        // Forward = (-sin(yaw), cos(yaw)), Right = (-cos(yaw), -sin(yaw))
        double rightX = -Math.cos(yawRad);
        double rightZ = -Math.sin(yawRad);
        double horizDist = Math.sqrt(dx * dx + dz * dz);
        float pan = 0f;
        if (horizDist > 0.25) {
            double dot = (dx * rightX + dz * rightZ) / horizDist;
            float distWeight = (float) Math.min(1.0, horizDist / 3.0);
            pan = (float) Math.max(-1.0, Math.min(1.0, dot * distWeight));
        }
        return new SpatialMix(clamp01(baseGain * distGain), pan);
    }

    public static float smooth(float current, float target, float alpha) {
        return current + (target - current) * clamp01(alpha);
    }

    public static float clamp01(float v) {
        return Math.max(0f, Math.min(1f, v));
    }
}
