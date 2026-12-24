# KOMA Boombox (Forge & Fabric 1.20.1)

Portable and placeable 3D music Boombox mod for **Minecraft 1.20.1** (**Forge 47.3.0** and **Fabric Loader 0.15.11+**), styled in the black-and-purple KOMA theme.

## What's New: Reliable Render WebSocket Relay & Fabric Support
- **Fabric 1.20.1 port** in `../koma-boombox-fabric-1.20.1/` sharing the same audio, config, sync, and relay core.
- **Dedicated KOMA Mods tab** inside KOMA Launcher's **Mods** page for one-click install/remove.
- **Render Free Tier WebSocket Connection Management**:
  - Configurable heartbeat (`30–60s`, default `45s`) sending unique `clientId` with server `PONG` ack and dead-connection detection.
  - Single heartbeat timer and single reconnect timer (no duplicate timers or sockets).
  - Exponential backoff (`2s` → max `60s`) with random `±25%` jitter; counter resets after successful connection.
  - Automatic **session restoration** on reconnect (re-sends active local portable & placed Boomboxes).
  - Monotonic `serverSeq` ordering so client clock skew never drops remote Boombox updates.
  - Main-thread callback queue (`drainMainThreadTasks()`) so WebSocket threads never mutate Minecraft UI/world state directly.
  - Explicit connection states shown in the GUI header & Config screen: `DISCONNECTED`, `CONNECTING`, `CONNECTED`, `RECONNECTING`, `CONNECTION_FAILED`.
  - Smart world lifecycle: connects on join (when enabled & configured), disconnects cleanly on leave.

## Why Another Player Might Not Have Seen Your Boombox Before
1. Previously the default `relayUrl` was empty (`""`), so both clients stayed in local/offline mode until manually configured.
2. Client-clock skew could silently drop `boombox_update` packets.
3. Duplicate/stale WebSocket sockets during reconnect could wipe a player's portable Boombox, and reconnecting clients didn't re-announce active playback.
All three issues are now fixed. **Both players must set the same live `wss://...` Render Relay URL in Config.**

## Deploy the Relay Server on Render (Free Tier)
1. Push this repo to GitHub.
2. In Render Dashboard: **New + → Web Service** → select your repository.
3. Set:
   - **Root Directory**: `koma-boombox/relay-server`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: `Free`
   - **Health Check Path**: `/health`
4. Copy your service URL and enter it in **KOMA Boombox → Config** using `wss://`:
   ```
   wss://YOUR-RENDER-SERVICE.onrender.com
   ```
   *(Default config value is the placeholder `wss://YOUR-RENDER-SERVICE.onrender.com`; replace it with your deployed Render URL.)*

> **Render Free Tier note:** Heartbeats keep connections responsive during active gameplay, but cannot guarantee permanent uptime on a free tier host. Render may spin down idle services; the mod handles cold starts gracefully with backoff reconnection and clear UI status.

## Configuration (`config/koma_boombox.json`)
- `relayEnabled` (`true`) — enable/disable multiplayer relay connection
- `relayUrl` (`"wss://YOUR-RENDER-SERVICE.onrender.com"`) — WebSocket relay URL
- `heartbeatIntervalSec` (`45`, range `30–60`) — heartbeat interval
- `reconnectEnabled` (`true`) — toggle automatic reconnection
- `maxReconnectDelaySec` (`60`, range `5–60`) — maximum exponential backoff delay
- `connectionTimeoutSec` (`10`, range `3–30`) — handshake timeout
- `debugLogging` (`false`) — verbose heartbeat/PONG/sync logs
- `maxAudioDistance`, `defaultVolume`, `enable3DAudio`, `enableAnimations`, `maxSimultaneousBoomboxes`, `enableArtworkCache`

## Build Instructions

### Option 1: GitHub Actions (Recommended — No Local Setup Needed)
Push your changes to GitHub, open the **Actions** tab, run **Build KOMA Boombox Mods (Forge & Fabric 1.20.1)**, and download the compiled `.jar` files from **Artifacts**.

### Option 2: Local Build on Windows (PowerShell)
1. Install **Eclipse Temurin JDK 17** and **Gradle 8.10.2** (required — Gradle `8.11.1` breaks `fabric-loom:1.7.4`).
2. Extract Gradle 8.10.2 (e.g. `C:\gradle\gradle-8.10.2`) and set `JAVA_HOME` + `Path` in PowerShell (or System Environment Variables):
   ```powershell
   $env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.0.x-hotspot"
   $env:Path = "$env:JAVA_HOME\bin;C:\gradle\gradle-8.10.2\bin;$env:Path"
   java -version
   gradle -v
   ```
3. Run `gradle build --no-daemon` directly **inside** the mod folder (do **not** run `cd koma-boombox` if you are already inside it):
   - Forge 1.20.1 (from `...\koma-boombox`):
     ```powershell
     gradle build --no-daemon
     ```
     Output: `build\libs\koma_boombox-1.20.1-1.0.0.jar`
   - Fabric 1.20.1 (from `...\koma-boombox-fabric-1.20.1`):
     ```powershell
     gradle build --no-daemon
     ```
     Output: `build\libs\koma-boombox-fabric-1.20.1-1.0.0.jar`

## Known Limitations
- On ordinary vanilla/plugin servers without server-side mods, players use **`B`** or **`/boombox`** and virtual 3D **Placed** mode (non-modded players cannot hear audio).
- Audio URLs must be direct HTTP/HTTPS streams (`mp3`, `ogg`, `wav`, `aiff`); local `file://` paths and private/localhost SSRF targets are blocked.
