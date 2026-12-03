# Mongkol Studio Architecture

This document describes the architecture visible in the current repository source. It is an implementation map, not a security audit or a claim that every runtime path has been tested.

## System overview

```mermaid
flowchart TB
  UI["Renderer UI<br/>HTML, CSS, JavaScript"]
  PRELOAD["Preload bridge<br/>contextBridge"]
  MAIN["Electron main process<br/>Window, dialogs, files, IPC"]
  SECURITY["Security manager<br/>Encrypted store, version and lease checks"]
  TURBO["Turbo bridge<br/>Audio, color and project-pack helpers"]
  RUST["Rust render core<br/>Frame input and encoder selection"]
  FFMPEG["FFmpeg<br/>Video encoding and audio muxing"]
  FS[("Local files<br/>Settings, media, projects and exports")]

  UI <-->|"Allow-listed API"| PRELOAD
  PRELOAD <-->|"IPC"| MAIN
  MAIN --> SECURITY
  MAIN --> TURBO
  MAIN -->|"Spawn process and stream frames"| RUST
  RUST -->|"FFmpeg process"| FFMPEG
  MAIN <--> FS
  TURBO <--> FS
  FFMPEG --> FS
```

## Responsibilities

### Renderer

The renderer is implemented under `src/renderer/`. The main UI is `index.html`, with application state and interaction logic in `app.js`. Related modules include:

- `canvasEngine.js` — canvas-based preview/rendering support
- `styles100.js` — style, frame, transition, and visual preset definitions
- `i18n.js` — localization strings
- `khmerDate.js` — Khmer date-related logic
- `styles.css` and `theme-init.js` — presentation and theme initialization

The UI includes project editing, photo/video selection, a timeline, audio controls, and export settings, as represented in the renderer source.

### Preload and IPC boundary

`src/main/preload.js` exposes a `mongkolAPI` object through Electron's `contextBridge`. Renderer operations call named methods that invoke or send IPC messages; the renderer does not receive direct Node.js integration.

The BrowserWindow configuration in `src/main/main.js` sets `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`. It also blocks unexpected navigation and new windows, and denies browser permission requests by default.

### Electron main process

`src/main/main.js` owns the application lifecycle and privileged operations, including:

- Creating the application window and registering the local `mongkol-media` protocol
- Opening media and project files through native dialogs
- Loading and saving application settings and the song library
- Resolving the Rust renderer and FFmpeg executable paths
- Launching the Rust render process and managing render progress / power-save prevention
- Initializing the security manager

### Supporting Node.js modules

- `src/main/turboBridge.js` contains audio analysis and preparation helpers, color/LUT operations, and project-pack encryption/decryption helpers.
- `src/main/securityManager.js` contains environment sanitization, encrypted local-store handling, version checks, and signed-lease verification logic.

### Rust and FFmpeg rendering path

The Rust crate is in `rust-core/`. Its executable supports `probe` and `render` commands.

The Rust process reads length-prefixed frame data from standard input, streams frames to FFmpeg, and writes progress events to standard output. The encoder-selection code probes available FFmpeg encoders and includes hardware paths such as NVIDIA NVENC, Apple VideoToolbox, Intel QSV, and AMD AMF, with `libx264` as a software fallback.

Actual hardware acceleration depends on the host hardware and the FFmpeg build. The fallback path does not imply that every machine has a hardware encoder.

## Packaging flow

The package scripts in `package.json` define this sequence for Windows and macOS:

1. Compile the Rust release binary.
2. Run `scripts/build-protected.js` to stage the app, bundle/minify/obfuscate JavaScript, and prepare the protected application directory.
3. Run electron-builder against the staged directory for the requested platform.

The build configuration copies the Rust executable, the native addon file, and FFmpeg resources into packaged application resources.

## Key source files

| Concern | Source |
|---|---|
| Electron lifecycle and IPC | `src/main/main.js` |
| Renderer bridge | `src/main/preload.js` |
| Security and local store | `src/main/securityManager.js` |
| Audio / color / project-pack helpers | `src/main/turboBridge.js` |
| UI and editor state | `src/renderer/app.js` |
| Canvas engine | `src/renderer/canvasEngine.js` |
| Presets and styles | `src/renderer/styles100.js` |
| Native rendering | `rust-core/src/main.rs` |
| Protected build staging | `scripts/build-protected.js` |
| Platform packaging | `package.json` |

## Notes and boundaries

- This diagram is based on repository source inspection; it is not a complete runtime trace.
- No automated security audit is implied by the Electron configuration summary.
- Encoder availability and export performance must be verified on the target machine.
- The repository currently does not include a dedicated product screenshot set. Add real screenshots from the running app before documenting visual claims with images.
