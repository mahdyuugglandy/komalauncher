# KOMA Launcher — Desktop Integration (Java 21 + JavaFX WebView + React)

Standalone Windows desktop application hosting the exact production **React + TypeScript + Vite** interface inside **JavaFX 21 WebView**, backed by Java 21 services, SQLite WAL storage, logging, notifications, and an explicit allowlisted JavaScript-to-Java bridge.

## How It Works (Zero Dev Server / Zero Browser)

- `LocalWebAssetServer` serves the packaged React production build from `classpath:/web/` strictly over `127.0.0.1:<ephemeral-port>` (loopback only, no internet, no Vite, no Node.js required at runtime).
- `KomaWebBridge` exposes an explicit allowlisted API as `window.komaBridge`:
  - `getLauncherInfo`, `getSettings`, `updateSettings`
  - `detectJava`, `getInstallations`, `getAccounts`, `getServers`, `getWorlds`, `getSkins`, `getDownloads`
  - `startDownload`, `launchMinecraft`, `stopMinecraft`, `getLaunchState`, `showNotification`
  - `windowMinimize`, `windowToggleMaximize`, `windowToggleFullscreen`, `windowClose`
- Native JavaFX undecorated window frame preserves drag, resize, minimize, maximize/restore, close, F11 fullscreen, and saved window bounds.
- When running inside JavaFX WebView, the React `TitleBar` automatically hides its simulated browser window buttons so there are no duplicate controls.

## Running the Desktop App

Open `koma-launcher/` in **IntelliJ IDEA** with **JDK 21**, then run:

```bash
# Run with pre-bundled production React UI (Node.js NOT required)
./gradlew run

# Rebuild React frontend first, sync into src/main/resources/web, then build
./gradlew build -PbuildWeb=true

# Run JUnit 5 tests
./gradlew test
```

## Packaging for Windows 10 / 11 x64

Run on Windows x64 with **JDK 21**:

```bat
:: Option A: Portable standalone app folder (KOMA Launcher.exe + bundled JDK, no WiX needed)
gradlew.bat packageWindowsAppImage

:: Option B: Windows EXE installer (requires WiX Toolset)
gradlew.bat packageWindowsExe
```

Outputs are placed in `build/jpackage/app-image/` and `build/jpackage/output/`.

## Security Notes

- Zero hardcoded secrets or `GEMINI_API_KEY` values exist in React or Java source files.
- `LocalWebAssetServer` binds strictly to loopback (`127.0.0.1`), blocks path traversal (`..`), and sets `X-Content-Type-Options: nosniff`.
- `KomaWebBridge` never exposes Java reflection, arbitrary file access, or shell command execution.
