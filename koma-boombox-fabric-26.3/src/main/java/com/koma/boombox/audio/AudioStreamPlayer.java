package com.koma.boombox.audio;

import com.koma.boombox.utils.BoomboxLogger;
import com.koma.boombox.utils.SecurityValidator;
import javazoom.jl.decoder.Bitstream;
import javazoom.jl.decoder.Decoder;
import javazoom.jl.decoder.Header;
import javazoom.jl.decoder.SampleBuffer;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioInputStream;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.DataLine;
import javax.sound.sampled.SourceDataLine;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Low-memory streaming audio player for a single Boombox instance.
 * Supports MP3 (via JLayer), OGG Vorbis (via VorbisSPI/AudioSystem), and WAV/AIFF.
 * Applies software stereo gain + panning on every frame so 3D spatial audio works reliably
 * across all OS audio backends without relying on optional hardware FloatControl support.
 */
public final class AudioStreamPlayer {
    private static final int CONNECT_TIMEOUT_MS = 5_000;
    private static final int READ_TIMEOUT_MS = 12_000;
    private static final long MAX_STREAM_BYTES = 80L * 1024L * 1024L;
    private static final int MAX_REDIRECTS = 3;

    private final String boomboxId;
    private final TrackInfo track;
    private final AtomicBoolean stopped = new AtomicBoolean(false);
    private final AtomicBoolean paused = new AtomicBoolean(false);

    private volatile PlaybackState state = PlaybackState.BUFFERING;
    private volatile String errorMessage = "";
    private volatile float targetGain = 0f;
    private volatile float targetPan = 0f;
    private volatile float currentGain = 0f;
    private volatile float currentPan = 0f;
    private volatile float level = 0f;
    private volatile long elapsedMs = 0L;

    private volatile Thread workerThread;
    private volatile HttpURLConnection activeConnection;
    private volatile SourceDataLine activeLine;
    private final Runnable onTrackEnded;

    public AudioStreamPlayer(String boomboxId, TrackInfo track, Runnable onTrackEnded) {
        this.boomboxId = boomboxId;
        this.track = track.copy();
        this.onTrackEnded = onTrackEnded;
    }

    public String getBoomboxId() { return boomboxId; }
    public TrackInfo getTrack() { return track; }
    public PlaybackState getState() { return state; }
    public String getErrorMessage() { return errorMessage; }
    public long getElapsedMs() { return elapsedMs; }
    public float getLevel() { return level; }

    public void setSpatialTarget(float gain, float pan) {
        this.targetGain = SpatialAudioMath.clamp01(gain);
        this.targetPan = Math.max(-1f, Math.min(1f, pan));
    }

    public void start(long initialSeekOffsetMs) {
        Thread t = new Thread(() -> runStream(Math.max(0L, initialSeekOffsetMs)), "koma-boombox-audio-" + boomboxId);
        t.setDaemon(true);
        this.workerThread = t;
        t.start();
    }

    public void pause() {
        paused.set(true);
        if (state == PlaybackState.PLAYING || state == PlaybackState.BUFFERING) {
            state = PlaybackState.PAUSED;
        }
        level = 0f;
    }

    public void resume() {
        paused.set(false);
        if (state == PlaybackState.PAUSED) {
            state = PlaybackState.PLAYING;
        }
    }

    public void stop() {
        stopped.set(true);
        paused.set(false);
        state = PlaybackState.STOPPED;
        level = 0f;
        closeResourcesQuietly();
        Thread t = workerThread;
        if (t != null && t != Thread.currentThread()) {
            t.interrupt();
        }
    }

    private void runStream(long initialSeekOffsetMs) {
        InputStream rawStream = null;
        try {
            String safeUrl = SecurityValidator.validateAudioUrl(track.url);
            HttpURLConnection conn = openValidatedConnection(safeUrl);
            this.activeConnection = conn;

            String contentType = conn.getContentType();
            if (!SecurityValidator.isLikelySupportedAudioFormat(safeUrl, contentType)) {
                throw new IOException("Unsupported audio format: " + contentType);
            }

            rawStream = new CountingLimitedInputStream(
                new BufferedInputStream(conn.getInputStream(), 16 * 1024),
                MAX_STREAM_BYTES
            );

            boolean isMp3 = isMp3Source(safeUrl, contentType);
            if (isMp3) {
                playMp3Stream(rawStream, initialSeekOffsetMs);
            } else {
                playAudioSystemStream(rawStream, initialSeekOffsetMs);
            }

            if (!stopped.get()) {
                state = PlaybackState.STOPPED;
                level = 0f;
                if (onTrackEnded != null) {
                    onTrackEnded.run();
                }
            }
        } catch (Exception ex) {
            if (!stopped.get()) {
                errorMessage = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
                state = PlaybackState.ERROR;
                level = 0f;
                BoomboxLogger.warn("Playback failed for " + track.url + ": " + errorMessage);
            }
        } finally {
            try { if (rawStream != null) rawStream.close(); } catch (Exception ignored) {}
            closeResourcesQuietly();
        }
    }

