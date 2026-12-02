const { app, BrowserWindow, ipcMain, dialog, shell, screen, session, safeStorage, powerSaveBlocker, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { fileURLToPath, pathToFileURL } = require('url');
const { spawn } = require('child_process');
const turboBridge = require('./turboBridge');
const securityManager = require('./securityManager');

securityManager.purgeUnsafeEnv();

// Register privileged local-media protocol so webSecurity stays enabled without tainting canvas or blocking video streaming
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mongkol-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
]);

// Prevent Windows 11 / Chromium from throttling or pausing rendering/video-export when minimized or covered
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,IntensiveWakeUpThrottling');

let mainWindow = null;
let renderProc = null;
let renderPowerBlockerId = null;
let renderTotalFrames = 0;
let renderFramesWritten = 0;
let lastRenderResult = { code: 0, error: '' };
const activeTempAudioFiles = new Set();

function startRenderPowerGuard(totalFrames = 0) {
  renderTotalFrames = Math.max(1, Number(totalFrames) || 1);
  renderFramesWritten = 0;
  try {
    if (renderPowerBlockerId === null || !powerSaveBlocker.isStarted(renderPowerBlockerId)) {
      renderPowerBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    }
  } catch (_) {}
  try {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(0.01);
  } catch (_) {}
}

function stopRenderPowerGuard() {
  try {
    if (renderPowerBlockerId !== null && powerSaveBlocker.isStarted(renderPowerBlockerId)) {
      powerSaveBlocker.stop(renderPowerBlockerId);
    }
  } catch (_) {}
  renderPowerBlockerId = null;
  try {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(-1);
  } catch (_) {}
}

function cleanupTempAudioFiles() {
  for (const tmp of activeTempAudioFiles) {
    try {
      if (tmp && fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch (_) {}
  }
  activeTempAudioFiles.clear();
}

function safeFileUrlToPath(urlOrPath) {
  if (!urlOrPath || typeof urlOrPath !== 'string') return '';
  if (urlOrPath.startsWith('data:')) return '';
  if (urlOrPath.startsWith('file://')) {
    try {
      return fileURLToPath(urlOrPath);
    } catch (_) {
      return decodeURIComponent(urlOrPath.replace(/^file:\/\/\/?/, ''));
    }
  }
  return urlOrPath;
}

function getRustBinaryPath() {
  const exe = process.platform === 'win32' ? 'mongkol-render-core.exe' : 'mongkol-render-core';
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'bin', exe);
  }
  return path.join(__dirname, '..', '..', 'rust-core', 'target', 'release', exe);
}

function getFfmpegPath() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const bundled = app.isPackaged
    ? path.join(process.resourcesPath, 'bin', exe)
    : path.join(__dirname, '..', '..', 'resources-bin', exe);
  if (fs.existsSync(bundled)) return bundled;
  return 'ffmpeg';
}

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'mongkol-settings.json');
}

function getSongLibDir() {
  return path.join(app.getPath('userData'), 'song-library');
}

function getSongLibIndexPath() {
  return path.join(getSongLibDir(), 'song-library.json');
}

function getBuiltInSampleAudioPath() {
  const assetsDir = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'assets', 'samples')
    : path.join(__dirname, '..', '..', 'assets', 'samples');
  return path.join(assetsDir, 'wedding_music.wav');
}

function readSongLibrary() {
  const libDir = getSongLibDir();
  const idxPath = getSongLibIndexPath();
  let items = [];
  try {
    if (fs.existsSync(idxPath)) {
      const parsed = JSON.parse(fs.readFileSync(idxPath, 'utf-8'));
      if (Array.isArray(parsed)) {
        items = parsed.filter((s) => s && s.path && fs.existsSync(s.path));
      }
    }
  } catch (_) {}

  const builtInPath = getBuiltInSampleAudioPath();
  const hasBuiltIn = items.some((s) => s.id === 'builtin_wedding');
  if (!hasBuiltIn && fs.existsSync(builtInPath)) {
    items.unshift({
      id: 'builtin_wedding',
      name: 'Built-in Romantic Wedding Music',
      path: builtInPath,
      isBuiltIn: true,
      createdAt: 0
    });
  }
  return items;
}

