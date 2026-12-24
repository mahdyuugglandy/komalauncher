# KOMA Boombox Relay Server

Minimal, privacy-friendly WebSocket relay server that synchronizes Boombox playback across players on ordinary vanilla and plugin-based Minecraft servers (no Minecraft server mod/plugin required).

## Quick Start

```bash
cd relay-server
npm install
npm start
```

By default it listens on `ws://0.0.0.0:8080` and exposes `GET /health`.

## Environment Variables
See `.env.example` for `PORT`, `HOST`, `MAX_MSG_BYTES`, `MAX_MSGS_PER_10S`, `MAX_BOOMBOXES_PER_SESSION`, `STALE_BOOMBOX_TTL_MS`, and `HEARTBEAT_MS`.
