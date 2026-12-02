#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "1/3 Installing dependencies..."
npm install --ignore-scripts=false

echo "2/3 Bundling static macOS FFmpeg (Zero-Config)..."
mkdir -p resources-bin
if [ ! -f "resources-bin/ffmpeg" ]; then
  npx -y --package=ffmpeg-static node -e "const fs=require('fs'), p=require('ffmpeg-static'); fs.copyFileSync(p, 'resources-bin/ffmpeg');"
  chmod +x resources-bin/ffmpeg
fi

echo "3/3 Building Rust GPU Core + macOS DMG..."
npm run build:mac

echo "DONE! Your MacBook installer is in: $(pwd)/dist/"
ls -lh dist/*.dmg