function writeSongLibrary(items) {
  const libDir = getSongLibDir();
  fs.mkdirSync(libDir, { recursive: true });
  const toSave = items.filter((s) => !s.isBuiltIn);
  fs.writeFileSync(getSongLibIndexPath(), JSON.stringify(toSave, null, 2), 'utf-8');
}

function importAudioFilesToLibrary(filePaths) {
  const audioExts = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']);
  const libDir = getSongLibDir();
  fs.mkdirSync(libDir, { recursive: true });
  const items = readSongLibrary();
  const added = [];

  for (const srcPath of filePaths) {
    if (!srcPath || !fs.existsSync(srcPath)) continue;
    const ext = path.extname(srcPath).toLowerCase();
    if (!audioExts.has(ext)) continue;
    const baseName = path.basename(srcPath, ext);
    const id = `song_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safeFile = `${id}${ext}`;
    const destPath = path.join(libDir, safeFile);
    try {
      fs.copyFileSync(srcPath, destPath);
      const entry = {
        id,
        name: baseName,
        path: destPath,
        isBuiltIn: false,
        createdAt: Date.now()
      };
      items.push(entry);
      added.push(entry);
    } catch (_) {}
  }

  writeSongLibrary(items);
  return { added, list: readSongLibrary() };
}

function getSavedThemeBg() {
  try {
    const file = getSettingsPath();
    if (fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (data?.theme === 'light') return '#f4f1ea';
    }
  } catch (_) {}
  return '#080f20';
}

let windowShown = false;
function revealMainWindow() {
  if (windowShown || !mainWindow || mainWindow.isDestroyed()) return;
  windowShown = true;
  if (!mainWindow.isMaximized()) mainWindow.maximize();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.setOpacity(1);
  mainWindow.focus();
}

function createWindow() {
  windowShown = false;
  const wa = screen.getPrimaryDisplay().workArea;
  mainWindow = new BrowserWindow({
    x: wa.x,
    y: wa.y,
    width: wa.width,
    height: wa.height,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    opacity: 0,
    paintWhenInitiallyHidden: true,
    backgroundColor: getSavedThemeBg(),
    title: 'Mongkol Studio',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      backgroundThrottling: false,
      devTools: !app.isPackaged || process.argv.includes('--dev')
    }
  });
  try { mainWindow.webContents.setBackgroundThrottling(false); } catch (_) {}

  // Layer 7: Block ALL unexpected navigations (including accidental Explorer file drops) & popups
  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.setMenuBarVisibility(false);
  // Maximize immediately while opacity is 0 (invisible) so Chromium paints its VERY FIRST frame
  // at the exact final maximized OS client dimensions — zero black flash, zero resize jump!
  mainWindow.maximize();

  // Safety fallback in case renderer takes longer than expected
  mainWindow.webContents.once('did-finish-load', () => {
    setTimeout(revealMainWindow, 2000);
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

function extractProjectArg(argv) {
  if (!Array.isArray(argv)) return null;
  return argv.find((arg) => typeof arg === 'string' && arg.toLowerCase().endsWith('.mstudio') && fs.existsSync(arg)) || null;
}

let pendingProjectFile = extractProjectArg(process.argv);

function readProjectFilePayload(filePath) {
  const buf = fs.readFileSync(filePath);
  let content;
  try {
    content = turboBridge.decryptPackBuffer(buf);
  } catch (_) {
    content = buf.toString('utf-8');
  }
  return { path: filePath, content };
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const filePath = extractProjectArg(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (filePath) {
        try {
          mainWindow.webContents.send('open-project-file', readProjectFilePayload(filePath));
        } catch (_) {}
      }
    } else if (filePath) {
      pendingProjectFile = filePath;
    }
  });
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (!filePath || !filePath.toLowerCase().endsWith('.mstudio')) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('open-project-file', readProjectFilePayload(filePath));
      mainWindow.focus();
    } catch (_) {}
  } else {
    pendingProjectFile = filePath;
  }
});

app.whenReady().then(async () => {
  if (!gotSingleLock) return;
  protocol.handle('mongkol-media', async (request) => {
    try {
      const u = new URL(request.url);
      let filePath = decodeURIComponent(u.pathname || '');
      if (process.platform === 'win32' && /^\/[a-zA-Z]:/.test(filePath)) {
        filePath = filePath.slice(1);
      }
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not found', { status: 404 });
      }
      const resp = await net.fetch(pathToFileURL(filePath).toString(), {
        headers: request.headers
      });
      const headers = new Headers(resp.headers);
      headers.set('Access-Control-Allow-Origin', '*');
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers
      });
    } catch (_) {
      return new Response('Bad request', { status: 400 });
    }
  });
  // Layer 7: Deny dangerous browser permissions by default
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  // Layer 8 / 11 / 12 / 14 / 16: Initialize encrypted security store after ready
  const secStatus = await securityManager.initSecurityAfterReady(app, safeStorage);
  if (!secStatus.allowed) {
    dialog.showErrorBox(
      'Mongkol Studio — License / Version Check',
      secStatus.reason === 'version_revoked'
        ? `Please update Mongkol Studio to v${secStatus.minSupportedVersion} or newer.`
        : `License verification required (${secStatus.reason || 'unauthorized'}).`
    );
    app.quit();
    return;
  }
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (renderProc) {
    try { renderProc.kill(); } catch (_) {}
  }
  stopRenderPowerGuard();
  cleanupTempAudioFiles();
  if (process.platform !== 'darwin') app.quit();
});

// ==========================================
// IPC HANDLERS
// ==========================================
ipcMain.on('app-ready', () => {
  revealMainWindow();
});

ipcMain.handle('load-settings', () => {
  try {
    const file = getSettingsPath();
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    // Validate file paths still exist on disk so startup never breaks if user moved files
    if (data.audioPath && !fs.existsSync(data.audioPath)) {
      data.audioPath = '';
      data.audioLabel = '';
    }
    if (data.project) {
      if (data.project.groomPhoto?.path && !fs.existsSync(data.project.groomPhoto.path)) {
        data.project.groomPhoto = null;
      }
      if (data.project.bridePhoto?.path && !fs.existsSync(data.project.bridePhoto.path)) {
        data.project.bridePhoto = null;
      }
      if (data.project.closingPhoto?.path && !fs.existsSync(data.project.closingPhoto.path)) {
        data.project.closingPhoto = null;
      }
      if (data.project.studioLogo?.path && !fs.existsSync(data.project.studioLogo.path)) {
        if (data.project.studioLogo.dataUrl) {
          data.project.studioLogo.src = data.project.studioLogo.dataUrl;
          data.project.studioLogo.path = '';
        } else {
          data.project.studioLogo = null;
        }
      }
      if (Array.isArray(data.project.overlays)) {
        data.project.overlays = data.project.overlays.filter((ov) => {
          if (!ov || ov.type === 'text' || !ov.src || String(ov.src).startsWith('data:')) return Boolean(ov);
          const localP = safeFileUrlToPath(ov.src);
          return !localP || fs.existsSync(localP);
        });
      }
      if (Array.isArray(data.project.photos)) {
        data.project.photos = data.project.photos
          .filter((p) => !p?.path || fs.existsSync(p.path))
          .map((p) => {
            let copy = p;
            if (copy?.secondPhoto?.path && !fs.existsSync(copy.secondPhoto.path)) {
              copy = { ...copy };
              delete copy.secondPhoto;
            }
            if (copy?.thirdPhoto?.path && !fs.existsSync(copy.thirdPhoto.path)) {
              copy = { ...copy };
              delete copy.thirdPhoto;
            }
            return copy;
          });
      }
    }
    return data;
  } catch (_) {
    return null;
  }
});

ipcMain.handle('save-settings', (_, data) => {
  try {
    const file = getSettingsPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.on('save-settings-sync', (event, data) => {
  try {
    const file = getSettingsPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    event.returnValue = true;
  } catch (_) {
    event.returnValue = false;
  }
});

ipcMain.handle('get-app-paths', () => {
  const assetsDir = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'assets', 'samples')
    : path.join(__dirname, '..', '..', 'assets', 'samples');
  return {
    samplesDir: assetsDir,
    iconPath: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    platform: process.platform,
    version: app.getVersion()
  };
});

ipcMain.handle('probe-rust', async () => {
  const bin = getRustBinaryPath();
  const ffmpeg = getFfmpegPath();
  if (!fs.existsSync(bin)) {
    return { ok: false, error: 'Rust binary not found at ' + bin, encoder: 'none' };
  }
  return new Promise((resolve) => {
    const p = spawn(bin, ['probe', ffmpeg], {
      windowsHide: true,
      env: securityManager.getSanitizedChildEnv()
    });
    let out = '';
    p.stdout.on('data', d => { out += d.toString(); });
    p.on('close', () => {
      try {
        resolve(JSON.parse(out.trim()));
      } catch {
        resolve({ ok: false, error: out || 'Probe parse failed', encoder: 'libx264' });
      }
    });
    p.on('error', err => resolve({ ok: false, error: err.message, encoder: 'none' }));
  });
});

ipcMain.handle('pick-photos', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'ជ្រើសរើសរូបភាព ឬ វីដេអូខ្លីៗ (Select Photos & Short Videos)',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Photos & Short Videos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'mp4', 'mov', 'webm', 'm4v'] },
      { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] },
      { name: 'Videos', extensions: ['mp4', 'mov', 'webm', 'm4v'] }
    ]
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('pick-single-photo', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'ជ្រើសរើសរូបភាព (Select Photo)',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }]
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('pick-single-video', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'ជ្រើសរើសវីដេអូ (Select Video)',
    properties: ['openFile'],
    filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'webm', 'm4v'] }]
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('pick-single-media', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'ប្ដូររូបភាព ឬ វីដេអូ (Replace Image or Video)',
    properties: ['openFile'],
    filters: [
      { name: 'Photos & Short Videos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'mp4', 'mov', 'webm', 'm4v'] },
      { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] },
      { name: 'Videos', extensions: ['mp4', 'mov', 'webm', 'm4v'] }
    ]
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('pick-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'ជ្រើសរើស Folder រូបភាព (Select Photo Folder)',
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths[0]) return [];
  const dir = res.filePaths[0];
  const exts = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.mp4', '.mov', '.webm', '.m4v']);
  return fs.readdirSync(dir)
    .filter(f => exts.has(path.extname(f).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map(f => path.join(dir, f));
});

ipcMain.handle('pick-audio', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'ជ្រើសរើសចម្រៀង (Select Wedding Song)',
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] }]
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('pick-srt', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '🎤 ជ្រើសរើសឯកសារអក្សរចម្រៀងខារ៉ាអូខេ (.SRT / .LRC)',
    properties: ['openFile'],
    filters: [
      { name: 'Karaoke Subtitles (.srt, .lrc, .vtt)', extensions: ['srt', 'lrc', 'vtt', 'txt'] }
    ]
  });
  if (res.canceled || !res.filePaths[0]) return null;
  try {
    const filePath = res.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf-8');
    return { path: filePath, name: path.basename(filePath), content };
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('read-text-file', async (_, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return { path: filePath, name: path.basename(filePath), content };
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('pick-lut', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '🎨 ជ្រើសរើស 3D LUT (.cube)',
    properties: ['openFile'],
    filters: [{ name: '3D LUT (.cube)', extensions: ['cube'] }]
  });
  if (res.canceled || !res.filePaths[0]) return null;
  try {
    const filePath = res.filePaths[0];
    return { path: filePath, name: path.basename(filePath), content: fs.readFileSync(filePath, 'utf-8') };
  } catch (err) {
    return { error: err.message };
  }
});

// ==========================================
// KCUT TURBO CORE RUST ENGINE IPC (6 MODULES)
// ==========================================
ipcMain.handle('turbo-info', () => turboBridge.getTurboInfo());

ipcMain.handle('turbo-analyze-audio', async (_, audioPath) => {
  try {
    return await turboBridge.analyzeAudio(getFfmpegPath(), audioPath);
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('turbo-khmer-karaoke', (_, cues) => {
  return turboBridge.tokenizeKhmerCues(cues);
});

ipcMain.handle('turbo-apply-lut', (_, opts = {}) => {
  const out = turboBridge.applyLutRgba(opts.rgba, opts.lut, opts.intensity);
  return out ? new Uint8Array(out) : null;
});

ipcMain.handle('turbo-apply-lumetri', (_, opts = {}) => {
  const out = turboBridge.applyLumetriGrade(opts.rgba, opts.width, opts.height, opts.params);
  return out ? new Uint8Array(out) : null;
});

ipcMain.handle('turbo-match-color', (_, opts = {}) => {
  return turboBridge.matchColorProfiles(
    opts.refRgba, opts.refW, opts.refH,
    opts.targetRgba, opts.targetW, opts.targetH
  );
});

ipcMain.handle('turbo-build-loop-audio', async (_, opts = {}) => {
  try {
    cleanupTempAudioFiles();
    const outWav = path.join(app.getPath('temp'), `mongkol_turbo_audio_${Date.now()}.wav`);
    const res = await turboBridge.buildSeamlessNormalizedAudio(
      getFfmpegPath(),
      opts.audioPath,
      Number(opts.targetDuration) || 60,
      outWav,
      opts.duckRegions || [],
      opts.bgVolume ?? 0.9
    );
    if (res?.ok && res.path === outWav) {
      activeTempAudioFiles.add(outWav);
    }
    return res;
  } catch (err) {
    return { ok: false, path: opts.audioPath, error: err.message };
  }
});

ipcMain.handle('turbo-export-pack', async (_, jsonStr) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: '🔐 រក្សាទុកកញ្ចប់ Template ការពារ (AES-256-GCM .mkpack)',
    defaultPath: 'mongkol-wedding-pack.mkpack',
    filters: [{ name: 'Mongkol Encrypted Pack (.mkpack)', extensions: ['mkpack'] }]
  });
  if (res.canceled || !res.filePath) return { saved: false };
  try {
    const enc = turboBridge.encryptPackBuffer(jsonStr);
    fs.writeFileSync(res.filePath, enc);
    shell.showItemInFolder(res.filePath);
    return { saved: true, filePath: res.filePath };
  } catch (err) {
    return { saved: false, error: err.message };
  }
});

ipcMain.handle('turbo-import-pack', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '🔓 បើកកញ្ចប់ Template (.mkpack)',
    properties: ['openFile'],
    filters: [{ name: 'Mongkol Encrypted Pack (.mkpack)', extensions: ['mkpack'] }]
  });
  if (res.canceled || !res.filePaths[0]) return null;
  try {
    const buf = fs.readFileSync(res.filePaths[0]);
    const content = turboBridge.decryptPackBuffer(buf);
    return { path: res.filePaths[0], name: path.basename(res.filePaths[0]), content };
  } catch (err) {
    return { error: err.message };
  }
});

// ==========================================
// SONG LIBRARY & FFMPEG BASIC AUDIO EDITOR IPC
// ==========================================
ipcMain.handle('songlib-list', () => {
  return readSongLibrary();
});

ipcMain.handle('songlib-import', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'បន្ថែមចម្រៀងចូលបណ្ណាល័យ (Add Songs to Library)',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio Files', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] }]
  });
  if (res.canceled || !res.filePaths.length) return { added: [], list: readSongLibrary() };
  return importAudioFilesToLibrary(res.filePaths);
});

ipcMain.handle('songlib-import-paths', (_, filePaths) => {
  if (!Array.isArray(filePaths) || !filePaths.length) return { added: [], list: readSongLibrary() };
  return importAudioFilesToLibrary(filePaths);
});

ipcMain.handle('songlib-delete', (_, id) => {
  const items = readSongLibrary();
  const target = items.find((s) => s.id === id);
  if (target && !target.isBuiltIn) {
    const libDir = getSongLibDir();
    if (target.path && target.path.startsWith(libDir) && fs.existsSync(target.path)) {
      try { fs.unlinkSync(target.path); } catch (_) {}
    }
    const next = items.filter((s) => s.id !== id);
    writeSongLibrary(next);
  }
  return readSongLibrary();
});

ipcMain.handle('songlib-edit-audio', async (_, opts) => {
  const { sourcePath, saveName, startSec = 0, endSec = 0, fadeIn = 0, fadeOut = 0, volume = 1.0 } = opts || {};
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    return { ok: false, error: 'Source audio file not found' };
  }
  const clipDur = Math.max(1, Number(endSec) - Number(startSec));
  const libDir = getSongLibDir();
  fs.mkdirSync(libDir, { recursive: true });
  const id = `edit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const outPath = path.join(libDir, `${id}.mp3`);

  const filters = [];
  const vol = Math.max(0.1, Math.min(2.5, Number(volume) || 1.0));
  if (Math.abs(vol - 1.0) > 0.01) {
    filters.push(`volume=${vol.toFixed(2)}`);
  }
  const fi = Math.max(0, Math.min(clipDur * 0.45, Number(fadeIn) || 0));
  if (fi > 0.05) {
    filters.push(`afade=t=in:st=0:d=${fi.toFixed(2)}`);
  }
  const fo = Math.max(0, Math.min(clipDur * 0.45, Number(fadeOut) || 0));
  if (fo > 0.05) {
    const foStart = Math.max(0, clipDur - fo);
    filters.push(`afade=t=out:st=${foStart.toFixed(2)}:d=${fo.toFixed(2)}`);
  }

  const args = [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-ss', String(Math.max(0, Number(startSec) || 0).toFixed(3)),
    '-t', String(clipDur.toFixed(3)),
    '-i', sourcePath
  ];
  if (filters.length) {
    args.push('-af', filters.join(','));
  }
  args.push('-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outPath);

  return new Promise((resolve) => {
    const ff = spawn(getFfmpegPath(), args, {
      windowsHide: true,
      env: securityManager.getSanitizedChildEnv()
    });
    let errText = '';
    ff.stderr.on('data', (d) => { errText += d.toString(); });
    ff.on('error', (err) => resolve({ ok: false, error: err.message }));
    ff.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(outPath)) {
        return resolve({ ok: false, error: errText.trim() || `FFmpeg exited with code ${code}` });
      }
      const items = readSongLibrary();
      const cleanName = (saveName || 'Edited Song').trim();
      const entry = {
        id,
        name: cleanName,
        path: outPath,
        isBuiltIn: false,
        edited: true,
        createdAt: Date.now()
      };
      items.push(entry);
      writeSongLibrary(items);
      resolve({ ok: true, song: entry, list: readSongLibrary() });
    });
  });
});

