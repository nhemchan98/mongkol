# Mongkol Studio — មង្គល ស្ទូឌីយោ

**100-Style Khmer Wedding Slideshow & Intro Studio** built with **Electron + Rust + FFmpeg** for **Windows & macOS**.

## Features
- **100 Unique Khmer Wedding Styles** across 4 curated collections:
  1. បុរាណខ្មែរ (Traditional Khmer — 25 styles)
  2. ប្រណីតរាត្រី (Royal & Luxury Night — 25 styles)
  3. ផ្កា & រ៉ូមែនទិក (Floral & Romantic — 25 styles)
  4. ទំនើបលាយខ្មែរ (Modern Khmer Fusion — 25 styles)
- **10 Ornate Procedural Frame Geometries** (Floral Gold Circle, Hexagon Blossom, Double Baroque, 3D Polaroid, Khmer Royal Arch, Temple Lotus Crest, Oval Gold, Split Card, Diamond Luxe, Heart Wreath)
- **Fluid Dark Mode & Light Mode** UI with interactive Face/Crop Zoom adjuster & Multi-track Timeline + Audio Waveform
- **Auto Khmer Solar, Lunar (ចន្ទគតិ + ព.ស.) & English Wedding Date**
- **Rust Native Render Core (`mongkol-render-core`)** with automatic GPU hardware acceleration (`h264_nvenc` on Windows NVIDIA, `h264_videotoolbox` on macOS Apple Silicon/Intel, `libx264` fallback)

## Run & Build Commands

### 1. Run Locally (Development / Preview)
```bash
npm start
```

### 2. Build for Windows (`.exe` Installer + Portable)
```bash
npm run build:win
```
Output in `dist/`.

### 3. Build for macOS (`.dmg` & `.zip` Universal for Apple Silicon + Intel)
Run on a MacBook (with Rust & Node.js installed):
```bash
npm install
npm run build:mac
```
Output in `dist/`.
