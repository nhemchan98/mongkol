import { STYLES_100, STYLE_CATEGORIES, FRAME_TYPES, OCCASION_FRAME_POOLS, PARTICLE_TYPES, FLOATING_PROPS, TRANSITION_TYPES, FONT_PRESETS, CORNER_STYLES, KEN_BURNS_MODES, CEREMONY_QUOTE_PRESETS, getStylesForOccasion, isDoubleFrame, isTripleFrame, getFrameSlotCount } from './styles100.js';
import { OCCASION_MODES, OCCASION_DEFAULTS, UI_STRINGS } from './i18n.js';
import { formatKhmerWeddingDate } from './khmerDate.js';
import { WeddingCanvasEngine, buildTimeline, isVideoPath, renderFrameThumbCanvas, autoDetectPortraitCrop, parseSrtOrLrcContent, CANVAS_W, CANVAS_H, PORTRAIT_W, PORTRAIT_H } from './canvasEngine.js';

const api = window.mongkolAPI;
const $ = (id) => document.getElementById(id);

function toFileUrl(filePath) {
  if (!filePath) return '';
  if (filePath.startsWith('mongkol-media://') || filePath.startsWith('http') || filePath.startsWith('data:') || filePath.startsWith('blob:')) {
    return filePath;
  }
  let raw = filePath;
  if (raw.startsWith('file://')) {
    raw = decodeURIComponent(raw.replace(/^file:\/\/\/?/, ''));
  }
  const norm = raw.replace(/\\/g, '/');
  const encoded = norm.split('/').map((seg, idx) => {
    // Preserve Windows drive letter like "C:"
    if (idx === 0 && /^[a-zA-Z]:$/.test(seg)) return seg;
    return encodeURIComponent(seg);
  }).join('/');
  return norm.startsWith('/') ? `mongkol-media://local${encoded}` : `mongkol-media://local/${encoded}`;
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

// =========================================================================
// APPLICATION STATE
// =========================================================================
const state = {
  theme: 'dark',
  lang: 'km',
  activeCategory: 'all',
  activeTab: 'photos',
  styleSearch: '',
  selectedPhotoIdx: -1,
  selectedOverlayIdx: -1,
  selectedSrtIdx: -1,
  dragPhotoIdx: -1,
  isPlaying: false,
  isRendering: false,
  cancelRenderFlag: false,
  currentTime: 0,
  lastFrameTs: 0,
  timeline: { segments: [], totalDuration: 51 },
  timelineHeight: 225,
  audioPath: '',
  audioLabel: '',
  audioAnalysis: { bpm: 0, beats: [], onsets: [], peaks: null },
  project: {
    occasion: 'wedding',
    aspectRatio: '16:9',
    uiLang: 'km',
    styleId: 1,
    styleApplyMode: 'all',
    sceneStyles: {},
    onePhotoOneStyle: true,
    frameOverride: 'auto',
    cornerOverride: 'auto',
    particleOverride: 'auto',
    floatingProp: 'weddingRings',
    particleOpts: { color: 'auto', size: 1.0, speed: 1.0, density: 1.0, motion: 'default' },
    transitionOverride: 'auto',
    transitionDuration: 1.1,
    cutTransitions: {},
    kenBurnsGlobal: 'auto',
    studioLogo: null,
    karaoke: null,
    overlays: [],
    lutPreset: 'none',
    lutIntensity: 0.85,
    lutCustomCube: '',
    lutCustomName: '',
    colorMatchProfile: null,
    colorGrade: { exposure: 0, contrast: 0, temperature: 0, tint: 0, highlights: 0, shadows: 0, saturation: 100, vibrance: 0 },
    enabledFrames: FRAME_TYPES.map((f) => f.id),
    knownFrameIds: FRAME_TYPES.map((f) => f.id),
    fontPreset: 'royal',
    fontScale: 1.0,
    textPalette: 'auto',
    lightSweep: true,
    slideDuration: 7.0,
    introDuration: 8.0,
    titleKm: 'សិរីមង្គលអាពាហ៍ពិពាហ៍',
    subtitleEn: 'Happy Wedding Day',
    groomKm: 'ឱក វិច្ឆា',
    brideKm: 'យិន ស្រីស្រស់',
    groomEn: 'Aok Vichha',
    brideEn: 'Yin Sreysros',
    weddingDateIso: '2026-03-13',
    dateFormatted: formatKhmerWeddingDate('2026-03-13'),
    welcomeKm: 'សូមស្វាគមន៍ភ្ញៀវកិត្តិយសទាំងអស់',
    closingKm: 'បញ្ចប់កម្រងអនុស្សាវរីយ៍',
    closingEn: 'The End of Our Memory Album',
    thankYouKm: 'សូមអរគុណដែលបានចូលរួមចំណែកក្នុងថ្ងៃដ៏មានន័យរបស់យើង',
    groomPhoto: null,
    bridePhoto: null,
    closingPhoto: null,
    photos: []
  }
};

const previewCanvas = $('previewCanvas');
const engine = new WeddingCanvasEngine(previewCanvas);
const bgAudio = $('bgAudio');
const DEFAULT_PROJECT_TEMPLATE = JSON.parse(JSON.stringify(state.project));

// =========================================================================
// AUTO-SAVE & RESTORE ALL SETTINGS + UNDO / REDO HISTORY STACK
// =========================================================================
const SETTINGS_LS_KEY = 'mongkol_studio_settings_v1';
let isInitializing = true;
let saveSettingsTimer = null;
const undoStack = [];
const redoStack = [];
let lastHistorySnap = '';
let isRestoringHistory = false;

function updateUndoRedoButtons() {
  if ($('btnUndo')) $('btnUndo').disabled = undoStack.length === 0;
  if ($('btnRedo')) $('btnRedo').disabled = redoStack.length === 0;
}

function captureHistorySnapshot() {
  if (isInitializing || isRestoringHistory) return;
  try {
    const snap = JSON.stringify(state.project);
    if (lastHistorySnap && snap !== lastHistorySnap) {
      undoStack.push(lastHistorySnap);
      if (undoStack.length > 40) undoStack.shift();
      redoStack.length = 0;
    }
    lastHistorySnap = snap;
    updateUndoRedoButtons();
  } catch (_) {}
}

async function applyHistorySnapshot(snapJson) {
  if (!snapJson) return;
  isRestoringHistory = true;
  try {
    state.project = JSON.parse(snapJson);
    lastHistorySnap = snapJson;
    state.selectedPhotoIdx = -1;
    state.selectedOverlayIdx = -1;
    state.selectedSrtIdx = -1;
    const enabledSet = new Set(state.project.enabledFrames || FRAME_TYPES.map((f) => f.id));
    document.querySelectorAll('#frameChips input[type="checkbox"]').forEach((chk) => {
      chk.checked = enabledSet.has(chk.value);
      chk.closest('.frame-chip')?.classList.toggle('checked', chk.checked);
    });
    applyAspectRatio(state.project.aspectRatio || '16:9', false);
    renderOccasionPills();
    await preloadAllProjectImages();
    renderPhotoGrid();
    syncStudioLogoUI();
    syncKaraokeUI();
    syncInputsFromProject();
    rebuildTimeline();
    await bakeProjectColorGrading();
    drawCurrentFrame();
    renderFrameChipPreviews();
    saveSettingsNow(false);
  } catch (_) {} finally {
    isRestoringHistory = false;
    updateUndoRedoButtons();
  }
}

function performUndo() {
  if (state.isRendering) return;
  const currentSnap = JSON.stringify(state.project);
  // If user pressed Ctrl+Z before the 220ms debounce flushed, restore lastHistorySnap directly
  if (lastHistorySnap && currentSnap !== lastHistorySnap) {
    redoStack.push(currentSnap);
    applyHistorySnapshot(lastHistorySnap);
    return;
  }
  if (!undoStack.length) return;
  redoStack.push(currentSnap);
  const prevSnap = undoStack.pop();
  applyHistorySnapshot(prevSnap);
}

function performRedo() {
  if (!redoStack.length || state.isRendering) return;
  const currentSnap = JSON.stringify(state.project);
  undoStack.push(currentSnap);
  const nextSnap = redoStack.pop();
  applyHistorySnapshot(nextSnap);
}

function collectAllSettings() {
  return {
    theme: state.theme,
    lang: state.lang,
    activeCategory: state.activeCategory,
    activeTab: state.activeTab,
    audioPath: state.audioPath,
    audioLabel: state.audioLabel,
    volume: Number($('rngVolume')?.value ?? 0.9),
    timelineZoom: Number($('rngTlZoom')?.value ?? 1),
    timelineHeight: state.timelineHeight,
    exportOpts: {
      res: $('expRes')?.value || $('selRes')?.value || '1080',
      fps: $('expFps')?.value || $('selFps')?.value || '30',
      quality: $('expQuality')?.value || '0.90',
      hwAccel: $('expHwAccel') ? $('expHwAccel').checked : ($('chkHwAccel') ? $('chkHwAccel').checked : true),
      includeAudio: $('expIncludeAudio') ? $('expIncludeAudio').checked : true,
      turboAudio: $('expTurboAudio') ? $('expTurboAudio').checked : true,
      outDir: state.exportDir || ''
    },
    project: state.project
  };
}

function saveSettingsNow(sync = false) {
  if (isInitializing) return;
  const payload = collectAllSettings();
  try { localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(payload)); } catch (_) {}
  if (sync && api.saveSettingsSync) {
    try { api.saveSettingsSync(payload); } catch (_) {}
  } else if (api.saveSettings) {
    api.saveSettings(payload).catch(() => {});
  }
}

function scheduleSaveSettings() {
  if (isInitializing) return;
  clearTimeout(saveSettingsTimer);
  saveSettingsTimer = setTimeout(() => {
    captureHistorySnapshot();
    saveSettingsNow(false);
  }, 220);
}

// =========================================================================
// INITIALIZATION
// =========================================================================
async function init() {
  isInitializing = true;
  const readyFallback = setTimeout(() => document.documentElement.classList.add('app-ready'), 2000);
  const paths = await api.getAppPaths();
  if (paths.iconPath) $('appLogo').src = toFileUrl(paths.iconPath);

  // Load built-in sample wedding photos & romantic music as fallback defaults
  const sDir = paths.samplesDir;
  const defaultGroom = { src: toFileUrl(`${sDir}/groom.jpg`), path: `${sDir}/groom.jpg`, crop: { zoom: 1, panX: 0, panY: 0 } };
  const defaultBride = { src: toFileUrl(`${sDir}/bride.jpg`), path: `${sDir}/bride.jpg`, crop: { zoom: 1, panX: 0, panY: 0 } };
  const defaultPhotos = [
    { id: 's1', src: toFileUrl(`${sDir}/couple1.jpg`), path: `${sDir}/couple1.jpg`, crop: { zoom: 1, panX: 0, panY: 0 } },
    { id: 's2', src: toFileUrl(`${sDir}/couple2.jpg`), path: `${sDir}/couple2.jpg`, crop: { zoom: 1, panX: 0, panY: 0 } },
    { id: 's3', src: toFileUrl(`${sDir}/couple3.jpg`), path: `${sDir}/couple3.jpg`, crop: { zoom: 1, panX: 0, panY: 0 } }
  ];
  state.project.groomPhoto = defaultGroom;
  state.project.bridePhoto = defaultBride;
  state.project.photos = defaultPhotos;

  // Load saved user settings from disk (with localStorage fallback)
  let saved = null;
  try {
    saved = api.loadSettings ? await api.loadSettings() : null;
  } catch (_) {}
  if (!saved) {
    try {
      const raw = localStorage.getItem(SETTINGS_LS_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (_) {}
  }

  let audioToLoad = `${sDir}/wedding_music.wav`;
  let audioLabelToLoad = 'Built-in Romantic Wedding Music';

  if (saved) {
    if (saved.theme === 'light' || saved.theme === 'dark') {
      state.theme = saved.theme;
      document.documentElement.setAttribute('data-theme', state.theme);
    }
    if (saved.lang === 'km' || saved.lang === 'en') {
      state.lang = saved.lang;
    }
    if (saved.activeCategory) state.activeCategory = saved.activeCategory;
    if (saved.activeTab) state.activeTab = saved.activeTab;

    if (saved.project) {
      const sp = saved.project;
      const validOccasion = OCCASION_DEFAULTS[sp.occasion] ? sp.occasion : 'wedding';
      const allFrameIds = FRAME_TYPES.map((f) => f.id);
      let resolvedEnabledFrames = allFrameIds;
      if (Array.isArray(sp.knownFrameIds) && Array.isArray(sp.enabledFrames) && sp.enabledFrames.length) {
        const knownSet = new Set(sp.knownFrameIds);
        const newlyAdded = allFrameIds.filter((id) => !knownSet.has(id));
        const keptValid = sp.enabledFrames.filter((id) => allFrameIds.includes(id));
        resolvedEnabledFrames = [...new Set([...keptValid, ...newlyAdded])];
      }
      state.project = {
        ...state.project,
        ...sp,
        occasion: validOccasion,
        uiLang: state.lang,
        enabledFrames: resolvedEnabledFrames,
        knownFrameIds: allFrameIds,
        dateFormatted: sp.dateFormatted || formatKhmerWeddingDate(sp.weddingDateIso || state.project.weddingDateIso),
        groomPhoto: sp.groomPhoto || defaultGroom,
        bridePhoto: sp.bridePhoto || defaultBride,
        photos: Array.isArray(sp.photos) && sp.photos.length ? sp.photos : defaultPhotos
      };
    }

    if (typeof saved.volume === 'number' && $('rngVolume')) {
      $('rngVolume').value = String(saved.volume);
    }
    if (typeof saved.timelineZoom === 'number' && $('rngTlZoom')) {
      $('rngTlZoom').value = String(saved.timelineZoom);
      if ($('tracksInner')) $('tracksInner').style.width = `${saved.timelineZoom * 100}%`;
    }
    if (typeof saved.timelineHeight === 'number' && saved.timelineHeight >= 155 && saved.timelineHeight <= 480) {
      state.timelineHeight = saved.timelineHeight;
      document.querySelector('.stage-col')?.style.setProperty('--timeline-h', `${state.timelineHeight}px`);
    }
    if (saved.exportOpts) {
      const eo = saved.exportOpts;
      if (eo.res) {
        if ($('selRes')) $('selRes').value = eo.res;
        if ($('expRes')) $('expRes').value = eo.res;
      }
      if (eo.fps) {
        if ($('selFps')) $('selFps').value = eo.fps;
        if ($('expFps')) $('expFps').value = eo.fps;
      }
      if (eo.quality && $('expQuality')) $('expQuality').value = eo.quality;
      if (typeof eo.hwAccel === 'boolean') {
        if ($('chkHwAccel')) $('chkHwAccel').checked = eo.hwAccel;
        if ($('expHwAccel')) $('expHwAccel').checked = eo.hwAccel;
      }
      if (typeof eo.includeAudio === 'boolean' && $('expIncludeAudio')) {
        $('expIncludeAudio').checked = eo.includeAudio;
      }
      if (typeof eo.turboAudio === 'boolean' && $('expTurboAudio')) {
        $('expTurboAudio').checked = eo.turboAudio;
      }
      if (eo.outDir) state.exportDir = eo.outDir;
    }
    if (saved.audioPath) {
      audioToLoad = saved.audioPath;
      audioLabelToLoad = saved.audioLabel || '';
    }
  }

  setAudioFile(audioToLoad, audioLabelToLoad);

  // Restore active sidebar tab (fallback to photos if old 'export' tab was saved)
  if (!state.activeTab || !$(`tab-${state.activeTab}`)) {
    state.activeTab = 'photos';
  }
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.activeTab));
  document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `tab-${state.activeTab}`));

  populateControls();
  applyAspectRatio(state.project.aspectRatio || '16:9', false);
  applyLanguage(state.lang);
  syncInputsFromProject();
  rebuildTimeline();
  await Promise.all([
    preloadAllProjectImages(),
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 400))])
  ]);
  await bakeProjectColorGrading();
  drawCurrentFrame();
  renderFrameChipPreviews();
  updatePlayhead();
  renderLucideIcons();

  bindEvents();
  isInitializing = false;
  lastHistorySnap = JSON.stringify(state.project);
  updateUndoRedoButtons();
  requestAnimationFrame(tick);

  // Wait for Chromium to commit the fully painted maximized GPU frame before setting opacity = 1
  requestAnimationFrame(() => {
    clearTimeout(readyFallback);
    document.documentElement.classList.add('app-ready');
    requestAnimationFrame(() => {
      if (api.notifyAppReady) api.notifyAppReady();
    });
  });

  // Probe native render engine quietly in background (after window is already visible)
  api.probeRust().then((probe) => {
    if ($('renderLog')) {
      $('renderLog').textContent = probe.ok
        ? `Encoder: ${formatEncoderLabel(probe.encoder)} · ${probe.os}`
        : `Warning: ${probe.error || 'Render core unavailable'}`;
    }
  }).catch(() => {});
}

async function preloadAllProjectImages() {
  const urls = [
    state.project.groomPhoto?.src,
    state.project.bridePhoto?.src,
    state.project.closingPhoto?.src,
    state.project.studioLogo?.src,
    ...state.project.photos.map((p) => p.src),
    ...state.project.photos.map((p) => p.secondPhoto?.src),
    ...state.project.photos.map((p) => p.thirdPhoto?.src),
    ...(state.project.overlays || []).filter((o) => o && o.src).map((o) => o.src)
  ];
  await engine.preloadImages(urls);
}

async function autoAlignPhotoObject(ph) {
  if (!ph || !ph.src || isVideoPath(ph.src)) return false;
  const img = engine.getImage(ph.src);
  if (!img) return false;
  ph.crop = await autoDetectPortraitCrop(img);
  return true;
}

async function autoAlignPhotoList(photos) {
  for (const ph of photos) {
    await autoAlignPhotoObject(ph);
    if (ph.secondPhoto) await autoAlignPhotoObject(ph.secondPhoto);
    if (ph.thirdPhoto) await autoAlignPhotoObject(ph.thirdPhoto);
  }
}

function renderWaveformBars(peaks, beats = [], totalDuration = 60) {
  const c = $('waveformCanvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  if (!Array.isArray(peaks) || !peaks.length) return;

  const bars = peaks.length;
  ctx.fillStyle = '#38d39f';
  for (let i = 0; i < bars; i++) {
    const v = Math.max(0, Math.min(1, Number(peaks[i]) || 0));
    const h = Math.max(3, v * (c.height - 4));
    const x = (i / bars) * c.width;
    ctx.fillRect(x, (c.height - h) / 2, Math.max(2, c.width / bars - 1.4), h);
  }

  // Draw subtle golden Beat Markers from Rust detectAudioBeatsNative
  if (Array.isArray(beats) && beats.length && totalDuration > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(242, 201, 107, 0.55)';
    for (const bt of beats) {
      if (bt > totalDuration) break;
      const bx = (bt / totalDuration) * c.width;
      ctx.fillRect(bx, 0, 1.5, c.height);
    }
    ctx.restore();
  }
}

async function setAudioFile(filePath, label) {
  state.audioPath = filePath;
  state.audioLabel = label || '';
  bgAudio.src = toFileUrl(filePath);
  bgAudio.volume = Number($('rngVolume')?.value ?? 0.9);
  const name = label || filePath.split(/[\\/]/).pop();
  if ($('audioNameBox')) $('audioNameBox').textContent = `🎵 ${name}`;
  if ($('musicPill')) $('musicPill').textContent = `🎵 ${name}`;
  if ($('a1Label')) $('a1Label').textContent = `🎵 ${name}`;
  scheduleSaveSettings();

  // Try Rust Turbo Core fast waveform + BPM beat detection first
  if (api.turboAnalyzeAudio) {
    try {
      const res = await api.turboAnalyzeAudio(filePath);
      if (res?.ok && Array.isArray(res.peaks) && res.peaks.length) {
        state.audioAnalysis = {
          bpm: Number(res.bpm) || 0,
          beats: res.beats || [],
          onsets: res.onsets || [],
          peaks: res.peaks,
          duration: res.duration || 60
        };
        if ($('badgeBpm')) {
          if (state.audioAnalysis.bpm > 0) {
            $('badgeBpm').style.display = 'inline-flex';
            if ($('badgeBpmText')) $('badgeBpmText').textContent = `${Math.round(state.audioAnalysis.bpm)} BPM`;
          } else {
            $('badgeBpm').style.display = 'none';
          }
        }
        renderWaveformBars(res.peaks, res.beats, res.duration || 60);
        return;
      }
    } catch (_) {}
  }
  drawWaveformFromUrl(toFileUrl(filePath));
}

async function drawWaveformFromUrl(url) {
  const c = $('waveformCanvas');
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  try {
    const resp = await fetch(url);
    const buf = await resp.arrayBuffer();
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    const decoded = await actx.decodeAudioData(buf);
    const data = decoded.getChannelData(0);
    const bars = 260;
    const step = Math.floor(data.length / bars);
    ctx.fillStyle = '#38d39f';
    for (let i = 0; i < bars; i++) {
      let max = 0;
      for (let j = 0; j < step; j += 12) {
        const v = Math.abs(data[i * step + j] || 0);
        if (v > max) max = v;
      }
      const h = Math.max(3, max * (c.height - 4));
      const x = (i / bars) * c.width;
      ctx.fillRect(x, (c.height - h) / 2, Math.max(2, c.width / bars - 1.5), h);
    }
    actx.close();
  } catch {
    ctx.fillStyle = '#38d39f';
    for (let i = 0; i < 180; i++) {
      const h = 6 + Math.abs(Math.sin(i * 0.35)) * 18;
      ctx.fillRect((i / 180) * c.width, (c.height - h) / 2, 3, h);
    }
  }
}

// =========================================================================
// UI POPULATION
// =========================================================================
function populateControls() {
  const lang = state.lang || 'km';
  const dict = UI_STRINGS[lang] || UI_STRINGS.km;
  const enabledSet = new Set(state.project.enabledFrames || FRAME_TYPES.map((f) => f.id));

  // Top 100 Style Dropdown
  const sel = $('topStyleSelect');
  sel.innerHTML = '';
  for (const s of STYLES_100) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = lang === 'km' ? `${s.code} · ${s.nameKm} · ${s.nameEn}` : `${s.code} · ${s.nameEn}`;
    sel.appendChild(opt);
  }
  sel.value = state.project.styleId;

  // Category Pills
  const pills = $('catPills');
  pills.innerHTML = '';
  for (const cat of STYLE_CATEGORIES) {
    const btn = document.createElement('button');
    btn.className = `cat-pill ${cat.id === state.activeCategory ? 'active' : ''}`;
    btn.innerHTML = `<i data-lucide="${cat.lucide || 'palette'}"></i><span></span>`;
    btn.querySelector('span').textContent = cat[lang] || cat.km;
    btn.onclick = () => {
      state.activeCategory = cat.id;
      pills.querySelectorAll('.cat-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderStyleGrid();
      scheduleSaveSettings();
    };
    pills.appendChild(btn);
  }
  renderLucideIcons();
  renderOccasionPills();
  renderStyleGrid();

  // Frame Override & Multi-frame visual preview cards (localized)
  const selF = $('selFrameOverride');
  selF.innerHTML = `<option value="auto">${dict.optAuto}</option>`;
  const chips = $('frameChips');
  chips.innerHTML = '';
  for (const f of FRAME_TYPES) {
    const labelText = f[lang] || f.en || f.km;
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = labelText;
    selF.appendChild(opt);

    const lbl = document.createElement('label');
    const isChecked = enabledSet.has(f.id);
    lbl.className = `frame-chip ${isChecked ? 'checked' : ''}`;
    lbl.innerHTML = `
      <canvas class="frame-thumb-canvas" data-frame-id="${f.id}" width="210" height="140"></canvas>
      <div class="frame-chip-foot">
        <input type="checkbox" value="${f.id}" ${isChecked ? 'checked' : ''} />
        <span title="${labelText}">${labelText}</span>
      </div>
    `;
    lbl.querySelector('input').addEventListener('change', (ev) => {
      lbl.classList.toggle('checked', ev.target.checked);
      const checked = [...chips.querySelectorAll('input:checked')].map((el) => el.value);
      state.project.enabledFrames = checked.length ? checked : [FRAME_TYPES[0].id];
      rebuildTimeline();
      drawCurrentFrame();
    });
    chips.appendChild(lbl);
  }
  selF.value = state.project.frameOverride || 'auto';
  renderFrameChipPreviews();

  // Particle Override (localized)
  const selP = $('selParticleOverride');
  selP.innerHTML = '';
  for (const p of PARTICLE_TYPES) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p[lang] || p.en || p.km;
    selP.appendChild(opt);
  }
  selP.value = state.project.particleOverride || 'auto';

  // Floating Wedding Prop Layer (localized)
  const selProp = $('selFloatingProp');
  if (selProp) {
    selProp.innerHTML = '';
    for (const fp of FLOATING_PROPS) {
      const opt = document.createElement('option');
      opt.value = fp.id;
      opt.textContent = fp[lang] || fp.en || fp.km;
      selProp.appendChild(opt);
    }
    selProp.value = state.project.floatingProp || 'none';
  }

  // 20 Wedding Transitions selector (localized + grouped)
  const selTr = $('selTransitionOverride');
  if (selTr) {
    selTr.innerHTML = '';
    const groups = [
      { id: 'auto', km: 'ជម្រើសស្វ័យប្រវត្តិ', en: 'Auto Selection' },
      { id: 'cinematic', km: 'ស៊ីណេម៉ា & ទន់ភ្លន់', en: 'Elegant & Cinematic' },
      { id: 'royal', km: 'រាជវង្ស & ប្រណីត', en: 'Royal & Luxury' },
      { id: 'romantic', km: 'រ៉ូមែនទិក & ផ្កា', en: 'Romantic & Floral' },
      { id: 'khmer', km: 'ខ្មែរ & អាល់ប៊ុម', en: 'Khmer & Album' }
    ];
    for (const g of groups) {
      const items = TRANSITION_TYPES.filter((tr) => (tr.group || 'auto') === g.id);
      if (!items.length) continue;
      const og = document.createElement('optgroup');
      og.label = g[lang] || g.en;
      for (const tr of items) {
        const opt = document.createElement('option');
        opt.value = tr.id;
        opt.textContent = tr[lang] || tr.en || tr.km;
        og.appendChild(opt);
      }
      selTr.appendChild(og);
    }
    selTr.value = state.project.transitionOverride || 'auto';
  }

  // Global & Per-Scene Ken Burns Motion selectors (localized)
  for (const selId of ['selKenBurnsGlobal', 'selReplaceKenBurns']) {
    const selKB = $(selId);
    if (selKB) {
      const prev = selKB.value || 'auto';
      selKB.innerHTML = '';
      for (const kb of KEN_BURNS_MODES) {
        const opt = document.createElement('option');
        opt.value = kb.id;
        opt.textContent = kb[lang] || kb.en || kb.km;
        selKB.appendChild(opt);
      }
      selKB.value = selId === 'selKenBurnsGlobal' ? (state.project.kenBurnsGlobal || 'auto') : prev;
    }
  }

  // Per-Scene Ceremony & Blessing Quote Presets selector (localized)
  const selQP = $('selReplaceQuotePreset');
  if (selQP) {
    selQP.innerHTML = '';
    for (const qp of CEREMONY_QUOTE_PRESETS) {
      const opt = document.createElement('option');
      opt.value = qp.id;
      opt.textContent = qp.id === 'auto'
        ? (qp[lang] || qp.km)
        : `✨ ${lang === 'zh' ? (qp.zh || qp.km) : qp.km} (${qp.en})`;
      selQP.appendChild(opt);
    }
  }

  // Replace Modal Frame selector (localized)
  const selRF = $('selReplaceFrame');
  if (selRF) {
    const prevVal = selRF.value || 'auto';
    selRF.innerHTML = `<option value="auto">${dict.clipFrameAuto}</option>`;
    for (const f of FRAME_TYPES) {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f[lang] || f.en || f.km;
      selRF.appendChild(opt);
    }
    selRF.value = prevVal;
  }

  if ($('selCornerOverride')) {
    const cur = $('selCornerOverride').value || state.project.cornerOverride || 'auto';
    $('selCornerOverride').innerHTML = CORNER_STYLES
      .map((c) => `<option value="${c.id}">${c[lang] || c.en || c.km}</option>`)
      .join('');
    $('selCornerOverride').value = cur;
  }

  // Font Presets (localized in both Tab 5 & Overlay Modal)
  const selFont = $('selFontPreset');
  selFont.innerHTML = '';
  for (const fp of FONT_PRESETS) {
    const opt = document.createElement('option');
    opt.value = fp.id;
    opt.textContent = fp[lang] || fp.en || fp.km;
    selFont.appendChild(opt);
  }
  selFont.value = state.project.fontPreset || 'royal';

  const ovFontSel = $('ovFontPreset');
  if (ovFontSel) {
    const prevOvFont = ovFontSel.value || state.project.fontPreset || 'royal';
    ovFontSel.innerHTML = '';
    for (const fp of FONT_PRESETS) {
      const opt = document.createElement('option');
      opt.value = fp.id;
      opt.textContent = fp[lang] || fp.en || fp.km;
      ovFontSel.appendChild(opt);
    }
    ovFontSel.value = prevOvFont;
  }
}

function renderFrameChipPreviews() {
  const canvases = document.querySelectorAll('#frameChips canvas.frame-thumb-canvas');
  if (!canvases.length) return;
  const activeStyle = STYLES_100.find((s) => s.id === Number(state.project.styleId)) || STYLES_100[0];
  const img1 = engine.getImage(state.project.photos[0]?.src || state.project.groomPhoto?.src);
  const img2 = engine.getImage(state.project.photos[1]?.src || state.project.bridePhoto?.src || state.project.photos[0]?.src);
  const img3 = engine.getImage(state.project.photos[2]?.src || state.project.photos[1]?.src || state.project.photos[0]?.src);
  canvases.forEach((cv) => {
    const fId = cv.dataset.frameId;
    if (fId) renderFrameThumbCanvas(cv, fId, activeStyle, img1, img2, img3);
  });
}

function renderOccasionPills() {
  const wrap = $('occasionPills');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const occ of OCCASION_MODES) {
    const btn = document.createElement('button');
    btn.className = `occ-pill ${occ.id === state.project.occasion ? 'active' : ''}`;
    btn.innerHTML = `<i data-lucide="${occ.lucide || 'gem'}"></i><span></span>`;
    btn.querySelector('span').textContent = occ[state.lang] || occ.km;
    btn.onclick = () => selectOccasion(occ.id);
    wrap.appendChild(btn);
  }
  renderLucideIcons();
}

function selectOccasion(occId) {
  state.project.occasion = occId;
  const def = OCCASION_DEFAULTS[occId] || OCCASION_DEFAULTS.wedding;
  const pool = getStylesForOccasion(occId);
  state.project.titleKm = state.lang === 'zh' ? def.titleZh : def.titleKm;
  state.project.subtitleEn = def.titleEn;
  state.project.groomKm = def.person1Km;
  state.project.brideKm = def.person2Km;
  state.project.groomEn = def.person1En;
  state.project.brideEn = def.person2En;
  state.project.welcomeKm = def.welcomeKm;
  state.project.closingKm = def.closingKm;
  state.project.closingEn = def.closingEn;
  state.project.thankYouKm = def.thankYouKm;
  if (pool.length) {
    state.project.styleId = pool[0].id;
  }
  // Keep all 30 Khmer wedding frames auto-checked by default!
  const occFrames = OCCASION_FRAME_POOLS[occId] || FRAME_TYPES.map((f) => f.id);
  state.project.enabledFrames = [...occFrames];
  state.project.knownFrameIds = FRAME_TYPES.map((f) => f.id);
  document.querySelectorAll('#frameChips input[type="checkbox"]').forEach((chk) => {
    chk.checked = occFrames.includes(chk.value);
    chk.closest('.frame-chip')?.classList.toggle('checked', chk.checked);
  });
  renderOccasionPills();
  syncInputsFromProject();
  rebuildTimeline();
  seekTo(0);
}

