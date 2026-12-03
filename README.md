# Mongkol Studio

**A Khmer wedding slideshow and intro maker for Windows and macOS.**

Mongkol Studio is a desktop application for creating Khmer wedding slideshows and intros. The application is built with Electron, a native Rust rendering core, and FFmpeg.

> The application-specific documentation and feature details are maintained in [mongkol-studio/README.md](./mongkol-studio/README.md).

## Highlights

- **100 wedding styles** across Traditional Khmer, Royal & Luxury Night, Floral & Romantic, and Modern Khmer Fusion collections.
- **Procedural frame designs** including Khmer-inspired and ornamental layouts.
- **Multi-track timeline** with audio waveform and face/crop zoom adjustment.
- **Khmer calendar support** for solar dates, lunar dates (ចន្ទគតិ + ព.ស.), and English dates.
- **Native rendering core** written in Rust, with hardware-accelerated H.264 encoding where supported and a software fallback.

## Technology

- Electron 35
- JavaScript
- Rust
- FFmpeg
- electron-builder

## Repository layout

```text
.
├── mongkol-studio/       # Desktop application
│   ├── src/              # Electron application source
│   ├── assets/           # Application assets and samples
│   ├── rust-core/        # Native rendering core
│   └── package.json      # Application scripts and build configuration
├── package.json          # Workspace-level commands
└── README.md
```

## Requirements

- Node.js and npm
- Rust toolchain (required for native rendering builds)
- FFmpeg resources used by the packaging configuration

## Run locally

From the repository root:

```bash
npm install
npm run dev
```

The root scripts delegate to the application in `mongkol-studio/`.

## Build

### Windows

```bash
npm run build:win
```

Builds the Windows x64 installer and portable package.

### macOS

Run on macOS:

```bash
npm run build:mac
```

Builds the macOS DMG and ZIP packages. See the [application README](./mongkol-studio/README.md) for application-specific build notes.

## Documentation

- [Application README](./mongkol-studio/README.md)
- [Architecture Overview](./docs/ARCHITECTURE.md)
- [Build Guide](./docs/BUILDING.md)
- [Portfolio](https://nhemchan98.github.io)

## License

The application package declares the MIT license. Review the repository's license file and third-party dependency licenses before redistributing builds.
