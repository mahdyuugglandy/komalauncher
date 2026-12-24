# KOMA Boombox WebSocket Relay Server

Lightweight, zero-database Node.js WebSocket relay for **KOMA Boombox** (Forge & Fabric 1.20.1).
Synchronizes Boombox playback, track changes, positions, and active session snapshots between players on ordinary vanilla/plugin Minecraft servers — without installing any server-side mod or plugin.

## Environment Variables
| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Listening port (automatically injected by Render). |
| `HOST` | `0.0.0.0` | Bind address (required for Render & containers). |
| `HEARTBEAT_MS` | `30000` | WebSocket protocol PING sweep interval (ms). |
| `CLIENT_TIMEOUT_MS` | `90000` | Disconnect unresponsive clients after this idle time (ms). |
| `MAX_MSG_BYTES` | `16384` | Maximum incoming WebSocket payload size. |
| `MAX_MSGS_PER_10S` | `80` | Per-client sliding-window rate limit. |
| `MAX_BOOMBOXES_PER_SESSION` | `32` | Max simultaneous Boomboxes per server+dimension room. |
| `STALE_BOOMBOX_TTL_MS` | `1800000` | Cleanup TTL for abandoned Boomboxes (ms). |
| `DEBUG_LOGS` | `false` | Set `true` for verbose HEARTBEAT/PONG and sync logs. |

## Deploy to Render (Free Tier)
1. Push this repository to GitHub.
2. In Render Dashboard, click **New + → Web Service** and connect your repository.
3. Configure:
   - **Root Directory**: `koma-boombox/relay-server`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: `Free`
   - **Health Check Path**: `/health`
4. Deploy and copy your generated URL (e.g. `https://koma-boombox-relay.onrender.com`).
5. In Minecraft (KOMA Boombox → **Config**), paste the WebSocket URL using `wss://`:
   `wss://koma-boombox-relay.onrender.com`
   *(Replace `YOUR-RENDER-SERVICE` with your real Render service name on both players' clients.)*

### Render Free Tier Note
Render Free Tier services may spin down after periods of inactivity. Application `HEARTBEAT`/`PONG` messages keep connections healthy during active gameplay, **not** indefinitely while idle, and the mod's exponential backoff auto-reconnect handles cold starts gracefully.

## Local Run
```bash
cd koma-boombox/relay-server
npm install
npm start
```

## Protocol Messages
- Client → Server: `join`, `leave`, `heartbeat` / `ping`, `boombox_update`, `boombox_remove`, `sync_request`
- Server → Client: `snapshot`, `pong`, `peer_count`, `boombox_update`, `boombox_remove`, `error`