function embedLogoDataUrl(jsonString) {
  try {
    const parsed = JSON.parse(jsonString);
    const logo = parsed?.project?.studioLogo;
    if (logo && !logo.dataUrl) {
      let logoPath = logo.path || '';
      if (!logoPath && typeof logo.src === 'string' && logo.src.startsWith('file://')) {
        logoPath = safeFileUrlToPath(logo.src);
      }
      if (logoPath && fs.existsSync(logoPath)) {
        const ext = path.extname(logoPath).toLowerCase();
        const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : (ext === '.webp' ? 'image/webp' : 'image/png');
        logo.dataUrl = `data:${mime};base64,${fs.readFileSync(logoPath).toString('base64')}`;
        return JSON.stringify(parsed);
      }
    }
  } catch (_) {}
  return jsonString;
}

ipcMain.handle('save-project', async (_, jsonString) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'រក្សាទុក Project (Save Mongkol Project)',
    defaultPath: 'Wedding_Project.mstudio',
    filters: [{ name: 'Mongkol Studio Project', extensions: ['mstudio'] }]
  });
  if (res.canceled || !res.filePath) return null;
  const enriched = embedLogoDataUrl(jsonString);
  const outBuf = turboBridge.encryptPackBuffer(enriched);
  fs.writeFileSync(res.filePath, outBuf);
  return res.filePath;
});