    private void playMp3Stream(InputStream rawStream, long initialSeekOffsetMs) throws Exception {
        Bitstream bitstream = new Bitstream(rawStream);
        Decoder decoder = new Decoder();
        SourceDataLine line = null;
        long skippedMs = 0L;
        byte[] pcmBytes = new byte[0];

        try {
            Header header;
            while (!stopped.get() && (header = bitstream.readFrame()) != null) {
                float frameMs = header.ms_per_frame();
                if (skippedMs + frameMs < initialSeekOffsetMs) {
                    skippedMs += (long) frameMs;
                    elapsedMs = skippedMs;
                    bitstream.closeFrame();
                    continue;
                }

                while (paused.get() && !stopped.get()) {
                    Thread.sleep(40L);
                }
                if (stopped.get()) break;

                SampleBuffer output = (SampleBuffer) decoder.decodeFrame(header, bitstream);
                int channels = output.getChannelCount();
                int sampleRate = output.getSampleFrequency();
                short[] samples = output.getBuffer();
                int length = output.getBufferLength();

                if (line == null) {
                    AudioFormat fmt = new AudioFormat(
                        AudioFormat.Encoding.PCM_SIGNED,
                        sampleRate, 16, 2, 4, sampleRate, false
                    );
                    line = openAudioLine(fmt);
                    this.activeLine = line;
                    state = paused.get() ? PlaybackState.PAUSED : PlaybackState.PLAYING;
                }

                int stereoFrames = channels == 1 ? length : (length / 2);
                int neededBytes = stereoFrames * 4;
                if (pcmBytes.length < neededBytes) {
                    pcmBytes = new byte[neededBytes];
                }

                // Smooth spatial gain & pan per frame
                currentGain = SpatialAudioMath.smooth(currentGain, targetGain, 0.25f);
                currentPan = SpatialAudioMath.smooth(currentPan, targetPan, 0.25f);
                float leftGain = currentGain * Math.min(1f, 1f - currentPan);
                float rightGain = currentGain * Math.min(1f, 1f + currentPan);

                double energy = 0.0;
                int outIdx = 0;
                for (int i = 0; i < stereoFrames; i++) {
                    short lSample = channels == 1 ? samples[i] : samples[i * 2];
                    short rSample = channels == 1 ? samples[i] : samples[i * 2 + 1];
                    int l = clamp16(Math.round(lSample * leftGain));
                    int r = clamp16(Math.round(rSample * rightGain));
                    pcmBytes[outIdx++] = (byte) (l & 0xFF);
                    pcmBytes[outIdx++] = (byte) ((l >> 8) & 0xFF);
                    pcmBytes[outIdx++] = (byte) (r & 0xFF);
                    pcmBytes[outIdx++] = (byte) ((r >> 8) & 0xFF);
                    energy += Math.abs(lSample) + Math.abs(rSample);
                }

                line.write(pcmBytes, 0, outIdx);
                float rawPeak = (float) Math.min(1.0, (energy / Math.max(1, stereoFrames * 2.0)) / 14000.0);
                level = SpatialAudioMath.smooth(level, rawPeak, 0.35f);
                elapsedMs += (long) frameMs;
                bitstream.closeFrame();
            }
            if (line != null && !stopped.get()) {
                line.drain();
            }
        } finally {
            try { bitstream.close(); } catch (Exception ignored) {}
        }
    }

