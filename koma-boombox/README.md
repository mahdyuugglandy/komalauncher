# KOMA Boombox (Forge 1.20.1)

Portable and placeable 3D music Boombox mod for **Minecraft 1.20.1 / Forge 47.2+**, styled in the black-and-purple KOMA theme.

## Features
- **Custom 3D Boombox Item & Block** (`koma_boombox:boombox`): craftable/creative-tab item in singleplayer and modded Forge servers; right-click to open GUI, sneak-right-click to place.
- **Vanilla & Plugin Server Support (Client-Only Mode)**: Press **`B`** or run **`/boombox`** on ordinary Paper/Spigot/Vanilla servers with **zero server-side mod installation required**. Switching to **Placed** mode broadcasts a 3D animated Boombox rendered by all clients connected to the same relay.
- **Modern Black & Purple Music GUI**: URL input, Play / Pause / Stop / Next / Previous, volume slider, Portable / Placed mode toggle, playlist Add/Remove, Recently Played history, album artwork loader, LED status indicator, animated equalizer bars, and progress bar.
- **Streaming Audio Engine**: Pure-Java streaming decoders bundled directly inside the mod JAR — **MP3** (`jlayer`), **OGG Vorbis** (`vorbisspi` / `jorbis`), and **WAV/AIFF** — with software 3D stereo panning & smooth distance attenuation.
- **Independent WebSocket Relay** (`relay-server/`): Groups ephemeral sessions using `SHA-256(serverAddress | dimension)` — never transmits or stores Minecraft passwords or auth tokens.
- **Singleplayer Ready**: Works fully offline without needing a relay server.
- **Configuration Screen & JSON Config**: Stored at `config/koma_boombox.json`.

## Known Limitations on Ordinary Vanilla/Plugin Servers
- Without a server-side mod, the server does not know about `koma_boombox:boombox` items/blocks, so players on vanilla/plugin servers use **`B`** or **`/boombox`** and the client-side **Placed** mode (rendered visually in 3D via `RenderLevelStageEvent`).
- Proximity and coordinates are reported by each participating client over the relay; non-modded players cannot be detected or hear audio.
- Audio URLs must be direct HTTP/HTTPS streams (`mp3`, `ogg`, `wav`, `aiff`); local `file://` paths and private/localhost SSRF targets are blocked.

## Build Instructions (Requires Java 17 & Gradle 8.x)
```bash
cd koma-boombox
gradle build
```
The compiled mod JAR (with MP3/OGG decoders bundled) is output to:
`koma-boombox/build/libs/koma_boombox-1.0.0.jar`

## Running the Relay Server
```bash
cd koma-boombox/relay-server
npm install
npm start
```
Then paste `ws://YOUR_HOST:8080` (or `wss://...` behind TLS) into the mod's **Config** screen.

## Installation
Drop `koma_boombox-1.0.0.jar` into your Minecraft 1.20.1 Forge `mods/` folder.