ipcMain.handle('open-project', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'បើក Project (Open Mongkol Project)',
    properties: ['openFile'],
    filters: [{ name: 'Mongkol Studio Project', extensions: ['mstudio'] }]
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return readProjectFilePayload(res.filePaths[0]);
});

ipcMain.handle('open-project-path', async (_, filePath) => {
  if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) return null;
  const lower = filePath.toLowerCase();
  if (!lower.endsWith('.mstudio') && !lower.endsWith('.mkpack')) return null;
  try {
    return readProjectFilePayload(filePath);
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('get-pending-project', async () => {
  if (!pendingProjectFile) return null;
  const f = pendingProjectFile;
  pendingProjectFile = null;
  try {
    return readProjectFilePayload(f);
  } catch (_) {
    return null;
  }
});

ipcMain.handle('get-default-export-dir', async () => {
  try {
    const v = app.getPath('videos');
    if (v && fs.existsSync(v)) return v;
  } catch (_) {}
  return app.getPath('desktop');
});

ipcMain.handle('pick-export-dir', async (_, currentDir) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'ជ្រើសរើស Folder សម្រាប់រក្សាទុកវីដេអូ (Select Export Folder)',
    defaultPath: (currentDir && fs.existsSync(currentDir)) ? currentDir : app.getPath('videos'),
    properties: ['openDirectory', 'createDirectory']
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('resolve-export-path', async (_, { dir, fileName }) => {
  const baseDir = (dir && fs.existsSync(dir)) ? dir : app.getPath('videos');
  let clean = String(fileName || 'Mongkol_Wedding.mp4').replace(/[<>:"/\\|?*]/g, '_').trim();
  if (!clean.toLowerCase().endsWith('.mp4')) clean += '.mp4';
  const parsed = path.parse(clean);
  let candidate = path.join(baseDir, clean);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(baseDir, `${parsed.name}_${n}${parsed.ext}`);
    n += 1;
  }
  return candidate;
});

ipcMain.handle('choose-output-mp4', async (_, defaultName) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'នាំចេញវីដេអូ MP4 (Export Wedding Video)',
    defaultPath: defaultName || 'Mongkol_Wedding_1080p.mp4',
    filters: [{ name: 'MP4 Video', extensions: ['mp4'] }]
  });
  return res.canceled ? null : res.filePath;
});

ipcMain.handle('reveal-file', async (_, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  }
});

