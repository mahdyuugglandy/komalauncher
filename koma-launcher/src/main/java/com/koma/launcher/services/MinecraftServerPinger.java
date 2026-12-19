package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.utils.JsonUtils;

import javax.naming.directory.Attribute;
import javax.naming.directory.Attributes;
import javax.naming.directory.DirContext;
import javax.naming.directory.InitialDirContext;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Hashtable;

/**
 * Genuine Minecraft Java Edition Server List Ping (SLP) TCP client:
 * - Resolves `_minecraft._tcp.<host>` SRV DNS records when no explicit port is provided
 * - Encodes/decodes Minecraft VarInt packet framing
 * - Measures exact ping latency in milliseconds using monotonic System.nanoTime()
 * - Parses real online player count, max players, server version, and plain-text MOTD
 */
public final class MinecraftServerPinger {

    public record PingResult(
        boolean online,
        int playersOnline,
        int playersMax,
        int latencyMs,
        String serverVersion,
        String motd,
        String resolvedHost,
        int resolvedPort
    ) {}

    private MinecraftServerPinger() {}

    public static PingResult ping(String address) {
        if (address == null || address.isBlank()) {
            return new PingResult(false, 0, 0, -1, "", "Empty server address", "", 25565);
        }

        String host = address.trim();
        int port = 25565;
        boolean explicitPort = false;

        int colonIdx = host.lastIndexOf(':');
        if (colonIdx > 0 && colonIdx < host.length() - 1 && !host.contains("]")) {
            try {
                port = Integer.parseInt(host.substring(colonIdx + 1).trim());
                host = host.substring(0, colonIdx).trim();
                explicitPort = true;
            } catch (NumberFormatException ignored) {
            }
        }

        if (port < 1 || port > 65535 || host.isBlank()) {
            return new PingResult(false, 0, 0, -1, "", "Invalid address", host, port);
        }

        // Resolve SRV record when port wasn't explicitly specified
        if (!explicitPort) {
            String[] srv = resolveSrv(host);
            if (srv != null) {
                host = srv[0];
                port = Integer.parseInt(srv[1]);
            }
        }

        try (Socket socket = new Socket()) {
            socket.setSoTimeout(4000);
            socket.connect(new InetSocketAddress(host, port), 4000);

            DataOutputStream out = new DataOutputStream(socket.getOutputStream());
            DataInputStream in = new DataInputStream(socket.getInputStream());

            // 1. Handshake packet (0x00, protocol 767 = 1.21+, next state = 1 status)
            ByteArrayOutputStream handshakeBytes = new ByteArrayOutputStream();
            DataOutputStream handshake = new DataOutputStream(handshakeBytes);
            writeVarInt(handshake, 0x00);
            writeVarInt(handshake, 767);
            writeString(handshake, host);
            handshake.writeShort(port);
            writeVarInt(handshake, 1);
            sendPacket(out, handshakeBytes.toByteArray());

            // 2. Status Request packet (0x00)
            sendPacket(out, new byte[]{0x00});

            // 3. Status Response packet
            readVarInt(in); // packet length
            int packetId = readVarInt(in);
            if (packetId != 0x00) {
                throw new IOException("Unexpected SLP packet id: " + packetId);
            }
            int jsonLength = readVarInt(in);
            if (jsonLength <= 0 || jsonLength > 262_144) {
                throw new IOException("Invalid SLP JSON length: " + jsonLength);
            }
            byte[] jsonBytes = in.readNBytes(jsonLength);
            JsonNode root = JsonUtils.mapper().readTree(new String(jsonBytes, StandardCharsets.UTF_8));

            int playersOnline = root.path("players").path("online").asInt(0);
            int playersMax = root.path("players").path("max").asInt(0);
            String serverVersion = root.path("version").path("name").asText("");
            String motd = extractMotd(root.path("description"));

            // 4. Ping/Pong packet (0x01) for real RTT latency
            long pingStart = System.nanoTime();
            ByteArrayOutputStream pingBytes = new ByteArrayOutputStream();
            DataOutputStream pingOut = new DataOutputStream(pingBytes);
            writeVarInt(pingOut, 0x01);
            pingOut.writeLong(pingStart);
            sendPacket(out, pingBytes.toByteArray());

            readVarInt(in); // length
            int pongId = readVarInt(in);
            int latencyMs;
            if (pongId == 0x01) {
                in.readLong();
                latencyMs = (int) Math.max(1L, Math.round((System.nanoTime() - pingStart) / 1_000_000.0));
            } else {
                latencyMs = (int) Math.max(1L, Math.round((System.nanoTime() - pingStart) / 1_000_000.0));
            }

            return new PingResult(true, playersOnline, playersMax, latencyMs, serverVersion, motd, host, port);
        } catch (Exception e) {
            return new PingResult(false, 0, 0, -1, "", "", host, port);
        }
    }

    private static String[] resolveSrv(String domain) {
        try {
            Hashtable<String, String> env = new Hashtable<>();
            env.put("java.naming.factory.initial", "com.sun.jndi.dns.DnsContextFactory");
            env.put("com.sun.jndi.dns.timeout.initial", "1800");
            env.put("com.sun.jndi.dns.timeout.retries", "1");
            DirContext ctx = new InitialDirContext(env);
            Attributes attrs = ctx.getAttributes("_minecraft._tcp." + domain, new String[]{"SRV"});
            Attribute attr = attrs.get("SRV");
            if (attr != null && attr.size() > 0) {
                String[] parts = attr.get(0).toString().split("\\s+");
                if (parts.length >= 4) {
                    String targetHost = parts[3].endsWith(".") ? parts[3].substring(0, parts[3].length() - 1) : parts[3];
                    return new String[]{targetHost, parts[2]};
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static String extractMotd(JsonNode desc) {
        if (desc == null || desc.isMissingNode()) return "";
        if (desc.isTextual()) return stripFormatting(desc.asText());
        StringBuilder sb = new StringBuilder(desc.path("text").asText(""));
        if (desc.path("extra").isArray()) {
            for (JsonNode child : desc.path("extra")) {
                sb.append(extractMotd(child));
            }
        }
        return stripFormatting(sb.toString()).trim();
    }

    private static String stripFormatting(String s) {
        return s.replaceAll("§[0-9a-fk-orA-FK-OR]", "");
    }

    private static void sendPacket(DataOutputStream out, byte[] payload) throws IOException {
        writeVarInt(out, payload.length);
        out.write(payload);
        out.flush();
    }

    private static void writeString(DataOutputStream out, String s) throws IOException {
        byte[] bytes = s.getBytes(StandardCharsets.UTF_8);
        writeVarInt(out, bytes.length);
        out.write(bytes);
    }

    private static void writeVarInt(DataOutputStream out, int value) throws IOException {
        int v = value;
        while ((v & ~0x7F) != 0) {
            out.writeByte((v & 0x7F) | 0x80);
            v >>>= 7;
        }
        out.writeByte(v);
    }

    private static int readVarInt(DataInputStream in) throws IOException {
        int numRead = 0;
        int result = 0;
        byte read;
        do {
            read = in.readByte();
            int value = (read & 0x7F);
            result |= (value << (7 * numRead));
            numRead++;
            if (numRead > 5) {
                throw new IOException("VarInt is too big");
            }
        } while ((read & 0x80) != 0);
        return result;
    }
}
