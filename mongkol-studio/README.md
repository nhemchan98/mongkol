# Mongkol Studio — មង្គល ស្ទូឌីយោ

**Khmer Wedding Slideshow & Intro Maker** for Windows and macOS.

Mongkol Studio is a desktop editing application built with Electron, a Rust rendering core, and FFmpeg. It is designed around Khmer wedding slideshow and intro workflows.

## Highlights

- **100 wedding styles** organized into four collections: Traditional Khmer, Royal & Luxury Night, Floral & Romantic, and Modern Khmer Fusion.
- **Procedural frame designs** with ornamental and Khmer-inspired geometry presets.
- **Multi-track timeline** with audio waveform support and face / crop zoom adjustment.
- **Khmer date support** for solar dates, lunar dates (ចន្ទគតិ + ព.ស.), and English dates.
- **Photo and short-video workflow** with project editing and preview controls.
- **Audio tools** including song-library management and audio preparation helpers.
- **Color tools** including LUT parsing / application and color-profile matching helpers.
- **Native rendering core** written in Rust, using FFmpeg for video encoding and audio muxing.
- **Encoder selection** that probes available encoders and can use NVIDIA NVENC, Apple VideoToolbox, Intel QSV, AMD AMF, or the software `libx264` path when available.

> Hardware acceleration depends on the target device and FFmpeg build. The application probes encoder availability rather than guaranteeing a specific encoder on every computer.

## Technology

| Layer | Technology |
|---|---|
| Desktop shell | Electron 35 |
| Renderer | HTML, CSS, JavaScript |
| Native render process | Rust |
| Media processing | FFmpeg |
| Build / packaging | electron-builder, esbuild |
| Protected build staging | bytenode, javascript-obfuscator |

## Repository structure

```text
.
├── .github/workflows/       # Windows and macOS CI builds
├── mongkol-studio/
│   ├── src/
│   │   ├── main/             # Electron main process, preload, security, media bridge
│   │   └── renderer/         # Editor UI, canvas engine, presets, localization
│   ├── rust-core/            # Rust + FFmpeg render executable
│   ├── scripts/              # Protected build staging
│   ├── assets/               # Fonts and sample media
│   ├── build/                # Application icons
│   └── package.json          # App dependencies and platform build configuration
├── docs/
│   ├── ARCHITECTURE.md
│   └── BUILDING.md
└── package.json              # Root workspace commands
```

## Quick start

From the repository root:

```bash
npm install
npm run dev
```

Or from `mongkol-studio/`:

```bash
npm install
npm run dev
```

Windows users can also run `mongkol-studio/Start_Mongkol_Studio.bat`.

For prerequisites, platform build instructions, and CI artifact downloads, see [Building Mongkol Studio](../docs/BUILDING.md).

## Architecture

The application separates the editor UI, Electron privileged operations, and native media rendering:

- The renderer implements the editor and uses the preload bridge for approved application operations.
- The Electron main process handles window lifecycle, IPC, file dialogs, settings, and process orchestration.
- The Rust process receives rendered frames over standard input and passes them to FFmpeg for encoding.
- Supporting Node.js modules provide audio / color helpers and security-store / project-pack functions.

See [Architecture Overview](../docs/ARCHITECTURE.md) for the component diagram and source map.

## Security configuration

The current Electron window configuration enables context isolation and sandboxing, disables Node.js integration in the renderer, blocks unexpected navigation / popups, and denies browser permission requests by default. The repository also includes a security manager for local encrypted storage and signed-lease / version-check logic.

These are implementation details, not a third-party security certification. Review the source and test the packaged application before distributing it.

## Project files and samples

The application package associates the `.mstudio` extension with Mongkol Studio project files. Sample photos, audio, and Khmer fonts are stored under `mongkol-studio/assets/`.

## Development and builds

- Development: `npm run dev`
- Windows x64: `npm run build:win`
- macOS: `npm run build:mac`

See [Building Mongkol Studio](../docs/BUILDING.md) for full instructions.

## CI artifacts

The GitHub Actions workflow builds Windows and macOS packages. Open the [Actions tab](https://github.com/nhemchan98/mongkol/actions), select a completed workflow run, and download its artifacts.

## Documentation

- [Architecture Overview](../docs/ARCHITECTURE.md)
- [Build Guide](../docs/BUILDING.md)

## License

The application package metadata declares `MIT`. Check the repository's license file and third-party notices before redistribution.