ipcMain.handle('save-cover-png', async (_, opts = {}) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: '📸 រក្សាទុករូបភាព Cover 4K (Save 4K Wedding Cover)',
    defaultPath: opts.defaultName || 'mongkol-wedding-cover-4k.png',
    filters: [
      { name: 'PNG Image (4K Lossless)', extensions: ['png'] },
      { name: 'JPEG Image', extensions: ['jpg', 'jpeg'] }
    ]
  });
  if (res.canceled || !res.filePath) return { saved: false };
  try {
    const buf = Buffer.from(opts.bytes);
    fs.writeFileSync(res.filePath, buf);
    shell.showItemInFolder(res.filePath);
    return { saved: true, filePath: res.filePath };
  } catch (err) {
    return { saved: false, error: err.message };
  }
});

// ==========================================
// RUST FAST RENDER PIPELINE IPC
// ==========================================
ipcMain.handle('render-start', async (_, opts) => {
  const bin = getRustBinaryPath();
  if (!fs.existsSync(bin)) {
    throw new Error('Rust render engine not found: ' + bin);
  }
  if (renderProc) {
    try { renderProc.kill(); } catch (_) {}
    renderProc = null;
  }

  const args = [
    'render',
    '--ffmpeg', getFfmpegPath(),
    '--output', opts.outputPath,
    '--fps', String(opts.fps || 30),
    '--frames', String(opts.totalFrames || 1800),
    '--quality', String(opts.quality || 'balanced'),
    '--res', String(opts.resTier || 1080)
  ];
  if (opts.width && opts.height) {
    args.push('--width', String(opts.width), '--height', String(opts.height));
  }
  if (opts.audioPath && fs.existsSync(opts.audioPath)) {
    args.push('--audio', opts.audioPath);
  }
  if (opts.useHardware === false) {
    args.push('--no-hw');
  }

  startRenderPowerGuard(opts.totalFrames || 1800);

  renderProc = spawn(bin, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: securityManager.getSanitizedChildEnv()
  });
  lastRenderResult = { code: 0, error: '' };
  renderProc.stdin.on('error', () => {});

  let stdoutBuf = '';
  renderProc.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString();
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const msg = JSON.parse(trimmed);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('render-progress', msg);
        }
      } catch (_) {}
    }
  });

  let stderrBuf = '';
  renderProc.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  renderProc.on('close', (code) => {
    const errText = stderrBuf.trim();
    lastRenderResult = { code: code ?? -1, error: errText };
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('render-closed', { code: code ?? -1, error: errText });
    }
    renderProc = null;
    stopRenderPowerGuard();
    cleanupTempAudioFiles();
  });

  return { started: true };
});