function applyAspectRatio(ratio, shouldSave = true) {
  const r = ratio === '9:16' ? '9:16' : '16:9';
  state.project.aspectRatio = r;
  const isPortrait = r === '9:16';
  previewCanvas.width = isPortrait ? PORTRAIT_W : CANVAS_W;
  previewCanvas.height = isPortrait ? PORTRAIT_H : CANVAS_H;
  const frameEl = $('previewFrame');
  if (frameEl) frameEl.classList.toggle('portrait', isPortrait);
  document.querySelectorAll('.ratio-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.ratio === r);
  });
  // Update Export Modal resolution option labels to reflect active ratio (4K / 1080p / 720p)
  const expRes = $('expRes');
  if (expRes) {
    for (const opt of expRes.options) {
      if (opt.value === '2160') {
        opt.textContent = isPortrait ? '4K TikTok UHD (2160×3840)' : '4K Ultra HD (3840×2160)';
      } else if (opt.value === '1080') {
        opt.textContent = isPortrait ? '1080p TikTok Vertical (1080×1920)' : '1080p Full HD (1920×1080)';
      } else if (opt.value === '720') {
        opt.textContent = isPortrait ? '720p Vertical HD (720×1280)' : '720p HD (1280×720)';
      }
    }
  }
  drawCurrentFrame();
  if (shouldSave) scheduleSaveSettings();
}

function renderLucideIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function updateThemeToggleUI(dict) {
  const btn = $('btnThemeToggle');
  if (!btn) return;
  const iconName = state.theme === 'dark' ? 'sun' : 'moon';
  btn.innerHTML = `<i data-lucide="${iconName}"></i>`;
  btn.title = state.theme === 'dark' ? dict.lightMode : dict.darkMode;
  renderLucideIcons();
}

function updatePlayButtonUI(dict) {
  const btn = $('btnPlay');
  if (!btn) return;
  const iconName = state.isPlaying ? 'pause' : 'play';
  const label = state.isPlaying ? dict.btnPause : dict.btnPreview;
  btn.innerHTML = `<i data-lucide="${iconName}"></i><span>${label}</span>`;
  renderLucideIcons();
}

function applyLanguage(lang) {
  lang = lang === 'en' ? 'en' : 'km';
  state.lang = lang;
  state.project.uiLang = lang;
  const dict = UI_STRINGS[lang] || UI_STRINGS.km;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (dict[key]) el.title = dict[key];
  });
  document.querySelectorAll('.lang-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === lang);
  });
  updateThemeToggleUI(dict);
  updatePlayButtonUI(dict);
  $('styleSearch').placeholder = dict.searchStylePh;
  if ($('inLibSearch') && dict.libSearchPh) $('inLibSearch').placeholder = dict.libSearchPh;
  // Refresh all dynamic localized controls, photo cards & timeline labels
  populateControls();
  renderPhotoGrid();
  rebuildTimeline();
  drawCurrentFrame();
  scheduleSaveSettings();
}

function renderStyleGrid() {
  const grid = $('styleGrid');
  grid.innerHTML = '';
  const q = state.styleSearch.trim().toLowerCase();
  const list = STYLES_100.filter((s) => {
    if (state.activeCategory !== 'all' && s.category !== state.activeCategory) return false;
    if (q && !`${s.code} ${s.nameKm} ${s.nameEn}`.toLowerCase().includes(q)) return false;
    return true;
  });

  for (const s of list) {
    const card = document.createElement('div');
    card.className = `style-card ${s.id === state.project.styleId ? 'active' : ''}`;
    card.innerHTML = `
      <div class="style-swatch" style="background:radial-gradient(circle, ${s.bg[0]}, ${s.bg[1]}, ${s.bg[2]}); color:${s.accent}">
        #${s.code}
      </div>
      <div class="style-name-km">${s.nameKm}</div>
      <div class="style-name-en">${s.nameEn}</div>
    `;
    card.onclick = () => selectStyle(s.id);
    grid.appendChild(card);
  }
}

function applyStyleMode(mode, shouldSave = true) {
  const m = ['all', 'current', 'mix'].includes(mode) ? mode : 'all';
  state.project.styleApplyMode = m;
  document.querySelectorAll('.style-mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.smode === m);
  });
  if (m === 'all' || m === 'mix') {
    state.project.sceneStyles = {};
  }
  rebuildTimeline();
  drawCurrentFrame();
  if (shouldSave) scheduleSaveSettings();
}

function selectStyle(id, isSyncOnly = false) {
  const s = STYLES_100.find((x) => x.id === Number(id)) || STYLES_100[0];
  const mode = state.project.styleApplyMode || 'all';
  if (!isSyncOnly && mode === 'current' && state.timeline.segments.length) {
    const curSeg = state.timeline.segments.find((seg) => state.currentTime >= seg.start && state.currentTime < seg.end)
      || state.timeline.segments[0];
    if (curSeg) {
      if (!state.project.sceneStyles) state.project.sceneStyles = {};
      state.project.sceneStyles[curSeg.id] = s.id;
      if (curSeg.id === 'intro') state.project.styleId = s.id;
    }
  } else {
    state.project.styleId = s.id;
    if (!isSyncOnly && (mode === 'all' || mode === 'mix')) {
      state.project.sceneStyles = {};
    }
  }
  $('topStyleSelect').value = s.id;
  renderStyleGrid();
  rebuildTimeline();
  drawCurrentFrame();
  renderFrameChipPreviews();
}

const DEFAULT_PARTICLE_OPTS = { color: 'auto', size: 1.0, speed: 1.0, density: 1.0, motion: 'default' };

function ensureParticleOpts() {
  if (!state.project.particleOpts) {
    state.project.particleOpts = { ...DEFAULT_PARTICLE_OPTS };
  }
  return state.project.particleOpts;
}

function syncParticleOptsUI() {
  const po = ensureParticleOpts();
  const col = po.color || 'auto';
  document.querySelectorAll('.pcolor-dot').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.pcolor.toLowerCase() === col.toLowerCase());
  });
  if ($('inParticleColor') && col !== 'auto' && /^#[0-9a-f]{6}$/i.test(col)) {
    $('inParticleColor').value = col;
  }
  if ($('rngPSize')) $('rngPSize').value = String(po.size ?? 1.0);
  if ($('lblPSizeVal')) $('lblPSizeVal').textContent = `${Math.round((po.size ?? 1.0) * 100)}%`;
  if ($('rngPSpeed')) $('rngPSpeed').value = String(po.speed ?? 1.0);
  if ($('lblPSpeedVal')) $('lblPSpeedVal').textContent = `${Math.round((po.speed ?? 1.0) * 100)}%`;
  if ($('rngPCount')) $('rngPCount').value = String(po.density ?? 1.0);
  if ($('lblPCountVal')) $('lblPCountVal').textContent = `${Math.round((po.density ?? 1.0) * 100)}%`;
  if ($('selPMotion')) $('selPMotion').value = po.motion || 'default';
}

function syncStudioLogoUI() {
  const logo = state.project.studioLogo;
  if ($('chkLogoEnable')) $('chkLogoEnable').checked = logo ? logo.enabled !== false : true;
  if ($('selLogoPos')) $('selLogoPos').value = logo?.position || 'top-right';
  if ($('rngLogoSize')) $('rngLogoSize').value = String(logo?.scale ?? 1.0);
  if ($('lblLogoSizeVal')) $('lblLogoSizeVal').textContent = `${Math.round((logo?.scale ?? 1.0) * 100)}%`;
  if ($('rngLogoOpacity')) $('rngLogoOpacity').value = String(logo?.opacity ?? 0.85);
  if ($('lblLogoOpacityVal')) $('lblLogoOpacityVal').textContent = `${Math.round((logo?.opacity ?? 0.85) * 100)}%`;
  if ($('thumbStudioLogo')) {
    $('thumbStudioLogo').style.display = logo?.src ? 'block' : 'none';
    if (logo?.src) $('thumbStudioLogo').src = logo.src;
  }
  if ($('lblStudioLogoName')) {
    const fn = logo?.path ? decodeURIComponent(logo.path.split(/[\\/]/).pop() || '') : 'No Logo Selected';
    $('lblStudioLogoName').textContent = logo?.src ? `🏷️ ${fn}` : 'No Logo Selected';
  }
  if ($('btnClearLogo')) $('btnClearLogo').style.display = logo?.src ? 'inline-flex' : 'none';
}

const DEFAULT_KARAOKE = {
  enabled: true,
  fileName: '',
  filePath: '',
  style: 'goldWipe',
  wipeSpeed: 1.0,
  offsetSec: 0.0,
  tempoScale: 1.0,
  fontSize: 1.0,
  showBg: true,
  showBorder: true,
  hideAutoQuotes: true,
  cues: []
};

function ensureKaraoke() {
  if (!state.project.karaoke) {
    state.project.karaoke = { ...DEFAULT_KARAOKE, cues: [] };
  }
  return state.project.karaoke;
}

function renderKaraokeCueList() {
  const listEl = $('karaokeCueList');
  if (!listEl) return;
  const kr = state.project.karaoke;
  listEl.innerHTML = '';
  if (!kr || !Array.isArray(kr.cues) || !kr.cues.length) {
    listEl.innerHTML = `<div style="font-size:11px; color:var(--text-muted); text-align:center; padding:6px">No .SRT lines loaded yet</div>`;
    return;
  }
  const tempo = Math.max(0.5, Math.min(2.0, Number(kr.tempoScale) || 1.0));
  const offset = Number(kr.offsetSec) || 0;

  kr.cues.forEach((cue, idx) => {
    const row = document.createElement('div');
    row.className = 'k-cue-row';
    row.innerHTML = `
      <button type="button" class="k-cue-jump" title="▶ Jump to line #${idx + 1}">▶</button>
      <input type="number" step="0.1" class="k-in-st" value="${Number(cue.start).toFixed(1)}" title="Start (sec)" />
      <input type="number" step="0.1" class="k-in-en" value="${Number(cue.end).toFixed(1)}" title="End (sec)" />
      <input type="text" class="k-in-txt" value="${String(cue.text || '').replace(/"/g, '&quot;')}" title="Lyric Text" />
    `;
    const btnJump = row.querySelector('.k-cue-jump');
    const inSt = row.querySelector('.k-in-st');
    const inEn = row.querySelector('.k-in-en');
    const inTxt = row.querySelector('.k-in-txt');

    btnJump.onclick = () => {
      const effStart = Math.max(0, (Number(cue.start) / tempo) + offset);
      seekTo(effStart + 0.05);
    };
    inSt.onchange = (e) => {
      cue.start = Math.max(0, Number(e.target.value) || 0);
      if (cue.end <= cue.start) {
        cue.end = Number((cue.start + 1.5).toFixed(2));
        inEn.value = cue.end.toFixed(1);
      }
      renderSrtTimelineTrack();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
    inEn.onchange = (e) => {
      cue.end = Math.max(cue.start + 0.2, Number(e.target.value) || (cue.start + 2));
      renderSrtTimelineTrack();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
    inTxt.oninput = (e) => {
      cue.text = e.target.value;
      renderSrtTimelineTrack();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
    listEl.appendChild(row);
  });
}

// =========================================================================
// T1 SRT KARAOKE CAPTION TRACK ON TIMELINE (INTERACTIVE MOVE, RESIZE & SEEK)
// =========================================================================
let srtCueDrag = null; // { cue, cueIdx, mode: 'move'|'left'|'right', startX, origStart, origEnd, tempo, pxPerSec, el }

function renderSrtTimelineTrack() {
  const t1 = $('t1Track');
  if (!t1) return;
  t1.innerHTML = '';
  const total = Math.max(1, state.timeline.totalDuration || 1);
  const kr = state.project.karaoke;
  const hasCues = Boolean(kr && Array.isArray(kr.cues) && kr.cues.length > 0);
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;

  if (!hasCues) {
    const empty = document.createElement('div');
    empty.className = 't1-empty-hint';
    empty.textContent = dict.t1EmptyHint || '🎤 Click or drag & drop .SRT / .LRC here';
    empty.onclick = () => $('btnTlAddSrt')?.click();
    t1.appendChild(empty);
    return;
  }

  const tempo = Math.max(0.5, Math.min(2.0, Number(kr.tempoScale) || 1.0));
  const offset = Number(kr.offsetSec) || 0;

  kr.cues.forEach((cue, idx) => {
    const effSt = (Number(cue.start) / tempo) + offset;
    const effEn = Math.max(effSt + 0.2, (Number(cue.end) / tempo) + offset);
    if (effEn <= 0 || effSt >= total) return;

    const visSt = Math.max(0, effSt);
    const visEn = Math.min(total, effEn);
    const leftPct = (visSt / total) * 100;
    const widthPct = Math.max(0.45, ((visEn - visSt) / total) * 100);

    const el = document.createElement('div');
    el.className = 't1-cue';
    if (state.currentTime >= effSt - 0.1 && state.currentTime <= effEn + 0.1) {
      el.classList.add('active');
    }
    el.dataset.cueIdx = String(idx);
    el.dataset.effStart = String(effSt);
    el.dataset.effEnd = String(effEn);
    el.style.left = `${leftPct}%`;
    el.style.width = `${widthPct}%`;
    el.title = `🎤 #${idx + 1} (${fmtTime(visSt)} → ${fmtTime(visEn)}): ${cue.text}\n• Drag to move timing • Drag edges to resize • Double-click to edit text`;

    el.innerHTML = `
      <div class="t1-handle left" title="⟷ Drag left edge to adjust start time"></div>
      <span class="t1-cue-text">🎤 ${cue.text}</span>
      <div class="t1-handle right" title="⟷ Drag right edge to adjust end time"></div>
    `;

    const startDrag = (e, mode) => {
      if (e.button !== 0 || state.isRendering) return;
      e.preventDefault();
      e.stopPropagation();
      const trackWidth = Math.max(200, t1.clientWidth || 800);
      const pxPerSec = Math.max(4, trackWidth / total);
      srtCueDrag = {
        cue,
        cueIdx: idx,
        mode,
        startX: e.clientX,
        origStart: Number(cue.start) || 0,
        origEnd: Number(cue.end) || 1,
        tempo,
        offset,
        total,
        pxPerSec,
        moved: false,
        el
      };
      document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';
    };

    el.querySelector('.t1-handle.left').onmousedown = (e) => startDrag(e, 'left');
    el.querySelector('.t1-handle.right').onmousedown = (e) => startDrag(e, 'right');
    el.onmousedown = (e) => {
      if (e.target.classList.contains('t1-handle')) return;
      startDrag(e, 'move');
    };
    el.onclick = (e) => {
      e.stopPropagation();
      if (srtCueDrag?.moved) return;
      clearTimelineSelection();
      state.selectedSrtIdx = idx;
      el.classList.add('selected');
      seekTo(clientXToTimelineSec(e.clientX));
    };
    el.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimelineSelection();
      state.selectedSrtIdx = idx;
      el.classList.add('selected');
      showTimelineContextMenu(e.clientX, e.clientY, [
        { label: dict.ctxDelete || '🗑️ Delete', danger: true, onClick: () => deleteSrtCueAt(idx) }
      ]);
    };
    el.ondblclick = (e) => {
      e.stopPropagation();
      const tabBtn = document.querySelector('.tab-btn[data-tab="fonts"]');
      if (tabBtn) tabBtn.click();
      const details = $('karaokeLinesDetails');
      if (details) details.open = true;
      const rows = document.querySelectorAll('#karaokeCueList .k-cue-row');
      const targetInput = rows[idx]?.querySelector('.k-in-txt');
      if (targetInput) {
        targetInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetInput.focus();
        targetInput.select();
      }
    };

    t1.appendChild(el);
  });
}

window.addEventListener('mousemove', (e) => {
  if (!srtCueDrag) return;
  const { cue, mode, startX, origStart, origEnd, tempo, offset, total, pxPerSec, el } = srtCueDrag;
  const dx = e.clientX - startX;
  if (Math.abs(dx) > 3) srtCueDrag.moved = true;
  const dSec = (dx / pxPerSec) * tempo;

  if (mode === 'move') {
    const dur = Math.max(0.3, origEnd - origStart);
    cue.start = Number(Math.max(0, origStart + dSec).toFixed(2));
    cue.end = Number((cue.start + dur).toFixed(2));
  } else if (mode === 'left') {
    cue.start = Number(Math.max(0, Math.min(origEnd - 0.3, origStart + dSec)).toFixed(2));
  } else if (mode === 'right') {
    cue.end = Number(Math.max(origStart + 0.3, origEnd + dSec).toFixed(2));
  }

  const effSt = (cue.start / tempo) + offset;
  const effEn = (cue.end / tempo) + offset;
  const visSt = Math.max(0, effSt);
  const visEn = Math.min(total, effEn);
  el.dataset.effStart = String(effSt);
  el.dataset.effEnd = String(effEn);
  el.style.left = `${(visSt / total) * 100}%`;
  el.style.width = `${Math.max(0.45, ((visEn - visSt) / total) * 100)}%`;

  const tip = ensureResizeTooltip();
  tip.textContent = `🎤 ${fmtTime(visSt)} → ${fmtTime(visEn)}`;
  tip.style.left = `${e.clientX}px`;
  tip.style.top = `${e.clientY}px`;
  tip.style.display = 'block';
  drawCurrentFrame();
});

window.addEventListener('mouseup', () => {
  if (!srtCueDrag) return;
  const wasMoved = srtCueDrag.moved;
  srtCueDrag = null;
  document.body.style.cursor = '';
  if (resizeTooltipEl) resizeTooltipEl.style.display = 'none';
  if (wasMoved) {
    captureHistorySnapshot();
    renderKaraokeCueList();
    renderSrtTimelineTrack();
    saveSettingsNow(false);
  }
});

// =========================================================================
// TIMELINE SELECTION, RIGHT-CLICK CONTEXT MENU & DELETE KEY
// =========================================================================
let tlContextMenuEl = null;

function hideTimelineContextMenu() {
  if (tlContextMenuEl) tlContextMenuEl.classList.remove('open');
}

function showTimelineContextMenu(x, y, items) {
  if (!tlContextMenuEl) {
    tlContextMenuEl = document.createElement('div');
    tlContextMenuEl.className = 'tl-context-menu';
    document.body.appendChild(tlContextMenuEl);
    document.addEventListener('click', hideTimelineContextMenu);
    window.addEventListener('blur', hideTimelineContextMenu);
  }
  tlContextMenuEl.innerHTML = '';
  items.forEach((it) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tl-ctx-item${it.danger ? ' danger' : ''}`;
    b.textContent = it.label;
    b.onclick = (e) => {
      e.stopPropagation();
      hideTimelineContextMenu();
      it.onClick?.();
    };
    tlContextMenuEl.appendChild(b);
  });
  tlContextMenuEl.classList.add('open');
  const mw = 175;
  const mh = items.length * 36 + 12;
  tlContextMenuEl.style.left = `${Math.min(window.innerWidth - mw, Math.max(4, x))}px`;
  tlContextMenuEl.style.top = `${Math.min(window.innerHeight - mh, Math.max(4, y))}px`;
}

function clearTimelineSelection() {
  state.selectedPhotoIdx = -1;
  state.selectedOverlayIdx = -1;
  state.selectedSrtIdx = -1;
  document.querySelectorAll('#v1Track .v1-thumb.selected, #v3Track .v3-item.selected, #t1Track .t1-cue.selected')
    .forEach((el) => el.classList.remove('selected'));
}

function deletePhotoClipAt(idx) {
  if (!Array.isArray(state.project.photos) || idx < 0 || idx >= state.project.photos.length) return;
  state.project.photos.splice(idx, 1);
  clearTimelineSelection();
  captureHistorySnapshot();
  renderPhotoGrid();
  rebuildTimeline();
  drawCurrentFrame();
  saveSettingsNow(false);
}

function deleteOverlayItemAt(idx) {
  if (!Array.isArray(state.project.overlays) || idx < 0 || idx >= state.project.overlays.length) return;
  state.project.overlays.splice(idx, 1);
  clearTimelineSelection();
  captureHistorySnapshot();
  renderOverlayTimelineTrack();
  drawCurrentFrame();
  saveSettingsNow(false);
}

function deleteSrtCueAt(idx) {
  const cues = state.project.karaoke?.cues;
  if (!Array.isArray(cues) || idx < 0 || idx >= cues.length) return;
  cues.splice(idx, 1);
  clearTimelineSelection();
  captureHistorySnapshot();
  renderKaraokeCueList();
  renderSrtTimelineTrack();
  drawCurrentFrame();
  saveSettingsNow(false);
}

function deleteSelectedTimelineItem() {
  if (state.isRendering) return false;
  if (state.selectedOverlayIdx >= 0) {
    deleteOverlayItemAt(state.selectedOverlayIdx);
    return true;
  }
  if (state.selectedSrtIdx >= 0) {
    deleteSrtCueAt(state.selectedSrtIdx);
    return true;
  }
  if (state.selectedPhotoIdx >= 0) {
    deletePhotoClipAt(state.selectedPhotoIdx);
    return true;
  }
  return false;
}

// =========================================================================
// V3 BLANK OVERLAY TRACK (DOUBLE-CLICK ANY TIME TO ADD TEXT / PHOTO / VIDEO)
// =========================================================================
let ovDrag = null;
let ovModalEditIdx = -1;
let ovModalType = 'text';
let ovModalPhotoPath = '';
let ovModalVideoPath = '';
let ovModalXPct = 50;
let ovModalYPct = 50;
let ovPreviewDragging = false;

function populateOverlayFrameSelect() {
  const sel = $('ovFrame');
  if (!sel) return;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  const cur = sel.value || 'none';
  sel.innerHTML = `<option value="none">${dict.ovFrameNone || 'No Frame'}</option>` +
    FRAME_TYPES.map((f) => `<option value="${f.id}">${f[state.lang] || f.en || f.km}</option>`).join('');
  sel.value = cur;
}

function setOverlayModalType(type) {
  ovModalType = type === 'photo' || type === 'video' ? type : 'text';
  document.querySelectorAll('#overlayModal .ov-type-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.ovType === ovModalType);
  });
  if ($('ovTextPanel')) $('ovTextPanel').style.display = ovModalType === 'text' ? 'block' : 'none';
  if ($('ovMediaPanel')) $('ovMediaPanel').style.display = ovModalType === 'text' ? 'none' : 'block';
  updateOverlayMediaPreviewLabel();
  const activePath = ovModalType === 'video' ? ovModalVideoPath : (ovModalType === 'photo' ? ovModalPhotoPath : '');
  if (activePath && ovPreviewEngine) ovPreviewEngine.preloadImages([activePath]);
}

function getActiveOverlayMediaPath() {
  return ovModalType === 'video' ? ovModalVideoPath : (ovModalType === 'photo' ? ovModalPhotoPath : '');
}

function updateOverlayMediaPreviewLabel() {
  const el = $('ovMediaPreviewText');
  if (!el) return;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  const activePath = getActiveOverlayMediaPath();
  if (!activePath) {
    const hint = dict.ovMediaDropHint || 'Click or drag & drop Photo / Video here';
    el.textContent = `${ovModalType === 'video' ? '🎬' : '🖼️'} ${hint}`;
    el.style.color = '';
  } else {
    const base = decodeURIComponent(activePath.split(/[\\/]/).pop() || '');
    el.textContent = `${ovModalType === 'video' ? '🎬' : '🖼️'} ${base}`;
    el.style.color = 'var(--gold)';
  }
}

function openOverlayModal(editIdx = -1, defaultStartSec = 0) {
  const modal = $('overlayModal');
  if (!modal) return;
  populateOverlayFrameSelect();
  ovModalEditIdx = editIdx;
  const list = state.project.overlays || [];
  const item = editIdx >= 0 && list[editIdx] ? list[editIdx] : null;

  if (item) {
    setOverlayModalType(item.type || 'text');
    $('ovStart').value = String(Number(item.start || 0).toFixed(1));
    $('ovDuration').value = String(Number(item.duration || 4).toFixed(1));
    $('ovText').value = item.text || '';
    $('ovFontPreset').value = item.fontPreset || 'royal';
    $('ovTextStyle').value = item.textStyle || 'gold';
    $('ovFontSize').value = String(item.fontSize || 52);
    $('lblOvFontSize').textContent = `${item.fontSize || 52}px`;
    ovModalPhotoPath = item.type === 'photo' ? (item.src || '') : '';
    ovModalVideoPath = item.type === 'video' ? (item.src || '') : '';
    $('ovFrame').value = item.frame || 'none';
    $('ovScale').value = String(item.scale || 34);
    $('lblOvScale').textContent = `${item.scale || 34}%`;
    $('ovEffect').value = item.effect || 'fade';
    ovModalXPct = item.xPct !== undefined ? Number(item.xPct) : 50;
    ovModalYPct = item.yPct !== undefined ? Number(item.yPct) : 50;
    const posKey = `${Math.round(ovModalXPct)},${Math.round(ovModalYPct)}`;
    if ([...$('ovPosPreset').options].some((o) => o.value === posKey)) {
      $('ovPosPreset').value = posKey;
    } else {
      $('ovPosPreset').value = 'custom';
    }
    if ($('btnDeleteOv')) $('btnDeleteOv').style.display = 'inline-flex';
  } else {
    setOverlayModalType('text');
    const st = Math.max(0, Math.min(Math.max(0, (state.timeline?.totalDuration || 60) - 0.5), Number(defaultStartSec) || 0));
    $('ovStart').value = st.toFixed(1);
    $('ovDuration').value = '4.0';
    $('ovText').value = '';
    $('ovFontPreset').value = state.project.fontPreset || 'royal';
    $('ovTextStyle').value = 'gold';
    $('ovFontSize').value = '52';
    $('lblOvFontSize').textContent = '52px';
    ovModalPhotoPath = '';
    ovModalVideoPath = '';
    $('ovFrame').value = 'none';
    $('ovScale').value = '34';
    $('lblOvScale').textContent = '34%';
    $('ovEffect').value = 'fade';
    ovModalXPct = 50;
    ovModalYPct = 50;
    $('ovPosPreset').value = '50,50';
    if ($('btnDeleteOv')) $('btnDeleteOv').style.display = 'none';
  }

  updateOverlayMediaPreviewLabel();
  setOverlayPreviewRatio(state.project.aspectRatio || '16:9', false);
  modal.classList.add('open');
  startOverlayPreview();
  if (ovModalType === 'text') setTimeout(() => $('ovText')?.focus(), 40);
}

let ovPreviewRaf = 0;
let ovPreviewEngine = null;
let ovPreviewStartMs = 0;
let ovPreviewRatio = '16:9';

function setOverlayPreviewRatio(ratio, syncMain = true) {
  ovPreviewRatio = ratio === '9:16' ? '9:16' : '16:9';
  const isPort = ovPreviewRatio === '9:16';
  const cv = $('ovPreviewCanvas');
  const box = $('ovPreviewBox');
  if (cv) {
    cv.width = isPort ? PORTRAIT_W : CANVAS_W;
    cv.height = isPort ? PORTRAIT_H : CANVAS_H;
  }
  if (box) box.classList.toggle('portrait', isPort);
  document.querySelectorAll('#overlayModal .ov-ratio-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.ovRatio === ovPreviewRatio);
  });
  if (syncMain && state.project.aspectRatio !== ovPreviewRatio) {
    applyAspectRatio(ovPreviewRatio, true);
  }
}

function getDraftOverlayItem() {
  const rawPath = getActiveOverlayMediaPath();
  const mediaSrc = rawPath && !rawPath.startsWith('file://') && !rawPath.startsWith('data:')
    ? toFileUrl(rawPath)
    : rawPath;
  return {
    id: 'preview',
    type: ovModalType,
    start: 0,
    duration: 2.2,
    effect: $('ovEffect')?.value || 'fade',
    xPct: ovModalXPct,
    yPct: ovModalYPct,
    text: String($('ovText')?.value || '').trim() || 'សិរីមង្គល • Preview',
    fontPreset: $('ovFontPreset')?.value || 'royal',
    textStyle: $('ovTextStyle')?.value || 'gold',
    fontSize: Number($('ovFontSize')?.value) || 52,
    src: mediaSrc,
    frame: $('ovFrame')?.value || 'none',
    scale: Number($('ovScale')?.value) || 34
  };
}

function startOverlayPreview() {
  stopOverlayPreview();
  const cv = $('ovPreviewCanvas');
  if (!cv) return;
  if (!ovPreviewEngine) ovPreviewEngine = new WeddingCanvasEngine(cv);
  const draftInit = getDraftOverlayItem();
  if (draftInit.src) ovPreviewEngine.preloadImages([draftInit.src]);
  ovPreviewStartMs = performance.now();

  const tick = (now) => {
    if (!$('overlayModal')?.classList.contains('open')) {
      ovPreviewRaf = 0;
      return;
    }
    const ctx = cv.getContext('2d');
    const W = cv.width;
    const H = cv.height;
    try {
      const sw = previewCanvas.width || W;
      const sh = previewCanvas.height || H;
      const sc = Math.max(W / sw, H / sh);
      const dw = sw * sc;
      const dh = sh * sc;
      ctx.drawImage(previewCanvas, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.fillStyle = 'rgba(6, 9, 20, 0.35)';
      ctx.fillRect(0, 0, W, H);
    } catch (_) {
      ctx.fillStyle = '#0c1326';
      ctx.fillRect(0, 0, W, H);
    }

    const draft = getDraftOverlayItem();
    if (draft.type === 'video' && draft.src) {
      const vEntry = ovPreviewEngine.videoCache.get(draft.src);
      if (vEntry?.ready && vEntry.video) {
        vEntry.video.muted = true;
        vEntry.video.loop = true;
        if (vEntry.video.paused) vEntry.video.play().catch(() => {});
      } else if (!vEntry) {
        ovPreviewEngine.preloadImages([draft.src]);
      }
    } else if (draft.type === 'photo' && draft.src && !ovPreviewEngine.imageCache.has(draft.src)) {
      ovPreviewEngine.preloadImages([draft.src]);
    }

    const t = ovPreviewDragging ? (draft.duration * 0.5) : (((now - ovPreviewStartMs) / 1000) % draft.duration);
    ovPreviewEngine.drawOverlays({ ...state.project, overlays: [draft] }, t);
    if (ovPreviewDragging) {
      ctx.save();
      ctx.fillStyle = 'rgba(10, 15, 30, 0.78)';
      ctx.strokeStyle = 'rgba(242, 201, 107, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(18, 18, 220, 44, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2c96b';
      ctx.font = '700 22px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(`X: ${Math.round(ovModalXPct)}% • Y: ${Math.round(ovModalYPct)}%`, 32, 41);
      ctx.restore();
    }
    ovPreviewRaf = requestAnimationFrame(tick);
  };
  ovPreviewRaf = requestAnimationFrame(tick);
}

function stopOverlayPreview() {
  if (ovPreviewRaf) {
    cancelAnimationFrame(ovPreviewRaf);
    ovPreviewRaf = 0;
  }
  if (ovPreviewEngine?.videoCache) {
    for (const entry of ovPreviewEngine.videoCache.values()) {
      try { if (entry?.video && !entry.video.paused) entry.video.pause(); } catch (_) {}
    }
  }
}

function closeOverlayModal() {
  stopOverlayPreview();
  $('overlayModal')?.classList.remove('open');
}

function renderOverlayTimelineTrack() {
  const v3 = $('v3Track');
  if (!v3) return;
  v3.innerHTML = '';
  const total = state.timeline?.totalDuration || 1;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  const overlays = Array.isArray(state.project.overlays) ? state.project.overlays : [];

  v3.ondblclick = (e) => {
    if (e.target !== v3 && !e.target.classList.contains('v3-empty-hint')) return;
    const sec = clientXToTimelineSec(e.clientX);
    openOverlayModal(-1, sec);
  };
  v3.onclick = (e) => {
    if (e.target !== v3 && !e.target.classList.contains('v3-empty-hint')) return;
    seekTo(clientXToTimelineSec(e.clientX));
  };

  if (!overlays.length) {
    const hint = document.createElement('div');
    hint.className = 'v3-empty-hint';
    hint.textContent = dict.v3EmptyHint || '✨ Double-click anywhere on this track to add Text / Photo / Video overlay';
    v3.appendChild(hint);
    return;
  }

  overlays.forEach((ov, idx) => {
    const st = Math.max(0, Number(ov.start) || 0);
    const dur = Math.max(0.4, Number(ov.duration) || 4);
    const en = st + dur;
    if (en <= 0 || st >= total) return;

    const visSt = Math.max(0, st);
    const visEn = Math.min(total, en);
    const leftPct = (visSt / total) * 100;
    const widthPct = Math.max(0.6, ((visEn - visSt) / total) * 100);

    const el = document.createElement('div');
    el.className = `v3-item type-${ov.type || 'text'}`;
    if (state.currentTime >= st - 0.05 && state.currentTime <= en + 0.05) {
      el.classList.add('active');
    }
    if (state.selectedOverlayIdx === idx) {
      el.classList.add('selected');
    }
    el.dataset.ovIdx = String(idx);
    el.dataset.start = String(st);
    el.dataset.end = String(en);
    el.style.left = `${leftPct}%`;
    el.style.width = `${widthPct}%`;

    const icon = ov.type === 'video' ? '🎬' : (ov.type === 'photo' ? '🖼️' : '📝');
    const name = ov.type === 'text'
      ? (ov.text || 'Text')
      : (ov.src ? ov.src.split(/[\\/]/).pop() : ov.type);
    el.title = `${icon} ${name} (${fmtTime(st)} → ${fmtTime(en)})\n• Drag to move • Drag edges to resize • Double-click to edit`;
    el.innerHTML = `
      <div class="v3-handle left"></div>
      <span class="v3-item-label">${icon} ${name}</span>
      <div class="v3-handle right"></div>
    `;

    const startDrag = (e, mode) => {
      if (e.button !== 0 || state.isRendering) return;
      e.preventDefault();
      e.stopPropagation();
      const trackWidth = Math.max(200, v3.clientWidth || 800);
      const pxPerSec = Math.max(4, trackWidth / total);
      ovDrag = {
        ov,
        idx,
        mode,
        startX: e.clientX,
        origStart: st,
        origDur: dur,
        total,
        pxPerSec,
        moved: false,
        el
      };
      document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';
    };

    el.querySelector('.v3-handle.left').onmousedown = (e) => startDrag(e, 'left');
    el.querySelector('.v3-handle.right').onmousedown = (e) => startDrag(e, 'right');
    el.onmousedown = (e) => {
      if (e.target.classList.contains('v3-handle')) return;
      startDrag(e, 'move');
    };
    el.onclick = (e) => {
      e.stopPropagation();
      if (ovDrag?.moved) return;
      clearTimelineSelection();
      state.selectedOverlayIdx = idx;
      el.classList.add('selected');
      seekTo(clientXToTimelineSec(e.clientX));
    };
    el.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimelineSelection();
      state.selectedOverlayIdx = idx;
      el.classList.add('selected');
      showTimelineContextMenu(e.clientX, e.clientY, [
        { label: dict.ctxEdit || '✏️ Edit', onClick: () => openOverlayModal(idx) },
        { label: dict.ctxDelete || '🗑️ Delete', danger: true, onClick: () => deleteOverlayItemAt(idx) }
      ]);
    };
    el.ondblclick = (e) => {
      e.stopPropagation();
      openOverlayModal(idx);
    };

    v3.appendChild(el);
  });
}

window.addEventListener('mousemove', (e) => {
  if (!ovDrag) return;
  const { ov, mode, startX, origStart, origDur, total, pxPerSec, el } = ovDrag;
  const dx = e.clientX - startX;
  if (Math.abs(dx) > 3) ovDrag.moved = true;
  const dSec = dx / pxPerSec;

  if (mode === 'move') {
    ov.start = Number(Math.max(0, Math.min(Math.max(0, total - 0.5), origStart + dSec)).toFixed(2));
  } else if (mode === 'left') {
    const origEnd = origStart + origDur;
    const newStart = Math.max(0, Math.min(origEnd - 0.5, origStart + dSec));
    ov.start = Number(newStart.toFixed(2));
    ov.duration = Number((origEnd - newStart).toFixed(2));
  } else if (mode === 'right') {
    ov.duration = Number(Math.max(0.5, origDur + dSec).toFixed(2));
  }

  const st = ov.start;
  const en = st + ov.duration;
  const visSt = Math.max(0, st);
  const visEn = Math.min(total, en);
  el.dataset.start = String(st);
  el.dataset.end = String(en);
  el.style.left = `${(visSt / total) * 100}%`;
  el.style.width = `${Math.max(0.6, ((visEn - visSt) / total) * 100)}%`;

  const tip = ensureResizeTooltip();
  tip.textContent = `✨ ${fmtTime(st)} → ${fmtTime(en)}`;
  tip.style.left = `${e.clientX}px`;
  tip.style.top = `${e.clientY}px`;
  tip.style.display = 'block';
  drawCurrentFrame();
});

window.addEventListener('mouseup', () => {
  if (!ovDrag) return;
  const wasMoved = ovDrag.moved;
  ovDrag = null;
  document.body.style.cursor = '';
  if (resizeTooltipEl) resizeTooltipEl.style.display = 'none';
  if (wasMoved) {
    captureHistorySnapshot();
    renderOverlayTimelineTrack();
    saveSettingsNow(false);
  }
});

(function bindOverlayModalEvents() {
  document.querySelectorAll('#overlayModal .ov-type-btn').forEach((btn) => {
    btn.onclick = () => {
      setOverlayModalType(btn.dataset.ovType);
      ovPreviewStartMs = performance.now();
    };
  });
  document.querySelectorAll('#overlayModal .ov-ratio-btn').forEach((btn) => {
    btn.onclick = () => setOverlayPreviewRatio(btn.dataset.ovRatio, true);
  });
  $('ovEffect')?.addEventListener('change', () => { ovPreviewStartMs = performance.now(); });
  $('ovPosPreset')?.addEventListener('change', (e) => {
    if (e.target.value === 'custom') return;
    const [xs, ys] = String(e.target.value).split(',');
    ovModalXPct = Number(xs) || 50;
    ovModalYPct = Number(ys) || 50;
  });
  const ovCv = $('ovPreviewCanvas');
  if (ovCv) {
    const updatePosFromMouse = (e) => {
      const r = ovCv.getBoundingClientRect();
      if (!r.width || !r.height) return;
      ovModalXPct = Math.max(5, Math.min(95, Math.round(((e.clientX - r.left) / r.width) * 100)));
      ovModalYPct = Math.max(5, Math.min(95, Math.round(((e.clientY - r.top) / r.height) * 100)));
      if ($('ovPosPreset')) $('ovPosPreset').value = 'custom';
    };
    ovCv.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      ovPreviewDragging = true;
      updatePosFromMouse(e);
    });
    window.addEventListener('mousemove', (e) => {
      if (ovPreviewDragging) updatePosFromMouse(e);
    });
    window.addEventListener('mouseup', () => {
      if (ovPreviewDragging) {
        ovPreviewDragging = false;
        ovPreviewStartMs = performance.now() - 600;
      }
    });
  }
  $('ovFontSize')?.addEventListener('input', (e) => {
    if ($('lblOvFontSize')) $('lblOvFontSize').textContent = `${e.target.value}px`;
  });
  $('ovScale')?.addEventListener('input', (e) => {
    if ($('lblOvScale')) $('lblOvScale').textContent = `${e.target.value}%`;
  });
  const drop = $('ovMediaDrop');
  if (drop) {
    drop.onclick = async () => {
      const p = ovModalType === 'video'
        ? await (api.pickSingleVideo ? api.pickSingleVideo() : api.pickSingleMedia?.())
        : await api.pickSinglePhoto?.();
      if (!p) return;
      if (ovModalType === 'photo' && isVideoPath(p)) return;
      if (ovModalType === 'video' && !isVideoPath(p)) return;
      const url = toFileUrl(p);
      if (ovModalType === 'video') ovModalVideoPath = url;
      else ovModalPhotoPath = url;
      updateOverlayMediaPreviewLabel();
      ovPreviewEngine?.preloadImages([url]);
      ovPreviewStartMs = performance.now();
    };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('dragover'); };
    drop.ondragleave = () => drop.classList.remove('dragover');
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      const p = file ? (api.getPathForFile ? api.getPathForFile(file) : file.path) : '';
      if (!p) return;
      if (ovModalType === 'photo' && isVideoPath(p)) return;
      if (ovModalType === 'video' && !isVideoPath(p)) return;
      const url = toFileUrl(p);
      if (ovModalType === 'video') ovModalVideoPath = url;
      else ovModalPhotoPath = url;
      updateOverlayMediaPreviewLabel();
      ovPreviewEngine?.preloadImages([url]);
      ovPreviewStartMs = performance.now();
    };
  }
  $('btnCloseOvModal')?.addEventListener('click', closeOverlayModal);
  $('btnCancelOv')?.addEventListener('click', closeOverlayModal);
  $('btnDeleteOv')?.addEventListener('click', () => {
    if (ovModalEditIdx >= 0 && Array.isArray(state.project.overlays)) {
      closeOverlayModal();
      deleteOverlayItemAt(ovModalEditIdx);
    }
  });
  $('btnSaveOv')?.addEventListener('click', async () => {
    const start = Math.max(0, Number($('ovStart')?.value) || 0);
    const duration = Math.max(0.5, Number($('ovDuration')?.value) || 4);
    const xPct = ovModalXPct;
    const yPct = ovModalYPct;
    const effect = $('ovEffect')?.value || 'fade';
    const mediaPath = getActiveOverlayMediaPath();

    if (ovModalType === 'text' && !String($('ovText')?.value || '').trim()) {
      $('ovText')?.focus();
      return;
    }
    if ((ovModalType === 'photo' || ovModalType === 'video') && !mediaPath) {
      $('ovMediaDrop')?.click();
      return;
    }

    const item = {
      id: `ov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: ovModalType,
      start,
      duration,
      effect,
      xPct,
      yPct,
      text: String($('ovText')?.value || '').trim(),
      fontPreset: $('ovFontPreset')?.value || 'royal',
      textStyle: $('ovTextStyle')?.value || 'gold',
      fontSize: Number($('ovFontSize')?.value) || 52,
      src: mediaPath,
      frame: $('ovFrame')?.value || 'none',
      scale: Number($('ovScale')?.value) || 34
    };

    if (!Array.isArray(state.project.overlays)) state.project.overlays = [];
    if (ovModalEditIdx >= 0 && state.project.overlays[ovModalEditIdx]) {
      item.id = state.project.overlays[ovModalEditIdx].id || item.id;
      state.project.overlays[ovModalEditIdx] = item;
    } else {
      state.project.overlays.push(item);
    }

    closeOverlayModal();
    captureHistorySnapshot();
    await preloadAllProjectImages();
    renderOverlayTimelineTrack();
    seekTo(start + 0.35);
    saveSettingsNow(false);
  });
})();

