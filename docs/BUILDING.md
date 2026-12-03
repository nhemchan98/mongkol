# Building Mongkol Studio

These instructions are based on the repository's current package scripts and GitHub Actions workflow. Run commands from the indicated directory.

## Prerequisites

- Node.js 22 (the version configured by the repository's CI workflow)
- npm
- Rust stable toolchain and Cargo
- Platform build tools required by Electron / electron-builder
- FFmpeg binary available to the app during development; CI downloads a platform-specific static FFmpeg binary into `resources-bin/`

## Install dependencies

From `mongkol-studio/`:

```bash
npm install
```

## Run in development

From `mongkol-studio/`:

```bash
npm run dev
```

Or use the root workspace command from the repository root:

```bash
npm run dev
```

The Windows helper `Start_Mongkol_Studio.bat` runs from its own directory, installs npm dependencies if Electron is missing, and starts the app.

## Build for Windows x64

From `mongkol-studio/`:

```bash
npm run build:win
```

This script compiles the Rust core, prepares the protected build staging directory, and invokes electron-builder for Windows x64. The configured Windows targets are NSIS installer and portable executable.

From the repository root, use:

```bash
npm run build:win
```

## Build for macOS

Run on macOS, from `mongkol-studio/`:

```bash
npm run build:mac
```

This script compiles the Rust core, prepares the protected build staging directory, and invokes electron-builder for macOS DMG and ZIP targets.

From the repository root, use:

```bash
npm run build:mac
```

## Build outputs

The electron-builder configuration writes packaged outputs to `dist/` relative to the application build configuration.

## CI builds

The workflow at `.github/workflows/build.yml` runs on pushes to `main` / `master` and manual dispatch. It configures Node.js 22 and Rust stable, obtains a static FFmpeg binary, builds the platform package, and uploads artifacts for the workflow run.

To download a CI artifact:

1. Open the repository's **Actions** tab.
2. Select the completed build workflow run.
3. Download the Windows or macOS artifact from the run summary.

## Troubleshooting checklist

- Confirm Node.js and npm are available: `node --version` and `npm --version`.
- Confirm Rust is available: `rustc --version` and `cargo --version`.
- Confirm the FFmpeg executable is available to the app. CI stages it in `resources-bin/`; local development may use an installed `ffmpeg` on PATH.
- If the native render core is missing, run the Rust build script before launching a render.
- Check the GitHub Actions log for the failing build step rather than assuming a package was produced.

## Platform note

Build artifacts should be tested on the target operating system before distribution. This document does not claim that a successful CI build guarantees runtime compatibility on every Windows or macOS machine.