ipcMain.handle('render-write-frame', async (_, frameUint8) => {
  if (!renderProc || !renderProc.stdin || renderProc.stdin.destroyed || !renderProc.stdin.writable) {
    return { ok: false, error: lastRenderResult.error || 'Render stream closed' };
  }
  const buf = Buffer.from(frameUint8);
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32LE(buf.length, 0);
  const packet = Buffer.concat([header, buf]);
  try {
    if (!renderProc.stdin.write(packet)) {
      await new Promise((resolve) => {
        const stdin = renderProc?.stdin;
        if (!stdin || stdin.destroyed) return resolve();
        const done = () => {
          stdin.removeListener('drain', done);
          stdin.removeListener('close', done);
          stdin.removeListener('error', done);
          resolve();
        };
        stdin.once('drain', done);
        stdin.once('close', done);
        stdin.once('error', done);
      });
    }
    renderFramesWritten++;
    if (renderFramesWritten % 10 === 0 || renderFramesWritten >= renderTotalFrames) {
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setProgressBar(Math.max(0.01, Math.min(0.99, renderFramesWritten / Math.max(1, renderTotalFrames))));
        }
      } catch (_) {}
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

let pendingFinishResolve = null;

ipcMain.handle('render-finish', async () => {
  if (!renderProc) {
    stopRenderPowerGuard();
    return { ok: lastRenderResult.code === 0, code: lastRenderResult.code, error: lastRenderResult.error };
  }
  return new Promise((resolve) => {
    const proc = renderProc;
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      pendingFinishResolve = null;
      clearTimeout(timer);
      stopRenderPowerGuard();
      resolve(res);
    };
    pendingFinishResolve = finish;
    const timer = setTimeout(() => {
      try {
        if (process.platform === 'win32' && proc.pid) {
          spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true });
        } else {
          proc.kill('SIGKILL');
        }
      } catch (_) {}
      finish({ ok: false, code: -1, error: 'FFmpeg finalize timed out (60s)' });
    }, 60000);
    proc.once('close', (code) => {
      finish({ ok: code === 0, code: code ?? -1, error: lastRenderResult.error });
    });
    if (proc.stdin && !proc.stdin.destroyed) {
      proc.stdin.end();
    }
  });
});

ipcMain.handle('render-cancel', async () => {
  if (renderProc) {
    const pid = renderProc.pid;
    try {
      if (renderProc.stdin && !renderProc.stdin.destroyed) renderProc.stdin.end();
    } catch (_) {}
    if (process.platform === 'win32' && pid) {
      try { spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }); } catch (_) {}
    } else {
      try { renderProc.kill('SIGTERM'); } catch (_) {}
    }
    renderProc = null;
  }
  if (pendingFinishResolve) {
    pendingFinishResolve({ ok: false, code: -1, error: 'Cancelled' });
  }
  stopRenderPowerGuard();
  cleanupTempAudioFiles();
  return { cancelled: true };
});