function syncKaraokeUI() {
  const kr = state.project.karaoke;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  const hasCues = Boolean(kr && Array.isArray(kr.cues) && kr.cues.length > 0);
  if ($('chkKaraokeEnable')) $('chkKaraokeEnable').checked = kr ? kr.enabled !== false : true;
  if ($('lblSrtFileName')) {
    $('lblSrtFileName').textContent = hasCues
      ? (kr.fileName || 'Karaoke.srt')
      : (dict.noSrtLoaded || 'No Lyrics or Subtitle File Loaded');
  }
  if ($('badgeSrtCount')) {
    $('badgeSrtCount').style.display = hasCues ? 'inline-flex' : 'none';
    if (hasCues) $('badgeSrtCount').textContent = `${kr.cues.length} ${dict.srtLinesUnit || 'lines'}`;
  }
  if ($('btnClearSrt')) $('btnClearSrt').style.display = hasCues ? 'inline-flex' : 'none';
  if ($('selKaraokeStyle')) $('selKaraokeStyle').value = kr?.style || 'goldWipe';

  const ws = Number(kr?.wipeSpeed) || 1.0;
  if ($('rngKaraokeWipeSpeed')) $('rngKaraokeWipeSpeed').value = String(ws);
  if ($('lblKaraokeWipeVal')) {
    const tag = ws > 1.05 ? (dict.wipeFast || 'Fast') : (ws < 0.95 ? (dict.wipeSlow || 'Slow') : (dict.wipeNormal || 'Normal'));
    $('lblKaraokeWipeVal').textContent = `${ws.toFixed(2)}x · ${tag}`;
  }

  const off = Number(kr?.offsetSec) || 0;
  if ($('rngKaraokeOffset')) $('rngKaraokeOffset').value = String(off);
  if ($('lblKaraokeOffsetVal')) {
    $('lblKaraokeOffsetVal').textContent = `${off > 0 ? '+' : ''}${off.toFixed(1)}s`;
  }

  const tempo = Number(kr?.tempoScale) || 1.0;
  if ($('rngKaraokeTempo')) $('rngKaraokeTempo').value = String(tempo);
  if ($('lblKaraokeTempoVal')) $('lblKaraokeTempoVal').textContent = `${tempo.toFixed(2)}x`;

  const sz = Number(kr?.fontSize) || 1.0;
  if ($('rngKaraokeSize')) $('rngKaraokeSize').value = String(sz);
  if ($('lblKaraokeSizeVal')) $('lblKaraokeSizeVal').textContent = `${Math.round(sz * 100)}%`;

  if ($('chkKaraokeShowBg')) $('chkKaraokeShowBg').checked = kr ? kr.showBg !== false : true;
  if ($('chkKaraokeShowBorder')) $('chkKaraokeShowBorder').checked = kr ? kr.showBorder !== false : true;
  if ($('chkKaraokeHideQuote')) $('chkKaraokeHideQuote').checked = kr ? kr.hideAutoQuotes !== false : true;
  renderKaraokeCueList();
  renderSrtTimelineTrack();
}

async function loadSrtIntoProject(fileName, filePath, content) {
  let cues = parseSrtOrLrcContent(content);
  if (!cues.length) return false;
  // Enrich Khmer lyrics with syllable-safe word timings from Rust khmer.rs
  if (api.turboKhmerKaraoke) {
    try {
      const enriched = await api.turboKhmerKaraoke(cues);
      if (Array.isArray(enriched) && enriched.length) cues = enriched;
    } catch (_) {}
  }
  const kr = ensureKaraoke();
  kr.enabled = true;
  kr.fileName = fileName || 'lyrics.srt';
  kr.filePath = filePath || '';
  kr.cues = cues;
  syncKaraokeUI();
  // Jump playhead to the 1st lyric cue so the user immediately sees the Karaoke lyrics on screen!
  const firstTime = Math.max(0, (cues[0].start / (Number(kr.tempoScale) || 1)) + (Number(kr.offsetSec) || 0));
  if (state.currentTime < firstTime || state.currentTime > (cues[cues.length - 1].end + 2)) {
    seekTo(firstTime + 0.35);
  } else {
    drawCurrentFrame();
  }
  scheduleSaveSettings();
  return true;
}

// =========================================================================
// RUST 3D LUT + DAVINCI LUMETRI GRADE + OKLAB COLOR MATCHING (REC.709)
// =========================================================================
const DEFAULT_COLOR_GRADE = { exposure: 0, contrast: 0, temperature: 0, tint: 0, highlights: 0, shadows: 0, saturation: 100, vibrance: 0 };
let isColorCompareSplit = false;
const COLOR_CUBE_SIZE = 17;
let cachedIdentityCube = null;

function getIdentityCubeRgba() {
  if (cachedIdentityCube) return cachedIdentityCube;
  const N = COLOR_CUBE_SIZE;
  const maxI = N - 1;
  const arr = new Uint8Array(N * N * N * 4);
  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        const idx = (b * N * N + g * N + r) * 4;
        arr[idx] = Math.round((r / maxI) * 255);
        arr[idx + 1] = Math.round((g / maxI) * 255);
        arr[idx + 2] = Math.round((b / maxI) * 255);
        arr[idx + 3] = 255;
      }
    }
  }
  cachedIdentityCube = arr;
  return arr;
}

function getCurrentColorSignature() {
  const p = state.project;
  const g = ensureColorGrade();
  return JSON.stringify({
    preset: p.lutPreset || 'none',
    customLen: p.lutCustomCube ? p.lutCustomCube.length : 0,
    customHead: p.lutCustomCube ? p.lutCustomCube.slice(0, 64) : '',
    intensity: Number(p.lutIntensity ?? 0.85),
    grade: g,
    match: p.colorMatchProfile || null
  });
}

function ensureColorGrade() {
  if (!state.project.colorGrade) {
    state.project.colorGrade = { ...DEFAULT_COLOR_GRADE };
  }
  return state.project.colorGrade;
}

function hasActiveColorGrade(g) {
  if (!g) return false;
  return (
    Math.abs(g.exposure || 0) > 0.01 ||
    Math.abs(g.contrast || 0) > 0.5 ||
    Math.abs(g.temperature || 0) > 0.5 ||
    Math.abs(g.tint || 0) > 0.5 ||
    Math.abs(g.highlights || 0) > 0.5 ||
    Math.abs(g.shadows || 0) > 0.5 ||
    Math.abs((g.saturation ?? 100) - 100) > 0.5 ||
    Math.abs(g.vibrance || 0) > 0.5
  );
}

function syncColorGradeUI() {
  const g = ensureColorGrade();
  if ($('rngColExp')) $('rngColExp').value = String(g.exposure ?? 0);
  if ($('lblColExp')) $('lblColExp').textContent = `${(g.exposure ?? 0) > 0 ? '+' : ''}${Number(g.exposure ?? 0).toFixed(2)} EV`;
  if ($('rngColCon')) $('rngColCon').value = String(g.contrast ?? 0);
  if ($('lblColCon')) $('lblColCon').textContent = `${Math.round(g.contrast ?? 0)}`;
  if ($('rngColTemp')) $('rngColTemp').value = String(g.temperature ?? 0);
  if ($('lblColTemp')) $('lblColTemp').textContent = `${Math.round(g.temperature ?? 0)}`;
  if ($('rngColTint')) $('rngColTint').value = String(g.tint ?? 0);
  if ($('lblColTint')) $('lblColTint').textContent = `${Math.round(g.tint ?? 0)}`;
  if ($('rngColHi')) $('rngColHi').value = String(g.highlights ?? 0);
  if ($('lblColHi')) $('lblColHi').textContent = `${Math.round(g.highlights ?? 0)}`;
  if ($('rngColSh')) $('rngColSh').value = String(g.shadows ?? 0);
  if ($('lblColSh')) $('lblColSh').textContent = `${Math.round(g.shadows ?? 0)}`;
  if ($('rngColSat')) $('rngColSat').value = String(g.saturation ?? 100);
  if ($('lblColSat')) $('lblColSat').textContent = `${Math.round(g.saturation ?? 100)}%`;
  if ($('rngColVib')) $('rngColVib').value = String(g.vibrance ?? 0);
  if ($('lblColVib')) $('lblColVib').textContent = `${Math.round(g.vibrance ?? 0)}`;
}

let colorBakeGen = 0;

function getVisiblePrioritySrcs() {
  const curSeg = state.timeline?.segments?.find((s) => state.currentTime >= s.start && state.currentTime < s.end)
    || state.timeline?.segments?.[0];
  return new Set([
    curSeg?.photoObj?.src,
    curSeg?.secondPhotoObj?.src,
    curSeg?.thirdPhotoObj?.src,
    state.project.photos[0]?.src
  ].filter((s) => s && !isVideoPath(s)));
}

