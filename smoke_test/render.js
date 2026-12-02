const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const puppeteer = require('puppeteer-core');

const ROOT = __dirname;
const OUT_MP4 = path.join(ROOT, '..', 'khmer_wedding_smoke_test_1m.mp4');
const AUDIO_WAV = path.join(ROOT, 'assets', 'wedding_music.wav');
const PREVIEW_DIR = path.join(ROOT, 'previews');
const FPS = 30;
const DURATION_SEC = 60;
const TOTAL_FRAMES = FPS * DURATION_SEC;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      let filePath;
      if (urlPath === '/' || urlPath === '/engine.html') {
        filePath = path.join(ROOT, 'engine.html');
      } else if (urlPath.startsWith('/assets/')) {
        filePath = path.join(ROOT, urlPath);
      } else if (urlPath.startsWith('/fonts/')) {
        const fontName = path.basename(urlPath);
        const bundledFont = path.join(ROOT, '..', 'mongkol-studio', 'assets', 'fonts', fontName);
        filePath = fs.existsSync(bundledFont)
          ? bundledFont
          : path.join('C:\\Windows\\Fonts', fontName);
      } else {
        res.writeHead(404);
        return res.end('Not found');
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        return res.end('Missing: ' + filePath);
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function main() {
  fs.mkdirSync(PREVIEW_DIR, { recursive: true });
  const { server, port } = await startServer();
  console.log(`Local asset server running on http://127.0.0.1:${port}`);

  const chromePath = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--window-size=1920,1080'
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/engine.html`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.assetsReady === true, { timeout: 20000 });
  console.log('Engine & Khmer fonts loaded. Starting 1080p 30fps render (1800 frames)...');

  const cdp = await page.createCDPSession();

  // Spawn FFmpeg piping JPEG frames + romantic wedding WAV audio
  const ffmpeg = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(FPS),
    '-i', '-',
    '-i', AUDIO_WAV,
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-shortest',
    '-movflags', '+faststart',
    OUT_MP4
  ], { stdio: ['pipe', 'inherit', 'pipe'] });

  let ffmpegErr = '';
  ffmpeg.stderr.on('data', d => { ffmpegErr += d.toString(); });

  const previewFrames = new Set([120, 420, 690, 960, 1200, 1440, 1680]);
  const t0 = Date.now();

  for (let i = 0; i < TOTAL_FRAMES; i++) {
    const sec = i / FPS;
    await page.evaluate((t) => window.renderFrame(t), sec);
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 93
    });
    const buf = Buffer.from(data, 'base64');

    if (previewFrames.has(i)) {
      fs.writeFileSync(path.join(PREVIEW_DIR, `frame_${String(i).padStart(4, '0')}.jpg`), buf);
    }

    if (!ffmpeg.stdin.write(buf)) {
      await new Promise(resolve => ffmpeg.stdin.once('drain', resolve));
    }

    if ((i + 1) % 180 === 0 || i === TOTAL_FRAMES - 1) {
      const pct = (((i + 1) / TOTAL_FRAMES) * 100).toFixed(0);
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`Rendered ${i + 1}/${TOTAL_FRAMES} (${pct}%) - ${elapsed}s elapsed`);
    }
  }

  ffmpeg.stdin.end();
  await new Promise((resolve, reject) => {
    ffmpeg.on('close', code => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited ${code}:\n${ffmpegErr.slice(-1500)}`));
    });
  });

  await browser.close();
  server.close();

  const stats = fs.statSync(OUT_MP4);
  console.log(`DONE! Output MP4: ${OUT_MP4} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
