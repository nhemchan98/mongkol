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
if [ ! -f "build/icon.icns" ] && [ -f "build/icon.png" ]; then
  mkdir -p build/icon.iconset
  for sz in 16 32 128 256 512; do
    sips -z $sz $sz build/icon.png --out build/icon.iconset/icon_${sz}x${sz}.png >/dev/null
    dbl=$((sz * 2))
    sips -z $dbl $dbl build/icon.png --out build/icon.iconset/icon_${sz}x${sz}@2x.png >/dev/null
  done
  iconutil -c icns build/icon.iconset -o build/icon.icns
  rm -rf build/icon.iconset
fi
npm run build:mac

echo "DONE! Your MacBook installer is in: $(pwd)/dist/"
ls -lh dist/*.dmg