async function bakeSinglePhotoColor(src, maxDim, colorMatch, grade, useGrade, preset, cubeTxt, intensity) {
  const entry = engine.imageCache.get(src);
  if (!entry?.loaded || !entry.img) return null;
  const img = entry.img;
  const sc = Math.min(1, maxDim / Math.max(1, img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(16, Math.round((img.naturalWidth || img.width) * sc));
  const h = Math.max(16, Math.round((img.naturalHeight || img.height) * sc));

  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  cv._cacheKey = src;
  const cctx = cv.getContext('2d');
  cctx.drawImage(img, 0, 0, w, h);

  const imgData = cctx.getImageData(0, 0, w, h);
  let rgbaBuf = new Uint8Array(imgData.data.buffer);

  // 1. Apply Oklab Color Match (Exposure + Saturation + Skin-Protected Tint) on secondary photos
  if (colorMatch && src !== state.project.photos[0]?.src && api.turboApplyLumetri) {
    try {
      const matched = await api.turboApplyLumetri({
        rgba: rgbaBuf,
        width: w,
        height: h,
        params: {
          exposure: Math.max(-1.2, Math.min(1.2, Number(colorMatch.exposure) || 0)),
          saturation: Math.max(70, Math.min(135, (Number(colorMatch.saturation) || 1.0) * 100)),
          temperature: Math.max(-25, Math.min(25, (Number(colorMatch.midtones?.x) || 0) * 45)),
          tint: Math.max(-25, Math.min(25, (Number(colorMatch.midtones?.y) || 0) * 45))
        }
      });
      if (matched && matched.length === rgbaBuf.length) rgbaBuf = matched;
    } catch (_) {}
  }

  // 2. Apply Manual Pro DaVinci Lumetri Grade (Exposure, Contrast, Temp, Tint, Highlights, Shadows, Sat, Vibrance)
  if (useGrade && api.turboApplyLumetri) {
    try {
      const graded = await api.turboApplyLumetri({
        rgba: rgbaBuf,
        width: w,
        height: h,
        params: grade
      });
      if (graded && graded.length === rgbaBuf.length) rgbaBuf = graded;
    } catch (_) {}
  }

  // 3. Apply 3D LUT (.cube trilinear interpolation in Rust)
  if (preset !== 'none' && cubeTxt && api.turboApplyLut) {
    try {
      const lutOut = await api.turboApplyLut({
        rgba: rgbaBuf,
        lut: cubeTxt,
        intensity
      });
      if (lutOut && lutOut.length === rgbaBuf.length) rgbaBuf = lutOut;
    } catch (_) {}
  }

  imgData.data.set(rgbaBuf);
  cctx.putImageData(imgData, 0, 0);
  return cv;
}

async function bakeProjectColorGrading({ previewFast = false } = {}) {
  const myGen = ++colorBakeGen;
  const preset = state.project.lutPreset || 'none';
  const cubeTxt = preset === 'custom' ? state.project.lutCustomCube : preset;
  const rawI = Number(state.project.lutIntensity ?? 0.85);
  const intensity = Number.isFinite(rawI) ? rawI : 0.85;
  const colorMatch = state.project.colorMatchProfile;
  const grade = ensureColorGrade();
  const useGrade = hasActiveColorGrade(grade);
  const hasLut = preset !== 'none' && Boolean(cubeTxt);

  if (!hasLut && !colorMatch && !useGrade) {
    engine.lutCache.clear();
    engine.setColorCube(null, COLOR_CUBE_SIZE, '');
    drawCurrentFrame();
    return;
  }

  // Build compact 17x17x17 RGBA color cube (< 2ms) so Videos & Backdrop update INSTANTANEOUSLY!
  if (hasLut || useGrade) {
    let cubeBuf = getIdentityCubeRgba();
    const N = COLOR_CUBE_SIZE;
    if (useGrade && api.turboApplyLumetri) {
      try {
        const gCube = await api.turboApplyLumetri({ rgba: cubeBuf, width: N * N, height: N, params: grade });
        if (gCube && gCube.length === cubeBuf.length) cubeBuf = gCube;
      } catch (_) {}
    }
    if (myGen !== colorBakeGen) return;
    if (hasLut && api.turboApplyLut) {
      try {
        const lCube = await api.turboApplyLut({ rgba: cubeBuf, lut: cubeTxt, intensity });
        if (lCube && lCube.length === cubeBuf.length) cubeBuf = lCube;
      } catch (_) {}
    }
    if (myGen !== colorBakeGen) return;
    engine.setColorCube(cubeBuf, N, getCurrentColorSignature());
  } else {
    engine.setColorCube(null, COLOR_CUBE_SIZE, '');
  }

  const allSrcs = [...new Set([
    state.project.groomPhoto?.src,
    state.project.bridePhoto?.src,
    state.project.closingPhoto?.src,
    ...state.project.photos.map((p) => p.src),
    ...state.project.photos.map((p) => p.secondPhoto?.src),
    ...state.project.photos.map((p) => p.thirdPhoto?.src),
    ...(state.project.overlays || []).filter((o) => o && o.type === 'photo' && o.src).map((o) => o.src)
  ].filter((s) => s && !isVideoPath(s)))];

  // Prioritize visible segment photos first so Preview updates in ~30ms!
  const visibleSet = getVisiblePrioritySrcs();
  const orderedSrcs = [
    ...allSrcs.filter((s) => visibleSet.has(s)),
    ...allSrcs.filter((s) => !visibleSet.has(s))
  ];
  const maxDim = previewFast ? 1080 : 2160;
  const nextMap = new Map();
  let visiblePainted = false;

  // Immediately show graded video/backdrop while photos bake
  drawCurrentFrame();

  for (const src of orderedSrcs) {
    if (myGen !== colorBakeGen) return;
    const cv = await bakeSinglePhotoColor(src, maxDim, colorMatch, grade, useGrade, preset, cubeTxt, intensity);
    if (myGen !== colorBakeGen) return;
    if (cv) {
      nextMap.set(src, cv);
      engine.lutCache.set(src, cv);
    }
    if (!visiblePainted && visibleSet.has(src)) {
      const allVisDone = [...visibleSet].every((vs) => nextMap.has(vs) || !engine.imageCache.get(vs)?.loaded);
      if (allVisDone) {
        visiblePainted = true;
        if (engine.blurCache) engine.blurCache.clear();
        drawCurrentFrame();
      }
    }
  }
  if (myGen !== colorBakeGen) return;
  engine.lutCache = nextMap;
  if (engine.blurCache) engine.blurCache.clear();
  drawCurrentFrame();
}

function syncInputsFromProject() {
  const p = state.project;
  $('inTitleKm').value = p.titleKm;
  $('inSubtitleEn').value = p.subtitleEn;
  $('inGroomKm').value = p.groomKm;
  $('inBrideKm').value = p.brideKm;
  $('inGroomEn').value = p.groomEn;
  $('inBrideEn').value = p.brideEn;
  $('inWeddingDate').value = p.weddingDateIso;
  $('inSolarKm').value = p.dateFormatted.solarFullKm;
  $('inLunar1').value = p.dateFormatted.lunarLine1;
  $('inLunar2').value = p.dateFormatted.lunarLine2;
  $('inDateEn').value = p.dateFormatted.englishDate;
  $('inWelcomeKm').value = p.welcomeKm;
  $('inClosingKm').value = p.closingKm;
  $('inClosingEn').value = p.closingEn;
  $('inThankYouKm').value = p.thankYouKm;
  $('chkOnePerStyle').checked = p.onePhotoOneStyle;
  $('selFrameOverride').value = p.frameOverride;
  if ($('selCornerOverride')) $('selCornerOverride').value = p.cornerOverride || 'auto';
  $('selParticleOverride').value = p.particleOverride;
  if ($('selFloatingProp')) $('selFloatingProp').value = p.floatingProp || 'none';
  syncParticleOptsUI();
  if ($('selTransitionOverride')) $('selTransitionOverride').value = p.transitionOverride || 'auto';
  if ($('selKenBurnsGlobal')) $('selKenBurnsGlobal').value = p.kenBurnsGlobal || 'auto';
  if ($('rngTransDur')) $('rngTransDur').value = p.transitionDuration || 1.1;
  if ($('lblTransDur')) $('lblTransDur').textContent = `${(Number(p.transitionDuration) || 1.1).toFixed(1)}s`;
  $('rngSlideDur').value = p.slideDuration;
  $('lblSlideDur').textContent = `${p.slideDuration}s`;
  $('selFontPreset').value = p.fontPreset;
  $('selTextPalette').value = p.textPalette;
  $('rngFontScale').value = p.fontScale;
  $('lblFontScale').textContent = `${Math.round(p.fontScale * 100)}%`;
  $('chkLightSweep').checked = p.lightSweep;
  syncStudioLogoUI();
  syncKaraokeUI();
  if ($('selLutPreset')) {
    const sel = $('selLutPreset');
    if (p.lutPreset === 'custom' && p.lutCustomCube) {
      let opt = sel.querySelector('option[value="custom"]');
      if (!opt) {
        opt = document.createElement('option');
        opt.value = 'custom';
        sel.appendChild(opt);
      }
      opt.textContent = `🎨 ${p.lutCustomName || 'Custom .cube'}`;
      sel.value = 'custom';
    } else {
      sel.value = p.lutPreset || 'none';
    }
  }
  if ($('rngLutIntensity')) $('rngLutIntensity').value = String(p.lutIntensity ?? 0.85);
  if ($('lblLutIntensityVal')) $('lblLutIntensityVal').textContent = `${Math.round((p.lutIntensity ?? 0.85) * 100)}%`;
  syncColorGradeUI();
  if ($('thumbGroom')) {
    if (p.groomPhoto?.src) $('thumbGroom').src = p.groomPhoto.src;
    else $('thumbGroom').removeAttribute('src');
  }
  if ($('thumbBride')) {
    if (p.bridePhoto?.src) $('thumbBride').src = p.bridePhoto.src;
    else $('thumbBride').removeAttribute('src');
  }
  const sm = p.styleApplyMode || 'all';
  document.querySelectorAll('.style-mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.smode === sm);
  });
  selectStyle(p.styleId, true);
  renderPhotoGrid();
}

function renderPhotoGrid() {
  const grid = $('photoGrid');
  grid.innerHTML = '';
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  $('photoCount').textContent = state.project.photos.length;
  state.project.photos.forEach((ph, idx) => {
    const isVid = isVideoPath(ph.src);
    const card = document.createElement('div');
    card.className = 'photo-card';
    card.innerHTML = `
      ${isVid
        ? `<video src="${ph.src}" muted playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover;display:block"></video>`
        : `<img src="${ph.src}" alt="Media ${idx + 1}" />`}
      <span class="photo-num">${isVid ? `<i data-lucide="video"></i><span>${idx + 1}</span>` : idx + 1}</span>
      <button class="photo-del" title="${dict.delTitle}"><i data-lucide="x"></i></button>
      <span class="photo-crop-tag"><i data-lucide="${isVid ? 'video' : 'crop'}"></i><span>${isVid ? dict.tagVideo : dict.tagCrop}</span></span>
    `;
    card.onclick = (e) => {
      if (e.target.closest('.photo-del')) {
        deletePhotoClipAt(idx);
        return;
      }
      if (!isVid) openCropModal(ph);
    };
    grid.appendChild(card);
  });
  renderLucideIcons();
}

// =========================================================================
// TIMELINE EDGE-DRAG DURATION RESIZE (LIKE PREMIERE / CAPCUT)
// =========================================================================
let resizeState = null;
let resizeTooltipEl = null;

function ensureResizeTooltip() {
  if (!resizeTooltipEl) {
    resizeTooltipEl = document.createElement('div');
    resizeTooltipEl.className = 'resize-tooltip';
    document.body.appendChild(resizeTooltipEl);
  }
  return resizeTooltipEl;
}

function setSegmentDuration(seg, newDur) {
  const clamped = Math.max(2, Math.min(60, Math.round(newDur * 2) / 2));
  if (seg.type === 'intro') {
    state.project.introDuration = clamped;
  } else if (seg.type === 'groom' && state.project.groomPhoto) {
    state.project.groomPhoto.duration = clamped;
  } else if (seg.type === 'bride' && state.project.bridePhoto) {
    state.project.bridePhoto.duration = clamped;
  } else if (seg.type === 'photo' && state.project.photos[seg.photoIndex]) {
    state.project.photos[seg.photoIndex].duration = clamped;
  } else if (seg.type === 'closing') {
    state.project.closingDuration = clamped;
  }
  return clamped;
}

function attachEdgeResizeHandles(el, seg, segIdx) {
  for (const edge of ['left', 'right']) {
    const h = document.createElement('div');
    h.className = `clip-resize-handle ${edge}`;
    h.title = '⟷ Drag edge to resize duration';
    h.onmouseenter = () => {
      if (el.draggable) {
        el.dataset.wasDraggable = '1';
        el.draggable = false;
      }
    };
    h.onmouseleave = () => {
      if (el.dataset.wasDraggable === '1' && !resizeState) {
        el.draggable = true;
      }
    };
    h.onmousedown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const v1 = $('v1Track');
      const trackWidth = Math.max(200, v1 ? v1.clientWidth : 800);
      const totalDur = Math.max(1, state.timeline.totalDuration);
      const startDur = Math.max(2, seg.end - seg.start);
      const pxPerSec = Math.max(6, trackWidth / totalDur);

      const v2El = $('v2Track')?.children[segIdx];
      const v1El = $('v1Track')?.children[segIdx];
      if (v2El) v2El.classList.add('resizing');
      if (v1El) v1El.classList.add('resizing');
      h.classList.add('active');
      document.body.style.cursor = 'ew-resize';

      const tip = ensureResizeTooltip();
      tip.textContent = `⏱️ ${startDur.toFixed(1)}s`;
      tip.style.left = `${e.clientX}px`;
      tip.style.top = `${e.clientY}px`;
      tip.style.display = 'block';

      resizeState = {
        seg,
        segIdx,
        edge,
        startX: e.clientX,
        startDur,
        pxPerSec,
        handleEl: h,
        lastDur: startDur
      };
    };
    el.appendChild(h);
  }
}

window.addEventListener('mousemove', (e) => {
  if (!resizeState) return;
  const { seg, segIdx, edge, startX, startDur, pxPerSec } = resizeState;
  const dx = (e.clientX - startX) * (edge === 'left' ? -1 : 1);
  const nextDur = setSegmentDuration(seg, startDur + dx / pxPerSec);

  const tip = ensureResizeTooltip();
  tip.textContent = `⏱️ ${nextDur.toFixed(1)}s`;
  tip.style.left = `${e.clientX}px`;
  tip.style.top = `${e.clientY}px`;

  if (nextDur === resizeState.lastDur) return;
  resizeState.lastDur = nextDur;

  // Live update flex widths, duration badge, ruler & timecode in-place (60fps smooth!)
  state.timeline = buildTimeline(state.project);
  const total = state.timeline.totalDuration;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  $('scrubber').max = total;
  $('timelineSummary').textContent = `${state.timeline.segments.length} ${dict.scenesUnit} · ${fmtTime(total)}`;
  renderTimeRuler(total);
  updateTimecode();

  const v2Kids = $('v2Track')?.children || [];
  const v1Kids = $('v1Track')?.children || [];
  state.timeline.segments.forEach((s, i) => {
    const pct = ((s.end - s.start) / total) * 100;
    const flexVal = `0 0 calc(${pct}% - 3px)`;
    if (v2Kids[i]) v2Kids[i].style.flex = flexVal;
    if (v1Kids[i]) {
      v1Kids[i].style.flex = flexVal;
      const badge = v1Kids[i].querySelector('.v1-dur-badge');
      if (badge) badge.textContent = `${Math.round((s.end - s.start) * 10) / 10}s`;
    }
  });
});

window.addEventListener('mouseup', () => {
  if (!resizeState) return;
  const { segIdx, handleEl } = resizeState;
  const v2El = $('v2Track')?.children[segIdx];
  const v1El = $('v1Track')?.children[segIdx];
  if (v2El) v2El.classList.remove('resizing');
  if (v1El) v1El.classList.remove('resizing');
  if (handleEl) handleEl.classList.remove('active');
  document.body.style.cursor = '';
  if (resizeTooltipEl) resizeTooltipEl.style.display = 'none';
  resizeState = null;
  rebuildTimeline();
  drawCurrentFrame();
});

// =========================================================================
// TIMELINE POINTER HOLD & DRAG REORDER FOR PHOTO CLIPS (V1 & V2)
// =========================================================================
let clipDrag = null; // { fromPhotoIdx, startX, startY, active, targetPhotoIdx, insertAfter, label }
let clipDragGhostEl = null;
let suppressClipClick = false;

function ensureClipDragGhost() {
  if (!clipDragGhostEl) {
    clipDragGhostEl = document.createElement('div');
    clipDragGhostEl.className = 'clip-drag-ghost';
    document.body.appendChild(clipDragGhostEl);
  }
  return clipDragGhostEl;
}

function clearClipDropIndicators() {
  document.querySelectorAll('.drop-before, .drop-after, .dragging-clip').forEach((el) => {
    el.classList.remove('drop-before', 'drop-after', 'dragging-clip');
  });
}

function startClipHoldDrag(e, pIdx, segLabel) {
  if (e.button !== 0 || resizeState || state.isRendering) return;
  if (e.target.closest('.clip-resize-handle') || e.target.closest('.trans-cut-btn')) return;
  clipDrag = {
    fromPhotoIdx: pIdx,
    startX: e.clientX,
    startY: e.clientY,
    active: false,
    targetPhotoIdx: pIdx,
    insertAfter: false,
    label: segLabel
  };
}

window.addEventListener('mousemove', (e) => {
  if (!clipDrag) return;
  if (!clipDrag.active) {
    if (Math.hypot(e.clientX - clipDrag.startX, e.clientY - clipDrag.startY) < 7) return;
    clipDrag.active = true;
    suppressClipClick = true;
    document.querySelectorAll(`[data-photo-idx="${clipDrag.fromPhotoIdx}"]`).forEach((el) => el.classList.add('dragging-clip'));
  }

  const ghost = ensureClipDragGhost();
  ghost.textContent = `↔ ${clipDrag.label}`;
  ghost.style.left = `${e.clientX}px`;
  ghost.style.top = `${e.clientY}px`;
  ghost.style.display = 'block';

  document.querySelectorAll('.drop-before, .drop-after').forEach((el) => {
    el.classList.remove('drop-before', 'drop-after');
  });

  // Find which photo clip on V1 we're hovering over
  const photoEls = [...document.querySelectorAll('#v1Track .v1-thumb[data-photo-idx]')];
  let bestIdx = clipDrag.fromPhotoIdx;
  let after = false;
  for (const el of photoEls) {
    const r = el.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right) {
      bestIdx = Number(el.dataset.photoIdx);
      after = e.clientX > (r.left + r.width / 2);
      break;
    }
    if (e.clientX > r.right) {
      bestIdx = Number(el.dataset.photoIdx);
      after = true;
    } else if (e.clientX < r.left && el === photoEls[0]) {
      bestIdx = Number(el.dataset.photoIdx);
      after = false;
      break;
    }
  }
  clipDrag.targetPhotoIdx = bestIdx;
  clipDrag.insertAfter = after;

  if (bestIdx !== clipDrag.fromPhotoIdx) {
    const cls = after ? 'drop-after' : 'drop-before';
    document.querySelectorAll(`[data-photo-idx="${bestIdx}"]`).forEach((el) => el.classList.add(cls));
  }
});

window.addEventListener('mouseup', () => {
  if (!clipDrag) return;
  const { active, fromPhotoIdx, targetPhotoIdx, insertAfter } = clipDrag;
  clipDrag = null;
  if (clipDragGhostEl) clipDragGhostEl.style.display = 'none';
  clearClipDropIndicators();

  if (active) {
    setTimeout(() => { suppressClipClick = false; }, 50);
    let toIdx = insertAfter ? targetPhotoIdx + 1 : targetPhotoIdx;
    if (fromPhotoIdx < toIdx) toIdx -= 1;
    toIdx = Math.max(0, Math.min(state.project.photos.length - 1, toIdx));
    if (toIdx !== fromPhotoIdx) {
      const [moved] = state.project.photos.splice(fromPhotoIdx, 1);
      state.project.photos.splice(toIdx, 0, moved);
      state.selectedPhotoIdx = toIdx;
      renderPhotoGrid();
      rebuildTimeline();
      drawCurrentFrame();
    }
  }
});

function rebuildTimeline() {
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  state.timeline = buildTimeline(state.project);
  const total = state.timeline.totalDuration;
  $('scrubber').max = total;
  if (state.currentTime > total) state.currentTime = 0;
  $('timelineSummary').textContent = `${state.timeline.segments.length} ${dict.scenesUnit} · ${fmtTime(total)}`;
  updateTimecode();
  renderTimeRuler(total);

  const v2 = $('v2Track');
  const v1 = $('v1Track');
  v2.innerHTML = '';
  v1.innerHTML = '';

  const colors = { intro: '#6b4ce6', groom: '#2c7be5', bride: '#d6458c', photo: '#b37a18', closing: '#158f74' };
  state.timeline.segments.forEach((seg, segIdx) => {
    const pct = ((seg.end - seg.start) / total) * 100;
    const clip = document.createElement('div');
    clip.className = 'v2-clip';
    clip.style.flex = `0 0 calc(${pct}% - 3px)`;
    clip.style.background = colors[seg.type] || '#555';
    const styleName = state.lang === 'km' ? seg.style.nameKm : seg.style.nameEn;
    const textSpan = document.createElement('span');
    textSpan.className = 'v2-clip-text';
    textSpan.textContent = `${seg.label} • ${styleName}`;
    clip.appendChild(textSpan);
    if (segIdx > 0) {
      const customTr = state.project.cutTransitions?.[seg.id];
      const cutBtn = document.createElement('button');
      cutBtn.className = `trans-cut-btn ${customTr && customTr !== 'auto' ? 'has-custom' : ''}`;
      cutBtn.innerHTML = '<i data-lucide="sparkles"></i>';
      const trObj = TRANSITION_TYPES.find((x) => x.id === (customTr || state.project.transitionOverride || 'auto'));
      cutBtn.title = `Transition: ${trObj ? (trObj[state.lang] || trObj.en) : 'Auto'}`;
      cutBtn.onmousedown = (e) => e.stopPropagation();
      cutBtn.onclick = (e) => {
        e.stopPropagation();
        openTransitionModal(seg, segIdx);
      };
      clip.appendChild(cutBtn);
    }
    if (seg.type === 'photo') {
      clip.dataset.photoIdx = String(seg.photoIndex);
      clip.onmousedown = (e) => startClipHoldDrag(e, seg.photoIndex, seg.label);
    }
    clip.onclick = (e) => {
      if (resizeState || suppressClipClick) return;
      seekTo(clientXToTimelineSec(e.clientX));
    };
    clip.ondblclick = (e) => { e.stopPropagation(); openReplaceMediaModal(seg); };
    attachEdgeResizeHandles(clip, seg, segIdx);
    v2.appendChild(clip);

    const th = document.createElement('div');
    th.className = 'v1-thumb';
    th.style.flex = `0 0 calc(${pct}% - 3px)`;
    const durSec = Math.round((seg.end - seg.start) * 10) / 10;
    const imgSrc = seg.photoObj?.src || state.project.photos[0]?.src || '';
    if (imgSrc) {
      th.innerHTML = (isVideoPath(imgSrc)
        ? `<video src="${imgSrc}" muted playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none"></video>`
        : `<img src="${imgSrc}" />`) + `<span class="v1-dur-badge">${durSec}s</span>`;
    }

    if (seg.type === 'photo') {
      const pIdx = seg.photoIndex;
      th.dataset.photoIdx = String(pIdx);
      if (pIdx === state.selectedPhotoIdx) th.classList.add('selected');
      th.title = `${dict.dragTip} (${durSec}s)`;
      th.onmousedown = (e) => startClipHoldDrag(e, pIdx, seg.label);
      th.onclick = (e) => {
        if (resizeState || suppressClipClick) return;
        clearTimelineSelection();
        state.selectedPhotoIdx = pIdx;
        th.classList.add('selected');
        seekTo(clientXToTimelineSec(e.clientX));
      };
      th.oncontextmenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearTimelineSelection();
        state.selectedPhotoIdx = pIdx;
        th.classList.add('selected');
        showTimelineContextMenu(e.clientX, e.clientY, [
          { label: dict.ctxReplace || '🔄 Replace Media', onClick: () => openReplaceMediaModal(seg) },
          { label: dict.ctxDelete || '🗑️ Delete', danger: true, onClick: () => deletePhotoClipAt(pIdx) }
        ]);
      };
      th.ondblclick = (e) => {
        e.stopPropagation();
        state.selectedPhotoIdx = pIdx;
        openReplaceMediaModal(seg);
      };
    } else {
      th.onclick = (e) => {
        if (resizeState || suppressClipClick) return;
        clearTimelineSelection();
        seekTo(clientXToTimelineSec(e.clientX));
      };
      th.ondblclick = (e) => {
        e.stopPropagation();
        openReplaceMediaModal(seg);
      };
    }
    attachEdgeResizeHandles(th, seg, segIdx);
    v1.appendChild(th);
  });
  renderSrtTimelineTrack();
  renderOverlayTimelineTrack();
  updatePlayhead();
  scheduleSaveSettings();
}

function renderTimeRuler(total) {
  const ruler = $('timeRuler');
  if (!ruler || total <= 0) {
    renderLucideIcons();
    return;
  }
  ruler.innerHTML = '';
  const step = total > 180 ? 30 : (total > 90 ? 15 : 10);
  for (let s = 0; s <= total; s += step) {
    const tick = document.createElement('div');
    tick.className = 'ruler-tick';
    tick.style.left = `${(s / total) * 100}%`;
    tick.textContent = fmtTime(s);
    ruler.appendChild(tick);
  }
  renderLucideIcons();
}

function clientXToTimelineSec(clientX) {
  const inner = $('tracksInner');
  if (!inner) return 0;
  const rect = inner.getBoundingClientRect();
  const trackLeft = 76;
  const trackRightPad = 8;
  const trackWidth = Math.max(100, rect.width - trackLeft - trackRightPad);
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left - trackLeft) / trackWidth));
  return ratio * state.timeline.totalDuration;
}

function updatePlayhead(autoScroll = false) {
  const ph = $('playhead');
  const inner = $('tracksInner');
  const vp = $('tracksViewport');
  const total = state.timeline.totalDuration || 1;
  if (!ph || !inner) return;
  const trackLeft = 76;
  const trackRightPad = 8;
  const trackWidth = Math.max(100, inner.clientWidth - trackLeft - trackRightPad);
  const ratio = Math.max(0, Math.min(1, state.currentTime / total));
  const x = trackLeft + ratio * trackWidth;
  ph.style.transform = `translate3d(${x}px, 0, 0)`;

  // Highlight currently active V3 overlay items as playhead moves
  const v3Items = document.querySelectorAll('#v3Track .v3-item');
  if (v3Items.length) {
    const t = state.currentTime;
    v3Items.forEach((el) => {
      const st = Number(el.dataset.start) || 0;
      const en = Number(el.dataset.end) || 0;
      el.classList.toggle('active', t >= st - 0.05 && t <= en + 0.05);
    });
  }

  // Highlight currently active SRT caption block on T1 track as playhead moves
  const t1Cues = document.querySelectorAll('#t1Track .t1-cue');
  if (t1Cues.length) {
    const t = state.currentTime;
    t1Cues.forEach((el) => {
      const st = Number(el.dataset.effStart) || 0;
      const en = Number(el.dataset.effEnd) || 0;
      el.classList.toggle('active', t >= st - 0.1 && t <= en + 0.1);
    });
  }

  // Keep playhead visible & smoothly auto-scroll timeline when playing or seeking
  if (vp && (state.isPlaying || autoScroll) && vp.scrollWidth > vp.clientWidth) {
    const rightLimit = vp.scrollLeft + vp.clientWidth - 36;
    const leftLimit = vp.scrollLeft + 24;
    if (x > rightLimit) {
      vp.scrollLeft = Math.min(vp.scrollWidth - vp.clientWidth, x - vp.clientWidth + 36);
    } else if (x <= trackLeft + 4) {
      vp.scrollLeft = 0;
    } else if (x < leftLimit) {
      vp.scrollLeft = Math.max(0, x - trackLeft);
    }
  }
}

function seekTo(sec, skipAudioSeek = false) {
  state.currentTime = Math.max(0, Math.min(state.timeline.totalDuration, sec));
  $('scrubber').value = state.currentTime;
  if (!skipAudioSeek && bgAudio.src && isFinite(bgAudio.duration) && bgAudio.duration > 0) {
    bgAudio.currentTime = state.currentTime % bgAudio.duration;
  }
  updateTimecode(true);
  drawCurrentFrame();
}

function updateTimecode(autoScroll = false) {
  $('timecode').textContent = `${fmtTime(state.currentTime)} / ${fmtTime(state.timeline.totalDuration)}`;
  updatePlayhead(autoScroll);
}

function drawCurrentFrame() {
  const baseVol = Number($('rngVolume')?.value ?? 0.9);
  const duckState = engine.computeAudioDuckingAtTime(state.timeline, state.currentTime, false, state.isPlaying);
  if (bgAudio) {
    bgAudio.volume = Math.max(0, Math.min(1, baseVol * duckState.bgMultiplier));
  }
  engine.syncVideosAtTime(state.project, state.timeline, state.currentTime, false, state.isPlaying).catch(() => {});
  engine.render(state.project, state.timeline, state.currentTime);
}

// =========================================================================
// PLAYBACK LOOP (60FPS FLUID PREVIEW)
// =========================================================================
function togglePlay() {
  if (state.isRendering) return;
  state.isPlaying = !state.isPlaying;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  updatePlayButtonUI(dict);
  if (state.isPlaying) {
    state.lastFrameTs = performance.now();
    if (bgAudio.src) {
      if (isFinite(bgAudio.duration) && bgAudio.duration > 0) {
        bgAudio.currentTime = state.currentTime % bgAudio.duration;
      }
      bgAudio.play().catch(() => {});
    }
  } else {
    bgAudio.pause();
    engine.pauseAllVideos();
  }
}

function tick(now) {
  if (state.isPlaying && !state.isRendering) {
    const dt = Math.min(0.1, (now - state.lastFrameTs) / 1000);
    state.lastFrameTs = now;
    state.currentTime += dt;
    if (state.currentTime >= state.timeline.totalDuration) {
      state.currentTime = 0;
      if (bgAudio.src && isFinite(bgAudio.duration) && bgAudio.duration > 0) {
        bgAudio.currentTime = 0;
      }
    }
    $('scrubber').value = state.currentTime;
    updateTimecode();
    drawCurrentFrame();
  }
  requestAnimationFrame(tick);
}

// =========================================================================
// FACE CROP / ZOOM & VISUAL FRAME GALLERY MODAL (REAL FRAME WYSIWYG + 1/2/3-PHOTO SUPPORT)
// =========================================================================
let cropTarget = null;       // primary photo object (owns customFrame, secondPhoto, thirdPhoto)
let cropActivePhoto = null;  // whichever slot (1, 2 or 3) is currently being panned/zoomed
let cropSlot = 1;            // 1 | 2 | 3
let cropImg = null;
let cropImg2 = null;
let cropImg3 = null;
let cropDraft = { zoom: 1, panX: 0, panY: 0 };
let cropFrameDraft = 'auto';
let cropOrigFrame = 'auto';
let cropOrigSnapshot = null;
let cropReturnToReplace = false;
let cropHistoryMarker = null;
let cropPreviewEngine = null;
let isDraggingCrop = false;
let dragStart = { x: 0, y: 0, panX: 0, panY: 0 };

function getResolvedFrameForTarget(photoObj, frameChoice) {
  if (frameChoice && frameChoice !== 'auto') return frameChoice;
  if (photoObj === state.project.groomPhoto || photoObj === state.project.bridePhoto) {
    return 'circleFloral';
  }
  if (photoObj === state.project.closingPhoto) {
    return 'khmerArch';
  }
  const seg = state.timeline.segments.find((s) => s.photoObj === photoObj);
  return seg?.frame || seg?.style?.frame || 'circleFloral';
}

function getSecondPhotoForCropTarget(primaryObj) {
  if (!primaryObj) return null;
  if (primaryObj.secondPhoto) return primaryObj.secondPhoto;
  const idx = state.project.photos.indexOf(primaryObj);
  if (idx >= 0 && state.project.photos.length > 0) {
    return state.project.photos[(idx + 1) % state.project.photos.length] || primaryObj;
  }
  return primaryObj;
}

function getThirdPhotoForCropTarget(primaryObj) {
  if (!primaryObj) return null;
  if (primaryObj.thirdPhoto) return primaryObj.thirdPhoto;
  const idx = state.project.photos.indexOf(primaryObj);
  if (idx >= 0 && state.project.photos.length > 0) {
    return state.project.photos[(idx + 2) % state.project.photos.length] || getSecondPhotoForCropTarget(primaryObj);
  }
  return primaryObj;
}

function syncCropSlotBar() {
  const bar = $('cropSlotBar');
  if (!bar || !cropTarget) return;
  const activeFrame = getResolvedFrameForTarget(cropTarget, cropFrameDraft);
  const isGalleryPhoto = state.project.photos.includes(cropTarget);
  const slotCount = isGalleryPhoto ? getFrameSlotCount(activeFrame) : 1;
  if (slotCount <= 1) {
    cropSlot = 1;
    cropActivePhoto = cropTarget;
    bar.style.display = 'none';
    bar.classList.remove('three-slots');
    return;
  }
  if (cropSlot > slotCount) {
    cropSlot = 1;
    cropActivePhoto = cropTarget;
  }
  bar.style.display = 'grid';
  bar.classList.toggle('three-slots', slotCount === 3);
  if ($('btnCropSlot3')) $('btnCropSlot3').style.display = slotCount === 3 ? 'inline-flex' : 'none';
  bar.querySelectorAll('[data-cropslot]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.cropslot) === cropSlot);
  });
}

function switchCropSlot(slotNum) {
  if (!cropTarget) return;
  if (cropActivePhoto) cropActivePhoto.crop = { ...cropDraft };
  cropSlot = slotNum === 3 ? 3 : (slotNum === 2 ? 2 : 1);
  if (cropSlot === 2) {
    const nextPh = getSecondPhotoForCropTarget(cropTarget);
    if (!cropTarget.secondPhoto && nextPh) {
      cropTarget.secondPhoto = {
        src: nextPh.src,
        path: nextPh.path,
        crop: { ...(nextPh.crop || { zoom: 1, panX: 0, panY: 0 }) }
      };
    }
    cropActivePhoto = cropTarget.secondPhoto || cropTarget;
  } else if (cropSlot === 3) {
    const thirdPh = getThirdPhotoForCropTarget(cropTarget);
    if (!cropTarget.thirdPhoto && thirdPh) {
      cropTarget.thirdPhoto = {
        src: thirdPh.src,
        path: thirdPh.path,
        crop: { ...(thirdPh.crop || { zoom: 1, panX: 0, panY: 0 }) }
      };
    }
    cropActivePhoto = cropTarget.thirdPhoto || cropTarget;
  } else {
    cropActivePhoto = cropTarget;
  }
  cropDraft = { ...(cropActivePhoto.crop || { zoom: 1, panX: 0, panY: 0 }) };
  $('rngCropZoom').value = cropDraft.zoom;
  $('lblCropZoom').textContent = `${cropDraft.zoom.toFixed(2)}x`;
  syncCropSlotBar();
  drawCropPreview();
}

function renderCropFrameGallery() {
  const grid = $('cropFrameGrid');
  if (!grid || !cropTarget) return;
  const lang = state.lang || 'km';
  const dict = UI_STRINGS[lang] || UI_STRINGS.km;
  const activeStyle = STYLES_100.find((s) => s.id === Number(state.project.styleId)) || STYLES_100[0];
  const img1 = (cropImg && cropImg.complete && cropImg.width) ? cropImg : engine.getImage(cropTarget.src);
  const img2 = (cropImg2 && cropImg2.complete && cropImg2.width) ? cropImg2 : engine.getImage(getSecondPhotoForCropTarget(cropTarget)?.src || cropTarget.src);
  const img3 = (cropImg3 && cropImg3.complete && cropImg3.width) ? cropImg3 : engine.getImage(getThirdPhotoForCropTarget(cropTarget)?.src || cropTarget.src);
  grid.innerHTML = '';

  const autoFrameId = getResolvedFrameForTarget(cropTarget, 'auto');
  const entries = [
    { id: 'auto', label: dict.optAuto, renderId: autoFrameId },
    ...FRAME_TYPES.map((f) => ({ id: f.id, label: f[lang] || f.en || f.km, renderId: f.id }))
  ];

  for (const item of entries) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `crop-frame-card ${cropFrameDraft === item.id ? 'active' : ''}`;
    card.innerHTML = `<canvas width="150" height="100"></canvas><span title="${item.label}">${item.label}</span>`;
    const cv = card.querySelector('canvas');
    renderFrameThumbCanvas(cv, item.renderId, activeStyle, img1, img2, img3);
    card.onclick = () => {
      cropFrameDraft = item.id;
      grid.querySelectorAll('.crop-frame-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      if (cropTarget) {
        if (cropActivePhoto) cropActivePhoto.crop = { ...cropDraft };
        cropTarget.customFrame = cropFrameDraft;
        syncCropSlotBar();
        rebuildTimeline();
        drawCurrentFrame();
      }
      drawCropPreview();
    };
    grid.appendChild(card);
  }
}

function openCropModal(photoObj, opts = {}) {
  if (!photoObj) return;
  cropTarget = photoObj;
  cropReturnToReplace = Boolean(opts.returnToReplace);
  if (!cropReturnToReplace) {
    cropHistoryMarker = { undoLen: undoStack.length, lastSnap: lastHistorySnap };
  }
  cropSlot = opts.initialSlot === 3 ? 3 : (opts.initialSlot === 2 ? 2 : 1);
  cropOrigSnapshot = JSON.parse(JSON.stringify(photoObj));
  cropOrigFrame = photoObj.customFrame || 'auto';
  cropFrameDraft = cropOrigFrame;

  if (cropSlot === 2) {
    const nextPh = getSecondPhotoForCropTarget(cropTarget);
    if (!cropTarget.secondPhoto && nextPh) {
      cropTarget.secondPhoto = {
        src: nextPh.src,
        path: nextPh.path,
        crop: { ...(nextPh.crop || { zoom: 1, panX: 0, panY: 0 }) }
      };
    }
    cropActivePhoto = cropTarget.secondPhoto || cropTarget;
  } else if (cropSlot === 3) {
    const thirdPh = getThirdPhotoForCropTarget(cropTarget);
    if (!cropTarget.thirdPhoto && thirdPh) {
      cropTarget.thirdPhoto = {
        src: thirdPh.src,
        path: thirdPh.path,
        crop: { ...(thirdPh.crop || { zoom: 1, panX: 0, panY: 0 }) }
      };
    }
    cropActivePhoto = cropTarget.thirdPhoto || cropTarget;
  } else {
    cropActivePhoto = cropTarget;
  }

  cropDraft = { ...(cropActivePhoto.crop || { zoom: 1, panX: 0, panY: 0 }) };
  $('rngCropZoom').value = cropDraft.zoom;
  $('lblCropZoom').textContent = `${cropDraft.zoom.toFixed(2)}x`;

  cropImg = new Image();
  cropImg.onload = () => {
    drawCropPreview();
    renderCropFrameGallery();
  };
  cropImg.src = cropTarget.src;

  const secObj = getSecondPhotoForCropTarget(cropTarget);
  cropImg2 = new Image();
  cropImg2.onload = () => {
    drawCropPreview();
    renderCropFrameGallery();
  };
  cropImg2.src = secObj?.src || cropTarget.src;

  const thirdObj = getThirdPhotoForCropTarget(cropTarget);
  cropImg3 = new Image();
  cropImg3.onload = () => {
    drawCropPreview();
    renderCropFrameGallery();
  };
  cropImg3.src = thirdObj?.src || secObj?.src || cropTarget.src;

  syncCropSlotBar();
  renderCropFrameGallery();
  $('cropModal').classList.add('open');
}

function closeCropModal(revert = false) {
  if (revert && cropTarget && cropOrigSnapshot) {
    cropTarget.crop = { ...(cropOrigSnapshot.crop || { zoom: 1, panX: 0, panY: 0 }) };
    cropTarget.customFrame = cropOrigFrame;
    if (cropOrigSnapshot.secondPhoto) {
      cropTarget.secondPhoto = JSON.parse(JSON.stringify(cropOrigSnapshot.secondPhoto));
    } else {
      delete cropTarget.secondPhoto;
    }
    if (cropOrigSnapshot.thirdPhoto) {
      cropTarget.thirdPhoto = JSON.parse(JSON.stringify(cropOrigSnapshot.thirdPhoto));
    } else {
      delete cropTarget.thirdPhoto;
    }
    rebuildTimeline();
    drawCurrentFrame();
    if (!cropReturnToReplace && cropHistoryMarker) {
      clearTimeout(saveSettingsTimer);
      undoStack.length = cropHistoryMarker.undoLen;
      lastHistorySnap = cropHistoryMarker.lastSnap;
      updateUndoRedoButtons();
      saveSettingsNow(false);
    }
  } else if (cropTarget) {
    if (cropActivePhoto) cropActivePhoto.crop = { ...cropDraft };
    cropTarget.customFrame = cropFrameDraft;
    rebuildTimeline();
    drawCurrentFrame();
    scheduleSaveSettings();
  }
  if (!cropReturnToReplace) cropHistoryMarker = null;

  const shouldReturn = cropReturnToReplace && replaceCtx;
  cropReturnToReplace = false;
  $('cropModal').classList.remove('open');

  // Seamlessly return to Replace Media Modal so user can edit Photo 2 / Photo 3 without double-clicking again!
  if (shouldReturn) {
    if (replaceCtx.segType === 'photo') {
      replaceCtx.activeSlot = cropSlot;
    }
    if ($('selReplaceFrame') && cropTarget) {
      $('selReplaceFrame').value = cropTarget.customFrame || 'auto';
    }
    syncReplaceSlotBar();
    updateReplaceModalPreview();
    $('replaceMediaModal').classList.add('open');
  }
}