    private void playAudioSystemStream(InputStream rawStream, long initialSeekOffsetMs) throws Exception {
        AudioInputStream baseIn = null;
        AudioInputStream decodedIn = null;
        try {
            baseIn = AudioSystem.getAudioInputStream(rawStream);
            AudioFormat baseFmt = baseIn.getFormat();
            AudioFormat targetFmt = new AudioFormat(
                AudioFormat.Encoding.PCM_SIGNED,
                baseFmt.getSampleRate(),
                16,
                2,
                4,
                baseFmt.getSampleRate(),
                false
            );
            decodedIn = AudioSystem.getAudioInputStream(targetFmt, baseIn);
            SourceDataLine line = openAudioLine(targetFmt);
            this.activeLine = line;
            state = paused.get() ? PlaybackState.PAUSED : PlaybackState.PLAYING;

            byte[] buffer = new byte[4096];
            long bytesPerSecond = Math.max(1L, (long) (targetFmt.getSampleRate() * 4.0));
            long skipBytes = (initialSeekOffsetMs * bytesPerSecond) / 1000L;
            skipBytes -= skipBytes % 4L;
            long skippedTotal = 0L;
            while (!stopped.get() && skippedTotal < skipBytes) {
                long n = decodedIn.skip(Math.min(buffer.length, skipBytes - skippedTotal));
                if (n <= 0) break;
                skippedTotal += n;
            }
            elapsedMs = (skippedTotal * 1000L) / bytesPerSecond;

            int read;
            while (!stopped.get() && (read = decodedIn.read(buffer, 0, buffer.length)) != -1) {
                while (paused.get() && !stopped.get()) {
                    Thread.sleep(40L);
                }
                if (stopped.get()) break;

                read -= read % 4;
                if (read <= 0) continue;

                currentGain = SpatialAudioMath.smooth(currentGain, targetGain, 0.25f);
                currentPan = SpatialAudioMath.smooth(currentPan, targetPan, 0.25f);
                float leftGain = currentGain * Math.min(1f, 1f - currentPan);
                float rightGain = currentGain * Math.min(1f, 1f + currentPan);

                double energy = 0.0;
                for (int i = 0; i < read; i += 4) {
                    short lSample = (short) ((buffer[i] & 0xFF) | (buffer[i + 1] << 8));
                    short rSample = (short) ((buffer[i + 2] & 0xFF) | (buffer[i + 3] << 8));
                    int l = clamp16(Math.round(lSample * leftGain));
                    int r = clamp16(Math.round(rSample * rightGain));
                    buffer[i] = (byte) (l & 0xFF);
                    buffer[i + 1] = (byte) ((l >> 8) & 0xFF);
                    buffer[i + 2] = (byte) (r & 0xFF);
                    buffer[i + 3] = (byte) ((r >> 8) & 0xFF);
                    energy += Math.abs(lSample) + Math.abs(rSample);
                }

                line.write(buffer, 0, read);
                float rawPeak = (float) Math.min(1.0, (energy / Math.max(1, (read / 2.0))) / 14000.0);
                level = SpatialAudioMath.smooth(level, rawPeak, 0.35f);
                elapsedMs += (read * 1000L) / bytesPerSecond;
            }
            if (!stopped.get()) {
                line.drain();
            }
        } finally {
            try { if (decodedIn != null) decodedIn.close(); } catch (Exception ignored) {}
            try { if (baseIn != null) baseIn.close(); } catch (Exception ignored) {}
        }
    }

    private SourceDataLine openAudioLine(AudioFormat fmt) throws Exception {
        DataLine.Info info = new DataLine.Info(SourceDataLine.class, fmt);
        SourceDataLine line = (SourceDataLine) AudioSystem.getLine(info);
        line.open(fmt, 16 * 1024);
        line.start();
        return line;
    }

    private HttpURLConnection openValidatedConnection(String initialUrl) throws IOException {
        String current = initialUrl;
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            String safe = SecurityValidator.validateAudioUrl(current);
            HttpURLConnection conn = (HttpURLConnection) new URL(safe).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", "KOMA-Boombox/1.0");
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isBlank()) throw new IOException("Redirect without Location header.");
                current = new URL(new URL(safe), loc).toString();
                continue;
            }
            if (code < 200 || code >= 300) {
                conn.disconnect();
                throw new IOException("HTTP " + code + " loading audio stream.");
            }
            return conn;
        }
        throw new IOException("Too many redirects while loading audio stream.");
    }

    private static boolean isMp3Source(String url, String contentType) {
        String lowerUrl = url == null ? "" : url.toLowerCase(Locale.ROOT);
        int q = lowerUrl.indexOf('?');
        String path = q >= 0 ? lowerUrl.substring(0, q) : lowerUrl;
        if (path.endsWith(".mp3")) return true;
        if (contentType != null) {
            String ct = contentType.toLowerCase(Locale.ROOT);
            if (ct.contains("mpeg") || ct.contains("mp3")) return true;
        }
        return false;
    }

    private static int clamp16(int v) {
        return Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, v));
    }

    private void closeResourcesQuietly() {
        SourceDataLine line = activeLine;
        activeLine = null;
        if (line != null) {
            try { line.stop(); } catch (Exception ignored) {}
            try { line.close(); } catch (Exception ignored) {}
        }
        HttpURLConnection conn = activeConnection;
        activeConnection = null;
        if (conn != null) {
            try { conn.disconnect(); } catch (Exception ignored) {}
        }
    }

    private static final class CountingLimitedInputStream extends InputStream {
        private final InputStream delegate;
        private final long limit;
        private long readCount = 0L;

        CountingLimitedInputStream(InputStream delegate, long limit) {
            this.delegate = delegate;
            this.limit = limit;
        }

        @Override
        public int read() throws IOException {
            int b = delegate.read();
            if (b != -1 && ++readCount > limit) throw new IOException("Audio stream exceeded size limit.");
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            int n = delegate.read(b, off, len);
            if (n > 0) {
                readCount += n;
                if (readCount > limit) throw new IOException("Audio stream exceeded size limit.");
            }
            return n;
        }

        @Override
        public void close() throws IOException {
            delegate.close();
        }
    }
}