function drawCropPreview() {
  const c = $('cropCanvas');
  const ctx = c.getContext('2d');
  const cw = c.width;
  const ch = c.height;
  ctx.clearRect(0, 0, cw, ch);

  const activeStyle = STYLES_100.find((s) => s.id === Number(state.project.styleId)) || STYLES_100[0];
  const bg = ctx.createRadialGradient(cw / 2, ch / 2, 20, cw / 2, ch / 2, cw * 0.72);
  bg.addColorStop(0, activeStyle.bg[0]);
  bg.addColorStop(0.55, activeStyle.bg[1]);
  bg.addColorStop(1, activeStyle.bg[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cw, ch);

  const img1 = (cropImg && cropImg.complete && cropImg.width) ? cropImg : engine.getImage(cropTarget?.src);
  const img2 = (cropImg2 && cropImg2.complete && cropImg2.width) ? cropImg2 : engine.getImage(getSecondPhotoForCropTarget(cropTarget)?.src || cropTarget?.src);
  const img3 = (cropImg3 && cropImg3.complete && cropImg3.width) ? cropImg3 : engine.getImage(getThirdPhotoForCropTarget(cropTarget)?.src || cropTarget?.src);
  if (!img1) return;

  const activeFrame = getResolvedFrameForTarget(cropTarget, cropFrameDraft);
  const slotCount = getFrameSlotCount(activeFrame);
  const crop1 = cropSlot === 1 ? cropDraft : (cropTarget?.crop || { zoom: 1, panX: 0, panY: 0 });
  const crop2 = cropSlot === 2 ? cropDraft : (getSecondPhotoForCropTarget(cropTarget)?.crop || { zoom: 1, panX: 0, panY: 0 });
  const crop3 = cropSlot === 3 ? cropDraft : (getThirdPhotoForCropTarget(cropTarget)?.crop || { zoom: 1, panX: 0, panY: 0 });

  // Render the EXACT REAL ornate frame using WeddingCanvasEngine.drawFramedPhoto()!
  if (!cropPreviewEngine) cropPreviewEngine = new WeddingCanvasEngine(c);
  cropPreviewEngine.canvas = c;
  cropPreviewEngine.ctx = ctx;
  ctx.save();
  const vW = 1280;
  const vH = 800;
  ctx.scale(cw / vW, ch / vH);
  const cx = slotCount === 3 ? 575 : (slotCount === 2 ? 565 : 640);
  const cy = 405;
  const size = slotCount === 3 ? 255 : (slotCount === 2 ? 275 : 300);
  cropPreviewEngine.drawFramedPhoto(activeFrame, cx, cy, size, img1, crop1, activeStyle, 0, 7, 1.2, img2, crop2, img3, crop3, 'static');

  // For 2-photo or 3-photo frames, show clean Photo 1 / 2 / 3 badges so user clearly sees which slot is active
  if (slotCount >= 2 && state.project.photos.includes(cropTarget)) {
    let badges = [];
    if (slotCount === 3) {
      badges = [
        { slot: 2, x: cx - 290, y: cy + size * 0.62 + 36, lbl: 'Photo 2' },
        { slot: 1, x: cx + 65, y: cy + size * 0.72 + 28, lbl: 'Photo 1' },
        { slot: 3, x: cx + 420, y: cy + size * 0.62 + 36, lbl: 'Photo 3' }
      ];
    } else if (activeFrame === 'archDouble') {
      badges = [{ slot: 1, x: cx - 140, y: cy + size * 0.74 + 28, lbl: 'Photo 1' }, { slot: 2, x: cx + 245, y: cy + size * 0.58 + 53, lbl: 'Photo 2' }];
    } else if (activeFrame === 'goldenSbaiDouble') {
      badges = [{ slot: 1, x: cx - 130, y: cy + size * 0.92 + 38, lbl: 'Photo 1' }, { slot: 2, x: cx + 250, y: cy + size * 0.75 + 54, lbl: 'Photo 2' }];
    } else {
      badges = [{ slot: 1, x: cx - 110, y: cy + size * 1.02 + 24, lbl: 'Photo 1' }, { slot: 2, x: cx + 275, y: cy + size * 0.78 + 38, lbl: 'Photo 2' }];
    }
    for (const b of badges) {
      const active = cropSlot === b.slot;
      ctx.save();
      ctx.fillStyle = active ? '#f3c65f' : 'rgba(15, 21, 42, 0.86)';
      ctx.strokeStyle = active ? '#fff4cc' : 'rgba(243, 198, 95, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(b.x - 58, b.y - 20, 116, 38, 19);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = active ? '#1b1200' : '#f3e7c9';
      ctx.font = 'bold 20px "Noto Sans Khmer", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.lbl, b.x, b.y);
      ctx.restore();
    }
  }
  ctx.restore();
}

// =========================================================================
// DOUBLE-CLICK REPLACE IMAGE / VIDEO POPUP MODAL (1/2/3-PHOTO + QUOTE + KEN BURNS + AUDIO DUCK)
// =========================================================================
let replaceCtx = null; // { segType, photoIndex, activeSlot: 1|2|3, label, backup }

function getSlotCountForReplaceCtx(ctx) {
  if (!ctx || ctx.segType !== 'photo') return 1;
  const seg = state.timeline.segments.find((s) => s.type === 'photo' && s.photoIndex === ctx.photoIndex);
  const ph = state.project.photos[ctx.photoIndex];
  const frame = (ph?.customFrame && ph.customFrame !== 'auto')
    ? ph.customFrame
    : (seg?.frame || seg?.style?.frame || '');
  return getFrameSlotCount(frame);
}

function syncReplaceSlotBar() {
  const bar = $('replaceSlotBar');
  if (!bar || !replaceCtx) return;
  const slotCount = getSlotCountForReplaceCtx(replaceCtx);
  if (slotCount <= 1) {
    replaceCtx.activeSlot = 1;
    bar.style.display = 'none';
    bar.classList.remove('three-slots');
    return;
  }
  if (replaceCtx.activeSlot > slotCount) {
    replaceCtx.activeSlot = 1;
  }
  bar.style.display = 'grid';
  bar.classList.toggle('three-slots', slotCount === 3);
  if ($('btnSlotPhoto3')) $('btnSlotPhoto3').style.display = slotCount === 3 ? 'inline-flex' : 'none';
  bar.querySelectorAll('[data-slot]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.slot) === replaceCtx.activeSlot);
  });
}

function getReplaceTargetObj(ctx) {
  if (!ctx) return null;
  if (ctx.segType === 'groom') return state.project.groomPhoto;
  if (ctx.segType === 'bride') return state.project.bridePhoto;
  if (ctx.segType === 'photo') {
    const ph = state.project.photos[ctx.photoIndex];
    if (!ph) return null;
    if (ctx.activeSlot === 2) {
      if (ph.secondPhoto) return ph.secondPhoto;
      return state.project.photos[(ctx.photoIndex + 1) % state.project.photos.length] || ph;
    }
    if (ctx.activeSlot === 3) {
      if (ph.thirdPhoto) return ph.thirdPhoto;
      return state.project.photos[(ctx.photoIndex + 2) % state.project.photos.length] || ph;
    }
    return ph;
  }
  if (ctx.segType === 'closing') {
    return state.project.closingPhoto || state.project.photos[state.project.photos.length - 1] || state.project.bridePhoto || state.project.groomPhoto;
  }
  if (ctx.segType === 'intro') return state.project.photos[0] || null;
  return null;
}

function updateReplaceModalPreview() {
  const target = getReplaceTargetObj(replaceCtx);
  const primaryPh = (replaceCtx?.segType === 'photo') ? state.project.photos[replaceCtx.photoIndex] : target;
  const imgEl = $('replacePreviewImg');
  const vidEl = $('replacePreviewVid');
  const badgeEl = $('replaceFileBadge');
  const cropBtn = $('btnReplaceOpenCrop');
  const vidSoundRow = $('replaceVideoAudioRow');
  const vidSoundChk = $('chkReplaceVideoSound');
  const src = target?.src || '';
  const pathStr = target?.path || src;
  const fileName = pathStr ? decodeURIComponent(pathStr.split(/[\\/]/).pop() || '') : 'No media';
  const isVid = isVideoPath(src);

  if (isVid) {
    imgEl.style.display = 'none';
    vidEl.style.display = 'block';
    if (vidEl.src !== src) {
      vidEl.src = src;
      vidEl.load();
    }
    vidEl.play().catch(() => {});
    badgeEl.innerHTML = '<i data-lucide="video"></i><span></span>';
    badgeEl.querySelector('span').textContent = fileName;
    renderLucideIcons();
    if (cropBtn) cropBtn.style.display = 'none';
    if (vidSoundRow) vidSoundRow.style.display = 'flex';
    if (vidSoundChk && primaryPh) vidSoundChk.checked = Boolean(primaryPh.playVideoSound);
  } else {
    vidEl.pause();
    vidEl.style.display = 'none';
    imgEl.style.display = src ? 'block' : 'none';
    imgEl.src = src;
    badgeEl.innerHTML = '<i data-lucide="image"></i><span></span>';
    badgeEl.querySelector('span').textContent = fileName;
    renderLucideIcons();
    if (cropBtn) cropBtn.style.display = src ? 'inline-flex' : 'none';
    if (vidSoundRow) vidSoundRow.style.display = 'none';
  }
}

function openReplaceMediaModal(seg) {
  if (!seg || state.isRendering) return;
  if (state.isPlaying) togglePlay();

  // Seek live preview right into this segment so user sees changes immediately
  if (state.currentTime < seg.start || state.currentTime >= seg.end) {
    seekTo(seg.start + Math.min(1.5, (seg.end - seg.start) * 0.35));
  }

  const segType = seg.type;
  const photoIndex = seg.type === 'photo' ? seg.photoIndex : (seg.type === 'intro' ? 0 : -1);
  let backup = null;
  if (segType === 'groom') backup = state.project.groomPhoto ? JSON.parse(JSON.stringify(state.project.groomPhoto)) : null;
  else if (segType === 'bride') backup = state.project.bridePhoto ? JSON.parse(JSON.stringify(state.project.bridePhoto)) : null;
  else if (segType === 'photo') backup = state.project.photos[photoIndex] ? JSON.parse(JSON.stringify(state.project.photos[photoIndex])) : null;
  else if (segType === 'closing') backup = { hadOwnClosing: !!state.project.closingPhoto, obj: state.project.closingPhoto ? JSON.parse(JSON.stringify(state.project.closingPhoto)) : null };
  else if (segType === 'intro') backup = { hadFirst: !!state.project.photos[0], obj: state.project.photos[0] ? JSON.parse(JSON.stringify(state.project.photos[0])) : null };

  replaceCtx = {
    segType,
    photoIndex,
    activeSlot: 1,
    label: seg.label,
    backup,
    undoLen: undoStack.length,
    lastSnap: lastHistorySnap
  };

  const rawLbl = seg.label || segType;
  $('replaceSceneBadge').textContent = /scene$/i.test(rawLbl) ? rawLbl : `${rawLbl} Scene`;
  const extraBox = $('replaceClipExtra');
  const quoteBox = $('replaceQuoteBox');
  const delBtn = $('btnDeleteReplaceClip');
  const targetObj = getReplaceTargetObj(replaceCtx);
  const canPickFrame = ['photo', 'groom', 'bride', 'closing'].includes(segType);
  if (canPickFrame) {
    extraBox.style.display = 'block';
    $('inReplaceDur').value = Math.round((seg.end - seg.start) * 10) / 10;
    $('selReplaceFrame').value = targetObj?.customFrame || 'auto';
    if ($('selReplaceKenBurns')) $('selReplaceKenBurns').value = targetObj?.kenBurns || 'auto';
    if (quoteBox) {
      if (segType === 'photo' && state.project.photos[photoIndex]) {
        const ph = state.project.photos[photoIndex];
        quoteBox.style.display = 'block';
        if ($('inReplaceQuoteKm')) $('inReplaceQuoteKm').value = ph.customQuoteKm || '';
        if ($('inReplaceQuoteEn')) $('inReplaceQuoteEn').value = ph.customQuoteEn || '';
        if ($('selReplaceQuotePreset')) {
          const matchPreset = CEREMONY_QUOTE_PRESETS.find((qp) => qp.id !== 'auto' && qp.km === ph.customQuoteKm);
          $('selReplaceQuotePreset').value = matchPreset ? matchPreset.id : 'auto';
        }
      } else {
        quoteBox.style.display = 'none';
      }
    }
  } else {
    extraBox.style.display = 'none';
  }
  delBtn.style.display = (segType === 'photo' && state.project.photos[photoIndex]) ? 'inline-flex' : 'none';

  syncReplaceSlotBar();
  updateReplaceModalPreview();
  $('replaceMediaModal').classList.add('open');
}

async function applyLiveReplacementFile(filePath) {
  if (!replaceCtx || !filePath) return;
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const allowed = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp', 'mp4', 'mov', 'webm', 'm4v']);
  if (!allowed.has(ext)) return;

  const newSrc = toFileUrl(filePath);
  const newCrop = { zoom: 1, panX: 0, panY: 0 };
  let targetForAutoAlign = null;

  if (replaceCtx.segType === 'groom') {
    const prevF = state.project.groomPhoto?.customFrame;
    const prevD = state.project.groomPhoto?.duration;
    state.project.groomPhoto = { src: newSrc, path: filePath, crop: newCrop, ...(prevF ? { customFrame: prevF } : {}), ...(prevD ? { duration: prevD } : {}) };
    targetForAutoAlign = state.project.groomPhoto;
    if ($('thumbGroom')) $('thumbGroom').src = newSrc;
  } else if (replaceCtx.segType === 'bride') {
    const prevF = state.project.bridePhoto?.customFrame;
    const prevD = state.project.bridePhoto?.duration;
    state.project.bridePhoto = { src: newSrc, path: filePath, crop: newCrop, ...(prevF ? { customFrame: prevF } : {}), ...(prevD ? { duration: prevD } : {}) };
    targetForAutoAlign = state.project.bridePhoto;
    if ($('thumbBride')) $('thumbBride').src = newSrc;
  } else if (replaceCtx.segType === 'photo') {
    const existing = state.project.photos[replaceCtx.photoIndex];
    if (existing) {
      if (replaceCtx.activeSlot === 2) {
        existing.secondPhoto = { src: newSrc, path: filePath, crop: newCrop };
        targetForAutoAlign = existing.secondPhoto;
      } else if (replaceCtx.activeSlot === 3) {
        existing.thirdPhoto = { src: newSrc, path: filePath, crop: newCrop };
        targetForAutoAlign = existing.thirdPhoto;
      } else {
        existing.src = newSrc;
        existing.path = filePath;
        existing.crop = newCrop;
        targetForAutoAlign = existing;
      }
    }
  } else if (replaceCtx.segType === 'closing') {
    const prevF = state.project.closingPhoto?.customFrame;
    state.project.closingPhoto = { src: newSrc, path: filePath, crop: newCrop, ...(prevF ? { customFrame: prevF } : {}) };
    targetForAutoAlign = state.project.closingPhoto;
  } else if (replaceCtx.segType === 'intro') {
    if (state.project.photos[0]) {
      state.project.photos[0].src = newSrc;
      state.project.photos[0].path = filePath;
      state.project.photos[0].crop = newCrop;
      targetForAutoAlign = state.project.photos[0];
    } else {
      const created = { id: `p_${Date.now()}`, src: newSrc, path: filePath, crop: newCrop };
      state.project.photos.push(created);
      targetForAutoAlign = created;
    }
  }

  await preloadAllProjectImages();
  if (targetForAutoAlign) await autoAlignPhotoObject(targetForAutoAlign);
  await bakeProjectColorGrading();
  renderPhotoGrid();
  rebuildTimeline();
  drawCurrentFrame();
  renderFrameChipPreviews();
  updateReplaceModalPreview();
}

function closeReplaceModal(revert = false) {
  const vidEl = $('replacePreviewVid');
  if (vidEl) vidEl.pause();

  if (revert && replaceCtx) {
    const { segType, photoIndex, backup, undoLen, lastSnap } = replaceCtx;
    if (segType === 'groom') {
      state.project.groomPhoto = backup;
      if ($('thumbGroom') && backup) $('thumbGroom').src = backup.src;
    } else if (segType === 'bride') {
      state.project.bridePhoto = backup;
      if ($('thumbBride') && backup) $('thumbBride').src = backup.src;
    } else if (segType === 'photo' && backup && state.project.photos[photoIndex]) {
      state.project.photos[photoIndex] = backup;
    } else if (segType === 'closing' && backup) {
      state.project.closingPhoto = backup.hadOwnClosing ? backup.obj : null;
    } else if (segType === 'intro' && backup) {
      if (backup.hadFirst) state.project.photos[0] = backup.obj;
      else if (state.project.photos.length === 1) state.project.photos = [];
    }
    renderPhotoGrid();
    rebuildTimeline();
    clearTimeout(saveSettingsTimer);
    if (typeof undoLen === 'number') undoStack.length = undoLen;
    if (lastSnap !== undefined) lastHistorySnap = lastSnap;
    updateUndoRedoButtons();
    bakeProjectColorGrading();
    drawCurrentFrame();
    saveSettingsNow(false);
  }

  replaceCtx = null;
  $('replaceMediaModal').classList.remove('open');
}

// =========================================================================
// SONG LIBRARY & BASIC AUDIO EDITOR MODAL (PERSISTENT LIB + FFMPEG TRIM/FADE)
// =========================================================================
const libAudio = $('libPreviewAudio');
const songLibState = {
  songs: [],
  selectedId: null,
  search: '',
  duration: 0,
  trimStart: 0,
  trimEnd: 0,
  fadeIn: 0,
  fadeOut: 0,
  volume: 1.0,
  isPlayingCut: false,
  isProcessing: false,
  dragHandle: null, // 'start' | 'end'
  rafId: 0
};

function isSongEdited() {
  if (!songLibState.duration) return false;
  return (
    songLibState.trimStart > 0.1 ||
    songLibState.trimEnd < songLibState.duration - 0.1 ||
    songLibState.fadeIn > 0.05 ||
    songLibState.fadeOut > 0.05 ||
    Math.abs(songLibState.volume - 1.0) > 0.02
  );
}

function stopLibPreview() {
  songLibState.isPlayingCut = false;
  if (libAudio) {
    libAudio.pause();
  }
  if (songLibState.rafId) {
    cancelAnimationFrame(songLibState.rafId);
    songLibState.rafId = 0;
  }
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  setLibPreviewBtnUI(false, dict);
  renderSongLibList();
}

function setLibPreviewBtnUI(isPlaying, dict) {
  const btn = $('btnLibPreviewCut');
  if (!btn) return;
  btn.innerHTML = `<i data-lucide="${isPlaying ? 'square' : 'play'}"></i><span></span>`;
  btn.querySelector('span').textContent = isPlaying ? dict.btnLibStopCut : dict.btnLibPreviewCut;
  renderLucideIcons();
}

function updateLibTrimUI() {
  const dur = Math.max(0.1, songLibState.duration);
  const st = Math.max(0, Math.min(dur - 0.5, songLibState.trimStart));
  const en = Math.max(st + 0.5, Math.min(dur, songLibState.trimEnd));
  songLibState.trimStart = Math.round(st * 10) / 10;
  songLibState.trimEnd = Math.round(en * 10) / 10;

  const leftPct = (songLibState.trimStart / dur) * 100;
  const rightPct = (songLibState.trimEnd / dur) * 100;

  if ($('libTrimRegion')) {
    $('libTrimRegion').style.left = `${leftPct}%`;
    $('libTrimRegion').style.width = `${Math.max(0.5, rightPct - leftPct)}%`;
  }
  if ($('libHandleStart')) $('libHandleStart').style.left = `${leftPct}%`;
  if ($('libHandleEnd')) $('libHandleEnd').style.left = `${rightPct}%`;
  if ($('inTrimStart')) $('inTrimStart').value = songLibState.trimStart.toFixed(1);
  if ($('inTrimEnd')) $('inTrimEnd').value = songLibState.trimEnd.toFixed(1);
  if ($('libClipLenBadge')) {
    const clipSec = Math.max(0, songLibState.trimEnd - songLibState.trimStart);
    if ($('libClipLenText')) {
      $('libClipLenText').textContent = fmtTime(clipSec);
    } else {
      $('libClipLenBadge').textContent = fmtTime(clipSec);
    }
  }

  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  if ($('btnLibApplyTimeline')) {
    const span = $('btnLibApplyTimeline').querySelector('span');
    const label = isSongEdited() ? dict.btnLibCutAndUse : dict.btnLibUseTimeline;
    if (span) span.textContent = label;
    else $('btnLibApplyTimeline').textContent = label;
  }
}

async function drawLibWaveform(url) {
  const c = $('libWaveformCanvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  try {
    const resp = await fetch(url);
    const buf = await resp.arrayBuffer();
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    const decoded = await actx.decodeAudioData(buf);
    const data = decoded.getChannelData(0);
    songLibState.duration = decoded.duration || 60;
    songLibState.trimStart = 0;
    songLibState.trimEnd = Math.round(songLibState.duration * 10) / 10;

    const bars = 220;
    const step = Math.max(1, Math.floor(data.length / bars));
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, '#ffe28a');
    grad.addColorStop(0.5, '#38d39f');
    grad.addColorStop(1, '#1d8a68');
    ctx.fillStyle = grad;
    for (let i = 0; i < bars; i++) {
      let max = 0;
      for (let j = 0; j < step; j += 10) {
        const v = Math.abs(data[i * step + j] || 0);
        if (v > max) max = v;
      }
      const h = Math.max(4, max * (c.height - 14));
      const x = (i / bars) * c.width;
      ctx.fillRect(x, (c.height - h) / 2, Math.max(2, c.width / bars - 1.2), h);
    }
    actx.close();
  } catch {
    songLibState.duration = isFinite(libAudio?.duration) && libAudio.duration > 1 ? libAudio.duration : 60;
    songLibState.trimStart = 0;
    songLibState.trimEnd = Math.round(songLibState.duration * 10) / 10;
    ctx.fillStyle = '#38d39f';
    for (let i = 0; i < 160; i++) {
      const h = 14 + Math.abs(Math.sin(i * 0.3)) * 68;
      ctx.fillRect((i / 160) * c.width, (c.height - h) / 2, 3, h);
    }
  }
  updateLibTrimUI();
}

async function selectSongInLibrary(songId) {
  stopLibPreview();
  const song = songLibState.songs.find((s) => s.id === songId) || songLibState.songs[0];
  if (!song) return;
  songLibState.selectedId = song.id;
  songLibState.fadeIn = 0;
  songLibState.fadeOut = 0;
  songLibState.volume = 1.0;

  if ($('inEditSongName')) $('inEditSongName').value = `${song.name} (Edited)`;
  if ($('rngFadeIn')) $('rngFadeIn').value = '0';
  if ($('lblFadeIn')) $('lblFadeIn').textContent = '0.0s';
  if ($('rngFadeOut')) $('rngFadeOut').value = '0';
  if ($('lblFadeOut')) $('lblFadeOut').textContent = '0.0s';
  if ($('rngEditVol')) $('rngEditVol').value = '1';
  if ($('lblEditVol')) $('lblEditVol').textContent = '100%';
  if ($('libEditorStatus')) $('libEditorStatus').textContent = '';
  if ($('libPlayhead')) $('libPlayhead').style.left = '0%';

  const url = toFileUrl(song.path);
  if (libAudio) {
    libAudio.src = url;
    libAudio.load();
  }
  renderSongLibList();
  await drawLibWaveform(url);
}

function renderSongLibList() {
  const listEl = $('songLibList');
  if (!listEl) return;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  const q = songLibState.search.trim().toLowerCase();
  const filtered = songLibState.songs.filter((s) => !q || s.name.toLowerCase().includes(q));
  listEl.innerHTML = '';

  for (const song of filtered) {
    const isActive = state.audioPath && song.path === state.audioPath;
    const isSelected = song.id === songLibState.selectedId;
    const isThisPlaying = songLibState.isPlayingCut && isSelected;

    const item = document.createElement('div');
    item.className = `song-item ${isSelected ? 'selected' : ''}`;
    const metaLabel = song.isBuiltIn
      ? '<span class="song-meta-tag"><i data-lucide="music-2"></i><span>Built-in Audio</span></span>'
      : (song.edited
        ? '<span class="song-meta-tag"><i data-lucide="scissors"></i><span>Edited</span></span>'
        : '<span class="song-meta-tag"><i data-lucide="file-music"></i><span>Imported Audio</span></span>');
    item.innerHTML = `
      <div class="song-item-info">
        <div class="song-item-name"><i data-lucide="${song.isBuiltIn ? 'music-2' : 'file-music'}"></i><span class="song-title-txt"></span></div>
        <div class="song-item-meta">
          ${metaLabel}
          ${isActive ? `<span class="song-active-badge"><i data-lucide="check-circle-2"></i><span>${dict.libOnTimeline}</span></span>` : ''}
        </div>
      </div>
      <div class="song-item-actions">
        <button class="btn btn-sm btn-icon act-play" title="Preview"><i data-lucide="${isThisPlaying ? 'square' : 'play'}"></i></button>
        <button class="btn btn-sm btn-gold act-use"><i data-lucide="list-plus"></i><span>${dict.libUseBtn}</span></button>
        ${song.isBuiltIn ? '' : `<button class="btn btn-sm btn-danger btn-icon act-del" title="${dict.delTitle}"><i data-lucide="trash-2"></i></button>`}
      </div>
    `;
    const titleSpan = item.querySelector('.song-title-txt');
    if (titleSpan) titleSpan.textContent = song.name;

    item.querySelector('.song-item-info').onclick = () => selectSongInLibrary(song.id);
    item.querySelector('.act-play').onclick = async (e) => {
      e.stopPropagation();
      if (isThisPlaying) {
        stopLibPreview();
        return;
      }
      if (!isSelected) await selectSongInLibrary(song.id);
      toggleLibPreviewCut();
    };
    item.querySelector('.act-use').onclick = (e) => {
      e.stopPropagation();
      stopLibPreview();
      setAudioFile(song.path, song.name);
      closeSongLibModal();
    };
    const delBtn = item.querySelector('.act-del');
    if (delBtn) {
      delBtn.onclick = async (e) => {
        e.stopPropagation();
        stopLibPreview();
        songLibState.songs = await api.songLibDelete(song.id);
        if (songLibState.selectedId === song.id) {
          songLibState.selectedId = songLibState.songs[0]?.id || null;
          if (songLibState.selectedId) await selectSongInLibrary(songLibState.selectedId);
        }
        renderSongLibList();
      };
    }
    listEl.appendChild(item);
  }
  renderLucideIcons();
}

function tickLibPlayhead() {
  if (!songLibState.isPlayingCut || !libAudio) return;
  const cur = libAudio.currentTime;
  const dur = Math.max(0.1, songLibState.duration);
  if ($('libPlayhead')) {
    $('libPlayhead').style.left = `${Math.max(0, Math.min(100, (cur / dur) * 100))}%`;
  }
  // Live Fade In / Fade Out / Volume audition
  let vol = Math.min(1, songLibState.volume);
  const elapsed = cur - songLibState.trimStart;
  const remaining = songLibState.trimEnd - cur;
  if (songLibState.fadeIn > 0.05 && elapsed < songLibState.fadeIn) {
    vol *= Math.max(0, elapsed / songLibState.fadeIn);
  }
  if (songLibState.fadeOut > 0.05 && remaining < songLibState.fadeOut) {
    vol *= Math.max(0, remaining / songLibState.fadeOut);
  }
  libAudio.volume = Math.max(0, Math.min(1, vol));

  if (cur >= songLibState.trimEnd || libAudio.ended) {
    stopLibPreview();
    return;
  }
  songLibState.rafId = requestAnimationFrame(tickLibPlayhead);
}

function toggleLibPreviewCut() {
  if (!libAudio || !libAudio.src) return;
  if (songLibState.isPlayingCut) {
    stopLibPreview();
    return;
  }
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  libAudio.currentTime = songLibState.trimStart;
  libAudio.volume = Math.min(1, songLibState.volume);
  songLibState.isPlayingCut = true;
  setLibPreviewBtnUI(true, dict);
  libAudio.play().catch(() => { stopLibPreview(); });
  renderSongLibList();
  songLibState.rafId = requestAnimationFrame(tickLibPlayhead);
}

async function runLibAudioEdit(applyToTimelineAfter = false) {
  if (songLibState.isProcessing) return;
  const song = songLibState.songs.find((s) => s.id === songLibState.selectedId);
  if (!song) return;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;

  // If applying directly without any trim/fade/gain changes, no re-encode needed!
  if (applyToTimelineAfter && !isSongEdited()) {
    stopLibPreview();
    setAudioFile(song.path, song.name);
    closeSongLibModal();
    return;
  }

  stopLibPreview();
  songLibState.isProcessing = true;
  if ($('btnLibSaveCopy')) $('btnLibSaveCopy').disabled = true;
  if ($('btnLibApplyTimeline')) $('btnLibApplyTimeline').disabled = true;
  if ($('libEditorStatus')) $('libEditorStatus').textContent = dict.libProcessing;

  try {
    const res = await api.songLibEditAudio({
      sourcePath: song.path,
      saveName: ($('inEditSongName')?.value || `${song.name} (Cut)`).trim(),
      startSec: songLibState.trimStart,
      endSec: songLibState.trimEnd,
      fadeIn: songLibState.fadeIn,
      fadeOut: songLibState.fadeOut,
      volume: songLibState.volume
    });
    if (!res.ok) {
      if ($('libEditorStatus')) $('libEditorStatus').textContent = `❌ ${res.error || 'Audio edit failed'}`;
      return;
    }
    songLibState.songs = res.list || songLibState.songs;
    if (applyToTimelineAfter && res.song) {
      setAudioFile(res.song.path, res.song.name);
      if ($('libEditorStatus')) $('libEditorStatus').textContent = dict.libAppliedOk;
      closeSongLibModal();
    } else if (res.song) {
      await selectSongInLibrary(res.song.id);
      if ($('libEditorStatus')) $('libEditorStatus').textContent = dict.libSavedOk;
    }
  } catch (err) {
    if ($('libEditorStatus')) $('libEditorStatus').textContent = `❌ ${err.message}`;
  } finally {
    songLibState.isProcessing = false;
    if ($('btnLibSaveCopy')) $('btnLibSaveCopy').disabled = false;
    if ($('btnLibApplyTimeline')) $('btnLibApplyTimeline').disabled = false;
  }
}

async function openSongLibModal() {
  if (state.isRendering) return;
  if (state.isPlaying) togglePlay();
  songLibState.songs = await api.songLibList();
  const activeMatch = songLibState.songs.find((s) => s.path === state.audioPath);
  const initialId = activeMatch?.id || songLibState.selectedId || songLibState.songs[0]?.id;
  $('songLibModal').classList.add('open');
  if (initialId) {
    await selectSongInLibrary(initialId);
  } else {
    renderSongLibList();
  }
}

function closeSongLibModal() {
  stopLibPreview();
  $('songLibModal').classList.remove('open');
}

// =========================================================================
// PER-CUT 20-MODE WEDDING TRANSITION PICKER MODAL + RIGHT-SIDE LIVE PREVIEW
// =========================================================================
let activeTransSeg = null;
let transPreviewRaf = 0;
let transHoverId = null;
let transOffCanvas = null;
let transOffEngine = null;

function stopTransPreviewAnim() {
  if (transPreviewRaf) {
    cancelAnimationFrame(transPreviewRaf);
    transPreviewRaf = 0;
  }
}

function getEffectivePreviewTransId() {
  if (transHoverId) return transHoverId;
  if (!activeTransSeg) return 'goldFlash';
  const saved = state.project.cutTransitions?.[activeTransSeg.id];
  if (saved && saved !== 'auto') return saved;
  const globalTr = state.project.transitionOverride || 'auto';
  if (globalTr !== 'auto' && globalTr !== 'cycle20') return globalTr;
  return activeTransSeg.style?.transition || 'goldFlash';
}

function updateTransPreviewLabel() {
  const id = transHoverId || (activeTransSeg && state.project.cutTransitions?.[activeTransSeg.id]) || 'auto';
  const lang = state.lang || 'km';
  const trObj = TRANSITION_TYPES.find((x) => x.id === id);
  if ($('transPreviewName') && trObj) {
    $('transPreviewName').innerHTML = `<i data-lucide="${trObj.lucide || 'sparkles'}"></i><span></span>`;
    $('transPreviewName').querySelector('span').textContent = trObj[lang] || trObj.en || trObj.km;
    renderLucideIcons();
  }
}

function startTransSideLoop() {
  stopTransPreviewAnim();
  const dstCanvas = $('transPreviewCanvas');
  if (!dstCanvas || !activeTransSeg) return;
  const isPortrait = state.project.aspectRatio === '9:16';
  const baseW = isPortrait ? PORTRAIT_W : CANVAS_W;
  const baseH = isPortrait ? PORTRAIT_H : CANVAS_H;

  if ($('transPreviewBox')) $('transPreviewBox').classList.toggle('portrait', isPortrait);
  dstCanvas.width = isPortrait ? 360 : 640;
  dstCanvas.height = isPortrait ? 640 : 360;
  const dstCtx = dstCanvas.getContext('2d');

  if (!transOffCanvas) {
    transOffCanvas = document.createElement('canvas');
    transOffEngine = new WeddingCanvasEngine(transOffCanvas);
  }
  transOffCanvas.width = baseW;
  transOffCanvas.height = baseH;
  // Share preloaded media, blur & LUT caches from main engine for instant zero-lag preview
  transOffEngine.imageCache = engine.imageCache;
  transOffEngine.videoCache = engine.videoCache;
  transOffEngine.blurCache = engine.blurCache;
  transOffEngine.lutCache = engine.lutCache;
  if (engine.colorCube) {
    transOffEngine.setColorCube(engine.colorCube.data, engine.colorCube.size, engine.colorSig);
  } else {
    transOffEngine.setColorCube(null, 17, '');
  }

  const tStartWall = performance.now();
  const loop = (now) => {
    if (!activeTransSeg) { transPreviewRaf = 0; return; }
    const dur = Math.max(0.4, Number(state.project.transitionDuration) || 1.1);
    const half = dur / 2;
    const spanBefore = half + 0.55;
    const spanAfter = half + 0.75;
    const cycleDur = spanBefore + spanAfter;
    const localPos = ((now - tStartWall) / 1000) % cycleDur;
    const tSample = Math.max(0, Math.min(state.timeline.totalDuration - 0.02, activeTransSeg.start - spanBefore + localPos));

    const previewTr = getEffectivePreviewTransId();
    const previewProj = {
      ...state.project,
      cutTransitions: { ...(state.project.cutTransitions || {}), [activeTransSeg.id]: previewTr }
    };
    transOffEngine.render(previewProj, state.timeline, tSample);
    dstCtx.clearRect(0, 0, dstCanvas.width, dstCanvas.height);
    dstCtx.drawImage(transOffCanvas, 0, 0, dstCanvas.width, dstCanvas.height);
    transPreviewRaf = requestAnimationFrame(loop);
  };
  transPreviewRaf = requestAnimationFrame(loop);
}

function renderTransGrid() {
  const grid = $('transGrid');
  if (!grid || !activeTransSeg) return;
  const lang = state.lang || 'km';
  const curVal = state.project.cutTransitions?.[activeTransSeg.id] || 'auto';
  grid.innerHTML = '';

  for (const tr of TRANSITION_TYPES) {
    if (tr.id === 'cycle20') continue;
    const card = document.createElement('button');
    card.className = `trans-card ${curVal === tr.id ? 'active' : ''}`;
    card.innerHTML = `<i data-lucide="${tr.lucide || 'sparkles'}" class="trans-card-icon"></i><span></span>`;
    card.querySelector('span').textContent = tr[lang] || tr.en || tr.km;
    card.onmouseenter = () => {
      transHoverId = tr.id === 'auto' ? (activeTransSeg.style?.transition || 'goldFlash') : tr.id;
      updateTransPreviewLabel();
    };
    card.onmouseleave = () => {
      transHoverId = null;
      updateTransPreviewLabel();
    };
    card.onclick = () => {
      if (!state.project.cutTransitions) state.project.cutTransitions = {};
      if (tr.id === 'auto') delete state.project.cutTransitions[activeTransSeg.id];
      else state.project.cutTransitions[activeTransSeg.id] = tr.id;
      transHoverId = null;
      renderTransGrid();
      updateTransPreviewLabel();
      rebuildTimeline();
      drawCurrentFrame();
    };
    grid.appendChild(card);
  }
  renderLucideIcons();
}

function openTransitionModal(seg, segIdx) {
  if (!seg || state.isRendering) return;
  if (state.isPlaying) togglePlay();
  activeTransSeg = seg;
  transHoverId = null;
  if ($('transCutBadge')) $('transCutBadge').textContent = `Editing Cut · ${seg.label}`;
  const td = Number(state.project.transitionDuration) || 1.1;
  if ($('rngModalTransDur')) $('rngModalTransDur').value = String(td);
  if ($('lblModalTransDur')) $('lblModalTransDur').textContent = `${td.toFixed(1)}s`;
  renderTransGrid();
  updateTransPreviewLabel();
  $('transitionModal').classList.add('open');
  startTransSideLoop();
}

function closeTransitionModal() {
  stopTransPreviewAnim();
  activeTransSeg = null;
  transHoverId = null;
  $('transitionModal').classList.remove('open');
}

// =========================================================================
// FAST RUST + GPU MP4 EXPORT PIPELINE
// =========================================================================
function setRenderStatus(type, text) {
  const el = $('renderStatus');
  if (!el) return;
  el.className = `render-status-row is-${type}`;
  let iconName = 'check-circle-2';
  let spinCls = '';
  if (type === 'loading') {
    iconName = 'loader-circle';
    spinCls = ' class="lucide-spin"';
  } else if (type === 'error') {
    iconName = 'x-circle';
  }
  el.innerHTML = `<i data-lucide="${iconName}"${spinCls}></i><span></span>`;
  el.querySelector('span').textContent = text;
  renderLucideIcons();
}

function updateExportSummaryBox() {
  const box = $('exportSummaryBox');
  if (!box) return;
  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  const audioName = state.audioLabel || (state.audioPath ? state.audioPath.split(/[\\/]/).pop() : 'Built-in Music');
  const isPortrait = state.project.aspectRatio === '9:16';
  const ratioIcon = isPortrait ? 'smartphone' : 'rectangle-horizontal';
  const ratioText = isPortrait ? '9:16' : '16:9';
  const dur = state.timeline.totalDuration || 0;
  const resH = parseInt($('expRes')?.value || '1080', 10);
  const fps = parseInt($('expFps')?.value || '30', 10);
  const qual = parseFloat($('expQuality')?.value || '0.90');
  const baseMbps = resH >= 2160 ? 28 : (resH >= 1080 ? 10 : 5);
  const estMb = Math.max(1, Math.round((dur * baseMbps * (fps >= 60 ? 1.35 : 1) * (qual / 0.9)) / 8));
  box.innerHTML = `
    <span class="exp-summary-item"><i data-lucide="${ratioIcon}"></i><span>${ratioText}</span></span>
    <span class="exp-summary-item"><i data-lucide="film"></i><span>${state.timeline.segments.length} ${dict.scenesUnit}</span></span>
    <span class="exp-summary-item"><i data-lucide="timer"></i><span>${fmtTime(dur)}</span></span>
    <span class="exp-summary-item"><i data-lucide="music-2" class="exp-icon-music"></i><span class="exp-audio-name"></span></span>
    <span class="exp-summary-item"><i data-lucide="hard-drive"></i><span>Estimated File Size: ~${estMb} MB</span></span>
  `;
  const audioSpan = box.querySelector('.exp-audio-name');
  if (audioSpan) audioSpan.textContent = audioName;
  renderLucideIcons();
}

async function openExportModal() {
  if (state.isPlaying) togglePlay();
  updateExportSummaryBox();
  if (!state.exportDir && api.getDefaultExportDir) {
    state.exportDir = await api.getDefaultExportDir();
  }
  if ($('expOutDir')) $('expOutDir').value = state.exportDir || '';
  if ($('expFileName')) {
    const defName = `Mongkol_${state.project.groomEn || 'Groom'}_${state.project.brideEn || 'Bride'}.mp4`.replace(/\s+/g, '_');
    $('expFileName').value = defName;
  }
  $('exportModal').classList.add('open');
}

function formatEncoderLabel(enc) {
  const map = {
    h264_nvenc: 'H.264 NVENC',
    hevc_nvenc: 'HEVC NVENC',
    h264_videotoolbox: 'H.264 VideoToolbox',
    h264_amf: 'H.264 AMF',
    h264_qsv: 'H.264 QuickSync',
    libx264: 'H.264 CPU'
  };
  return map[String(enc || '').toLowerCase()] || String(enc || 'Auto');
}

function setExportModalBusy(busy) {
  if ($('btnCancelRender')) $('btnCancelRender').style.display = busy ? 'inline-flex' : 'none';
  if ($('btnStartExportModal')) $('btnStartExportModal').disabled = busy;
  if ($('btnRenderTab')) $('btnRenderTab').disabled = busy;
  if ($('btnCancelExportModal')) $('btnCancelExportModal').style.display = busy ? 'none' : '';
  if ($('btnCloseExport')) $('btnCloseExport').style.display = busy ? 'none' : '';
}

async function startRenderMp4() {
  if (state.isRendering) return;
  if (state.isPlaying) togglePlay();

  const defaultName = `Mongkol_${state.project.groomEn}_${state.project.brideEn}.mp4`.replace(/\s+/g, '_');
  if (!state.exportDir && api.getDefaultExportDir) {
    state.exportDir = await api.getDefaultExportDir();
  }
  const chosenName = ($('expFileName')?.value || defaultName).trim();
  const outPath = api.resolveExportPath
    ? await api.resolveExportPath({ dir: state.exportDir, fileName: chosenName })
    : await api.chooseOutputMp4(defaultName);
  if (!outPath) return;

  const isPortrait = state.project.aspectRatio === '9:16';
  const baseW = isPortrait ? PORTRAIT_W : CANVAS_W;
  const baseH = isPortrait ? PORTRAIT_H : CANVAS_H;
  const resTier = Number($('expRes')?.value || $('selRes')?.value) || 1080;
  const resW = isPortrait ? (resTier >= 2160 ? 2160 : (resTier === 1080 ? 1080 : 720)) : (resTier >= 2160 ? 3840 : (resTier === 1080 ? 1920 : 1280));
  const resH = isPortrait ? (resTier >= 2160 ? 3840 : (resTier === 1080 ? 1920 : 1280)) : (resTier >= 2160 ? 2160 : (resTier === 1080 ? 1080 : 720));
  const exportTotalStartMs = performance.now();
  const fps = Number($('expFps')?.value || $('selFps')?.value) || 30;
  const jpegQuality = Number($('expQuality')?.value) || 0.90;
  const useHardware = $('expHwAccel') ? $('expHwAccel').checked : true;
  const includeAudio = $('expIncludeAudio') ? $('expIncludeAudio').checked : true;
  if ($('selRes')) $('selRes').value = String(resTier);
  if ($('selFps')) $('selFps').value = String(fps);
  if ($('chkHwAccel')) $('chkHwAccel').checked = useHardware;
  const totalSec = state.timeline.totalDuration;
  const totalFrames = Math.ceil(totalSec * fps);

  const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
  state.isRendering = true;
  state.cancelRenderFlag = false;
  let lastRenderError = '';
  setExportModalBusy(true);
  $('progressFill').style.width = '0%';
  setRenderStatus('loading', 'Preparing Project...');
  if ($('renderLog')) $('renderLog').textContent = `Stage 1 of 4 · Preparing Project · ${resW} × ${resH} · ${fps} FPS`;

  // Offscreen native-res canvas (renders vector text, 32 frames & photos at true 4K / 1080p / 720p!)
  const offCanvas = document.createElement('canvas');
  offCanvas.width = resW;
  offCanvas.height = resH;
  const offEngine = new WeddingCanvasEngine(offCanvas);
  offEngine.setRenderScale(resW / baseW);
  await offEngine.preloadImages([
    state.project.groomPhoto?.src,
    state.project.bridePhoto?.src,
    state.project.closingPhoto?.src,
    state.project.studioLogo?.src,
    ...(state.project.overlays || []).filter((o) => o && o.src).map((o) => o.src),
    ...state.project.photos.map((p) => p.src),
    ...state.project.photos.map((p) => p.secondPhoto?.src),
    ...state.project.photos.map((p) => p.thirdPhoto?.src)
  ]);

  let activeEncoderName = useHardware ? 'Auto GPU' : 'H.264 CPU';
  const unsubProgress = api.onRenderProgress((msg) => {
    const d = UI_STRINGS[state.lang] || UI_STRINGS.km;
    if (msg.event === 'start') {
      activeEncoderName = formatEncoderLabel(msg.encoder || activeEncoderName);
      $('renderLog').textContent = `Stage 3 of 4 · Video Encoding · Encoder: ${activeEncoderName} · ${resW} × ${resH} · ${fps} FPS`;
    } else if (msg.event === 'done') {
      $('progressFill').style.width = '100%';
      setRenderStatus('success', `Export Complete · ${msg.elapsed}s · ${formatEncoderLabel(msg.encoder || activeEncoderName)}`);
    }
  });

  const unsubClosed = api.onRenderClosed(({ code, error }) => {
    if (code !== 0 && !state.cancelRenderFlag) {
      let cleanErr = error || `Render process exited with code ${code}`;
      try {
        const parsed = JSON.parse(cleanErr);
        if (parsed?.message) cleanErr = parsed.message;
      } catch (_) {}
      lastRenderError = cleanErr;
      setRenderStatus('error', `Export Error: ${cleanErr}`);
      if ($('renderLog')) $('renderLog').textContent = cleanErr;
    }
  });

  await bakeProjectColorGrading({ previewFast: false });
  offEngine.lutCache = engine.lutCache;
  if (engine.colorCube) {
    offEngine.setColorCube(engine.colorCube.data, engine.colorCube.size, engine.colorSig);
  } else {
    offEngine.setColorCube(null, 17, '');
  }
  let exportAudioPath = includeAudio ? state.audioPath : '';
  const bgVolume = Number($('rngVolume')?.value ?? 0.9);
  const useTurboAudio = $('expTurboAudio') ? $('expTurboAudio').checked : true;
  const duckRegions = state.timeline.segments
    .filter((s) => s?.photoObj?.playVideoSound && isVideoPath(s.photoObj?.src))
    .map((s) => ({ start: s.start, end: s.end, videoPath: s.photoObj.path || s.photoObj.src }));

  if (((includeAudio && exportAudioPath && (useTurboAudio || Math.abs(bgVolume - 1.0) > 0.03)) || duckRegions.length > 0) && api.turboBuildLoopAudio) {
    setRenderStatus('loading', 'Processing Audio...');
    if ($('renderLog')) $('renderLog').textContent = 'Stage 2 of 4 · Processing Audio';
    try {
      const loopRes = await api.turboBuildLoopAudio({
        audioPath: includeAudio ? exportAudioPath : '',
        targetDuration: state.timeline.totalDuration,
        duckRegions,
        bgVolume: includeAudio ? bgVolume : 0
      });
      if (loopRes?.ok && loopRes.path) {
        exportAudioPath = loopRes.path;
      }
    } catch (_) {}
  }

  try {
    setRenderStatus('loading', 'Starting Video Encoder...');
    const qualityTier = jpegQuality >= 0.94 ? 'high' : (jpegQuality <= 0.85 ? 'fast' : 'balanced');
    await api.renderStart({
      outputPath: outPath,
      audioPath: exportAudioPath,
      fps,
      totalFrames,
      useHardware,
      quality: qualityTier,
      resTier,
      width: resW,
      height: resH
    });

    // Double-buffered OffscreenCanvas pipeline: overlaps rendering Frame i+1 with JPEG encode + IPC + Rust/NVENC of Frame i
    const makeEncodeBuf = () => {
      if (typeof OffscreenCanvas !== 'undefined') {
        const oc = new OffscreenCanvas(resW, resH);
        const c2d = oc.getContext('2d');
        c2d.imageSmoothingEnabled = true;
        c2d.imageSmoothingQuality = 'high';
        return { canvas: oc, ctx: c2d, isOffscreen: true };
      }
      const c = document.createElement('canvas');
      c.width = resW;
      c.height = resH;
      const c2d = c.getContext('2d');
      c2d.imageSmoothingEnabled = true;
      c2d.imageSmoothingQuality = 'high';
      return { canvas: c, ctx: c2d, isOffscreen: false };
    };
    const encBufs = [makeEncodeBuf(), makeEncodeBuf()];
    const encTasks = [null, null];
    let writeChain = Promise.resolve({ ok: true });
    let writeFailed = false;

    const renderStartMs = performance.now();
    let lastUiUpdateMs = 0;
    for (let i = 0; i < totalFrames; i++) {
      if (state.cancelRenderFlag || writeFailed) break;
      const slot = i & 1;
      if (encTasks[slot]) {
        const prevRes = await encTasks[slot];
        encTasks[slot] = null;
        if (!prevRes.ok) {
          if (prevRes.error) lastRenderError = prevRes.error;
          writeFailed = true;
          break;
        }
      }

      const t = i / fps;
      await offEngine.syncVideosAtTime(state.project, state.timeline, t, true, false);
      offEngine.render(state.project, state.timeline, t, { forExport: true });
      const b = encBufs[slot];
      b.ctx.drawImage(offCanvas, 0, 0, resW, resH);

      encTasks[slot] = (async () => {
        const blob = b.isOffscreen
          ? await b.canvas.convertToBlob({ type: 'image/jpeg', quality: jpegQuality })
          : await new Promise((r) => b.canvas.toBlob(r, 'image/jpeg', jpegQuality));
        if (!blob) throw new Error('Canvas JPEG encoding failed');
        const ab = await blob.arrayBuffer();
        const bytes = new Uint8Array(ab);
        writeChain = writeChain.then((prev) => {
          if (!prev.ok || state.cancelRenderFlag) return prev;
          return api.renderWriteFrame(bytes);
        });
        return writeChain;
      })();

      // Real frame-by-frame progressbar (zero fake progress, live FPS + ETA)
      const nowMs = performance.now();
      if (i === 0 || i === totalFrames - 1 || nowMs - lastUiUpdateMs >= 90) {
        lastUiUpdateMs = nowMs;
        const doneCount = i + 1;
        const pct = Math.min(99.5, (doneCount / Math.max(1, totalFrames)) * 100);
        const elapsedSec = Math.max(0.05, (nowMs - renderStartMs) / 1000);
        const realFps = Math.max(0, Math.round(doneCount / elapsedSec));
        const etaSec = doneCount > 0 ? Math.max(0, Math.round(((totalFrames - doneCount) / (doneCount / elapsedSec)))) : 0;
        $('progressFill').style.width = `${pct.toFixed(1)}%`;
        setRenderStatus('loading', `${pct.toFixed(1)}% · ${doneCount.toLocaleString()} / ${totalFrames.toLocaleString()} Frames · ${realFps} FPS · Elapsed: ${fmtTime(elapsedSec)} · Remaining: ${fmtTime(etaSec)}`);
      }
    }
    for (const slot of [0, 1]) {
      if (encTasks[slot]) {
        const lastRes = await encTasks[slot];
        if (!lastRes.ok && lastRes.error) lastRenderError = lastRes.error;
      }
    }
    await writeChain;

    if (state.cancelRenderFlag) {
      await api.renderCancel();
      setRenderStatus('ready', dict.statusCancelled);
    } else {
      $('progressFill').style.width = '99.8%';
      setRenderStatus('loading', 'Finalizing Export...');
      if ($('renderLog')) $('renderLog').textContent = `Stage 4 of 4 · Finalizing Export · ${activeEncoderName}`;
      const done = await api.renderFinish();
      const totalElapsedSec = ((performance.now() - exportTotalStartMs) / 1000);
      if (done.ok) {
        $('progressFill').style.width = '100%';
        setRenderStatus('success', `Export Complete · ${fmtTime(totalElapsedSec)} · ${activeEncoderName} · ${resW} × ${resH}`);
        $('renderLog').textContent = `Export Complete (${totalElapsedSec.toFixed(1)}s): ${outPath}`;
        await api.revealFile(outPath);
      } else {
        const errMsg = done.error || lastRenderError || `Exit code ${done.code}`;
        setRenderStatus('error', `Export Failed: ${errMsg}`);
        if ($('renderLog')) $('renderLog').textContent = errMsg;
      }
    }
  } catch (err) {
    setRenderStatus('error', 'Export Failed: ' + err.message);
    if ($('renderLog')) $('renderLog').textContent = err.message;
  } finally {
    unsubProgress?.();
    unsubClosed?.();
    offEngine.pauseAllVideos();
    state.isRendering = false;
    setExportModalBusy(false);
  }
}

// =========================================================================
// EVENT BINDINGS
// =========================================================================
function bindEvents() {
  // Sidebar tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      state.activeTab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(`tab-${btn.dataset.tab}`).classList.add('active');
      scheduleSaveSettings();
    };
  });

  // Sub-tabs scoped per parent tab-pane (Info, Frames, Fonts)
  document.querySelectorAll('.subtab-btn').forEach((btn) => {
    btn.onclick = () => {
      const pane = btn.closest('.tab-pane');
      if (!pane) return;
      pane.querySelectorAll('.subtab-btn').forEach((b) => b.classList.remove('active'));
      pane.querySelectorAll('.subtab-pane').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(btn.dataset.subtabTarget || `ftab-${btn.dataset.subtab}`)?.classList.add('active');
    };
  });

  // Light / Dark Mode Toggle
  $('btnThemeToggle').onclick = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
    updateThemeToggleUI(dict);
    scheduleSaveSettings();
  };

  // 3-Language Switcher (Khmer / English / Chinese)
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.onclick = () => applyLanguage(btn.dataset.lang);
  });

  // Aspect Ratio Switcher (16:9 Landscape / 9:16 Portrait TikTok)
  document.querySelectorAll('.ratio-btn').forEach((btn) => {
    btn.onclick = () => applyAspectRatio(btn.dataset.ratio, true);
  });

  // Style Selector + 3-Mode Apply Bar (All Scenes / Current Scene / Auto-Mix)
  document.querySelectorAll('.style-mode-btn').forEach((btn) => {
    btn.onclick = () => applyStyleMode(btn.dataset.smode, true);
  });
  $('topStyleSelect').onchange = (e) => selectStyle(e.target.value);
  $('btnPrevStyle').onclick = () => selectStyle(state.project.styleId > 1 ? state.project.styleId - 1 : STYLES_100.length);
  $('btnNextStyle').onclick = () => selectStyle(state.project.styleId < STYLES_100.length ? state.project.styleId + 1 : 1);
  $('styleSearch').oninput = (e) => { state.styleSearch = e.target.value; renderStyleGrid(); };

  // Photo & Video Import (Buttons + Drag & Drop onto Photo Grid or V1 Timeline + Offline Face Align + Color Bake!)
  const allowedMediaExts = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp', 'mp4', 'mov', 'webm', 'm4v']);
  const importPhotoPaths = async (rawPaths) => {
    const valid = (rawPaths || []).filter((f) => {
      if (!f) return false;
      const ext = String(f).split('.').pop()?.toLowerCase() || '';
      return allowedMediaExts.has(ext);
    });
    if (!valid.length) return;
    const stamp = Date.now();
    const added = valid.map((f, i) => ({ id: `p_${stamp}_${i}`, src: toFileUrl(f), path: f, crop: { zoom: 1, panX: 0, panY: 0 } }));
    state.project.photos.push(...added);
    await preloadAllProjectImages();
    await autoAlignPhotoList(added);
    await bakeProjectColorGrading();
    renderPhotoGrid();
    rebuildTimeline();
    drawCurrentFrame();
    renderFrameChipPreviews();
  };

  $('btnAddPhotos').onclick = async () => {
    const files = await api.pickPhotos();
    await importPhotoPaths(files);
  };
  $('btnAddFolder').onclick = async () => {
    const files = await api.pickFolder();
    await importPhotoPaths(files);
  };

  for (const dropId of ['tab-photos', 'v1Track']) {
    const zone = $(dropId);
    if (!zone) continue;
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('dragover-photos');
    });
    zone.addEventListener('dragleave', (e) => {
      if (!zone.contains(e.relatedTarget)) zone.classList.remove('dragover-photos');
    });
    zone.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.remove('dragover-photos');
      const files = [...(e.dataTransfer?.files || [])];
      const paths = files.map((f) => (api.getPathForFile ? api.getPathForFile(f) : f.path)).filter(Boolean);
      await importPhotoPaths(paths);
    });
  }
  if ($('btnAutoFaceAll')) {
    $('btnAutoFaceAll').onclick = async () => {
      const btn = $('btnAutoFaceAll');
      const oldTxt = btn.textContent;
      btn.textContent = '⏳ កំពុងចាប់មុខ...';
      await preloadAllProjectImages();
      if (state.project.groomPhoto) await autoAlignPhotoObject(state.project.groomPhoto);
      if (state.project.bridePhoto) await autoAlignPhotoObject(state.project.bridePhoto);
      if (state.project.closingPhoto) await autoAlignPhotoObject(state.project.closingPhoto);
      await autoAlignPhotoList(state.project.photos);
      rebuildTimeline();
      drawCurrentFrame();
      renderFrameChipPreviews();
      scheduleSaveSettings();
      btn.textContent = '✅ បានតម្រឹមមុខរួចរាល់!';
      setTimeout(() => { btn.textContent = oldTxt; }, 1600);
    };
  }
  $('btnClearPhotos').onclick = () => {
    state.project.photos = [];
    state.selectedPhotoIdx = -1;
    renderPhotoGrid();
    rebuildTimeline();
    drawCurrentFrame();
  };

  // Groom & Bride Photo Pickers
  $('btnPickGroom').onclick = async () => {
    const f = await api.pickSinglePhoto();
    if (!f) return;
    state.project.groomPhoto = { src: toFileUrl(f), path: f, crop: { zoom: 1, panX: 0, panY: 0 } };
    $('thumbGroom').src = state.project.groomPhoto.src;
    await preloadAllProjectImages();
    await autoAlignPhotoObject(state.project.groomPhoto);
    await bakeProjectColorGrading();
    rebuildTimeline();
    drawCurrentFrame();
    renderFrameChipPreviews();
  };
  $('btnPickBride').onclick = async () => {
    const f = await api.pickSinglePhoto();
    if (!f) return;
    state.project.bridePhoto = { src: toFileUrl(f), path: f, crop: { zoom: 1, panX: 0, panY: 0 } };
    $('thumbBride').src = state.project.bridePhoto.src;
    await preloadAllProjectImages();
    await autoAlignPhotoObject(state.project.bridePhoto);
    await bakeProjectColorGrading();
    rebuildTimeline();
    drawCurrentFrame();
    renderFrameChipPreviews();
  };
  $('btnCropGroom').onclick = () => openCropModal(state.project.groomPhoto);
  $('btnCropBride').onclick = () => openCropModal(state.project.bridePhoto);

  // Song Library Modal triggers (Top bar Music, Music Bar, Timeline + Music) + Drag & Drop MP3
  const openMusicLibHandler = () => openSongLibModal();
  $('btnAddMusic').onclick = openMusicLibHandler;
  if ($('btnBarAddMusic')) $('btnBarAddMusic').onclick = openMusicLibHandler;
  if ($('btnTlAddMusic')) $('btnTlAddMusic').onclick = openMusicLibHandler;
  if ($('musicPill')) $('musicPill').onclick = openMusicLibHandler;
  if ($('btnTlAddFolder')) $('btnTlAddFolder').onclick = () => $('btnAddFolder').click();
  if ($('btnTlAddPhotos')) $('btnTlAddPhotos').onclick = () => $('btnAddPhotos').click();

  // Song Library Modal Controls (Import, Search, Drag & Drop, Trim Handles, Fade/Gain, Preview, Save/Apply)
  if ($('btnCloseSongLib')) $('btnCloseSongLib').onclick = closeSongLibModal;
  if ($('songLibModal')) {
    $('songLibModal').onclick = (e) => {
      if (e.target === $('songLibModal')) closeSongLibModal();
    };
  }
  if ($('inLibSearch')) {
    $('inLibSearch').oninput = (e) => {
      songLibState.search = e.target.value;
      renderSongLibList();
    };
  }
  if ($('btnLibImport')) {
    $('btnLibImport').onclick = async () => {
      const res = await api.songLibImport();
      if (res?.list) {
        songLibState.songs = res.list;
        if (res.added?.length) {
          await selectSongInLibrary(res.added[res.added.length - 1].id);
        } else {
          renderSongLibList();
        }
      }
    };
  }
  const libListDrop = $('songLibList');
  if (libListDrop) {
    libListDrop.ondragover = (e) => { e.preventDefault(); libListDrop.classList.add('dragover'); };
    libListDrop.ondragleave = () => libListDrop.classList.remove('dragover');
    libListDrop.ondrop = async (e) => {
      e.preventDefault();
      libListDrop.classList.remove('dragover');
      const files = [...(e.dataTransfer?.files || [])];
      const paths = files.map((f) => (api.getPathForFile ? api.getPathForFile(f) : f.path)).filter(Boolean);
      if (!paths.length) return;
      const res = await api.songLibImportPaths(paths);
      if (res?.list) {
        songLibState.songs = res.list;
        if (res.added?.length) {
          await selectSongInLibrary(res.added[res.added.length - 1].id);
        } else {
          renderSongLibList();
        }
      }
    };
  }

  // Waveform Trim Handles & Audition Seek
  const libWaveWrap = $('libWaveWrap');
  const waveClientXToSec = (clientX) => {
    if (!libWaveWrap) return 0;
    const rect = libWaveWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * Math.max(0.1, songLibState.duration);
  };
  if ($('libHandleStart')) {
    $('libHandleStart').onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); songLibState.dragHandle = 'start'; };
  }
  if ($('libHandleEnd')) {
    $('libHandleEnd').onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); songLibState.dragHandle = 'end'; };
  }
  if (libWaveWrap) {
    libWaveWrap.onmousedown = (e) => {
      if (songLibState.dragHandle) return;
      const sec = waveClientXToSec(e.clientX);
      if (libAudio && libAudio.src) {
        libAudio.currentTime = sec;
        if ($('libPlayhead')) $('libPlayhead').style.left = `${(sec / Math.max(0.1, songLibState.duration)) * 100}%`;
      }
    };
  }
  window.addEventListener('mousemove', (e) => {
    if (!songLibState.dragHandle) return;
    const sec = waveClientXToSec(e.clientX);
    if (songLibState.dragHandle === 'start') {
      songLibState.trimStart = Math.min(songLibState.trimEnd - 1.0, Math.max(0, sec));
    } else {
      songLibState.trimEnd = Math.max(songLibState.trimStart + 1.0, Math.min(songLibState.duration, sec));
    }
    updateLibTrimUI();
  });
  window.addEventListener('mouseup', () => { songLibState.dragHandle = null; });

  if ($('inTrimStart')) {
    $('inTrimStart').onchange = (e) => {
      songLibState.trimStart = Number(e.target.value) || 0;
      updateLibTrimUI();
    };
  }
  if ($('inTrimEnd')) {
    $('inTrimEnd').onchange = (e) => {
      songLibState.trimEnd = Number(e.target.value) || songLibState.duration;
      updateLibTrimUI();
    };
  }
  if ($('rngFadeIn')) {
    $('rngFadeIn').oninput = (e) => {
      songLibState.fadeIn = Number(e.target.value) || 0;
      if ($('lblFadeIn')) $('lblFadeIn').textContent = `${songLibState.fadeIn.toFixed(1)}s`;
      updateLibTrimUI();
    };
  }
  if ($('rngFadeOut')) {
    $('rngFadeOut').oninput = (e) => {
      songLibState.fadeOut = Number(e.target.value) || 0;
      if ($('lblFadeOut')) $('lblFadeOut').textContent = `${songLibState.fadeOut.toFixed(1)}s`;
      updateLibTrimUI();
    };
  }
  if ($('rngEditVol')) {
    $('rngEditVol').oninput = (e) => {
      songLibState.volume = Number(e.target.value) || 1;
      if ($('lblEditVol')) $('lblEditVol').textContent = `${Math.round(songLibState.volume * 100)}%`;
      updateLibTrimUI();
    };
  }
  if ($('btnLibPreviewCut')) $('btnLibPreviewCut').onclick = toggleLibPreviewCut;
  if ($('btnLibSaveCopy')) $('btnLibSaveCopy').onclick = () => runLibAudioEdit(false);
  if ($('btnLibApplyTimeline')) $('btnLibApplyTimeline').onclick = () => runLibAudioEdit(true);

  if ($('rngVolume')) {
    $('rngVolume').oninput = (e) => { bgAudio.volume = Number(e.target.value); scheduleSaveSettings(); };
  }

  if ($('btnFitSong')) {
    $('btnFitSong').onclick = () => {
      const songDur = (isFinite(bgAudio.duration) && bgAudio.duration >= 10)
        ? bgAudio.duration
        : (state.audioAnalysis?.duration >= 10 ? state.audioAnalysis.duration : 0);
      if (!songDur) return;
      const numSlides = Math.max(1, state.timeline.segments.length - 2);
      const introDur = Math.max(2, Math.min(Number(state.project.introDuration) || 8, songDur * 0.2));
      state.project.introDuration = Number(introDur.toFixed(1));
      let closingDur = introDur;
      const remaining = Math.max(numSlides * 2, songDur - introDur - closingDur);
      const perSlide = Number(Math.max(2, Math.min(30, remaining / numSlides)).toFixed(2));
      closingDur = Math.max(2, Number((songDur - introDur - perSlide * numSlides).toFixed(2)));
      state.project.slideDuration = Math.round(perSlide * 2) / 2;
      state.project.photos.forEach((p) => { p.duration = perSlide; });
      if (state.project.groomPhoto) state.project.groomPhoto.duration = perSlide;
      if (state.project.bridePhoto) state.project.bridePhoto.duration = perSlide;
      state.project.closingDuration = closingDur;
      $('rngSlideDur').value = Math.min(20, Math.max(3, state.project.slideDuration));
      $('lblSlideDur').textContent = `${perSlide.toFixed(1)}s`;
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('btnBeatSync')) {
    $('btnBeatSync').onclick = async () => {
      if (!state.audioPath) return;
      const btn = $('btnBeatSync');
      const oldTxt = btn.textContent;
      btn.textContent = '⏳ BPM...';
      if (!state.audioAnalysis?.beats?.length && api.turboAnalyzeAudio) {
        try {
          const res = await api.turboAnalyzeAudio(state.audioPath);
          if (res?.ok) {
            state.audioAnalysis = { bpm: res.bpm || 0, beats: res.beats || [], onsets: res.onsets || [], peaks: res.peaks };
          }
        } catch (_) {}
      }
      const bpm = state.audioAnalysis?.bpm || 0;
      const beats = state.audioAnalysis?.beats || [];
      if (bpm > 0 && $('badgeBpm')) {
        $('badgeBpm').style.display = 'inline-flex';
        if ($('badgeBpmText')) $('badgeBpmText').textContent = `${Math.round(bpm)} BPM`;
      }
      const beatSec = bpm > 40 ? (60 / bpm) : (beats.length >= 2 ? Math.max(0.35, beats[1] - beats[0]) : 0.5);
      const beatsPerSlide = Math.max(4, Math.min(16, Math.round(5.5 / beatSec / 2) * 2));
      const snappedDur = Math.max(2.5, Math.min(15, Number((beatsPerSlide * beatSec).toFixed(1))));

      state.project.slideDuration = snappedDur;
      state.project.photos.forEach((p) => { delete p.duration; });
      if (state.project.groomPhoto) state.project.groomPhoto.duration = snappedDur;
      if (state.project.bridePhoto) state.project.bridePhoto.duration = snappedDur;
      state.project.introDuration = Math.max(3, Number((beatsPerSlide * beatSec).toFixed(1)));
      if ($('rngSlideDur')) $('rngSlideDur').value = Math.min(20, snappedDur);
      if ($('lblSlideDur')) $('lblSlideDur').textContent = `${snappedDur}s`;
      rebuildTimeline();
      drawCurrentFrame();
      scheduleSaveSettings();
      btn.textContent = bpm > 0 ? `✅ ${Math.round(bpm)} BPM!` : '✅ Beat Sync!';
      setTimeout(() => { btn.textContent = oldTxt; }, 1600);
    };
  }


  const a1Drop = $('a1Wrap');
  if (a1Drop) {
    a1Drop.ondragover = (e) => { e.preventDefault(); a1Drop.style.outline = '2px dashed var(--gold)'; };
    a1Drop.ondragleave = () => { a1Drop.style.outline = ''; };
    a1Drop.ondrop = async (e) => {
      e.preventDefault();
      a1Drop.style.outline = '';
      const file = e.dataTransfer?.files?.[0];
      const filePath = file ? (api.getPathForFile ? api.getPathForFile(file) : file.path) : '';
      if (file && filePath) {
        const res = api.songLibImportPaths ? await api.songLibImportPaths([filePath]) : null;
        if (res?.added?.[0]) {
          setAudioFile(res.added[0].path, res.added[0].name);
        } else {
          setAudioFile(filePath, file.name);
        }
      }
    };
  }

  // Ultra-Smooth 60FPS Playhead Drag-Scrubbing (drag ONLY on #playhead; single-click jumps on ruler / waveform / clips!)
  let isScrubbing = false;
  let wasPlayingBeforeScrub = false;
  let scrubRafId = 0;
  let pendingScrubSec = null;

  const applySmoothScrub = (clientX) => {
    const sec = clientXToTimelineSec(clientX);
    state.currentTime = sec;
    $('scrubber').value = sec;
    updateTimecode();

    const vp = $('tracksViewport');
    if (vp && vp.scrollWidth > vp.clientWidth) {
      const vRect = vp.getBoundingClientRect();
      if (clientX > vRect.right - 28) vp.scrollLeft += 14;
      else if (clientX < vRect.left + 88) vp.scrollLeft = Math.max(0, vp.scrollLeft - 14);
    }

    pendingScrubSec = sec;
    if (!scrubRafId) {
      scrubRafId = requestAnimationFrame(() => {
        scrubRafId = 0;
        if (pendingScrubSec !== null) {
          pendingScrubSec = null;
          drawCurrentFrame();
        }
      });
    }
  };

  const startPlayheadScrub = (e) => {
    if (e.button !== 0 || resizeState || clipDrag || state.isRendering) return;
    e.preventDefault();
    e.stopPropagation();
    isScrubbing = true;
    wasPlayingBeforeScrub = state.isPlaying;
    if (state.isPlaying) {
      state.isPlaying = false;
      bgAudio.pause();
      engine.pauseAllVideos();
    }
    $('playhead')?.classList.add('scrubbing');
    applySmoothScrub(e.clientX);
  };

  // Drag scrub ONLY when directly grabbing #playheadHandle (vertical line stays click-through so double-clicking clips never gets blocked!)
  if ($('playheadHandle')) $('playheadHandle').addEventListener('mousedown', startPlayheadScrub);
  // Single-click on Time Ruler or A1 Waveform jumps Playhead straight to clicked time
  if ($('timeRuler')) {
    $('timeRuler').onclick = (e) => {
      if (isScrubbing || resizeState || state.isRendering) return;
      seekTo(clientXToTimelineSec(e.clientX));
    };
  }
  if ($('a1Wrap')) {
    $('a1Wrap').onclick = (e) => {
      if (isScrubbing || resizeState || state.isRendering) return;
      seekTo(clientXToTimelineSec(e.clientX));
    };
  }
  const t1El = $('t1Track');
  if (t1El) {
    t1El.onclick = (e) => {
      if (isScrubbing || resizeState || srtCueDrag || state.isRendering) return;
      if (e.target.classList.contains('t1-empty-hint')) return;
      seekTo(clientXToTimelineSec(e.clientX));
    };
    t1El.ondragover = (e) => { e.preventDefault(); t1El.classList.add('dragover'); };
    t1El.ondragleave = () => t1El.classList.remove('dragover');
    t1El.ondrop = async (e) => {
      e.preventDefault();
      t1El.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const filePath = api.getPathForFile ? api.getPathForFile(file) : (file.path || '');
      if (filePath && api.readTextFile) {
        const res = await api.readTextFile(filePath);
        if (res?.content) {
          loadSrtIntoProject(res.name, res.path, res.content);
          return;
        }
      }
      try {
        const txt = await file.text();
        if (txt) loadSrtIntoProject(file.name, filePath, txt);
      } catch (_) {}
    };
  }

  window.addEventListener('mousemove', (e) => {
    if (!isScrubbing) return;
    applySmoothScrub(e.clientX);
  });

  window.addEventListener('mouseup', () => {
    if (!isScrubbing) return;
    isScrubbing = false;
    $('playhead')?.classList.remove('scrubbing');
    if (scrubRafId) {
      cancelAnimationFrame(scrubRafId);
      scrubRafId = 0;
    }
    // Sync audio once cleanly on release (never stalls during scrub!)
    if (bgAudio.src && isFinite(bgAudio.duration) && bgAudio.duration > 0) {
      bgAudio.currentTime = state.currentTime % bgAudio.duration;
    }
    drawCurrentFrame();
    if (wasPlayingBeforeScrub) {
      wasPlayingBeforeScrub = false;
      togglePlay();
    }
  });

  if ($('rngTlZoom')) {
    $('rngTlZoom').oninput = (e) => {
      const z = Number(e.target.value) || 1;
      $('tracksInner').style.width = `${z * 100}%`;
      updatePlayhead();
      scheduleSaveSettings();
    };
  }

  // Mouse Wheel over Timeline -> Smooth Horizontal Left/Right Scroll (+ Ctrl+Wheel Zoom!)
  const timelineSec = document.querySelector('.timeline');
  const tracksVp = $('tracksViewport');
  if (timelineSec && tracksVp) {
    timelineSec.addEventListener('wheel', (e) => {
      if (e.ctrlKey && $('rngTlZoom')) {
        e.preventDefault();
        const curZ = Number($('rngTlZoom').value) || 1;
        const nextZ = Math.max(1, Math.min(3, Math.round((curZ + (e.deltaY < 0 ? 0.25 : -0.25)) * 4) / 4));
        if (nextZ !== curZ) {
          $('rngTlZoom').value = String(nextZ);
          $('tracksInner').style.width = `${nextZ * 100}%`;
          updatePlayhead();
          scheduleSaveSettings();
        }
        return;
      }
      if (tracksVp.scrollWidth > tracksVp.clientWidth) {
        e.preventDefault();
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        tracksVp.scrollLeft += delta;
      }
    }, { passive: false });
  }
  window.addEventListener('resize', updatePlayhead);

  // Encrypted AES-256-GCM .mkpack Template Export / Import (Rust crypto.rs) — Shortcut: Ctrl+Shift+E / Ctrl+Shift+I
  async function exportMkpackViaShortcut() {
    if (!api.turboExportPack) return;
    const payload = JSON.stringify({
      type: 'mongkol_wedding_pack',
      version: '1.0',
      project: state.project,
      audioPath: state.audioPath
    });
    const res = await api.turboExportPack(payload);
    if (res?.saved && $('renderStatus')) {
      $('renderStatus').textContent = '🔐 Exported .mkpack';
    }
  }
  function clearAudioAndWaveform() {
    state.audioPath = '';
    state.audioLabel = '';
    state.audioAnalysis = { bpm: 0, beats: [], onsets: [], peaks: null };
    if ($('badgeBpm')) $('badgeBpm').style.display = 'none';
    const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
    if ($('a1Label')) $('a1Label').textContent = `🔇 ${dict.noAudio || 'No Music'}`;
    try { bgAudio.pause(); bgAudio.removeAttribute('src'); bgAudio.load(); } catch (_) {}
    const wc = $('waveformCanvas');
    if (wc) wc.getContext('2d').clearRect(0, 0, wc.width, wc.height);
  }

  async function importMkpackViaShortcut() {
    if (!api.turboImportPack) return;
    const res = await api.turboImportPack();
    if (!res?.content) return;
    await applyOpenedProjectData({ path: res.name || 'Template.mkpack', content: res.content });
  }
  if ($('btnExportPack')) $('btnExportPack').onclick = exportMkpackViaShortcut;
  if ($('btnImportPack')) $('btnImportPack').onclick = importMkpackViaShortcut;

  // Save / Open Project (Encrypted .mstudio + Embedded Studio Logo + File Association)
  async function applyOpenedProjectData(opened) {
    if (!opened?.content) return;
    try {
      const parsed = JSON.parse(opened.content);
      const base = JSON.parse(JSON.stringify(DEFAULT_PROJECT_TEMPLATE));
      if (parsed.project) {
        state.project = {
          ...base,
          ...parsed.project,
          dateFormatted: parsed.project.dateFormatted || formatKhmerWeddingDate(parsed.project.weddingDateIso || base.weddingDateIso)
        };
      }
      if (state.project.studioLogo?.dataUrl) {
        state.project.studioLogo.src = state.project.studioLogo.dataUrl;
      }
      if (parsed.audioPath) {
        await setAudioFile(parsed.audioPath);
      } else {
        clearAudioAndWaveform();
      }
      state.selectedPhotoIdx = -1;
      state.selectedOverlayIdx = -1;
      state.selectedSrtIdx = -1;
      isColorCompareSplit = false;
      engine.compareSplit = false;
      if ($('btnColorCompare')) $('btnColorCompare').classList.remove('btn-gold');
      engine.setColorCube(null, COLOR_CUBE_SIZE, '');
      engine.lutCache?.clear();
      const enabledSet = new Set(state.project.enabledFrames || FRAME_TYPES.map((f) => f.id));
      document.querySelectorAll('#frameChips input[type="checkbox"]').forEach((chk) => {
        chk.checked = enabledSet.has(chk.value);
        chk.closest('.frame-chip')?.classList.toggle('checked', chk.checked);
      });
      if (state.project.uiLang && UI_STRINGS[state.project.uiLang]) applyLanguage(state.project.uiLang);
      applyAspectRatio(state.project.aspectRatio || '16:9', false);
      renderOccasionPills();
      await preloadAllProjectImages();
      syncStudioLogoUI();
      syncKaraokeUI();
      syncInputsFromProject();
      rebuildTimeline();
      await bakeProjectColorGrading();
      drawCurrentFrame();
      renderFrameChipPreviews();
      clearTimeout(saveSettingsTimer);
      undoStack.length = 0;
      redoStack.length = 0;
      lastHistorySnap = JSON.stringify(state.project);
      updateUndoRedoButtons();
      saveSettingsNow(false);
      if ($('renderLog')) $('renderLog').textContent = `📂 Opened: ${opened.path}`;
    } catch (err) {
      if ($('renderLog')) $('renderLog').textContent = `❌ Open Project Error: ${err.message}`;
    }
  }

  function showStudioConfirm({
    title = 'Mongkol Studio',
    message = '',
    icon = '📄',
    confirmText = 'យល់ព្រម (OK)',
    cancelText = (UI_STRINGS[state.lang] || UI_STRINGS.km).btnCancel || 'បោះបង់'
  } = {}) {
    return new Promise((resolve) => {
      const modal = $('studioDialogModal');
      if (!modal) return resolve(true);
      $('studioDialogIcon').textContent = icon;
      $('studioDialogTitle').textContent = title;
      $('studioDialogMsg').textContent = message;
      $('btnStudioDialogOk').textContent = confirmText;
      $('btnStudioDialogCancel').textContent = cancelText;
      modal.classList.add('open');

      const cleanup = (val) => {
        modal.classList.remove('open');
        $('btnStudioDialogOk').onclick = null;
        $('btnStudioDialogCancel').onclick = null;
        $('btnCloseStudioDialog').onclick = null;
        modal.onclick = null;
        window.removeEventListener('keydown', onKey);
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); cleanup(false); }
        else if (e.key === 'Enter') { e.preventDefault(); cleanup(true); }
      };
      $('btnStudioDialogOk').onclick = () => cleanup(true);
      $('btnStudioDialogCancel').onclick = () => cleanup(false);
      $('btnCloseStudioDialog').onclick = () => cleanup(false);
      modal.onclick = (e) => { if (e.target === modal) cleanup(false); };
      window.addEventListener('keydown', onKey);
    });
  }

  async function createNewProject() {
    if (state.isRendering) return;
    const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
    const ok = await showStudioConfirm({
      icon: '📄',
      title: dict.newProj || 'បង្កើត Project ថ្មី (New)',
      message: dict.confirmNewProj || 'តើអ្នកចង់បង្កើត Project ថ្មីទទេមែនទេ?',
      confirmText: '✅ បង្កើតថ្មី (New)',
      cancelText: dict.btnCancel || 'បោះបង់'
    });
    if (!ok) return;
    if (state.isPlaying) togglePlay();

    const fresh = JSON.parse(JSON.stringify(DEFAULT_PROJECT_TEMPLATE));
    fresh.uiLang = state.lang;
    state.project = fresh;
    state.selectedPhotoIdx = -1;
    state.selectedOverlayIdx = -1;
    state.selectedSrtIdx = -1;
    clearAudioAndWaveform();
    isColorCompareSplit = false;
    engine.compareSplit = false;
    if ($('btnColorCompare')) $('btnColorCompare').classList.remove('btn-gold');
    engine.setColorCube(null, COLOR_CUBE_SIZE, '');
    engine.lutCache?.clear();

    const enabledSet = new Set(state.project.enabledFrames || FRAME_TYPES.map((f) => f.id));
    document.querySelectorAll('#frameChips input[type="checkbox"]').forEach((chk) => {
      chk.checked = enabledSet.has(chk.value);
      chk.closest('.frame-chip')?.classList.toggle('checked', chk.checked);
    });
    applyAspectRatio(state.project.aspectRatio || '16:9', false);
    renderOccasionPills();
    renderPhotoGrid();
    syncStudioLogoUI();
    syncKaraokeUI();
    syncInputsFromProject();
    rebuildTimeline();
    seekTo(0);
    renderFrameChipPreviews();
    clearTimeout(saveSettingsTimer);
    undoStack.length = 0;
    redoStack.length = 0;
    lastHistorySnap = JSON.stringify(state.project);
    updateUndoRedoButtons();
    saveSettingsNow(false);
    if ($('renderLog')) $('renderLog').textContent = '📄 New blank project created';
  }

  // Topbar Project Dropdown Menu (New / Open / Save)
  const projMenuBtn = $('btnProjMenu');
  const projDrop = $('projDropdownMenu');
  if (projMenuBtn && projDrop) {
    projMenuBtn.onclick = (e) => {
      e.stopPropagation();
      projDrop.classList.toggle('open');
    };
    projDrop.querySelectorAll('.proj-drop-item').forEach((item) => {
      item.addEventListener('click', () => projDrop.classList.remove('open'));
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#projMenuWrap')) projDrop.classList.remove('open');
    });
  }

  if ($('btnNewProj')) $('btnNewProj').onclick = createNewProject;

  const saveProjectAction = async () => {
    if (state.isRendering) return;
    const saved = await api.saveProject(JSON.stringify({ project: state.project, audioPath: state.audioPath }));
    if (saved) {
      const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
      if ($('renderStatus')) $('renderStatus').textContent = dict.statusSaved;
      if ($('renderLog')) $('renderLog').textContent = `🔐 Saved: ${saved}`;
      const labelSpan = $('btnSaveProj')?.querySelector('[data-i18n="saveProj"]');
      if (labelSpan) {
        labelSpan.textContent = dict.btnSavedFeedback || '✅ Saved!';
        setTimeout(() => {
          const curDict = UI_STRINGS[state.lang] || UI_STRINGS.km;
          labelSpan.textContent = curDict.saveProj;
        }, 1800);
      }
    }
  };
  const openProjectAction = async () => {
    if (state.isRendering) return;
    const opened = await api.openProject();
    if (opened) await applyOpenedProjectData(opened);
  };
  $('btnSaveProj').onclick = saveProjectAction;
  $('btnOpenProj').onclick = openProjectAction;
  api.onOpenProjectFile?.((opened) => applyOpenedProjectData(opened));
  api.getPendingProject?.().then((opened) => {
    if (opened) applyOpenedProjectData(opened);
  });

  // Live Text & Date Inputs
  const bindText = (id, key) => {
    $(id).oninput = (e) => { state.project[key] = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  };
  bindText('inTitleKm', 'titleKm');
  bindText('inSubtitleEn', 'subtitleEn');
  bindText('inGroomKm', 'groomKm');
  bindText('inBrideKm', 'brideKm');
  bindText('inGroomEn', 'groomEn');
  bindText('inBrideEn', 'brideEn');
  bindText('inWelcomeKm', 'welcomeKm');
  bindText('inClosingKm', 'closingKm');
  bindText('inClosingEn', 'closingEn');
  bindText('inThankYouKm', 'thankYouKm');

  $('inWeddingDate').onchange = (e) => {
    state.project.weddingDateIso = e.target.value;
    state.project.dateFormatted = formatKhmerWeddingDate(e.target.value);
    $('inSolarKm').value = state.project.dateFormatted.solarFullKm;
    $('inLunar1').value = state.project.dateFormatted.lunarLine1;
    $('inLunar2').value = state.project.dateFormatted.lunarLine2;
    $('inDateEn').value = state.project.dateFormatted.englishDate;
    drawCurrentFrame();
    scheduleSaveSettings();
  };
  $('inSolarKm').oninput = (e) => { state.project.dateFormatted.solarFullKm = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  $('inLunar1').oninput = (e) => { state.project.dateFormatted.lunarLine1 = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  $('inLunar2').oninput = (e) => { state.project.dateFormatted.lunarLine2 = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  $('inDateEn').oninput = (e) => { state.project.dateFormatted.englishDate = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };

  // Frame, Particle & Font Controls
  $('chkOnePerStyle').onchange = (e) => { state.project.onePhotoOneStyle = e.target.checked; rebuildTimeline(); drawCurrentFrame(); };
  $('selFrameOverride').onchange = (e) => { state.project.frameOverride = e.target.value; rebuildTimeline(); drawCurrentFrame(); };
  if ($('selCornerOverride')) {
    $('selCornerOverride').onchange = (e) => {
      state.project.cornerOverride = e.target.value;
      captureHistorySnapshot();
      drawCurrentFrame();
      saveSettingsNow(false);
    };
  }
  $('selParticleOverride').onchange = (e) => { state.project.particleOverride = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  if ($('selFloatingProp')) {
    $('selFloatingProp').onchange = (e) => { state.project.floatingProp = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  }

  // Particle & Floating Prop Customizer (Color, Size, Speed, Count, Motion + Reset Default)
  document.querySelectorAll('.pcolor-dot').forEach((btn) => {
    btn.onclick = () => {
      const po = ensureParticleOpts();
      po.color = btn.dataset.pcolor;
      syncParticleOptsUI();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  });
  if ($('inParticleColor')) {
    $('inParticleColor').oninput = (e) => {
      const po = ensureParticleOpts();
      po.color = e.target.value;
      syncParticleOptsUI();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('rngPSize')) {
    $('rngPSize').oninput = (e) => {
      const po = ensureParticleOpts();
      po.size = Number(e.target.value) || 1.0;
      if ($('lblPSizeVal')) $('lblPSizeVal').textContent = `${Math.round(po.size * 100)}%`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('rngPSpeed')) {
    $('rngPSpeed').oninput = (e) => {
      const po = ensureParticleOpts();
      po.speed = Number(e.target.value) || 1.0;
      if ($('lblPSpeedVal')) $('lblPSpeedVal').textContent = `${Math.round(po.speed * 100)}%`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('rngPCount')) {
    $('rngPCount').oninput = (e) => {
      const po = ensureParticleOpts();
      po.density = Number(e.target.value) || 1.0;
      if ($('lblPCountVal')) $('lblPCountVal').textContent = `${Math.round(po.density * 100)}%`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('selPMotion')) {
    $('selPMotion').onchange = (e) => {
      const po = ensureParticleOpts();
      po.motion = e.target.value;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('btnResetParticles')) {
    $('btnResetParticles').onclick = () => {
      state.project.particleOpts = { ...DEFAULT_PARTICLE_OPTS };
      syncParticleOptsUI();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('selTransitionOverride')) {
    $('selTransitionOverride').onchange = (e) => {
      state.project.transitionOverride = e.target.value;
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('selKenBurnsGlobal')) {
    $('selKenBurnsGlobal').onchange = (e) => {
      state.project.kenBurnsGlobal = e.target.value;
      rebuildTimeline();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('selLutPreset')) {
    $('selLutPreset').onchange = async (e) => {
      state.project.lutPreset = e.target.value;
      await bakeProjectColorGrading({ previewFast: true });
      scheduleSaveSettings();
    };
  }
  if ($('rngLutIntensity')) {
    let lutIntTimer = null;
    $('rngLutIntensity').oninput = (e) => {
      const val = Number(e.target.value);
      state.project.lutIntensity = Number.isFinite(val) ? val : 0.85;
      if ($('lblLutIntensityVal')) $('lblLutIntensityVal').textContent = `${Math.round(state.project.lutIntensity * 100)}%`;
      clearTimeout(lutIntTimer);
      lutIntTimer = setTimeout(() => {
        bakeProjectColorGrading({ previewFast: true });
        scheduleSaveSettings();
      }, 30);
    };
  }
  if ($('btnLoadCubeLut')) {
    $('btnLoadCubeLut').onclick = async () => {
      if (!api.pickLut) return;
      const res = await api.pickLut();
      if (res?.content) {
        state.project.lutCustomCube = res.content;
        state.project.lutCustomName = res.name || 'Custom .cube';
        state.project.lutPreset = 'custom';
        const sel = $('selLutPreset');
        if (sel) {
          let opt = sel.querySelector('option[value="custom"]');
          if (!opt) {
            opt = document.createElement('option');
            opt.value = 'custom';
            sel.appendChild(opt);
          }
          opt.textContent = `🎨 ${res.name}`;
          sel.value = 'custom';
        }
        await bakeProjectColorGrading({ previewFast: true });
        scheduleSaveSettings();
      }
    };
  }
  if ($('btnMatchColor')) {
    $('btnMatchColor').onclick = async () => {
      if (!api.turboMatchColor || state.project.photos.length < 2) return;
      const btn = $('btnMatchColor');
      const oldTxt = btn.textContent;
      btn.textContent = '⏳ Matching...';
      try {
        const getSourceDrawable = (src) => {
          if (!src) return null;
          if (isVideoPath(src)) {
            const v = engine.videoCache.get(src);
            return v?.ready ? v.video : null;
          }
          const im = engine.imageCache.get(src);
          return im?.loaded ? im.img : null;
        };
        const refEl = getSourceDrawable(state.project.photos[0].src);
        const tgtEl = getSourceDrawable(state.project.photos[1].src);
        if (refEl && tgtEl) {
          const sampleRgba = (el) => {
            const c = document.createElement('canvas');
            c.width = 64; c.height = 64;
            c.getContext('2d').drawImage(el, 0, 0, 64, 64);
            return new Uint8Array(c.getContext('2d').getImageData(0, 0, 64, 64).data.buffer);
          };
          const prof = await api.turboMatchColor({
            refRgba: sampleRgba(refEl), refW: 64, refH: 64,
            targetRgba: sampleRgba(tgtEl), targetW: 64, targetH: 64
          });
          if (prof) {
            state.project.colorMatchProfile = prof;
            await bakeProjectColorGrading({ previewFast: true });
            scheduleSaveSettings();
          }
        }
      } catch (_) {}
      btn.textContent = '✅ Matched!';
      setTimeout(() => { btn.textContent = oldTxt; }, 1500);
    };
  }

  // Pro DaVinci Lumetri Grade Sliders + Split Before/After Compare + Reset
  const bindGradeSlider = (elId, key) => {
    const el = $(elId);
    if (!el) return;
    let gradeTimer = null;
    el.oninput = (e) => {
      const g = ensureColorGrade();
      g[key] = Number(e.target.value) || 0;
      syncColorGradeUI();
      clearTimeout(gradeTimer);
      gradeTimer = setTimeout(() => {
        bakeProjectColorGrading({ previewFast: true });
        scheduleSaveSettings();
      }, 30);
    };
  };
  bindGradeSlider('rngColExp', 'exposure');
  bindGradeSlider('rngColCon', 'contrast');
  bindGradeSlider('rngColTemp', 'temperature');
  bindGradeSlider('rngColTint', 'tint');
  bindGradeSlider('rngColHi', 'highlights');
  bindGradeSlider('rngColSh', 'shadows');
  bindGradeSlider('rngColSat', 'saturation');
  bindGradeSlider('rngColVib', 'vibrance');

  if ($('btnResetColorGrade')) {
    $('btnResetColorGrade').onclick = async () => {
      state.project.colorGrade = { ...DEFAULT_COLOR_GRADE };
      state.project.colorMatchProfile = null;
      state.project.lutPreset = 'none';
      state.project.lutIntensity = 0.85;
      isColorCompareSplit = false;
      engine.compareSplit = false;
      if ($('btnColorCompare')) $('btnColorCompare').classList.remove('btn-gold');
      if ($('selLutPreset')) $('selLutPreset').value = 'none';
      if ($('rngLutIntensity')) $('rngLutIntensity').value = '0.85';
      if ($('lblLutIntensityVal')) $('lblLutIntensityVal').textContent = '85%';
      syncColorGradeUI();
      await bakeProjectColorGrading({ previewFast: true });
      scheduleSaveSettings();
    };
  }
  if ($('btnColorCompare')) {
    $('btnColorCompare').onclick = () => {
      isColorCompareSplit = !isColorCompareSplit;
      engine.compareSplit = isColorCompareSplit;
      $('btnColorCompare').classList.toggle('btn-gold', isColorCompareSplit);
      drawCurrentFrame();
    };
  }
  if ($('rngTransDur')) {
    $('rngTransDur').oninput = (e) => {
      state.project.transitionDuration = Number(e.target.value) || 1.1;
      if ($('lblTransDur')) $('lblTransDur').textContent = `${state.project.transitionDuration.toFixed(1)}s`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }

  // Per-Cut Transition Picker Modal buttons & duration slider
  if ($('btnCloseTransModal')) $('btnCloseTransModal').onclick = closeTransitionModal;
  if ($('btnDoneTransModal')) $('btnDoneTransModal').onclick = closeTransitionModal;
  if ($('rngModalTransDur')) {
    $('rngModalTransDur').oninput = (e) => {
      const v = Number(e.target.value) || 1.1;
      state.project.transitionDuration = v;
      if ($('lblModalTransDur')) $('lblModalTransDur').textContent = `${v.toFixed(1)}s`;
      if ($('rngTransDur')) $('rngTransDur').value = String(v);
      if ($('lblTransDur')) $('lblTransDur').textContent = `${v.toFixed(1)}s`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('btnApplyAllTrans')) {
    $('btnApplyAllTrans').onclick = () => {
      if (!activeTransSeg) return;
      const chosen = state.project.cutTransitions?.[activeTransSeg.id] || 'auto';
      state.project.transitionOverride = chosen;
      state.project.cutTransitions = {};
      if ($('selTransitionOverride')) $('selTransitionOverride').value = chosen;
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('transitionModal')) {
    $('transitionModal').onclick = (e) => {
      if (e.target === $('transitionModal')) closeTransitionModal();
    };
  }

  // Vertical Splitter Resize between Preview & Timeline (Auto-Saved!)
  const splitter = $('timelineSplitter');
  const stageCol = document.querySelector('.stage-col');
  let isResizingTimeline = false;
  if (splitter && stageCol) {
    splitter.onmousedown = (e) => {
      e.preventDefault();
      isResizingTimeline = true;
      splitter.classList.add('dragging');
      document.body.style.cursor = 'ns-resize';
    };
    window.addEventListener('mousemove', (e) => {
      if (!isResizingTimeline) return;
      const stageRect = stageCol.getBoundingClientRect();
      const maxH = Math.min(480, Math.max(220, Math.floor(stageRect.height * 0.58)));
      const nextH = Math.max(155, Math.min(maxH, Math.round(stageRect.bottom - e.clientY)));
      state.timelineHeight = nextH;
      stageCol.style.setProperty('--timeline-h', `${nextH}px`);
      updatePlayhead();
    });
    window.addEventListener('mouseup', () => {
      if (!isResizingTimeline) return;
      isResizingTimeline = false;
      splitter.classList.remove('dragging');
      document.body.style.cursor = '';
      updatePlayhead();
      scheduleSaveSettings();
    });
  }
  $('rngSlideDur').oninput = (e) => {
    state.project.slideDuration = Number(e.target.value);
    $('lblSlideDur').textContent = `${state.project.slideDuration}s`;
    rebuildTimeline();
    drawCurrentFrame();
  };
  $('selFontPreset').onchange = (e) => { state.project.fontPreset = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  $('selTextPalette').onchange = (e) => { state.project.textPalette = e.target.value; drawCurrentFrame(); scheduleSaveSettings(); };
  $('rngFontScale').oninput = (e) => {
    state.project.fontScale = Number(e.target.value);
    $('lblFontScale').textContent = `${Math.round(state.project.fontScale * 100)}%`;
    drawCurrentFrame();
    scheduleSaveSettings();
  };
  $('chkLightSweep').onchange = (e) => { state.project.lightSweep = e.target.checked; drawCurrentFrame(); scheduleSaveSettings(); };

  // Studio / Bridal Shop Corner Logo Watermark Controls (Auto-Saved!)
  const ensureStudioLogo = () => {
    if (!state.project.studioLogo) {
      state.project.studioLogo = { src: '', path: '', position: 'top-right', scale: 1.0, opacity: 0.85, enabled: true };
    }
    return state.project.studioLogo;
  };
  if ($('chkLogoEnable')) {
    $('chkLogoEnable').onchange = (e) => {
      const logo = ensureStudioLogo();
      logo.enabled = e.target.checked;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('btnPickLogo')) {
    $('btnPickLogo').onclick = async () => {
      const f = await api.pickSinglePhoto();
      if (!f) return;
      const logo = ensureStudioLogo();
      logo.path = f;
      logo.src = toFileUrl(f);
      logo.enabled = true;
      await preloadAllProjectImages();
      syncStudioLogoUI();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('btnClearLogo')) {
    $('btnClearLogo').onclick = () => {
      state.project.studioLogo = null;
      syncStudioLogoUI();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('selLogoPos')) {
    $('selLogoPos').onchange = (e) => {
      const logo = ensureStudioLogo();
      logo.position = e.target.value;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('rngLogoSize')) {
    $('rngLogoSize').oninput = (e) => {
      const logo = ensureStudioLogo();
      logo.scale = Number(e.target.value) || 1.0;
      if ($('lblLogoSizeVal')) $('lblLogoSizeVal').textContent = `${Math.round(logo.scale * 100)}%`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('rngLogoOpacity')) {
    $('rngLogoOpacity').oninput = (e) => {
      const logo = ensureStudioLogo();
      logo.opacity = Number(e.target.value) ?? 0.85;
      if ($('lblLogoOpacityVal')) $('lblLogoOpacityVal').textContent = `${Math.round(logo.opacity * 100)}%`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }

  // Karaoke .SRT / .LRC Word-Wipe Lyrics & Speed Controls (Auto-Saved!)
  const handlePickSrt = async () => {
    if (!api.pickSrt) return;
    const res = await api.pickSrt();
    if (res && res.content) {
      loadSrtIntoProject(res.name, res.path, res.content);
    }
  };
  if ($('btnPickSrt')) $('btnPickSrt').onclick = handlePickSrt;
  if ($('btnTlAddSrt')) {
    $('btnTlAddSrt').onclick = async () => {
      // Switch sidebar to Tab 5 (Fonts & Karaoke) and open SRT file picker
      const tabBtn = document.querySelector('.tab-btn[data-tab="fonts"]');
      if (tabBtn) tabBtn.click();
      $('karaokePanelBox')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      await handlePickSrt();
    };
  }
  const srtCard = $('srtDropCard');
  if (srtCard) {
    srtCard.ondragover = (e) => { e.preventDefault(); srtCard.classList.add('dragover'); };
    srtCard.ondragleave = () => srtCard.classList.remove('dragover');
    srtCard.ondrop = async (e) => {
      e.preventDefault();
      srtCard.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const filePath = api.getPathForFile ? api.getPathForFile(file) : (file.path || '');
      if (filePath && api.readTextFile) {
        const res = await api.readTextFile(filePath);
        if (res?.content) {
          loadSrtIntoProject(res.name, res.path, res.content);
          return;
        }
      }
      try {
        const txt = await file.text();
        if (txt) loadSrtIntoProject(file.name, filePath, txt);
      } catch (_) {}
    };
  }
  if ($('btnClearSrt')) {
    $('btnClearSrt').onclick = () => {
      state.project.karaoke = null;
      syncKaraokeUI();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('chkKaraokeEnable')) {
    $('chkKaraokeEnable').onchange = (e) => {
      const kr = ensureKaraoke();
      kr.enabled = e.target.checked;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('selKaraokeStyle')) {
    $('selKaraokeStyle').onchange = (e) => {
      const kr = ensureKaraoke();
      kr.style = e.target.value;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('rngKaraokeWipeSpeed')) {
    $('rngKaraokeWipeSpeed').oninput = (e) => {
      const kr = ensureKaraoke();
      const dict = UI_STRINGS[state.lang] || UI_STRINGS.km;
      kr.wipeSpeed = Number(e.target.value) || 1.0;
      const tag = kr.wipeSpeed > 1.05 ? (dict.wipeFast || 'Fast') : (kr.wipeSpeed < 0.95 ? (dict.wipeSlow || 'Slow') : (dict.wipeNormal || 'Normal'));
      if ($('lblKaraokeWipeVal')) $('lblKaraokeWipeVal').textContent = `${kr.wipeSpeed.toFixed(2)}x · ${tag}`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  const applyKaraokeOffset = (val) => {
    const kr = ensureKaraoke();
    kr.offsetSec = Math.max(-15, Math.min(15, Math.round(val * 10) / 10));
    if ($('rngKaraokeOffset')) $('rngKaraokeOffset').value = String(kr.offsetSec);
    if ($('lblKaraokeOffsetVal')) $('lblKaraokeOffsetVal').textContent = `${kr.offsetSec > 0 ? '+' : ''}${kr.offsetSec.toFixed(1)}s`;
    renderSrtTimelineTrack();
    drawCurrentFrame();
    scheduleSaveSettings();
  };
  if ($('rngKaraokeOffset')) {
    $('rngKaraokeOffset').oninput = (e) => applyKaraokeOffset(Number(e.target.value) || 0);
  }
  document.querySelectorAll('.k-nudge-btn').forEach((btn) => {
    btn.onclick = () => {
      const kr = ensureKaraoke();
      const delta = Number(btn.dataset.knudge) || 0;
      applyKaraokeOffset((Number(kr.offsetSec) || 0) + delta);
    };
  });
  if ($('btnResetKaraokeSync')) {
    $('btnResetKaraokeSync').onclick = () => applyKaraokeOffset(0);
  }
  if ($('rngKaraokeTempo')) {
    $('rngKaraokeTempo').oninput = (e) => {
      const kr = ensureKaraoke();
      kr.tempoScale = Number(e.target.value) || 1.0;
      if ($('lblKaraokeTempoVal')) $('lblKaraokeTempoVal').textContent = `${kr.tempoScale.toFixed(2)}x`;
      renderSrtTimelineTrack();
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('rngKaraokeSize')) {
    $('rngKaraokeSize').oninput = (e) => {
      const kr = ensureKaraoke();
      kr.fontSize = Number(e.target.value) || 1.0;
      if ($('lblKaraokeSizeVal')) $('lblKaraokeSizeVal').textContent = `${Math.round(kr.fontSize * 100)}%`;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('chkKaraokeShowBg')) {
    $('chkKaraokeShowBg').onchange = (e) => {
      const kr = ensureKaraoke();
      kr.showBg = e.target.checked;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('chkKaraokeShowBorder')) {
    $('chkKaraokeShowBorder').onchange = (e) => {
      const kr = ensureKaraoke();
      kr.showBorder = e.target.checked;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }
  if ($('chkKaraokeHideQuote')) {
    $('chkKaraokeHideQuote').onchange = (e) => {
      const kr = ensureKaraoke();
      kr.hideAutoQuotes = e.target.checked;
      drawCurrentFrame();
      scheduleSaveSettings();
    };
  }

  // Export Settings Auto-Save & Sync (Tab 6 <-> Export Modal)
  const syncExportSetting = (srcId, dstId, isCheckbox = false) => {
    const src = $(srcId);
    if (!src) return;
    src.onchange = () => {
      const dst = dstId ? $(dstId) : null;
      if (dst) {
        if (isCheckbox) dst.checked = src.checked;
        else dst.value = src.value;
      }
      scheduleSaveSettings();
    };
  };
  syncExportSetting('selRes', 'expRes', false);
  syncExportSetting('expRes', 'selRes', false);
  syncExportSetting('selFps', 'expFps', false);
  syncExportSetting('expFps', 'selFps', false);
  syncExportSetting('chkHwAccel', 'expHwAccel', true);
  syncExportSetting('expHwAccel', 'chkHwAccel', true);
  syncExportSetting('expQuality', null, false);
  syncExportSetting('expIncludeAudio', null, true);
  syncExportSetting('expTurboAudio', null, true);
  ['expRes', 'expFps', 'expQuality'].forEach((id) => {
    $(id)?.addEventListener('change', updateExportSummaryBox);
  });

  // Transport & Export Modal (rAF-coalesced smooth scrubber)
  $('btnPlay').onclick = togglePlay;
  let sliderRafId = 0;
  $('scrubber').oninput = (e) => {
    state.currentTime = Math.max(0, Math.min(state.timeline.totalDuration, Number(e.target.value)));
    updateTimecode(true);
    if (!sliderRafId) {
      sliderRafId = requestAnimationFrame(() => {
        sliderRafId = 0;
        drawCurrentFrame();
      });
    }
  };
  $('scrubber').onchange = () => {
    if (bgAudio.src && isFinite(bgAudio.duration) && bgAudio.duration > 0) {
      bgAudio.currentTime = state.currentTime % bgAudio.duration;
    }
    drawCurrentFrame();
  };
  if ($('btnOpenExport')) $('btnOpenExport').onclick = openExportModal;
  if ($('btnRenderTab')) $('btnRenderTab').onclick = openExportModal;
  if ($('btnPickExportDir')) {
    $('btnPickExportDir').onclick = async () => {
      const picked = await api.pickExportDir?.(state.exportDir);
      if (picked) {
        state.exportDir = picked;
        if ($('expOutDir')) $('expOutDir').value = picked;
        saveSettingsNow(false);
      }
    };
  }
  if ($('btnStartExportModal')) $('btnStartExportModal').onclick = startRenderMp4;
  if ($('btnCloseExport')) $('btnCloseExport').onclick = () => { if (!state.isRendering) $('exportModal').classList.remove('open'); };
  if ($('btnCancelExportModal')) $('btnCancelExportModal').onclick = () => { if (!state.isRendering) $('exportModal').classList.remove('open'); };
  $('btnCancelRender').onclick = () => {
    state.cancelRenderFlag = true;
    $('renderStatus').textContent = '⏹️ កំពុងបោះបង់ (Cancelling)...';
    api.renderCancel?.();
  };

  // Undo / Redo Top Buttons + 4K Cover Snapshot + Fullscreen LED Stage Mode
  if ($('btnUndo')) $('btnUndo').onclick = performUndo;
  if ($('btnRedo')) $('btnRedo').onclick = performRedo;

  if ($('btnSnapCover')) {
    $('btnSnapCover').onclick = async () => {
      const btn = $('btnSnapCover');
      const oldTxt = btn.textContent;
      btn.textContent = '⏳ 4K...';
      try {
        const isPortrait = state.project.aspectRatio === '9:16';
        const baseW = isPortrait ? PORTRAIT_W : CANVAS_W;
        const outW = isPortrait ? 2160 : 3840;
        const outH = isPortrait ? 3840 : 2160;

        // Render true native 4K UHD PNG with full LUT / Rec.709 color grading & exact video frame!
        await bakeProjectColorGrading({ previewFast: false });
        const uhdCv = document.createElement('canvas');
        uhdCv.width = outW;
        uhdCv.height = outH;
        const snapEng = new WeddingCanvasEngine(uhdCv);
        snapEng.setRenderScale(outW / baseW);
        snapEng.imageCache = engine.imageCache;
        snapEng.videoCache = engine.videoCache;
        snapEng.blurCache = engine.blurCache;
        snapEng.lutCache = engine.lutCache;
        if (engine.colorCube) {
          snapEng.setColorCube(engine.colorCube.data, engine.colorCube.size, engine.colorSig);
        }
        await snapEng.syncVideosAtTime(state.project, state.timeline, state.currentTime, true, false);
        snapEng.render(state.project, state.timeline, state.currentTime, { forExport: true });

        const blob = await new Promise((r) => uhdCv.toBlob(r, 'image/png'));
        if (blob && api.saveCoverPng) {
          const ab = await blob.arrayBuffer();
          const res = await api.saveCoverPng({
            defaultName: `mongkol-cover-4k-${Math.round(state.currentTime)}s.png`,
            bytes: new Uint8Array(ab)
          });
          if (res?.saved) {
            btn.textContent = '✅ 4K!';
            setTimeout(() => { btn.textContent = oldTxt; }, 1600);
            return;
          }
        }
      } catch (_) {}
      btn.textContent = oldTxt;
    };
  }

  const toggleStageFullscreen = () => {
    const stageEl = $('previewStageWrap') || document.querySelector('.preview-wrap');
    if (!stageEl) return;
    if (!document.fullscreenElement) {
      stageEl.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };
  if ($('btnFullscreen')) $('btnFullscreen').onclick = toggleStageFullscreen;
  if ($('btnExitFullscreen')) $('btnExitFullscreen').onclick = () => document.exitFullscreen?.().catch(() => {});

  // Prevent accidental Explorer/Finder file-drop browser navigation + support dropping .mstudio or media
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length || state.isRendering) return;
    const paths = files.map((f) => (api.getPathForFile ? api.getPathForFile(f) : f.path)).filter(Boolean);
    const projFile = paths.find((p) => /\.(mstudio|mkpack)$/i.test(p));
    if (projFile && api.openProjectPath) {
      const opened = await api.openProjectPath(projFile);
      if (opened?.content) {
        await applyOpenedProjectData(opened);
      }
      return;
    }
    if (!document.querySelector('.modal-backdrop.open')) {
      await importPhotoPaths(paths);
    }
  });

  // Spacebar Play/Pause + Ctrl+N/O/S + Ctrl+Z / Ctrl+Y Undo/Redo + Escape Modal Close + F11 Fullscreen
  window.addEventListener('keydown', (e) => {
    const activeEl = document.activeElement;
    const tag = activeEl?.tagName || '';
    const isTextTyping = tag === 'TEXTAREA' || (tag === 'INPUT' && !['range', 'checkbox', 'button'].includes(activeEl.type));
    const inInput = isTextTyping || tag === 'SELECT';
    if (e.code === 'Escape') {
      if ($('studioDialogModal')?.classList.contains('open')) return;
      if ($('overlayModal')?.classList.contains('open')) { e.preventDefault(); closeOverlayModal(); return; }
      if ($('transitionModal')?.classList.contains('open')) { e.preventDefault(); closeTransitionModal(); return; }
      if ($('songLibModal')?.classList.contains('open')) { e.preventDefault(); closeSongLibModal(); return; }
      if ($('cropModal')?.classList.contains('open')) { e.preventDefault(); closeCropModal(true); return; }
      if ($('replaceMediaModal')?.classList.contains('open')) { e.preventDefault(); closeReplaceModal(true); return; }
      if ($('exportModal')?.classList.contains('open') && !state.isRendering) { e.preventDefault(); $('exportModal').classList.remove('open'); return; }
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyS') {
      e.preventDefault();
      saveProjectAction();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyO') {
      e.preventDefault();
      openProjectAction();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !isTextTyping) {
      if (e.code === 'KeyN' && !e.shiftKey) {
        e.preventDefault();
        createNewProject();
        return;
      }
      if (e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        performUndo();
        return;
      }
      if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) {
        e.preventDefault();
        performRedo();
        return;
      }
      if (e.code === 'KeyE' && e.shiftKey) {
        e.preventDefault();
        exportMkpackViaShortcut();
        return;
      }
      if (e.code === 'KeyI' && e.shiftKey) {
        e.preventDefault();
        importMkpackViaShortcut();
        return;
      }
    }
    if (e.code === 'F11') {
      e.preventDefault();
      toggleStageFullscreen();
      return;
    }
    if ((e.code === 'Delete' || e.code === 'Backspace') && !inInput && !document.querySelector('.modal-backdrop.open')) {
      if (deleteSelectedTimelineItem()) {
        e.preventDefault();
        return;
      }
    }
    if (e.code === 'Space' && !inInput) {
      e.preventDefault();
      togglePlay();
    }
  });

  // Crop Modal Drag, Zoom, Slot 1/2/3 Switcher, Auto Face & Frame Gallery (with live main preview sync)
  document.querySelectorAll('[data-cropslot]').forEach((btn) => {
    btn.onclick = () => switchCropSlot(Number(btn.dataset.cropslot));
  });
  const syncCropLive = (frameChanged = false) => {
    drawCropPreview();
    if (cropTarget) {
      if (cropActivePhoto) cropActivePhoto.crop = { ...cropDraft };
      cropTarget.customFrame = cropFrameDraft;
      if (frameChanged) rebuildTimeline();
      drawCurrentFrame();
    }
  };
  const cc = $('cropCanvas');
  cc.onmousedown = (e) => {
    // Auto-select Photo 1, 2 or 3 when user directly clicks/drags on multi-photo layouts
    if (cropTarget && state.project.photos.includes(cropTarget)) {
      const activeFrame = getResolvedFrameForTarget(cropTarget, cropFrameDraft);
      const slotCount = getFrameSlotCount(activeFrame);
      const rect = cc.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (slotCount === 3) {
        if (relX < 0.34 && cropSlot !== 2) switchCropSlot(2);
        else if (relX >= 0.34 && relX <= 0.66 && cropSlot !== 1) switchCropSlot(1);
        else if (relX > 0.66 && cropSlot !== 3) switchCropSlot(3);
      } else if (slotCount === 2) {
        if (relX > 0.54 && cropSlot !== 2) switchCropSlot(2);
        else if (relX < 0.46 && cropSlot !== 1) switchCropSlot(1);
      }
    }
    isDraggingCrop = true;
    dragStart = { x: e.clientX, y: e.clientY, panX: cropDraft.panX, panY: cropDraft.panY };
  };
  window.addEventListener('mousemove', (e) => {
    if (!isDraggingCrop) return;
    cropDraft.panX = Math.max(-1.8, Math.min(1.8, dragStart.panX + (e.clientX - dragStart.x) / 160));
    cropDraft.panY = Math.max(-1.8, Math.min(1.8, dragStart.panY + (e.clientY - dragStart.y) / 160));
    syncCropLive(false);
  });
  window.addEventListener('mouseup', () => { isDraggingCrop = false; });
  $('rngCropZoom').oninput = (e) => {
    cropDraft.zoom = Number(e.target.value);
    $('lblCropZoom').textContent = `${cropDraft.zoom.toFixed(2)}x`;
    syncCropLive(false);
  };
  if ($('btnCropAutoFace')) {
    $('btnCropAutoFace').onclick = async () => {
      const activeImg = cropSlot === 3 ? cropImg3 : (cropSlot === 2 ? cropImg2 : cropImg);
      const detected = await autoDetectPortraitCrop(activeImg || engine.getImage(cropActivePhoto?.src));
      cropDraft = { ...detected };
      $('rngCropZoom').value = cropDraft.zoom;
      $('lblCropZoom').textContent = `${cropDraft.zoom.toFixed(2)}x`;
      syncCropLive(false);
    };
  }
  $('btnCropAuto').onclick = () => {
    cropDraft = { zoom: 1, panX: 0, panY: 0 };
    $('rngCropZoom').value = 1;
    $('lblCropZoom').textContent = '1.00x';
    syncCropLive(false);
  };
  $('btnCropCancel').onclick = () => closeCropModal(true);
  $('btnCropSave').onclick = () => closeCropModal(false);

  // Drag Karaoke Lyrics freely anywhere on #previewCanvas with the mouse
  let karaokePosDrag = null;
  const clientToCanvasPt = (e) => {
    const r = previewCanvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      x: ((e.clientX - r.left) / r.width) * previewCanvas.width,
      y: ((e.clientY - r.top) / r.height) * previewCanvas.height
    };
  };
  const isOverKaraokeBox = (pt) => {
    const hb = engine._karaokeHitBox;
    if (!hb || !pt) return false;
    const pad = 18;
    return pt.x >= hb.x - pad && pt.x <= hb.x + hb.w + pad && pt.y >= hb.y - pad && pt.y <= hb.y + hb.h + pad;
  };
  previewCanvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || state.isRendering) return;
    const pt = clientToCanvasPt(e);
    if (!isOverKaraokeBox(pt)) return;
    const hb = engine._karaokeHitBox;
    e.preventDefault();
    karaokePosDrag = { dx: pt.x - hb.cx, dy: pt.y - hb.cy };
    previewCanvas.style.cursor = 'grabbing';
  });
  window.addEventListener('mousemove', (e) => {
    if (karaokePosDrag && state.project.karaoke) {
      const pt = clientToCanvasPt(e);
      if (!pt) return;
      const cx = pt.x - karaokePosDrag.dx;
      const cy = pt.y - karaokePosDrag.dy;
      state.project.karaoke.xPct = Math.max(8, Math.min(92, Math.round((cx / previewCanvas.width) * 1000) / 10));
      state.project.karaoke.yPct = Math.max(6, Math.min(94, Math.round((cy / previewCanvas.height) * 1000) / 10));
      drawCurrentFrame();
    } else if (e.target === previewCanvas) {
      const pt = clientToCanvasPt(e);
      previewCanvas.style.cursor = isOverKaraokeBox(pt) ? 'grab' : '';
    }
  });
  window.addEventListener('mouseup', () => {
    if (!karaokePosDrag) return;
    karaokePosDrag = null;
    previewCanvas.style.cursor = '';
    captureHistorySnapshot();
    saveSettingsNow(false);
  });

  // Double-click on Preview Canvas opens Replace Media Popup for the current live segment
  previewCanvas.ondblclick = (e) => {
    const pt = clientToCanvasPt(e);
    if (isOverKaraokeBox(pt) && state.project.karaoke) {
      delete state.project.karaoke.xPct;
      delete state.project.karaoke.yPct;
      captureHistorySnapshot();
      drawCurrentFrame();
      saveSettingsNow(false);
      return;
    }
    const seg = state.timeline.segments.find((s) => state.currentTime >= s.start && state.currentTime < s.end)
      || state.timeline.segments[state.timeline.segments.length - 1];
    if (seg) openReplaceMediaModal(seg);
  };

  // Replace Media Modal Controls (Slot 1/2/3 Switcher, Browse, Drag & Drop, Live Duration/Frame/KenBurns/Quote/VideoSound, Crop, Delete, Apply/Cancel)
  document.querySelectorAll('#replaceSlotBar [data-slot]').forEach((btn) => {
    btn.onclick = () => {
      if (!replaceCtx) return;
      const s = Number(btn.dataset.slot);
      replaceCtx.activeSlot = s === 3 ? 3 : (s === 2 ? 2 : 1);
      syncReplaceSlotBar();
      updateReplaceModalPreview();
    };
  });
  const triggerBrowseReplace = async () => {
    const f = await api.pickSingleMedia();
    if (f) await applyLiveReplacementFile(f);
  };
  if ($('btnBrowseReplaceMedia')) $('btnBrowseReplaceMedia').onclick = triggerBrowseReplace;
  const rDrop = $('replaceDropzone');
  if (rDrop) {
    rDrop.onclick = triggerBrowseReplace;
    rDrop.ondragover = (e) => { e.preventDefault(); rDrop.classList.add('dragover'); };
    rDrop.ondragleave = () => rDrop.classList.remove('dragover');
    rDrop.ondrop = async (e) => {
      e.preventDefault();
      rDrop.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      const filePath = file ? (api.getPathForFile ? api.getPathForFile(file) : file.path) : '';
      if (filePath) await applyLiveReplacementFile(filePath);
    };
  }
  if ($('chkReplaceVideoSound')) {
    $('chkReplaceVideoSound').onchange = (e) => {
      if (!replaceCtx) return;
      const baseTarget = replaceCtx.segType === 'photo'
        ? state.project.photos[replaceCtx.photoIndex]
        : getReplaceTargetObj(replaceCtx);
      if (baseTarget) {
        baseTarget.playVideoSound = e.target.checked;
        scheduleSaveSettings();
      }
    };
  }
  if ($('inReplaceDur')) {
    $('inReplaceDur').onchange = (e) => {
      if (!replaceCtx) return;
      const val = Math.max(2, Math.min(60, Number(e.target.value) || 7));
      setSegmentDuration({ type: replaceCtx.segType, photoIndex: replaceCtx.photoIndex }, val);
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('selReplaceFrame')) {
    $('selReplaceFrame').onchange = (e) => {
      if (!replaceCtx) return;
      const baseTarget = replaceCtx.segType === 'photo'
        ? state.project.photos[replaceCtx.photoIndex]
        : getReplaceTargetObj(replaceCtx);
      if (replaceCtx.segType === 'closing' && !state.project.closingPhoto && baseTarget) {
        state.project.closingPhoto = { ...JSON.parse(JSON.stringify(baseTarget)), customFrame: e.target.value };
      } else if (baseTarget) {
        baseTarget.customFrame = e.target.value;
      }
      rebuildTimeline();
      syncReplaceSlotBar();
      updateReplaceModalPreview();
      drawCurrentFrame();
    };
  }
  if ($('selReplaceKenBurns')) {
    $('selReplaceKenBurns').onchange = (e) => {
      if (!replaceCtx) return;
      const baseTarget = replaceCtx.segType === 'photo'
        ? state.project.photos[replaceCtx.photoIndex]
        : getReplaceTargetObj(replaceCtx);
      if (baseTarget) {
        baseTarget.kenBurns = e.target.value;
        rebuildTimeline();
        drawCurrentFrame();
      }
    };
  }
  if ($('selReplaceQuotePreset')) {
    $('selReplaceQuotePreset').onchange = (e) => {
      if (!replaceCtx || replaceCtx.segType !== 'photo') return;
      const ph = state.project.photos[replaceCtx.photoIndex];
      if (!ph) return;
      const preset = CEREMONY_QUOTE_PRESETS.find((x) => x.id === e.target.value);
      if (!preset || preset.id === 'auto') {
        delete ph.customQuoteKm;
        delete ph.customQuoteEn;
        if ($('inReplaceQuoteKm')) $('inReplaceQuoteKm').value = '';
        if ($('inReplaceQuoteEn')) $('inReplaceQuoteEn').value = '';
      } else {
        const chosenKm = state.lang === 'zh' ? (preset.zh || preset.km) : preset.km;
        ph.customQuoteKm = chosenKm;
        ph.customQuoteEn = preset.en;
        if ($('inReplaceQuoteKm')) $('inReplaceQuoteKm').value = chosenKm;
        if ($('inReplaceQuoteEn')) $('inReplaceQuoteEn').value = preset.en;
      }
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('inReplaceQuoteKm')) {
    $('inReplaceQuoteKm').oninput = (e) => {
      if (!replaceCtx || replaceCtx.segType !== 'photo') return;
      const ph = state.project.photos[replaceCtx.photoIndex];
      if (!ph) return;
      ph.customQuoteKm = e.target.value;
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('inReplaceQuoteEn')) {
    $('inReplaceQuoteEn').oninput = (e) => {
      if (!replaceCtx || replaceCtx.segType !== 'photo') return;
      const ph = state.project.photos[replaceCtx.photoIndex];
      if (!ph) return;
      ph.customQuoteEn = e.target.value;
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('btnReplaceOpenCrop')) {
    $('btnReplaceOpenCrop').onclick = () => {
      if (!replaceCtx) return;
      const curSlot = replaceCtx.activeSlot === 3 ? 3 : (replaceCtx.activeSlot === 2 ? 2 : 1);
      const activeObj = getReplaceTargetObj(replaceCtx);
      if (!activeObj || isVideoPath(activeObj.src)) return;
      // Pass primary photo object + initialSlot + returnToReplace=true (DO NOT close/wipe replaceCtx!)
      const primaryObj = replaceCtx.segType === 'photo'
        ? state.project.photos[replaceCtx.photoIndex]
        : activeObj;
      if (!primaryObj) return;
      const vidEl = $('replacePreviewVid');
      if (vidEl) vidEl.pause();
      $('replaceMediaModal').classList.remove('open');
      openCropModal(primaryObj, { initialSlot: curSlot, returnToReplace: true });
    };
  }
  if ($('btnDeleteReplaceClip')) {
    $('btnDeleteReplaceClip').onclick = () => {
      if (!replaceCtx || replaceCtx.segType !== 'photo') return;
      const idx = replaceCtx.photoIndex;
      if (idx >= 0 && idx < state.project.photos.length) {
        state.project.photos.splice(idx, 1);
        if (state.selectedPhotoIdx === idx) state.selectedPhotoIdx = -1;
        else if (state.selectedPhotoIdx > idx) state.selectedPhotoIdx -= 1;
      }
      closeReplaceModal(false);
      renderPhotoGrid();
      rebuildTimeline();
      drawCurrentFrame();
    };
  }

  if ($('btnApplyReplace')) $('btnApplyReplace').onclick = () => closeReplaceModal(false);
  if ($('btnCancelReplace')) $('btnCancelReplace').onclick = () => closeReplaceModal(true);
  if ($('btnCloseReplace')) $('btnCloseReplace').onclick = () => closeReplaceModal(true);
  if ($('replaceMediaModal')) {
    $('replaceMediaModal').onclick = (e) => {
      if (e.target === $('replaceMediaModal')) closeReplaceModal(true);
    };
  }

  // Flush settings synchronously right before window closes
  window.addEventListener('beforeunload', () => saveSettingsNow(true));
}

init();
