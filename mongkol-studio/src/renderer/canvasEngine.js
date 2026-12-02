import { STYLES_100, FRAME_TYPES, FONT_PRESETS, WEDDING_TRANSITION_IDS, getStylesForOccasion, isDoubleFrame, isTripleFrame, getFrameSlotCount } from './styles100.js';
import { OCCASION_DEFAULTS, UI_STRINGS } from './i18n.js';

export const CANVAS_W = 1920;
export const CANVAS_H = 1080;
export const PORTRAIT_W = 1080;
export const PORTRAIT_H = 1920;

// Deterministic PRNG for jitter-free 60fps preview & deterministic MP4 export
function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);

const rng = mulberry32(20261119);
const PETALS = Array.from({ length: 50 }, () => ({
  x: rng() * CANVAS_W * 1.2 - CANVAS_W * 0.1,
  y: rng() * CANVAS_H,
  size: 11 + rng() * 19,
  speedY: 40 + rng() * 52,
  speedX: -25 - rng() * 38,
  phase: rng() * Math.PI * 2,
  rotSpeed: (rng() - 0.5) * 2.2,
  hue: 336 + rng() * 20,
  alpha: 0.55 + rng() * 0.4
}));

const SPARKLES = Array.from({ length: 85 }, () => ({
  x: rng() * CANVAS_W,
  y: rng() * CANVAS_H,
  r: 1.4 + rng() * 4.2,
  speedY: -9 - rng() * 20,
  speedX: (rng() - 0.5) * 12,
  phase: rng() * Math.PI * 2,
  freq: 1.4 + rng() * 3.0,
  isStar: rng() > 0.55
}));

const BOKEH = Array.from({ length: 24 }, () => ({
  x: rng() * CANVAS_W,
  y: rng() * CANVAS_H,
  r: 28 + rng() * 82,
  speedY: -5 - rng() * 13,
  speedX: (rng() - 0.5) * 10,
  phase: rng() * Math.PI * 2,
  alpha: 0.08 + rng() * 0.14
}));

const LANTERNS = Array.from({ length: 18 }, () => ({
  x: rng() * CANVAS_W,
  y: rng() * CANVAS_H,
  size: 16 + rng() * 24,
  speedY: -22 - rng() * 28,
  phase: rng() * Math.PI * 2,
  alpha: 0.5 + rng() * 0.45
}));

const SNOW = Array.from({ length: 80 }, () => ({
  x: rng() * CANVAS_W,
  y: rng() * CANVAS_H,
  r: 2 + rng() * 5.5,
  speedY: 28 + rng() * 48,
  speedX: (rng() - 0.5) * 24,
  phase: rng() * Math.PI * 2,
  alpha: 0.45 + rng() * 0.5
}));

export function buildTimeline(project) {
  const slideDur = Number(project.slideDuration) || 7.0;
  const introDur = Number(project.introDuration) || 8.0;
  const segments = [];
  let cursor = 0;

  const baseStyle = STYLES_100.find((s) => s.id === project.styleId) || STYLES_100[0];
  const occasion = project.occasion || 'wedding';
  const lang = project.uiLang || 'km';
  const dict = UI_STRINGS[lang] || UI_STRINGS.km;
  const occPool = getStylesForOccasion(occasion);
  const occDef = OCCASION_DEFAULTS[occasion] || OCCASION_DEFAULTS.wedding;
  const quotes = occDef.quotes;
  const styleMode = project.styleApplyMode || 'all'; // 'all' | 'current' | 'mix'
  const sceneStyles = project.sceneStyles || {};

  // Build ordered mix pool starting right from the user's selected baseStyle
  const mixPool = [baseStyle, ...occPool.filter((s) => s.id !== baseStyle.id)];
  const resolveStyleFor = (segId, mixIndex) => {
    if (styleMode === 'current' && sceneStyles[segId]) {
      return STYLES_100.find((s) => s.id === Number(sceneStyles[segId])) || baseStyle;
    }
    if (styleMode === 'mix') {
      return mixPool[mixIndex % mixPool.length] || baseStyle;
    }
    return baseStyle;
  };

  // 1. Intro Slide
  segments.push({
    id: 'intro',
    type: 'intro',
    label: dict.introLabel || 'Intro',
    start: cursor,
    end: cursor + introDur,
    style: resolveStyleFor('intro', 0),
    photoId: project.photos[0]?.id || null
  });
  cursor += introDur;

  // 2. Highlight Person / Subject 1 Slide
  if (project.groomPhoto) {
    const dur = Math.max(2, Number(project.groomPhoto.duration) || slideDur);
    segments.push({
      id: 'groom',
      type: 'groom',
      label: occDef.person1Role[lang] || occDef.person1Role.km,
      start: cursor,
      end: cursor + dur,
      style: resolveStyleFor('groom', 1),
      photoObj: project.groomPhoto
    });
    cursor += dur;
  }

  // 3. Highlight Bride Slide (always shown in all Wedding modes when bridePhoto exists)
  if (project.bridePhoto) {
    const dur = Math.max(2, Number(project.bridePhoto.duration) || slideDur);
    segments.push({
      id: 'bride',
      type: 'bride',
      label: occDef.person2Role[lang] || occDef.person2Role.km,
      start: cursor,
      end: cursor + dur,
      style: resolveStyleFor('bride', 2),
      photoObj: project.bridePhoto
    });
    cursor += dur;
  }

  // 4. Main Photo Gallery Slides
  const enabledFrames = project.enabledFrames?.length
    ? project.enabledFrames
    : FRAME_TYPES.map((f) => f.id);

  project.photos.forEach((photo, idx) => {
    const dur = Math.max(2, Number(photo.duration) || slideDur);
    const segId = `photo_${idx}`;
    const style = resolveStyleFor(segId, idx + 3);
    const frameOverride = (photo.customFrame && photo.customFrame !== 'auto')
      ? photo.customFrame
      : (project.onePhotoOneStyle
        ? enabledFrames[idx % enabledFrames.length]
        : (project.frameOverride && project.frameOverride !== 'auto' ? project.frameOverride : style.frame));
    const nextPhoto = photo.secondPhoto || project.photos[(idx + 1) % project.photos.length] || photo;
    const thirdPhoto = photo.thirdPhoto || project.photos[(idx + 2) % project.photos.length] || nextPhoto;
    const defaultQuote = quotes[idx % quotes.length];
    const quote = (photo.customQuoteKm || photo.customQuoteEn)
      ? {
          km: photo.customQuoteKm || defaultQuote.km,
          en: photo.customQuoteEn || defaultQuote.en,
          zh: photo.customQuoteKm || defaultQuote.zh
        }
      : defaultQuote;
    const kenBurns = (photo.kenBurns && photo.kenBurns !== 'auto')
      ? photo.kenBurns
      : (project.kenBurnsGlobal || 'auto');

    segments.push({
      id: segId,
      type: 'photo',
      label: `#${idx + 1}`,
      photoIndex: idx,
      start: cursor,
      end: cursor + dur,
      duration: dur,
      style,
      frame: frameOverride,
      kenBurns,
      photoObj: photo,
      secondPhotoObj: nextPhoto,
      thirdPhotoObj: thirdPhoto,
      quote
    });
    cursor += dur;
  });

  // 5. Closing Slide
  const closingDur = Math.max(2, Number(project.closingDuration) || introDur);
  segments.push({
    id: 'closing',
    type: 'closing',
    label: dict.closingLabel || 'Closing',
    start: cursor,
    end: cursor + closingDur,
    style: resolveStyleFor('closing', project.photos.length + 3),
    photoObj: project.closingPhoto || project.photos[project.photos.length - 1] || project.bridePhoto || project.groomPhoto
  });
  cursor += closingDur;

  return { segments, totalDuration: cursor };
}

export function isVideoPath(src) {
  return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(src || '');
}

export class WeddingCanvasEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.renderScale = 1;
    this.imageCache = new Map();
    this.videoCache = new Map();
    this.blurCache = new Map();
    this.lutCache = new Map();
    this.colorCube = null;
    this.colorSig = '';
    this.bypassColor = false;
    this.compareSplit = false;
    this._lutTexDirty = false;
    this._glCanvas = null;
    this._glState = null;
    this.blurScratch = null;
    this._transBufA = null;
    this._transBufB = null;
  }

  setColorCube(cubeData, size = 17, sig = '') {
    this.colorCube = (cubeData && cubeData.length >= size * size * size * 4)
      ? { size, data: cubeData }
      : null;
    this.colorSig = sig || '';
    this._lutTexDirty = true;
    if (this.blurCache) this.blurCache.clear();
  }

  sampleColorCubeRgb(r01, g01, b01) {
    const cube = this.colorCube;
    if (!cube) return [r01, g01, b01];
    const N = cube.size;
    const maxI = N - 1;
    const d = cube.data;
    const rx = clamp(r01) * maxI;
    const gx = clamp(g01) * maxI;
    const bx = clamp(b01) * maxI;
    const ri = Math.min(maxI - 1, Math.floor(rx));
    const gi = Math.min(maxI - 1, Math.floor(gx));
    const bi = Math.min(maxI - 1, Math.floor(bx));
    const rf = rx - ri, gf = gx - gi, bf = bx - bi;
    const s2 = N * N;
    const idx000 = (bi * s2 + gi * N + ri) * 4;
    const idx100 = idx000 + 4;
    const idx010 = idx000 + N * 4;
    const idx110 = idx010 + 4;
    const idx001 = idx000 + s2 * 4;
    const idx101 = idx001 + 4;
    const idx011 = idx001 + N * 4;
    const idx111 = idx011 + 4;
    const out = [r01, g01, b01];
    for (let c = 0; c < 3; c++) {
      const c00 = d[idx000 + c] * (1 - rf) + d[idx100 + c] * rf;
      const c10 = d[idx010 + c] * (1 - rf) + d[idx110 + c] * rf;
      const c01 = d[idx001 + c] * (1 - rf) + d[idx101 + c] * rf;
      const c11 = d[idx011 + c] * (1 - rf) + d[idx111 + c] * rf;
      const c0 = c00 * (1 - gf) + c10 * gf;
      const c1 = c01 * (1 - gf) + c11 * gf;
      out[c] = clamp((c0 * (1 - bf) + c1 * bf) / 255);
    }
    return out;
  }

  gradeHexColor(hex, amount = 0.78) {
    if (this.bypassColor || !this.colorCube || !hex || typeof hex !== 'string') return hex;
    const s = hex.trim();
    const m6 = /^#([0-9a-f]{6})$/i.exec(s);
    if (!m6) return hex;
    const r0 = parseInt(m6[1].slice(0, 2), 16) / 255;
    const g0 = parseInt(m6[1].slice(2, 4), 16) / 255;
    const b0 = parseInt(m6[1].slice(4, 6), 16) / 255;
    const [rg, gg, bg] = this.sampleColorCubeRgb(r0, g0, b0);
    const rr = Math.round(clamp(lerp(r0, rg, amount)) * 255);
    const gg2 = Math.round(clamp(lerp(g0, gg, amount)) * 255);
    const bb = Math.round(clamp(lerp(b0, bg, amount)) * 255);
    return `#${rr.toString(16).padStart(2, '0')}${gg2.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`;
  }

  _ensureWebGLGrader() {
    if (typeof document === 'undefined' || !this.colorCube) return null;
    if (this._glState === false) return null;
    if (!this._glState) {
      try {
        const cv = document.createElement('canvas');
        const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
        if (!gl) {
          this._glState = false;
          return null;
        }
        const vsSrc = `
          attribute vec2 aPos;
          varying vec2 vUv;
          void main() {
            vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
            gl_Position = vec4(aPos, 0.0, 1.0);
          }
        `;
        const fsSrc = `
          precision mediump float;
          varying vec2 vUv;
          uniform sampler2D uImg;
          uniform sampler2D uLut;
          uniform float uSize;
          void main() {
            vec4 col = texture2D(uImg, vUv);
            float maxI = uSize - 1.0;
            float sliceB = clamp(col.b, 0.0, 1.0) * maxI;
            float b0 = floor(sliceB);
            float b1 = min(maxI, b0 + 1.0);
            float fb = sliceB - b0;
            float invW = 1.0 / (uSize * uSize);
            float u0 = (b0 * uSize + 0.5 + clamp(col.r, 0.0, 1.0) * maxI) * invW;
            float u1 = (b1 * uSize + 0.5 + clamp(col.r, 0.0, 1.0) * maxI) * invW;
            float v  = (0.5 + clamp(col.g, 0.0, 1.0) * maxI) / uSize;
            vec3 c0 = texture2D(uLut, vec2(u0, v)).rgb;
            vec3 c1 = texture2D(uLut, vec2(u1, v)).rgb;
            gl_FragColor = vec4(mix(c0, c1, fb), col.a);
          }
        `;
        const compile = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader err');
          return sh;
        };
        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link err');

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        const texImg = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texImg);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        const texLut = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texLut);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        gl.useProgram(prog);
        gl.uniform1i(gl.getUniformLocation(prog, 'uImg'), 0);
        gl.uniform1i(gl.getUniformLocation(prog, 'uLut'), 1);

        this._glCanvas = cv;
        this._glState = { gl, prog, texImg, texLut, uSizeLoc: gl.getUniformLocation(prog, 'uSize') };
        this._lutTexDirty = true;
      } catch (_) {
        this._glState = false;
        return null;
      }
    }
    const st = this._glState;
    if (this._lutTexDirty && this.colorCube) {
      const { gl, texLut, prog, uSizeLoc } = st;
      const N = this.colorCube.size;
      const srcData = this.colorCube.data;
      const strip = new Uint8Array(N * N * N * 4);
      for (let g = 0; g < N; g++) {
        for (let b = 0; b < N; b++) {
          for (let r = 0; r < N; r++) {
            const sIdx = (b * N * N + g * N + r) * 4;
            const dIdx = (g * (N * N) + b * N + r) * 4;
            strip[dIdx] = srcData[sIdx];
            strip[dIdx + 1] = srcData[sIdx + 1];
            strip[dIdx + 2] = srcData[sIdx + 2];
            strip[dIdx + 3] = 255;
          }
        }
      }
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texLut);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N * N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, strip);
      gl.uniform1f(uSizeLoc, N);
      this._lutTexDirty = false;
    }
    return st;
  }

  _getGradedVideoCanvas(entry) {
    const video = entry?.video;
    if (!video || !entry.ready || this.bypassColor || !this.colorCube) return video;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const maxDim = this.renderScale > 1.2 ? 1920 : 1280;
    const sc = Math.min(1, maxDim / Math.max(1, vw, vh));
    const gw = Math.max(16, Math.round(vw * sc));
    const gh = Math.max(16, Math.round(vh * sc));
    const curT = Number(video.currentTime || 0).toFixed(3);
    if (
      entry.gradedCanvas &&
      entry.gradedSig === this.colorSig &&
      entry.gradedTime === curT &&
      entry.gradedCanvas.width === gw &&
      entry.gradedCanvas.height === gh
    ) {
      return entry.gradedCanvas;
    }
    if (!entry.gradedCanvas) {
      entry.gradedCanvas = document.createElement('canvas');
      entry.gradedCanvas._isVideoFrame = true;
    }
    const dst = entry.gradedCanvas;
    if (dst.width !== gw || dst.height !== gh) {
      dst.width = gw;
      dst.height = gh;
    }
    const dctx = dst.getContext('2d');

    const glSt = this._ensureWebGLGrader();
    if (glSt && this._glCanvas) {
      const { gl, prog, texImg, texLut } = glSt;
      if (this._glCanvas.width !== gw || this._glCanvas.height !== gh) {
        this._glCanvas.width = gw;
        this._glCanvas.height = gh;
      }
      gl.viewport(0, 0, gw, gh);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texImg);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texLut);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      dctx.clearRect(0, 0, gw, gh);
      dctx.drawImage(this._glCanvas, 0, 0, gw, gh);
    } else {
      // Pure-JS CPU fallback when WebGL is unavailable
      const cpuScale = Math.min(1, 640 / Math.max(1, gw, gh));
      const cw = Math.max(16, Math.round(gw * cpuScale));
      const ch = Math.max(16, Math.round(gh * cpuScale));
      if (dst.width !== cw || dst.height !== ch) {
        dst.width = cw;
        dst.height = ch;
      }
      dctx.drawImage(video, 0, 0, cw, ch);
      const id = dctx.getImageData(0, 0, cw, ch);
      const px = id.data;
      const N = this.colorCube.size;
      const maxI = N - 1;
      const d = this.colorCube.data;
      const s2 = N * N;
      for (let i = 0; i < px.length; i += 4) {
        const rx = (px[i] / 255) * maxI;
        const gx = (px[i + 1] / 255) * maxI;
        const bx = (px[i + 2] / 255) * maxI;
        const ri = Math.min(maxI - 1, rx | 0);
        const gi = Math.min(maxI - 1, gx | 0);
        const bi = Math.min(maxI - 1, bx | 0);
        const rf = rx - ri, gf = gx - gi, bf = bx - bi;
        const idx000 = (bi * s2 + gi * N + ri) * 4;
        const idx100 = idx000 + 4;
        const idx010 = idx000 + N * 4;
        const idx110 = idx010 + 4;
        const idx001 = idx000 + s2 * 4;
        const idx101 = idx001 + 4;
        const idx011 = idx001 + N * 4;
        const idx111 = idx011 + 4;
        for (let c = 0; c < 3; c++) {
          const c00 = d[idx000 + c] * (1 - rf) + d[idx100 + c] * rf;
          const c10 = d[idx010 + c] * (1 - rf) + d[idx110 + c] * rf;
          const c01 = d[idx001 + c] * (1 - rf) + d[idx101 + c] * rf;
          const c11 = d[idx011 + c] * (1 - rf) + d[idx111 + c] * rf;
          const c0 = c00 * (1 - gf) + c10 * gf;
          const c1 = c01 * (1 - gf) + c11 * gf;
          px[i + c] = Math.max(0, Math.min(255, (c0 * (1 - bf) + c1 * bf) | 0));
        }
      }
      dctx.putImageData(id, 0, 0);
    }

    entry.gradedSig = this.colorSig;
    entry.gradedTime = curT;
    return dst;
  }

  setRenderScale(scale = 1) {
    this.renderScale = Math.max(0.25, Number(scale) || 1);
  }

  _ensureTransBuffers(W, H) {
    if (typeof document === 'undefined') return false;
    const pw = Math.max(1, Math.round(W * this.renderScale));
    const ph = Math.max(1, Math.round(H * this.renderScale));
    if (!this._transBufA) {
      this._transBufA = document.createElement('canvas');
      this._transBufB = document.createElement('canvas');
    }
    if (this._transBufA.width !== pw || this._transBufA.height !== ph) {
      this._transBufA.width = pw;
      this._transBufA.height = ph;
    }
    if (this._transBufB.width !== pw || this._transBufB.height !== ph) {
      this._transBufB.width = pw;
      this._transBufB.height = ph;
    }
    return true;
  }

  get W() { return Math.round((this.canvas.width || CANVAS_W) / this.renderScale); }
  get H() { return Math.round((this.canvas.height || CANVAS_H) / this.renderScale); }

  pauseAllVideos() {
    for (const entry of this.videoCache.values()) {
      if (entry.video && !entry.video.paused) {
        try { entry.video.pause(); } catch (_) {}
      }
    }
  }

  getImage(src) {
    if (!src) return null;
    if (isVideoPath(src)) {
      return this.getVideo(src);
    }
    if (!this.bypassColor && this.lutCache && this.lutCache.has(src)) {
      return this.lutCache.get(src);
    }
    if (this.imageCache.has(src)) {
      const entry = this.imageCache.get(src);
      return entry.loaded ? entry.img : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const entry = { img, loaded: false };
    img.onload = () => { entry.loaded = true; };
    img.src = src;
    this.imageCache.set(src, entry);
    return null;
  }

  getVideo(src) {
    if (!src) return null;
    if (this.videoCache.has(src)) {
      const entry = this.videoCache.get(src);
      if (!entry.ready) return null;
      return (!this.bypassColor && this.colorCube) ? this._getGradedVideoCanvas(entry) : entry.video;
    }
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    const entry = { video, ready: false };
    video.addEventListener('loadeddata', () => { entry.ready = true; });
    video.src = src;
    video.load();
    this.videoCache.set(src, entry);
    return null;
  }

  async preloadImages(urls) {
    const unique = [...new Set(urls.filter(Boolean))];
    await Promise.all(unique.map((src) => new Promise((resolve) => {
      if (isVideoPath(src)) {
        if (this.videoCache.has(src) && this.videoCache.get(src).ready) return resolve();
        const video = document.createElement('video');
        video.crossOrigin = 'anonymous';
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.preload = 'auto';
        const entry = { video, ready: false };
        const done = () => { entry.ready = true; resolve(); };
        video.addEventListener('loadeddata', done, { once: true });
        video.addEventListener('error', () => resolve(), { once: true });
        video.src = src;
        video.load();
        this.videoCache.set(src, entry);
        return;
      }
      if (this.imageCache.has(src) && this.imageCache.get(src).loaded) return resolve();
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const entry = { img, loaded: false };
      img.onload = () => { entry.loaded = true; resolve(); };
      img.onerror = () => resolve();
      img.src = src;
      this.imageCache.set(src, entry);
    })));
  }

  /**
   * Smooth S-curve Auto-Ducking envelope for background music & video clip audio.
   * Returns { bgMultiplier: 0.18..1.0, videoMultiplier: 0.0..1.0, wantLiveVideoSound: boolean }
   */
  computeAudioDuckingAtTime(timeline, t, exactSeek = false, isPlaying = false) {
    const smooth = (u) => {
      const c = clamp(u);
      return c * c * (3 - 2 * c);
    };
    const duckFloor = 0.18;
    const rampDownPre = 0.55;  // start gently lowering bg music 0.55s before video clip
    const rampDownIn = 0.45;   // finish lowering 0.45s into video clip (total 1.0s smooth fade-down)
    const rampUpPre = 0.25;    // start gently rising 0.25s before video clip ends
    const rampUpPost = 0.90;   // finish rising 0.90s after video clip ends (total 1.15s smooth fade-up)

    let minBgMult = 1.0;
    let activeVideoMult = 0.0;
    const segs = timeline?.segments || [];
    const curSeg = segs.find((s) => t >= s.start && t < s.end) || segs[segs.length - 1];

    for (const s of segs) {
      if (!s?.photoObj?.playVideoSound || !isVideoPath(s.photoObj?.src)) continue;
      const st = s.start;
      const en = s.end;
      const dur = Math.max(0.5, en - st);

      if (t >= st - rampDownPre && t <= en + rampUpPost) {
        let duckAmt = 1.0; // 1.0 = fully ducked, 0.0 = normal music
        if (t < st + rampDownIn) {
          duckAmt = smooth((t - (st - rampDownPre)) / (rampDownPre + rampDownIn));
        } else if (t > en - rampUpPre) {
          duckAmt = 1.0 - smooth((t - (en - rampUpPre)) / (rampUpPre + rampUpPost));
        }
        const bgMult = 1.0 - duckAmt * (1.0 - duckFloor);
        if (bgMult < minBgMult) minBgMult = bgMult;
      }

      if (s === curSeg) {
        const vidFadeIn = Math.min(0.55, dur * 0.22);
        const vidFadeOut = Math.min(0.55, dur * 0.22);
        const lt = t - st;
        const rem = en - t;
        const inGain = smooth(lt / Math.max(0.1, vidFadeIn));
        const outGain = smooth(rem / Math.max(0.1, vidFadeOut));
        activeVideoMult = Math.min(inGain, outGain);
      }
    }

    const wantLiveVideoSound = !exactSeek && isPlaying && Boolean(curSeg?.photoObj?.playVideoSound) && isVideoPath(curSeg?.photoObj?.src);
    return {
      bgMultiplier: minBgMult,
      videoMultiplier: activeVideoMult,
      wantLiveVideoSound
    };
  }

  async syncVideosAtTime(project, timeline, t, exactSeek = false, isPlaying = false) {
    const seg = timeline.segments.find((s) => t >= s.start && t < s.end) || timeline.segments[timeline.segments.length - 1];
    if (!seg) return { bgMultiplier: 1.0, videoMultiplier: 0.0, wantLiveVideoSound: false };
    const lt = Math.max(0, t - seg.start);
    const activeVideoLt = new Map();
    for (const s of [seg.photoObj?.src, seg.secondPhotoObj?.src, seg.thirdPhotoObj?.src]) {
      if (isVideoPath(s)) activeVideoLt.set(s, lt);
    }
    const overlays = Array.isArray(project?.overlays) ? project.overlays : [];
    for (const ov of overlays) {
      if (ov?.type === 'video' && isVideoPath(ov.src)) {
        const st = Number(ov.start) || 0;
        const dur = Math.max(0.4, Number(ov.duration) || 4);
        if (t >= st && t <= st + dur) {
          activeVideoLt.set(ov.src, Math.max(0, t - st));
        }
      }
    }
    const duckState = this.computeAudioDuckingAtTime(timeline, t, exactSeek, isPlaying);

    for (const [src, entry] of this.videoCache.entries()) {
      if (!entry || !entry.ready) continue;
      const v = entry.video;
      if (!activeVideoLt.has(src)) {
        v.muted = true;
        v.volume = 0;
        if (!v.paused) {
          try { v.pause(); } catch (_) {}
        }
        continue;
      }
      const isMainSoundVid = duckState.wantLiveVideoSound && src === seg.photoObj?.src;
      v.muted = !isMainSoundVid;
      v.volume = isMainSoundVid ? clamp(duckState.videoMultiplier) : 0;
      const dur = isFinite(v.duration) && v.duration > 0.2 ? v.duration : 10;
      const target = Math.min(Math.max(0, dur - 0.04), activeVideoLt.get(src) % dur);
      if (exactSeek) {
        if (!v.paused) {
          try { v.pause(); } catch (_) {}
        }
        if (v.readyState >= 1 && Math.abs(v.currentTime - target) > 0.025) {
          await new Promise((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              resolve();
            };
            v.addEventListener('seeked', finish, { once: true });
            v.currentTime = target;
            setTimeout(finish, 75);
          });
        }
      } else if (isPlaying) {
        if (Math.abs(v.currentTime - target) > 0.25) {
          v.currentTime = target;
        }
        if (v.paused) {
          v.play().catch(() => {});
        }
      } else {
        if (!v.paused) {
          try { v.pause(); } catch (_) {}
        }
        if (Math.abs(v.currentTime - target) > 0.04) {
          v.currentTime = target;
        }
      }
    }
    return duckState;
  }

  drawImageCover(media, x, y, w, h, zoom = 1.0, panX = 0, panY = 0, crop = null) {
    if (!media) return;
    const mw = media.videoWidth || media.width;
    const mh = media.videoHeight || media.height;
    if (!mw || !mh) return;
    const cZoom = crop?.zoom ?? 1.0;
    const cPanX = crop?.panX ?? 0; // -1..1
    const cPanY = crop?.panY ?? 0; // -1..1
    const totalZoom = zoom * cZoom;

    const imgAspect = mw / mh;
    const boxAspect = w / h;
    let drawW, drawH;
    if (imgAspect > boxAspect) {
      drawH = h * totalZoom;
      drawW = drawH * imgAspect;
    } else {
      drawW = w * totalZoom;
      drawH = drawW / imgAspect;
    }
    let dx = x + (w - drawW) * 0.5 + panX + cPanX * w * 0.35;
    let dy = y + (h - drawH) * 0.32 + panY + cPanY * h * 0.35;
    // Clamp edges so the photo ALWAYS fills 100% of the frame with zero empty gaps
    if (drawW >= w) dx = Math.min(x, Math.max(x + w - drawW, dx));
    if (drawH >= h) dy = Math.min(y, Math.max(y + h - drawH, dy));
    this.ctx.drawImage(media, dx, dy, drawW, drawH);
  }

  drawStarSparkle(x, y, r, alpha = 1, color = '#fff7d6') {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0);
    ctx.quadraticCurveTo(r * 0.14, r * 0.14, 0, r);
    ctx.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0);
    ctx.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawBlossom(x, y, radius, rot = 0, color1 = '#ffd1e3', color2 = '#e887b0') {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 5);
      const pg = ctx.createRadialGradient(0, -radius * 0.4, radius * 0.05, 0, -radius * 0.55, radius * 0.65);
      pg.addColorStop(0, '#fff7fa');
      pg.addColorStop(0.55, color1);
      pg.addColorStop(1, color2);
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-radius * 0.45, -radius * 0.35, -radius * 0.38, -radius * 1.05, 0, -radius * 0.92);
      ctx.bezierCurveTo(radius * 0.38, -radius * 1.05, radius * 0.45, -radius * 0.35, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#f5c242';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawLeaf(x, y, size, rot, color = '#e8c05a', alpha = 1) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.translate(x, y);
    ctx.rotate(rot);
    const g = ctx.createLinearGradient(-size, 0, size, 0);
    g.addColorStop(0, '#9e6d10');
    g.addColorStop(0.5, '#ffe899');
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(0, -size * 0.55, size, 0);
    ctx.quadraticCurveTo(0, size * 0.55, -size, 0);
    ctx.fill();
    ctx.restore();
  }

  drawGoldText(text, x, y, font, t, opts = {}) {
    const ctx = this.ctx;
    const { align = 'center', scale = 1, alpha = 1, palette = 'gold', sweep = true, lightBg = false, maxWidth = 0 } = opts;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.translate(x, y);
    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';

    const textW = ctx.measureText(text).width;
    const fitScale = (maxWidth > 0 && textW > maxWidth) ? (maxWidth / textW) : 1;
    const finalScale = scale * fitScale;
    ctx.scale(finalScale, finalScale);
    const fontSize = parseInt(font.match(/(\d+)px/)?.[1] || '64', 10);

    // Drop shadow
    ctx.save();
    ctx.shadowColor = lightBg ? 'rgba(60,30,10,0.38)' : 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = lightBg ? 14 : 24;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = palette === 'silver' ? '#1c2b4a' : '#3d2200';
    ctx.fillText(text, 0, 4);
    ctx.restore();

    // 3D bevel
    ctx.fillStyle = palette === 'silver' ? '#4a6085' : '#6e4500';
    ctx.fillText(text, 0, 2.5);

    // Metallic gradient
    const grad = ctx.createLinearGradient(0, -fontSize * 0.65, 0, fontSize * 0.55);
    if (palette === 'silver') {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, '#dcecff');
      grad.addColorStop(0.6, '#9ebee8');
      grad.addColorStop(1, '#6c8bb8');
    } else if (palette === 'rose') {
      grad.addColorStop(0, '#fff7ed');
      grad.addColorStop(0.32, '#ffd6b0');
      grad.addColorStop(0.58, '#de8a62');
      grad.addColorStop(0.82, '#ffe4c9');
      grad.addColorStop(1, '#994e2c');
    } else {
      grad.addColorStop(0, '#fffce0');
      grad.addColorStop(0.28, '#ffe17d');
      grad.addColorStop(0.52, '#d49b1a');
      grad.addColorStop(0.76, '#fff0a8');
      grad.addColorStop(1, '#9c6900');
    }

    ctx.lineWidth = Math.max(2, fontSize * 0.045);
    ctx.strokeStyle = palette === 'silver' ? 'rgba(35,55,90,0.8)' : 'rgba(85,48,0,0.82)';
    ctx.lineJoin = 'round';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = grad;
    ctx.fillText(text, 0, 0);

    // Animated Light Sweep
    if (sweep) {
      const cycle = (t * 0.55) % 2.6;
      if (cycle < 1.2) {
        const p = cycle / 1.2;
        const startX = align === 'center' ? -textW / 2 : (align === 'left' ? 0 : -textW);
        const sx = startX + lerp(-100, textW + 100, p);
        const sg = ctx.createLinearGradient(sx - 80, -fontSize, sx + 80, fontSize);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.45, 'rgba(255,255,240,0.12)');
        sg.addColorStop(0.5, 'rgba(255,255,255,0.85)');
        sg.addColorStop(0.55, 'rgba(255,255,240,0.12)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillText(text, 0, 0);
      }
    }
    ctx.restore();
  }

  drawSubText(text, x, y, font, color, alpha = 1, align = 'center', shadow = true, maxWidth = 0) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if (shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
    }
    ctx.fillStyle = color;
    const tw = ctx.measureText(text).width;
    if (maxWidth > 0 && tw > maxWidth) {
      const s = maxWidth / tw;
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.fillText(text, 0, 0);
    } else {
      ctx.fillText(text, x, y);
    }
    ctx.restore();
  }

  drawDivider(x, y, width, color, alpha = 1) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.translate(x, y);
    const half = width / 2;
    const g = ctx.createLinearGradient(-half, 0, half, 0);
    g.addColorStop(0, 'rgba(245,210,122,0)');
    g.addColorStop(0.25, color);
    g.addColorStop(0.5, '#fff7d6');
    g.addColorStop(0.75, color);
    g.addColorStop(1, 'rgba(245,210,122,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-half, 0); ctx.lineTo(-18, 0);
    ctx.moveTo(18, 0); ctx.lineTo(half, 0);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(9, 0); ctx.lineTo(0, 8); ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawCorners(type, color, color2, alpha = 1) {
    if (type === 'none') return;
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const pad = W < H ? 32 : 42;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    const corners = [
      [pad, pad, 1, 1],
      [W - pad, pad, -1, 1],
      [pad, H - pad, 1, -1],
      [W - pad, H - pad, -1, -1]
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      ctx.strokeStyle = color;
      if (type === 'kbach') {
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 140); ctx.lineTo(0, 0); ctx.lineTo(180, 0); ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(14, 115); ctx.lineTo(14, 14); ctx.lineTo(148, 14); ctx.stroke();
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(14, 72);
        ctx.bezierCurveTo(38, 62, 52, 40, 42, 22);
        ctx.bezierCurveTo(68, 32, 95, 22, 115, 14);
        ctx.stroke();
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath(); ctx.moveTo(28, 18); ctx.lineTo(38, 28); ctx.lineTo(28, 38); ctx.lineTo(18, 28); ctx.closePath(); ctx.fill();
      } else if (type === 'artdeco') {
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(0, 120); ctx.lineTo(0, 0); ctx.lineTo(160, 0); ctx.stroke();
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(16, 95); ctx.lineTo(16, 16); ctx.lineTo(125, 16); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 32); ctx.lineTo(32, 0); ctx.stroke();
      } else if (type === 'floral') {
        this.drawLeaf(44, 16, 22, 0.25, color, 0.85);
        this.drawLeaf(16, 44, 22, 1.3, color, 0.85);
        this.drawBlossom(24, 24, 26, 0.2, '#ffe0ec', color2);
      } else if (type === 'minimal') {
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(0, 75); ctx.lineTo(0, 0); ctx.lineTo(95, 0); ctx.stroke();
      } else if (type === 'kbachDouble') {
        ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(0, 155); ctx.lineTo(0, 0); ctx.lineTo(195, 0); ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(10, 130); ctx.lineTo(10, 10); ctx.lineTo(165, 10); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(20, 105); ctx.lineTo(20, 20); ctx.lineTo(135, 20); ctx.stroke();
        ctx.fillStyle = color2 || '#fff3c4';
        ctx.beginPath(); ctx.arc(34, 34, 6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(52, 26); ctx.lineTo(64, 34); ctx.lineTo(52, 42); ctx.lineTo(40, 34); ctx.closePath(); ctx.fill();
      } else if (type === 'lotusCorner') {
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(0, 110); ctx.lineTo(0, 0); ctx.lineTo(135, 0); ctx.stroke();
        ctx.save();
        ctx.translate(36, 36);
        ctx.rotate(-Math.PI / 4);
        ctx.fillStyle = color2 || '#ffd6ea';
        for (let i = -2; i <= 2; i++) {
          ctx.save();
          ctx.rotate(i * 0.28);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(10, -18, 0, -34); ctx.quadraticCurveTo(-10, -18, 0, 0); ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      } else if (type === 'heartCorner') {
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(0, 110); ctx.lineTo(0, 0); ctx.lineTo(130, 0); ctx.stroke();
        ctx.fillStyle = color2 || '#ff85b8';
        ctx.save();
        ctx.translate(32, 32);
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.bezierCurveTo(-18, -4, -18, -20, 0, -10);
        ctx.bezierCurveTo(18, -20, 18, -4, 0, 12);
        ctx.fill();
        ctx.restore();
      } else if (type === 'diamondLux') {
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(0, 130); ctx.lineTo(0, 0); ctx.lineTo(160, 0); ctx.stroke();
        ctx.fillStyle = color2 || '#ffffff';
        for (const [dx, dy, sz] of [[24, 24, 12], [54, 14, 7], [14, 54, 7]]) {
          ctx.beginPath(); ctx.moveTo(dx, dy - sz); ctx.lineTo(dx + sz, dy); ctx.lineTo(dx, dy + sz); ctx.lineTo(dx - sz, dy); ctx.closePath(); ctx.fill();
        }
      } else if (type === 'vineScroll') {
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(6, 135);
        ctx.bezierCurveTo(10, 85, 45, 70, 32, 38);
        ctx.bezierCurveTo(55, 48, 85, 16, 150, 8);
        ctx.stroke();
        this.drawLeaf(24, 88, 18, -0.5, color2 || color, 0.9);
        this.drawLeaf(92, 22, 18, 0.3, color2 || color, 0.9);
      } else if (type === 'laceFiligree') {
        ctx.lineWidth = 1.6;
        for (let r = 24; r <= 96; r += 24) {
          ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI / 2); ctx.stroke();
        }
        ctx.beginPath(); ctx.moveTo(0, 120); ctx.lineTo(0, 0); ctx.lineTo(140, 0); ctx.stroke();
      } else if (type === 'chineseKnot') {
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(0, 110); ctx.lineTo(0, 0); ctx.lineTo(130, 0);
        ctx.moveTo(16, 90); ctx.lineTo(16, 16); ctx.lineTo(105, 16);
        ctx.moveTo(16, 52); ctx.lineTo(44, 52); ctx.lineTo(44, 28); ctx.lineTo(28, 28);
        ctx.stroke();
      } else if (type === 'starburst') {
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 95); ctx.lineTo(0, 0); ctx.lineTo(115, 0); ctx.stroke();
        this.drawStarSparkle(32, 32, 18, 0.95, color2 || '#fff7cc');
        this.drawStarSparkle(68, 18, 10, 0.8, color);
        this.drawStarSparkle(18, 68, 10, 0.8, color);
      } else if (type === 'ribbonBow') {
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(0, 115); ctx.lineTo(0, 0); ctx.lineTo(140, 0); ctx.stroke();
        ctx.fillStyle = color2 || color;
        ctx.beginPath(); ctx.ellipse(24, 34, 16, 8, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(42, 20, 16, 8, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(30, 26, 6, 0, Math.PI * 2); ctx.fill();
      } else if (type === 'royalArch') {
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 140); ctx.lineTo(0, 42); ctx.quadraticCurveTo(0, 0, 42, 0); ctx.lineTo(165, 0); ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(14, 118); ctx.lineTo(14, 46); ctx.quadraticCurveTo(14, 14, 46, 14); ctx.lineTo(140, 14); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  getBlurredBackdrop(media) {
    if (!media) return null;
    const isVid = (typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement) || Boolean(media._isVideoFrame);
    const cacheKey = media._cacheKey || media.src || '';
    if (!isVid && cacheKey && this.blurCache.has(cacheKey)) {
      return this.blurCache.get(cacheKey);
    }
    const bw = isVid ? 320 : 480;
    const bh = isVid ? 180 : 270;
    let c;
    if (isVid) {
      if (!this.blurScratch) {
        this.blurScratch = document.createElement('canvas');
        this.blurScratch.width = bw;
        this.blurScratch.height = bh;
      }
      c = this.blurScratch;
    } else {
      c = document.createElement('canvas');
      c.width = bw;
      c.height = bh;
    }
    const bctx = c.getContext('2d');
    const mw = media.videoWidth || media.width;
    const mh = media.videoHeight || media.height;
    if (!mw || !mh) return null;
    const imgA = mw / mh;
    const boxA = bw / bh;
    let dw, dh;
    if (imgA > boxA) { dh = bh; dw = dh * imgA; }
    else { dw = bw; dh = dw / imgA; }
    const dx = (bw - dw) * 0.5;
    const dy = (bh - dh) * 0.32;
    bctx.clearRect(0, 0, bw, bh);
    bctx.filter = isVid ? 'blur(6px)' : 'blur(8px)';
    bctx.drawImage(media, dx, dy, dw, dh);
    bctx.filter = 'none';
    if (!isVid && cacheKey) {
      if (this.blurCache.size > 60) {
        const firstKey = this.blurCache.keys().next().value;
        this.blurCache.delete(firstKey);
      }
      this.blurCache.set(cacheKey, c);
    }
    return c;
  }

  drawBackdrop(style, bgImg, lt) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const maxD = Math.max(W, H);
    const bg = ctx.createRadialGradient(W / 2, H * 0.45, 80, W / 2, H / 2, maxD * 0.8);
    bg.addColorStop(0, this.gradeHexColor(style.bg[0], 0.82));
    bg.addColorStop(0.55, this.gradeHexColor(style.bg[1], 0.82));
    bg.addColorStop(1, this.gradeHexColor(style.bg[2], 0.82));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle soft-focus photo glow behind dark themes (cached offscreen blur, cover-fitted for 16:9 & 9:16)
    if (bgImg && !style.lightBg) {
      const blurred = this.getBlurredBackdrop(bgImg);
      if (blurred) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        const zoom = 1.08 + lt * 0.012;
        const scale = Math.max(W / blurred.width, H / blurred.height) * zoom;
        const dw = blurred.width * scale;
        const dh = blurred.height * scale;
        ctx.drawImage(blurred, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
        ctx.restore();
      }
    }
  }

  drawParticles(mode, style, t, occasion = 'wedding', opts = null) {
    if (mode === 'none') return;
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const eff = mode === 'auto' ? style.particles : mode;

    const pColor = (opts?.color && opts.color !== 'auto') ? opts.color : null;
    const colorWithAlpha = (col, a) => {
      const al = clamp(a).toFixed(3);
      if (!col) return `rgba(255,225,150,${al})`;
      const s = String(col).trim();
      if (/^#[0-9a-f]{6}$/i.test(s)) {
        const r = parseInt(s.slice(1, 3), 16), g = parseInt(s.slice(3, 5), 16), b = parseInt(s.slice(5, 7), 16);
        return `rgba(${r},${g},${b},${al})`;
      }
      if (/^#[0-9a-f]{3}$/i.test(s)) {
        const r = parseInt(s[1] + s[1], 16), g = parseInt(s[2] + s[2], 16), b = parseInt(s[3] + s[3], 16);
        return `rgba(${r},${g},${b},${al})`;
      }
      return s;
    };
    const pSize = Math.max(0.4, Math.min(2.5, Number(opts?.size) || 1.0));
    const pSpeed = Math.max(0.15, Math.min(3.0, Number(opts?.speed) || 1.0));
    const pDensity = Math.max(0.2, Math.min(2.5, Number(opts?.density) || 1.0));
    const pMotion = opts?.motion || 'default';
    const mt = t * pSpeed;

    const getCount = (base) => Math.max(2, Math.round(base * pDensity));
    const pickItem = (arr, i) => {
      const base = arr[i % arr.length];
      if (i < arr.length) return base;
      const tier = Math.floor(i / arr.length);
      return {
        ...base,
        x: (base.x + tier * 317 + i * 97) % CANVAS_W,
        y: (base.y + tier * 223 + i * 73) % CANVAS_H,
        phase: base.phase + tier * 1.9 + i * 0.37
      };
    };

    const wrap = (v, span, pad) => ((v % (span + pad * 2)) + (span + pad * 2)) % (span + pad * 2) - pad;
    const computePos = (defX, defY, baseX, baseY, phase, speedMag, padX = 80, padY = 80) => {
      if (pMotion === 'default') return [defX, defY];
      const bx = (baseX / CANVAS_W) * W;
      const by = (baseY / CANVAS_H) * H;
      const spd = Math.max(18, Math.abs(speedMag));
      if (pMotion === 'floatUp') {
        return [
          wrap(bx + Math.sin(mt * 1.1 + phase) * 44, W, padX),
          wrap(by - spd * mt, H, padY)
        ];
      }
      if (pMotion === 'fallDown') {
        return [
          wrap(bx + Math.sin(mt * 1.1 + phase) * 44, W, padX),
          wrap(by + spd * mt, H, padY)
        ];
      }
      if (pMotion === 'driftRight') {
        return [
          wrap(bx + spd * 1.4 * mt, W, padX),
          wrap(by + Math.sin(mt * 1.3 + phase) * 48, H, padY)
        ];
      }
      if (pMotion === 'driftLeft') {
        return [
          wrap(bx - spd * 1.4 * mt, W, padX),
          wrap(by + Math.sin(mt * 1.3 + phase) * 48, H, padY)
        ];
      }
      if (pMotion === 'swirl') {
        const radX = (0.14 + ((phase * 0.27) % 0.38)) * W;
        const radY = (0.14 + ((phase * 0.31) % 0.38)) * H;
        const ang = phase + mt * (0.35 + (spd / 140));
        return [
          W * 0.5 + Math.cos(ang) * radX,
          H * 0.5 + Math.sin(ang) * radY
        ];
      }
      // twinkle / hover sway
      return [
        bx + Math.sin(mt * 1.2 + phase) * 34,
        by + Math.cos(mt * 0.9 + phase * 1.3) * 26
      ];
    };

    if (eff === 'weddingRings') {
      const count = getCount(14);
      for (let i = 0; i < count; i++) {
        const l = pickItem(LANTERNS, i);
        const dx = wrap(l.x + Math.sin(mt * 0.7 + l.phase) * 48, W, 60);
        const dy = wrap(l.y * (H / CANVAS_H) + l.speedY * 1.15 * mt, H, 80);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, l.speedY * 1.15, 60, 80);
        const sc = (0.55 + (i % 3) * 0.22) * pSize;
        ctx.save();
        ctx.globalAlpha = l.alpha * 0.85;
        ctx.translate(x, y);
        ctx.rotate(Math.sin(mt * 1.1 + l.phase) * 0.25);
        ctx.scale(sc, sc);
        const rg = ctx.createLinearGradient(-32, -24, 32, 24);
        if (pColor) {
          rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.45, pColor); rg.addColorStop(1, pColor);
        } else {
          rg.addColorStop(0, '#fff9d6'); rg.addColorStop(0.45, '#f5c74c'); rg.addColorStop(1, '#a67208');
        }
        ctx.strokeStyle = rg; ctx.lineWidth = 6.5;
        ctx.beginPath(); ctx.ellipse(-13, 3, 22, 16, -0.25, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(14, -2, 22, 16, 0.25, 0, Math.PI * 2); ctx.stroke();
        this.drawStarSparkle(26, -16, 13 + Math.sin(mt * 5 + i) * 3, 0.95, '#ffffff');
        ctx.restore();
      }
      return;
    }

    if (eff === 'butterflies') {
      const count = getCount(16);
      for (let i = 0; i < count; i++) {
        const l = pickItem(LANTERNS, i);
        const dx = wrap(l.x + mt * (28 + (i % 4) * 10) + Math.sin(mt * 1.4 + l.phase) * 55, W, 80);
        const dy = wrap(l.y * (H / CANVAS_H) + Math.sin(mt * 1.8 + l.phase * 2) * 42 + l.speedY * 0.55 * mt, H, 70);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, 36, 80, 70);
        const flap = 0.28 + Math.abs(Math.sin(mt * 8.5 + l.phase)) * 0.72;
        const s = (14 + (i % 3) * 6) * pSize;
        ctx.save();
        ctx.globalAlpha = 0.88;
        ctx.translate(x, y);
        ctx.rotate(-0.2 + Math.sin(mt * 2 + l.phase) * 0.2);
        const bg = ctx.createLinearGradient(-s, -s, s, s);
        if (pColor) {
          bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.5, pColor); bg.addColorStop(1, pColor);
        } else {
          bg.addColorStop(0, '#fff6cc'); bg.addColorStop(0.5, i % 2 === 0 ? '#f5c95b' : '#ffb3cf'); bg.addColorStop(1, '#c48619');
        }
        ctx.fillStyle = bg;
        for (const dir of [-1, 1]) {
          ctx.save(); ctx.scale(dir * flap, 1);
          ctx.beginPath(); ctx.ellipse(s * 0.65, -s * 0.35, s * 0.85, s * 0.55, -0.35, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.42, s * 0.58, s * 0.42, 0.35, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
      return;
    }

    if (eff === 'lotusFloat') {
      const count = getCount(14);
      for (let i = 0; i < count; i++) {
        const l = pickItem(LANTERNS, i);
        const dx = wrap(l.x + Math.sin(mt * 0.65 + l.phase) * 40, W, 70);
        const dy = wrap(l.y * (H / CANVAS_H) + l.speedY * 0.9 * mt, H, 80);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, l.speedY * 0.9, 70, 80);
        const r = (18 + (i % 3) * 7) * pSize;
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.translate(x, y);
        ctx.rotate(Math.sin(mt * 0.9 + l.phase) * 0.18);
        for (let p = -2; p <= 2; p++) {
          ctx.save(); ctx.rotate(p * 0.36);
          const lg = ctx.createLinearGradient(0, -r * 1.4, 0, 0);
          if (pColor) {
            lg.addColorStop(0, '#ffffff'); lg.addColorStop(0.55, pColor); lg.addColorStop(1, pColor);
          } else {
            lg.addColorStop(0, '#fff6d6'); lg.addColorStop(0.55, i % 2 === 0 ? '#f5cb62' : '#ffbfd6'); lg.addColorStop(1, '#c4841a');
          }
          ctx.fillStyle = lg;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.55, -r * 0.7, 0, -r * 1.4); ctx.quadraticCurveTo(-r * 0.55, -r * 0.7, 0, 0); ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
      return;
    }

    if (eff === 'goldHearts') {
      const count = getCount(20);
      for (let i = 0; i < count; i++) {
        const l = pickItem(LANTERNS, i);
        const dx = wrap(l.x + Math.sin(mt * 0.95 + l.phase) * 34, W, 60);
        const dy = wrap(l.y * (H / CANVAS_H) + l.speedY * 1.35 * mt, H, 75);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, l.speedY * 1.35, 60, 75);
        const s = (14 + (i % 4) * 5) * pSize;
        ctx.save();
        ctx.globalAlpha = 0.84;
        ctx.translate(x, y);
        ctx.rotate(Math.sin(mt * 1.3 + l.phase) * 0.22);
        const hg = ctx.createLinearGradient(-s, -s, s, s);
        if (pColor) {
          hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.45, pColor); hg.addColorStop(1, pColor);
        } else {
          hg.addColorStop(0, '#fff7cc'); hg.addColorStop(0.45, '#f5c74c'); hg.addColorStop(1, '#b8760b');
        }
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.45);
        ctx.bezierCurveTo(-s * 1.1, -s * 0.35, -s * 0.6, -s * 1.15, 0, -s * 0.42);
        ctx.bezierCurveTo(s * 0.6, -s * 1.15, s * 1.1, -s * 0.35, 0, s * 0.45);
        ctx.fill();
        this.drawStarSparkle(-s * 0.35, -s * 0.48, 8 * pSize, 0.9, '#ffffff');
        ctx.restore();
      }
      return;
    }

    if (eff === 'doves') {
      const count = getCount(10);
      for (let i = 0; i < count; i++) {
        const l = pickItem(LANTERNS, i);
        const dx = wrap(l.x + mt * (55 + (i % 3) * 18), W, 110);
        const dy = wrap(l.y * (H / CANVAS_H) + Math.sin(mt * 1.4 + l.phase) * 32 - mt * 12, H, 80);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, 62, 110, 80);
        const flap = Math.sin(mt * 6.5 + l.phase) * 18;
        const sc = (0.7 + (i % 3) * 0.22) * pSize;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.translate(x, y);
        ctx.scale(sc, sc);
        ctx.fillStyle = pColor || '#ffffff';
        ctx.shadowColor = 'rgba(255,240,200,0.6)'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.ellipse(0, 0, 22, 9, -0.1, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-6, -2); ctx.quadraticCurveTo(-24, -34 + flap, 12, -26 + flap); ctx.quadraticCurveTo(6, -8, 6, -2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-20, 2); ctx.lineTo(-36, -6); ctx.lineTo(-32, 8); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      return;
    }

    if (eff === 'diamonds') {
      const count = getCount(24);
      for (let i = 0; i < count; i++) {
        const l = pickItem(SPARKLES, i);
        const dx = wrap(l.x + Math.sin(mt * 0.8 + l.phase) * 26, W, 0);
        const dy = wrap(l.y * (H / CANVAS_H) + l.speedY * 1.4 * mt, H, 60);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, l.speedY * 1.4, 40, 60);
        const s = (10 + (i % 4) * 5) * pSize;
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(mt * 2.5 + l.phase));
        ctx.save();
        ctx.globalAlpha = tw * 0.9;
        ctx.translate(x, y);
        ctx.rotate(mt * 0.5 + l.phase);
        const dg = ctx.createLinearGradient(-s, -s, s, s);
        if (pColor) {
          dg.addColorStop(0, '#ffffff'); dg.addColorStop(0.5, pColor); dg.addColorStop(1, pColor);
        } else {
          dg.addColorStop(0, '#ffffff'); dg.addColorStop(0.5, '#d6eeff'); dg.addColorStop(1, '#fff3b8');
        }
        ctx.fillStyle = dg;
        ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.72, 0); ctx.closePath(); ctx.fill();
        this.drawStarSparkle(0, -s * 0.5, s * 0.7, tw, '#ffffff');
        ctx.restore();
      }
      return;
    }

    if (eff === 'confetti') {
      const confettiCols = ['#ffd666', '#ff7aa8', '#66d9ff', '#9cff80', '#ff9e66', '#d699ff'];
      const count = getCount(PETALS.length);
      for (let i = 0; i < count; i++) {
        const p = pickItem(PETALS, i);
        const dx = wrap(p.x + p.speedX * 0.45 * mt + Math.sin(mt * 2.1 + p.phase) * 32, W, 70);
        const dy = wrap(p.y * (H / CANVAS_H) + p.speedY * 1.25 * mt, H, 60);
        const [x, y] = computePos(dx, dy, p.x, p.y, p.phase, p.speedY * 1.25, 70, 60);
        const sz = p.size * pSize;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.translate(x, y);
        ctx.rotate(p.phase + mt * p.rotSpeed * 2.2);
        ctx.scale(1, Math.cos(mt * 4 + p.phase));
        ctx.fillStyle = pColor || confettiCols[i % confettiCols.length];
        ctx.fillRect(-sz * 0.48, -sz * 0.25, sz * 0.96, sz * 0.5);
        ctx.restore();
      }
      return;
    }

    if (eff === 'sakura' || eff === 'rosePetals') {
      const isRose = eff === 'rosePetals';
      const count = getCount(PETALS.length);
      for (let i = 0; i < count; i++) {
        const p = pickItem(PETALS, i);
        const dx = wrap(p.x + p.speedX * mt + Math.sin(mt * 1.4 + p.phase) * 34, W, 80);
        const dy = wrap(p.y * (H / CANVAS_H) + p.speedY * mt, H, 60);
        const [x, y] = computePos(dx, dy, p.x, p.y, p.phase, p.speedY, 80, 60);
        const sz = p.size * pSize;
        const flutter = 0.55 + 0.45 * Math.sin(mt * 2.4 + p.phase);
        ctx.save();
        ctx.globalAlpha = p.alpha * 0.9;
        ctx.translate(x, y);
        ctx.rotate(p.phase + mt * p.rotSpeed);
        ctx.scale(1, flutter);
        ctx.fillStyle = pColor || (isRose ? '#d9264d' : `hsl(${p.hue}, 82%, 82%)`);
        ctx.beginPath();
        ctx.moveTo(0, -sz * 0.6);
        ctx.bezierCurveTo(sz * 0.7, -sz * 0.5, sz * 0.6, sz * 0.6, 0, sz * 0.7);
        ctx.bezierCurveTo(-sz * 0.6, sz * 0.6, -sz * 0.7, -sz * 0.5, 0, -sz * 0.6);
        ctx.fill();
        ctx.restore();
      }
    } else if (eff === 'goldLeaves') {
      const count = getCount(38);
      for (let i = 0; i < count; i++) {
        const p = pickItem(PETALS, i);
        const dx = wrap(p.x + p.speedX * mt + Math.sin(mt * 1.1 + p.phase) * 38, W, 80);
        const dy = wrap(p.y * (H / CANVAS_H) + p.speedY * 0.85 * mt, H, 60);
        const [x, y] = computePos(dx, dy, p.x, p.y, p.phase, p.speedY * 0.85, 80, 60);
        this.drawLeaf(x, y, p.size * pSize, p.phase + mt * p.rotSpeed, pColor || style.accent, p.alpha * 0.9);
      }
    } else if (eff === 'snow') {
      const count = getCount(SNOW.length);
      ctx.save();
      for (let i = 0; i < count; i++) {
        const s = pickItem(SNOW, i);
        const dx = wrap(s.x + s.speedX * mt + Math.sin(mt + s.phase) * 20, W, 0);
        const dy = wrap(s.y * (H / CANVAS_H) + s.speedY * mt, H, 0);
        const [x, y] = computePos(dx, dy, s.x, s.y, s.phase, s.speedY, 20, 20);
        ctx.globalAlpha = s.alpha;
        ctx.fillStyle = pColor || '#eef6ff';
        ctx.beginPath(); ctx.arc(x, y, s.r * pSize, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    } else if (eff === 'lanterns') {
      const count = getCount(LANTERNS.length);
      for (let i = 0; i < count; i++) {
        const l = pickItem(LANTERNS, i);
        const dx = wrap(l.x + Math.sin(mt * 0.6 + l.phase) * 35, W, 0);
        const dy = wrap(l.y * (H / CANVAS_H) + l.speedY * mt, H, 80);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, l.speedY, 40, 80);
        const sz = l.size * pSize;
        ctx.save();
        ctx.globalAlpha = l.alpha;
        const g = ctx.createRadialGradient(x, y, 2, x, y, sz * 2.2);
        if (pColor) {
          g.addColorStop(0, pColor);
          g.addColorStop(0.45, colorWithAlpha(pColor, 0.4));
          g.addColorStop(1, colorWithAlpha(pColor, 0));
        } else {
          g.addColorStop(0, 'rgba(255,240,170,0.95)');
          g.addColorStop(0.35, 'rgba(255,165,60,0.45)');
          g.addColorStop(1, 'rgba(255,140,30,0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, sz * 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pColor || '#ffcf70';
        ctx.beginPath(); ctx.roundRect(x - sz * 0.42, y - sz * 0.58, sz * 0.84, sz * 1.1, 6); ctx.fill();
        ctx.restore();
      }
    } else if (eff === 'hearts') {
      const count = getCount(LANTERNS.length);
      for (let i = 0; i < count; i++) {
        const l = pickItem(LANTERNS, i);
        const dx = wrap(l.x + Math.sin(mt * 0.9 + l.phase) * 28, W, 0);
        const dy = wrap(l.y * (H / CANVAS_H) + l.speedY * 1.2 * mt, H, 70);
        const [x, y] = computePos(dx, dy, l.x, l.y, l.phase, l.speedY * 1.2, 40, 70);
        ctx.save();
        ctx.globalAlpha = l.alpha * 0.65;
        ctx.translate(x, y);
        const s = l.size * 0.65 * pSize;
        ctx.fillStyle = pColor || style.accent2;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.35);
        ctx.bezierCurveTo(-s, -s * 0.4, -s * 0.5, -s * 1.1, 0, -s * 0.4);
        ctx.bezierCurveTo(s * 0.5, -s * 1.1, s, -s * 0.4, 0, s * 0.35);
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Sparkles & Bokeh / Fireflies
      const isFirefly = eff === 'fireflies';
      const bCount = getCount(BOKEH.length);
      for (let i = 0; i < bCount; i++) {
        const b = pickItem(BOKEH, i);
        const dx = wrap(b.x + b.speedX * mt, W, 100);
        const dy = wrap(b.y * (H / CANVAS_H) + b.speedY * mt, H, 100);
        const [x, y] = computePos(dx, dy, b.x, b.y, b.phase, b.speedY, 100, 100);
        const br = b.r * pSize;
        const pulse = 0.7 + 0.3 * Math.sin(mt * 1.2 + b.phase);
        const rg = ctx.createRadialGradient(x, y, 0, x, y, br);
        if (pColor) {
          rg.addColorStop(0, colorWithAlpha(pColor, 0.22));
          rg.addColorStop(1, colorWithAlpha(pColor, 0));
        } else {
          rg.addColorStop(0, isFirefly ? `rgba(220,255,140,${(b.alpha * pulse).toFixed(3)})` : `rgba(255,225,150,${(b.alpha * pulse).toFixed(3)})`);
          rg.addColorStop(1, 'rgba(255,225,150,0)');
        }
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(x, y, br, 0, Math.PI * 2); ctx.fill();
      }
      const sCount = getCount(SPARKLES.length);
      for (let i = 0; i < sCount; i++) {
        const s = pickItem(SPARKLES, i);
        const dx = wrap(s.x + s.speedX * mt, W, 0);
        const dy = wrap(s.y * (H / CANVAS_H) + s.speedY * mt, H, 0);
        const [x, y] = computePos(dx, dy, s.x, s.y, s.phase, s.speedY, 20, 20);
        const tw = Math.pow(0.5 + 0.5 * Math.sin(mt * s.freq + s.phase), 2);
        const col = pColor || (isFirefly ? '#e6ff99' : style.accent);
        if (s.isStar && !isFirefly) {
          this.drawStarSparkle(x, y, s.r * 3.1 * pSize, tw * 0.9, col);
        } else {
          ctx.save();
          ctx.globalAlpha = tw * 0.8;
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(x, y, s.r * (isFirefly ? 1.4 : 1) * pSize, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // =========================================================================
  // 32 ORNATE KHMER WEDDING PHOTO FRAME RENDERERS (+ KEN BURNS MOTION)
  // =========================================================================
  drawFramedPhoto(frameType, cx, cy, size, img, crop, style, lt, dur, t, secondImg = null, secondCrop = null, thirdImg = null, thirdCrop = null, kenBurnsMode = 'auto') {
    const ctx = this.ctx;
    const prog = clamp(lt / Math.max(1, dur));
    let zoom = 1.05 + prog * 0.14;
    let panX = Math.sin(t * 0.35) * 12;
    if (kenBurnsMode === 'zoomIn') {
      zoom = 1.02 + prog * 0.22;
      panX = 0;
    } else if (kenBurnsMode === 'zoomOut') {
      zoom = 1.24 - prog * 0.22;
      panX = 0;
    } else if (kenBurnsMode === 'panRight') {
      zoom = 1.14;
      panX = lerp(-26, 26, prog);
    } else if (kenBurnsMode === 'panLeft') {
      zoom = 1.14;
      panX = lerp(26, -26, prog);
    } else if (kenBurnsMode === 'static') {
      zoom = 1.04;
      panX = 0;
    }

    const ringGrad = (x0, y0, x1, y1) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#fff9d6');
      g.addColorStop(0.32, style.accent);
      g.addColorStop(0.55, '#9e6b08');
      g.addColorStop(0.8, '#fff0b3');
      g.addColorStop(1, style.accent);
      return g;
    };

    if (frameType === 'hexagonFloral') {
      const rx = size * 1.25, ry = size * 1.03;
      const hexPts = (radX, radY, rot = 0) =>
        Array.from({ length: 6 }, (_, i) => [cx + Math.cos((i * Math.PI) / 3 + rot) * radX, cy + Math.sin((i * Math.PI) / 3 + rot) * radY]);
      const trace = (pts) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); };
      const pts = hexPts(rx, ry);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 35; ctx.fillStyle = '#000'; trace(pts); ctx.fill();
      ctx.restore();
      ctx.save(); trace(pts); ctx.clip();
      this.drawImageCover(img, cx - rx, cy - ry, rx * 2, ry * 2, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - rx, cy - ry, cx + rx, cy + ry);
      ctx.lineWidth = 6; trace(pts); ctx.stroke();
      ctx.lineWidth = 2; ctx.globalAlpha = 0.8; trace(hexPts(rx + 24, ry + 24, 0.04)); ctx.stroke();
      ctx.globalAlpha = 1;
      const tl = pts[4], br = pts[1];
      this.drawBlossom(tl[0] - 10, tl[1] + 10, 38, t * 0.05, '#ffe0ec', style.accent2);
      this.drawBlossom(tl[0] + 45, tl[1] - 12, 28, -t * 0.05, '#fff0f5', style.accent2);
      this.drawBlossom(br[0] + 10, br[1] - 14, 38, -t * 0.05, '#ffe0ec', style.accent2);
      this.drawBlossom(br[0] - 45, br[1] - 40, 26, t * 0.05, '#fff0f5', style.accent2);
      return;
    }

    if (frameType === 'polaroid3d') {
      const cw = size * 2.25, ch = size * 1.62, pad = 26, padBot = 78;
      ctx.save();
      ctx.translate(cx, cy + Math.sin(lt * 1.1) * 9);
      ctx.rotate(-0.04 + Math.sin(lt * 0.55) * 0.028);
      ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 48; ctx.shadowOffsetX = 18; ctx.shadowOffsetY = 26;
      ctx.fillStyle = '#fcf8ee';
      ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = style.accent; ctx.lineWidth = 3;
      ctx.strokeRect(-cw / 2 + 12, -ch / 2 + 12, cw - 24, ch - 24);
      ctx.save();
      ctx.beginPath(); ctx.rect(-cw / 2 + pad, -ch / 2 + pad, cw - pad * 2, ch - pad - padBot); ctx.clip();
      this.drawImageCover(img, -cw / 2 + pad, -ch / 2 + pad, cw - pad * 2, ch - pad - padBot, zoom, panX, 0, crop);
      ctx.restore();
      this.drawSubText('Forever & Always', 0, ch / 2 - 38, 'italic 30px Georgia, serif', '#6e4e18', 0.9, 'center', false);
      this.drawBlossom(-cw / 2 + 14, -ch / 2 + 16, 32, t * 0.08, '#ffe6ee', style.accent2);
      this.drawBlossom(cw / 2 - 14, ch / 2 - 14, 30, -t * 0.08, '#fff2d6', style.accent);
      ctx.restore();
      return;
    }

    if (frameType === 'khmerArch' || frameType === 'templeLotus') {
      const aw = size * 1.65, ah = size * 1.92;
      const ax = cx - aw / 2, ay = cy - ah / 2;
      const traceArch = (inset = 0) => {
        const x = ax + inset, y = ay + inset, w = aw - inset * 2, h = ah - inset * 2;
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x, y + h * 0.42);
        ctx.quadraticCurveTo(x, y + h * 0.14, cx, y); // Khmer pointed temple arch
        ctx.quadraticCurveTo(x + w, y + h * 0.14, x + w, y + h * 0.42);
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
      };
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 35; ctx.fillStyle = '#000'; traceArch(0); ctx.fill();
      ctx.restore();
      ctx.save(); traceArch(0); ctx.clip();
      this.drawImageCover(img, ax, ay, aw, ah, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(ax, ay, ax + aw, ay + ah);
      ctx.lineWidth = 8; traceArch(0); ctx.stroke();
      ctx.lineWidth = 2; traceArch(-14); ctx.stroke();
      // Lotus spire crown at the pointed peak
      if (frameType === 'templeLotus') {
        ctx.save();
        ctx.translate(cx, ay - 14);
        ctx.fillStyle = ringGrad(-40, -30, 40, 20);
        ctx.beginPath();
        ctx.moveTo(0, -36);
        ctx.bezierCurveTo(22, -10, 34, 10, 0, 18);
        ctx.bezierCurveTo(-34, 10, -22, -10, 0, -36);
        ctx.fill();
        this.drawStarSparkle(0, -40, 18, 0.95, '#fff9d6');
        ctx.restore();
      }
      return;
    }

    if (frameType === 'ovalGold') {
      const rx = size * 0.92, ry = size * 1.15;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
      this.drawImageCover(img, cx - rx, cy - ry, rx * 2, ry * 2, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - rx, cy - ry, cx + rx, cy + ry);
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 3, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 18, ry + 18, 0, 0, Math.PI * 2); ctx.stroke();
      this.drawBlossom(cx - rx * 0.72, cy - ry * 0.72, 30, t * 0.08, '#ffe0ec', style.accent2);
      this.drawBlossom(cx + rx * 0.72, cy + ry * 0.72, 30, -t * 0.08, '#ffe0ec', style.accent2);
      return;
    }

    if (frameType === 'diamondLuxe') {
      const r = size * 1.18;
      const traceD = (rad) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy - rad); ctx.lineTo(cx + rad * 1.08, cy);
        ctx.lineTo(cx, cy + rad); ctx.lineTo(cx - rad * 1.08, cy);
        ctx.closePath();
      };
      ctx.save(); traceD(r); ctx.clip();
      this.drawImageCover(img, cx - r * 1.1, cy - r, r * 2.2, r * 2, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - r, cy - r, cx + r, cy + r);
      ctx.lineWidth = 7; traceD(r); ctx.stroke();
      ctx.lineWidth = 2; traceD(r + 22); ctx.stroke();
      this.drawStarSparkle(cx, cy - r - 22, 18, 0.95, '#fff8d6');
      this.drawStarSparkle(cx, cy + r + 22, 18, 0.95, '#fff8d6');
      return;
    }

    if (frameType === 'heartWreath') {
      const s = size * 1.15;
      const traceHeart = (sc) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy + sc * 0.85);
        ctx.bezierCurveTo(cx - sc * 1.35, cy + sc * 0.15, cx - sc * 1.1, cy - sc * 0.95, cx, cy - sc * 0.35);
        ctx.bezierCurveTo(cx + sc * 1.1, cy - sc * 0.95, cx + sc * 1.35, cy + sc * 0.15, cx, cy + sc * 0.85);
        ctx.closePath();
      };
      ctx.save(); traceHeart(s); ctx.clip();
      this.drawImageCover(img, cx - s * 1.2, cy - s * 0.95, s * 2.4, s * 1.9, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - s, cy - s, cx + s, cy + s);
      ctx.lineWidth = 8; traceHeart(s); ctx.stroke();
      ctx.lineWidth = 2; traceHeart(s + 16); ctx.stroke();
      this.drawBlossom(cx - s * 0.72, cy - s * 0.45, 32, t * 0.08, '#ffd9e8', style.accent2);
      this.drawBlossom(cx + s * 0.72, cy - s * 0.45, 30, -t * 0.08, '#ffd9e8', style.accent2);
      return;
    }

    if (frameType === 'splitCard') {
      const w = size * 2.1, h = size * 1.65;
      const x = cx - w / 2, y = cy - h / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 40;
      ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
      ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      this.drawImageCover(img, x, y, w, h, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(x, y, x + w, y + h);
      ctx.lineWidth = 6; ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 2; ctx.strokeRect(x - 14, y - 14, w + 28, h + 28);
      return;
    }

    // 11. Royal Octagon Crown (ស៊ុមអដ្ឋកោណមកុដមាស)
    if (frameType === 'octagonCrown') {
      const rx = size * 1.16, ry = size * 1.08;
      const octPts = (radX, radY) => Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        return [cx + Math.cos(a) * radX, cy + Math.sin(a) * radY];
      });
      const trace = (pts) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); };
      const pts = octPts(rx, ry);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 35; ctx.fillStyle = '#000'; trace(pts); ctx.fill(); ctx.restore();
      ctx.save(); trace(pts); ctx.clip();
      this.drawImageCover(img, cx - rx, cy - ry, rx * 2, ry * 2, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - rx, cy - ry, cx + rx, cy + ry);
      ctx.lineWidth = 8; trace(pts); ctx.stroke();
      ctx.lineWidth = 2.2; trace(octPts(rx + 20, ry + 20)); ctx.stroke();
      // Royal Khmer crown spire on top
      ctx.save(); ctx.translate(cx, cy - ry - 18); ctx.fillStyle = ringGrad(-45, -35, 45, 20);
      ctx.beginPath();
      ctx.moveTo(-44, 8); ctx.lineTo(-28, -18); ctx.lineTo(-10, -4); ctx.lineTo(0, -34);
      ctx.lineTo(10, -4); ctx.lineTo(28, -18); ctx.lineTo(44, 8); ctx.closePath(); ctx.fill();
      this.drawStarSparkle(0, -38, 16, 0.95, '#fff9d6');
      ctx.restore();
      return;
    }

    // 12. Festive Ribbon Banner Frame (ស៊ុមបូរមាសអបអរ)
    if (frameType === 'ribbonBanner') {
      const w = size * 2.12, h = size * 1.58, r = 28;
      const x = cx - w / 2, y = cy - h / 2;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 36; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip();
      this.drawImageCover(img, x, y, w, h, zoom, panX, 0, crop);
      ctx.restore();
      const g = ringGrad(x, y, x + w, y + h);
      ctx.strokeStyle = g; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
      ctx.lineWidth = 2.2; ctx.setLineDash([12, 8]);
      ctx.beginPath(); ctx.roundRect(x - 14, y - 14, w + 28, h + 28, r + 8); ctx.stroke();
      ctx.setLineDash([]);
      // Festive corner ribbons & sparkles
      this.drawStarSparkle(x + 12, y + 12, 22, 0.95, '#fff6cc');
      this.drawStarSparkle(x + w - 12, y + h - 12, 22, 0.95, '#fff6cc');
      this.drawBlossom(x + w - 10, y + 10, 28, t * 0.1, '#ffe0ec', style.accent2);
      this.drawBlossom(x + 10, y + h - 10, 28, -t * 0.1, '#ffe0ec', style.accent2);
      return;
    }

    // 13. Cinema Filmstrip 3D Frame (ស៊ុមហ្វីលម៍ស៊ីណេម៉ា)
    if (frameType === 'filmstripCinema') {
      const w = size * 2.28, h = size * 1.62;
      ctx.save();
      ctx.translate(cx, cy + Math.sin(lt * 0.9) * 6);
      ctx.rotate(-0.025 + Math.sin(lt * 0.45) * 0.018);
      ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 42;
      ctx.fillStyle = '#121216'; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = ringGrad(-w / 2, -h / 2, w / 2, h / 2); ctx.lineWidth = 4;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      // Sprocket holes top & bottom
      ctx.fillStyle = style.accent;
      const holes = 12;
      for (let i = 0; i < holes; i++) {
        const hx = -w / 2 + 24 + (i * (w - 68)) / (holes - 1);
        ctx.fillRect(hx, -h / 2 + 12, 22, 14);
        ctx.fillRect(hx, h / 2 - 26, 22, 14);
      }
      ctx.save(); ctx.beginPath(); ctx.rect(-w / 2 + 18, -h / 2 + 38, w - 36, h - 76); ctx.clip();
      this.drawImageCover(img, -w / 2 + 18, -h / 2 + 38, w - 36, h - 76, zoom, panX, 0, crop);
      ctx.restore();
      ctx.restore();
      return;
    }

    // 14. Laurel Wreath Crest (ស៊ុមផ្កាឡូរ៉ែលជ័យលាភី)
    if (frameType === 'laurelCrest') {
      const r = size * 0.96;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      this.drawImageCover(img, cx - r, cy - r, r * 2, r * 2, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - r, cy - r, cx + r, cy + r);
      ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, Math.PI * 2); ctx.stroke();
      // Symmetrical golden laurel leaves on left & right arcs
      for (const side of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const ang = Math.PI * 0.5 + side * (0.28 + i * 0.25);
          const lx = cx + Math.cos(ang) * (r + 26);
          const ly = cy + Math.sin(ang) * (r + 26);
          this.drawLeaf(lx, ly, 20, ang + side * 0.95, style.accent, 0.92);
        }
      }
      this.drawStarSparkle(cx, cy - r - 28, 22, 0.98, '#fff7cc');
      return;
    }

    // 15. Wedding Invitation Card Frame (ស៊ុមកាតធៀបការ)
    if (frameType === 'postcardStamp') {
      const w = size * 2.24, h = size * 1.56, pad = 24;
      ctx.save();
      ctx.translate(cx, cy + Math.sin(lt * 1.0) * 7);
      ctx.rotate(0.03 - Math.sin(lt * 0.5) * 0.02);
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 42; ctx.shadowOffsetY = 22;
      ctx.fillStyle = '#faf4e6'; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.shadowColor = 'transparent';
      // Vintage airmail red/blue/gold dashed border
      ctx.strokeStyle = style.accent; ctx.lineWidth = 4; ctx.setLineDash([16, 10]);
      ctx.strokeRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20);
      ctx.setLineDash([]);
      ctx.save(); ctx.beginPath(); ctx.rect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2); ctx.clip();
      this.drawImageCover(img, -w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2, zoom, panX, 0, crop);
      ctx.restore();
      // Decorative postage stamp badge top-right
      ctx.fillStyle = '#fffdf7'; ctx.fillRect(w / 2 - 84, -h / 2 + 16, 64, 74);
      ctx.strokeStyle = style.accent; ctx.lineWidth = 2; ctx.strokeRect(w / 2 - 80, -h / 2 + 20, 56, 66);
      this.drawStarSparkle(w / 2 - 52, -h / 2 + 53, 18, 0.95, style.accent);
      ctx.restore();
      return;
    }

    // 16. Double Khmer Arch (ស៊ុមខ្លោងទ្វារភ្លោះ)
    if (frameType === 'archDouble') {
      const drawOneArch = (axc, ayc, aw, ah, im, cr) => {
        const ax = axc - aw / 2, ay = ayc - ah / 2;
        const traceA = (ins = 0) => {
          const x = ax + ins, y = ay + ins, w = aw - ins * 2, h = ah - ins * 2;
          ctx.beginPath();
          ctx.moveTo(x, y + h); ctx.lineTo(x, y + h * 0.42);
          ctx.quadraticCurveTo(x, y + h * 0.14, axc, y);
          ctx.quadraticCurveTo(x + w, y + h * 0.14, x + w, y + h * 0.42);
          ctx.lineTo(x + w, y + h); ctx.closePath();
        };
        ctx.save(); traceA(0); ctx.clip();
        this.drawImageCover(im, ax, ay, aw, ah, zoom, panX, 0, cr);
        ctx.restore();
        ctx.strokeStyle = ringGrad(ax, ay, ax + aw, ay + ah);
        ctx.lineWidth = 7; traceA(0); ctx.stroke();
        ctx.lineWidth = 2; traceA(-12); ctx.stroke();
      };
      if (this.H > this.W) {
        drawOneArch(cx - 145, cy - 110, size * 1.02, size * 1.28, img, crop);
        drawOneArch(cx + 165, cy + 125, size * 0.88, size * 1.1, secondImg || img, secondCrop || crop);
      } else {
        drawOneArch(cx - 140, cy - 10, size * 1.18, size * 1.48, img, crop);
        drawOneArch(cx + 245, cy + 25, size * 0.92, size * 1.16, secondImg || img, secondCrop || crop);
      }
      return;
    }

    // 17. Starburst Celebration Frame (ស៊ុមផ្កាយភ្លឺអបអរ)
    if (frameType === 'starburstGlow') {
      const r = size * 0.98;
      // Scalloped radiating sunburst behind frame
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.08);
      ctx.fillStyle = style.accent; ctx.globalAlpha = 0.28;
      ctx.beginPath();
      const spikes = 24;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? r + 48 : r + 18;
        const a = (i * Math.PI) / spikes;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      this.drawImageCover(img, cx - r, cy - r, r * 2, r * 2, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - r, cy - r, cx + r, cy + r);
      ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + t * 0.25;
        this.drawStarSparkle(cx + Math.cos(a) * (r + 32), cy + Math.sin(a) * (r + 32), 14, 0.9, '#fff9d6');
      }
      return;
    }

    // 18. Frosted Glass Pro Frame (ស៊ុមកញ្ចក់ទំនើប)
    if (frameType === 'glassModern') {
      const w = size * 2.18, h = size * 1.56, rad = 24;
      const x = cx - w / 2, y = cy - h / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.48)'; ctx.shadowBlur = 44;
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath(); ctx.roundRect(x - 20, y - 20, w + 40, h + 40, rad + 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.clip();
      this.drawImageCover(img, x, y, w, h, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(x, y, x + w, y + h); ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.stroke();
      return;
    }

    // 19. Sacred Lotus Mandala Frame (ស៊ុមមណ្ឌលផ្កាឈូក)
    if (frameType === 'petalMandala') {
      const r = size * 0.95;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.05);
      const petals = 16;
      ctx.strokeStyle = ringGrad(-r, -r, r, r); ctx.lineWidth = 3;
      for (let i = 0; i < petals; i++) {
        ctx.save(); ctx.rotate((i * Math.PI * 2) / petals);
        ctx.beginPath();
        ctx.moveTo(-26, -r - 4);
        ctx.quadraticCurveTo(0, -r - 58, 26, -r - 4);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      this.drawImageCover(img, cx - r, cy - r, r * 2, r * 2, zoom, panX, 0, crop);
      ctx.restore();
      ctx.strokeStyle = ringGrad(cx - r, cy - r, cx + r, cy + r);
      ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, Math.PI * 2); ctx.stroke();
      return;
    }

    // 20. Scrapbook Gold Tape Frame (ស៊ុមអាល់ប៊ុមស្កុតមាស)
    if (frameType === 'scrapbookTape') {
      const w = size * 2.16, h = size * 1.56, pad = 22;
      ctx.save();
      ctx.translate(cx, cy + Math.sin(lt * 1.0) * 7);
      ctx.rotate(-0.035 + Math.sin(lt * 0.5) * 0.02);
      ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#fffdf8'; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.shadowColor = 'transparent';
      ctx.save(); ctx.beginPath(); ctx.rect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2); ctx.clip();
      this.drawImageCover(img, -w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2, zoom, panX, 0, crop);
      ctx.restore();
      // Translucent golden washi tape strips on top-left & bottom-right corners
      for (const [tx, ty, rot] of [[-w / 2 + 24, -h / 2 + 12, -0.68], [w / 2 - 24, h / 2 - 12, -0.68]]) {
        ctx.save(); ctx.translate(tx, ty); ctx.rotate(rot);
        ctx.fillStyle = 'rgba(242, 201, 107, 0.78)';
        ctx.fillRect(-58, -16, 116, 32);
        ctx.restore();
      }
      this.drawBlossom(w / 2 - 16, -h / 2 + 16, 30, t * 0.08, '#ffe0ec', style.accent2);
      ctx.restore();
      return;
    }

    // Helper for small golden Khmer Kbach flame flourish
    const drawKbachFlame = (fx, fy, sc, rot = 0) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      ctx.fillStyle = ringGrad(-22, -40, 22, 16);
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.bezierCurveTo(14, -24, 24, -8, 12, 8);
      ctx.bezierCurveTo(26, -2, 34, 8, 20, 18);
      ctx.bezierCurveTo(8, 22, 0, 14, 0, 20);
      ctx.bezierCurveTo(0, 14, -8, 22, -20, 18);
      ctx.bezierCurveTo(-34, 8, -26, -2, -12, 8);
      ctx.bezierCurveTo(-24, -8, -14, -24, 0, -42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // Helper for authentic 3-petal Cambodian Rumduol national flower (ផ្ការំដួល)
    const drawRumduol = (rx, ry, rSize, rot = 0) => {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(rot);
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 3);
        const pg = ctx.createRadialGradient(0, -rSize * 0.35, 2, 0, -rSize * 0.35, rSize);
        pg.addColorStop(0, '#fffdf0');
        pg.addColorStop(0.65, '#ffe599');
        pg.addColorStop(1, '#d9a42e');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-rSize * 0.42, -rSize * 0.4, -rSize * 0.3, -rSize * 0.95, 0, -rSize);
        ctx.bezierCurveTo(rSize * 0.3, -rSize * 0.95, rSize * 0.42, -rSize * 0.4, 0, 0);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#b86b0b';
      ctx.beginPath(); ctx.arc(0, 0, rSize * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };

    // 21. Angkor Temple Spire Frame (ស៊ុមប្រាសាទអង្គរមាស)
    if (frameType === 'angkorPrasat') {
      const aw = size * 1.62, ah = size * 1.72;
      const ax = cx - aw / 2, ay = cy - ah / 2 + 26;
      const tracePrasat = (ins = 0) => {
        const x = ax + ins, y = ay + ins, w = aw - ins * 2, h = ah - ins * 2;
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x, y + h * 0.36);
        ctx.bezierCurveTo(x, y + h * 0.12, x + w * 0.28, y + h * 0.08, cx, y);
        ctx.bezierCurveTo(x + w * 0.72, y + h * 0.08, x + w, y + h * 0.12, x + w, y + h * 0.36);
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
      };
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 38; ctx.fillStyle = '#000'; tracePrasat(0); ctx.fill(); ctx.restore();
      ctx.save(); tracePrasat(0); ctx.clip();
      this.drawImageCover(img, ax, ay, aw, ah, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(ax, ay - 60, ax + aw, ay + ah);
      ctx.strokeStyle = rg; ctx.lineWidth = 9; tracePrasat(0); ctx.stroke();
      ctx.lineWidth = 2.4; tracePrasat(-14); ctx.stroke();
      // Iconic 3-tower Angkor Wat golden prasat silhouette crowning the arch
      const drawTower = (tx, ty, tw, th) => {
        ctx.save(); ctx.translate(tx, ty); ctx.fillStyle = rg;
        for (let tier = 0; tier < 4; tier++) {
          const frac = 1 - tier * 0.2;
          const bw = tw * frac;
          const by = -tier * (th * 0.22);
          ctx.beginPath();
          ctx.roundRect(-bw / 2, by - th * 0.18, bw, th * 0.2, 4);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(-tw * 0.16, -th * 0.84);
        ctx.lineTo(0, -th * 1.18);
        ctx.lineTo(tw * 0.16, -th * 0.84);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      };
      drawTower(cx, ay - 6, 68, 72);
      drawTower(cx - 72, ay + 18, 44, 48);
      drawTower(cx + 72, ay + 18, 44, 48);
      drawKbachFlame(ax - 8, ay + ah - 10, 0.72, -0.5);
      drawKbachFlame(ax + aw + 8, ay + ah - 10, 0.72, 0.5);
      this.drawStarSparkle(cx, ay - 94, 18, 0.96, '#fff8d4');
      return;
    }

    // 22. Phni Tes Golden Scroll Frame (ស៊ុមក្បាច់ភ្ញីទេសមាស)
    if (frameType === 'kbachPhniTes') {
      const w = size * 2.08, h = size * 1.6, cut = 34;
      const x = cx - w / 2, y = cy - h / 2;
      const traceNotched = (ins = 0) => {
        const lx = x + ins, ly = y + ins, lw = w - ins * 2, lh = h - ins * 2, c = Math.max(12, cut - ins * 0.4);
        ctx.beginPath();
        ctx.moveTo(lx + c, ly);
        ctx.lineTo(lx + lw - c, ly);
        ctx.quadraticCurveTo(lx + lw - c, ly + c, lx + lw, ly + c);
        ctx.lineTo(lx + lw, ly + lh - c);
        ctx.quadraticCurveTo(lx + lw - c, ly + lh - c, lx + lw - c, ly + lh);
        ctx.lineTo(lx + c, ly + lh);
        ctx.quadraticCurveTo(lx + c, ly + lh - c, lx, ly + lh - c);
        ctx.lineTo(lx, ly + c);
        ctx.quadraticCurveTo(lx + c, ly + c, lx + c, ly);
        ctx.closePath();
      };
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.58)'; ctx.shadowBlur = 38; ctx.fillStyle = '#000'; traceNotched(0); ctx.fill(); ctx.restore();
      ctx.save(); traceNotched(0); ctx.clip();
      this.drawImageCover(img, x, y, w, h, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(x, y, x + w, y + h);
      ctx.strokeStyle = rg; ctx.lineWidth = 9; traceNotched(0); ctx.stroke();
      ctx.lineWidth = 2.4; traceNotched(-15); ctx.stroke();
      ctx.lineWidth = 1.6; traceNotched(12); ctx.stroke();
      // Golden Phni Tes flame-scroll crests at all 4 notched corners + midpoints
      drawKbachFlame(x + 8, y + 8, 0.85, -Math.PI * 0.25);
      drawKbachFlame(x + w - 8, y + 8, 0.85, Math.PI * 0.25);
      drawKbachFlame(x + w - 8, y + h - 8, 0.85, Math.PI * 0.75);
      drawKbachFlame(x + 8, y + h - 8, 0.85, -Math.PI * 0.75);
      drawKbachFlame(cx, y - 14, 0.72, 0);
      drawKbachFlame(cx, y + h + 14, 0.72, Math.PI);
      return;
    }

    // 23. Royal Golden Naga Frame (ស៊ុមនាគមាសរាជវាំង)
    if (frameType === 'nagaRoyal') {
      const aw = size * 1.66, ah = size * 1.82;
      const ax = cx - aw / 2, ay = cy - ah / 2 + 12;
      const tracePediment = (ins = 0) => {
        const x = ax + ins, y = ay + ins, w = aw - ins * 2, h = ah - ins * 2;
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x, y + h * 0.44);
        ctx.bezierCurveTo(x, y + h * 0.1, cx - w * 0.24, y + h * 0.08, cx, y);
        ctx.bezierCurveTo(cx + w * 0.24, y + h * 0.08, x + w, y + h * 0.1, x + w, y + h * 0.44);
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
      };
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 40; ctx.fillStyle = '#000'; tracePediment(0); ctx.fill(); ctx.restore();
      ctx.save(); tracePediment(0); ctx.clip();
      this.drawImageCover(img, ax, ay, aw, ah, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(ax - 40, ay, ax + aw + 40, ay + ah);
      ctx.strokeStyle = rg; ctx.lineWidth = 10; tracePediment(0); ctx.stroke();
      ctx.lineWidth = 2.5; tracePediment(-15); ctx.stroke();
      // Symmetrical Stylized Khmer Naga golden crests curving along left & right flanks
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(cx + side * (aw / 2 + 10), ay + ah * 0.62);
        ctx.scale(side, 1);
        ctx.strokeStyle = rg; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, ah * 0.36);
        ctx.bezierCurveTo(38, ah * 0.28, 42, -ah * 0.05, 16, -ah * 0.32);
        ctx.bezierCurveTo(4, -ah * 0.44, -8, -ah * 0.56, -18, -ah * 0.64);
        ctx.stroke();
        // Multi-headed Naga flare fans at lower wing
        for (let k = 0; k < 4; k++) {
          drawKbachFlame(26 + k * 5, ah * 0.16 - k * 30, 0.46, 0.65 - k * 0.14);
        }
        ctx.restore();
      }
      drawKbachFlame(cx, ay - 22, 1.05, 0);
      this.drawStarSparkle(cx, ay - 62, 18, 0.96, '#fff8d4');
      return;
    }

    // 24. Apsara Golden Crown Frame (ស៊ុមមកុដអប្សរាមាស)
    if (frameType === 'apsaraCrown') {
      const rx = size * 0.88, ry = size * 1.1;
      const ocy = cy + 28;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.58)'; ctx.shadowBlur = 36;
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(cx, ocy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.ellipse(cx, ocy, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
      this.drawImageCover(img, cx - rx, ocy - ry, rx * 2, ry * 2, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(cx - rx, ocy - ry - 90, cx + rx, ocy + ry);
      ctx.strokeStyle = rg; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.ellipse(cx, ocy, rx + 3, ry + 3, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(cx, ocy, rx + 18, ry + 18, 0, 0, Math.PI * 2); ctx.stroke();
      // Iconic 3-spire Khmer Mokot Apsara Golden Diadem on top
      const topY = ocy - ry - 12;
      ctx.save(); ctx.translate(cx, topY); ctx.fillStyle = rg;
      // Central tall lotus spire + 2 side curved spires
      ctx.beginPath();
      ctx.moveTo(-78, 16);
      ctx.quadraticCurveTo(-86, -24, -54, -46);
      ctx.quadraticCurveTo(-42, -16, -24, -12);
      ctx.quadraticCurveTo(-18, -56, 0, -92);
      ctx.quadraticCurveTo(18, -56, 24, -12);
      ctx.quadraticCurveTo(42, -16, 54, -46);
      ctx.quadraticCurveTo(86, -24, 78, 16);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#fff5cc'; ctx.lineWidth = 2; ctx.stroke();
      // Dangling golden pearl tassels on left & right of crown
      for (const s of [-1, 1]) {
        ctx.strokeStyle = rg; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(s * 76, 12); ctx.quadraticCurveTo(s * 102, 46, s * 96, 86); ctx.stroke();
        for (let b = 0; b < 4; b++) {
          ctx.fillStyle = '#fff3c4';
          ctx.beginPath(); ctx.arc(s * (84 + b * 4), 28 + b * 18, 4.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      this.drawStarSparkle(0, -96, 18, 0.98, '#fff9d6');
      ctx.restore();
      return;
    }

    // 25. Rumduol National Blossom Wreath (ស៊ុមផ្ការំដួលសិរីមង្គល)
    if (frameType === 'rumduolWreath') {
      const r = size * 0.96;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.52)'; ctx.shadowBlur = 34;
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      this.drawImageCover(img, cx - r, cy - r, r * 2, r * 2, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(cx - r, cy - r, cx + r, cy + r);
      ctx.strokeStyle = rg; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(cx, cy, r + 20, 0, Math.PI * 2); ctx.stroke();
      // Golden beads & 8 alternating Rumduol blossoms + golden leaves around wreath
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.fillStyle = '#ffebb3';
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * (r + 12), cy + Math.sin(a) * (r + 12), 3.4, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + t * 0.03;
        const bx = cx + Math.cos(a) * (r + 24);
        const by = cy + Math.sin(a) * (r + 24);
        this.drawLeaf(cx + Math.cos(a + 0.16) * (r + 28), cy + Math.sin(a + 0.16) * (r + 28), 20, a + 1.1, style.accent, 0.9);
        drawRumduol(bx, by, 28, a + Math.PI / 2);
      }
      return;
    }

    // 26. Khmer Diamond Medallion (ស៊ុមក្បាច់អង្គរពេជ្រ)
    if (frameType === 'khmerKbachDiamond') {
      const rx = size * 1.18, ry = size * 1.14;
      const traceMedallion = (sx, sy) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy - sy);
        ctx.quadraticCurveTo(cx + sx * 0.56, cy - sy * 0.56, cx + sx, cy);
        ctx.quadraticCurveTo(cx + sx * 0.56, cy + sy * 0.56, cx, cy + sy);
        ctx.quadraticCurveTo(cx - sx * 0.56, cy + sy * 0.56, cx - sx, cy);
        ctx.quadraticCurveTo(cx - sx * 0.56, cy - sy * 0.56, cx, cy - sy);
        ctx.closePath();
      };
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.58)'; ctx.shadowBlur = 36; ctx.fillStyle = '#000'; traceMedallion(rx, ry); ctx.fill(); ctx.restore();
      ctx.save(); traceMedallion(rx, ry); ctx.clip();
      this.drawImageCover(img, cx - rx, cy - ry, rx * 2, ry * 2, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(cx - rx, cy - ry, cx + rx, cy + ry);
      ctx.strokeStyle = rg; ctx.lineWidth = 9; traceMedallion(rx, ry); ctx.stroke();
      ctx.lineWidth = 2.4; traceMedallion(rx + 22, ry + 22); ctx.stroke();
      // Pointed Khmer Kbach flame finials at N, S, E, W tips
      drawKbachFlame(cx, cy - ry - 16, 0.92, 0);
      drawKbachFlame(cx, cy + ry + 16, 0.92, Math.PI);
      drawKbachFlame(cx + rx + 16, cy, 0.78, Math.PI / 2);
      drawKbachFlame(cx - rx - 16, cy, 0.78, -Math.PI / 2);
      this.drawStarSparkle(cx, cy - ry - 52, 16, 0.95, '#fff9d6');
      return;
    }

    // 27. Royal Wedding Pavilion Curtain Frame (ស៊ុមរោងមង្គលរាជវាំង)
    if (frameType === 'palaceCurtain') {
      const w = size * 2.1, h = size * 1.62;
      const x = cx - w / 2, y = cy - h / 2 + 12;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 40; ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      this.drawImageCover(img, x, y, w, h, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(x, y, x + w, y + h);
      // Golden Khmer palace columns on left & right
      ctx.fillStyle = rg;
      ctx.fillRect(x - 14, y - 8, 16, h + 18);
      ctx.fillRect(x + w - 2, y - 8, 16, h + 18);
      ctx.strokeStyle = rg; ctx.lineWidth = 7; ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 2.2; ctx.strokeRect(x - 24, y - 16, w + 48, h + 32);
      // Ornate scalloped golden Sbai brocade valance drape along the top
      ctx.save();
      ctx.fillStyle = rg;
      const scallops = 5;
      const sw = (w + 36) / scallops;
      for (let i = 0; i < scallops; i++) {
        const sx = x - 18 + i * sw;
        ctx.beginPath();
        ctx.moveTo(sx, y - 18);
        ctx.lineTo(sx + sw, y - 18);
        ctx.quadraticCurveTo(sx + sw / 2, y + 32, sx, y - 18);
        ctx.fill();
        ctx.fillStyle = '#fff5cc';
        ctx.beginPath(); ctx.arc(sx + sw / 2, y + 10, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = rg;
      }
      // Hanging golden tassels on both upper corners
      for (const tx of [x - 16, x + w + 16]) {
        ctx.strokeStyle = rg; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(tx, y - 10); ctx.lineTo(tx, y + 72); ctx.stroke();
        ctx.fillStyle = '#ffe599';
        ctx.beginPath(); ctx.ellipse(tx, y + 84, 9, 18, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      drawKbachFlame(cx, y - 26, 0.85, 0);
      return;
    }

    // 28. Sacred Lotus Pedestal Arch (ស៊ុមត្របកឈូកបុរាណ)
    if (frameType === 'bayonLotusArch') {
      const aw = size * 1.56, ah = size * 1.66;
      const ax = cx - aw / 2, ay = cy - ah / 2 - 14;
      const traceArch = (ins = 0) => {
        const x = ax + ins, y = ay + ins, w = aw - ins * 2, h = ah - ins * 2;
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x, y + h * 0.44);
        ctx.quadraticCurveTo(x, y + h * 0.12, cx, y);
        ctx.quadraticCurveTo(x + w, y + h * 0.12, x + w, y + h * 0.44);
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
      };
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.58)'; ctx.shadowBlur = 36; ctx.fillStyle = '#000'; traceArch(0); ctx.fill(); ctx.restore();
      ctx.save(); traceArch(0); ctx.clip();
      this.drawImageCover(img, ax, ay, aw, ah, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(ax, ay, ax + aw, ay + ah + 50);
      ctx.strokeStyle = rg; ctx.lineWidth = 8; traceArch(0); ctx.stroke();
      ctx.lineWidth = 2.2; traceArch(-14); ctx.stroke();
      // Multi-petal golden Khmer Lotus Throne pedestal at the base
      const baseY = ay + ah + 10;
      ctx.save(); ctx.translate(cx, baseY);
      const petals = 9;
      for (let i = 0; i < petals; i++) {
        const offset = (i - (petals - 1) / 2);
        const px = offset * (aw * 0.125);
        const pH = 44 - Math.abs(offset) * 3.5;
        const pW = 34;
        ctx.save(); ctx.translate(px, 0); ctx.rotate(offset * 0.11);
        ctx.fillStyle = i % 2 === 0 ? rg : '#ffefc2';
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.bezierCurveTo(pW * 0.65, -4, pW * 0.55, pH * 0.78, 0, pH);
        ctx.bezierCurveTo(-pW * 0.55, pH * 0.78, -pW * 0.65, -4, 0, -14);
        ctx.fill();
        ctx.strokeStyle = '#9e6b08'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      drawKbachFlame(cx, ay - 16, 0.88, 0);
      return;
    }

    // 29. Double Khmer Golden Oval (ស៊ុមភ្លោះស្បៃមាសខ្មែរ) — 2-PHOTO TRADITIONAL KHMER FRAME!
    if (frameType === 'goldenSbaiDouble') {
      const drawRoyalOval = (ox, oy, rx, ry, im, cr) => {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 32;
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.save(); ctx.beginPath(); ctx.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
        this.drawImageCover(im, ox - rx, oy - ry, rx * 2, ry * 2, zoom, panX, 0, cr);
        ctx.restore();
        const rg = ringGrad(ox - rx, oy - ry, ox + rx, oy + ry);
        ctx.strokeStyle = rg; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.ellipse(ox, oy, rx + 3, ry + 3, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.ellipse(ox, oy, rx + 16, ry + 16, 0, 0, Math.PI * 2); ctx.stroke();
        drawKbachFlame(ox, oy - ry - 16, 0.68, 0);
        drawRumduol(ox, oy + ry + 14, 22, t * 0.06);
      };
      if (this.H > this.W) {
        drawRoyalOval(cx - 135, cy - 110, size * 0.64, size * 0.82, img, crop);
        drawRoyalOval(cx + 155, cy + 125, size * 0.56, size * 0.72, secondImg || img, secondCrop || crop);
      } else {
        drawRoyalOval(cx - 130, cy - 10, size * 0.72, size * 0.92, img, crop);
        drawRoyalOval(cx + 250, cy + 20, size * 0.58, size * 0.75, secondImg || img, secondCrop || crop);
      }
      return;
    }

    // 30. Khmer Royal 8-Lobe Filigree Mirror (ស៊ុមក្បាច់ចង្វាយមាស)
    if (frameType === 'hanumanFiligree') {
      const r = size * 0.98;
      const lobes = 8;
      const traceScallop = (rad, amp) => {
        ctx.beginPath();
        const steps = 96;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const rr = rad + Math.abs(Math.sin((a * lobes) / 2)) * amp;
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.58)'; ctx.shadowBlur = 38; ctx.fillStyle = '#000'; traceScallop(r * 0.92, 24); ctx.fill(); ctx.restore();
      ctx.save(); traceScallop(r * 0.92, 24); ctx.clip();
      this.drawImageCover(img, cx - r * 1.15, cy - r * 1.15, r * 2.3, r * 2.3, zoom, panX, 0, crop);
      ctx.restore();
      const rg = ringGrad(cx - r, cy - r, cx + r, cy + r);
      ctx.strokeStyle = rg; ctx.lineWidth = 10; traceScallop(r * 0.92, 24); ctx.stroke();
      ctx.lineWidth = 2.4; traceScallop(r * 0.98, 34); ctx.stroke();
      // 8 golden Kbach lotus tips & pearls around the scalloped filigree mirror
      for (let i = 0; i < lobes; i++) {
        const a = ((i + 0.5) / lobes) * Math.PI * 2;
        const tx = cx + Math.cos(a) * (r + 32);
        const ty = cy + Math.sin(a) * (r + 32);
        drawKbachFlame(tx, ty, 0.42, a + Math.PI / 2);
      }
      this.drawStarSparkle(cx, cy - r - 38, 17, 0.95, '#fff8d4');
      return;
    }

    // 31. Triple Khmer Royal Arch (ស៊ុមរូប ៣ ខ្លោងទ្វារមង្គល — 3-PHOTO COLLAGE!)
    if (frameType === 'khmerTripleArch') {
      const drawArchUnit = (axc, ayc, aw, ah, im, cr, hasCrown = false) => {
        const ax = axc - aw / 2, ay = ayc - ah / 2;
        const traceA = (ins = 0) => {
          const x = ax + ins, y = ay + ins, w = aw - ins * 2, h = ah - ins * 2;
          ctx.beginPath();
          ctx.moveTo(x, y + h);
          ctx.lineTo(x, y + h * 0.42);
          ctx.quadraticCurveTo(x, y + h * 0.12, axc, y);
          ctx.quadraticCurveTo(x + w, y + h * 0.12, x + w, y + h * 0.42);
          ctx.lineTo(x + w, y + h);
          ctx.closePath();
        };
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.58)'; ctx.shadowBlur = 32; ctx.fillStyle = '#000'; traceA(0); ctx.fill(); ctx.restore();
        ctx.save(); traceA(0); ctx.clip();
        this.drawImageCover(im, ax, ay, aw, ah, zoom, panX, 0, cr);
        ctx.restore();
        const rg = ringGrad(ax, ay, ax + aw, ay + ah);
        ctx.strokeStyle = rg;
        ctx.lineWidth = hasCrown ? 9 : 7; traceA(0); ctx.stroke();
        ctx.lineWidth = 2; traceA(-11); ctx.stroke();
        drawKbachFlame(axc, ay - 14, hasCrown ? 0.78 : 0.56, 0);
      };
      const im2 = secondImg || img;
      const im3 = thirdImg || secondImg || img;
      if (this.H > this.W) {
        drawArchUnit(cx - 195, cy + 75, size * 0.72, size * 0.98, im2, secondCrop || crop, false);
        drawArchUnit(cx + 195, cy + 75, size * 0.72, size * 0.98, im3, thirdCrop || crop, false);
        drawArchUnit(cx, cy - 55, size * 0.92, size * 1.24, img, crop, true);
      } else {
        drawArchUnit(cx - 295, cy + 24, size * 0.86, size * 1.16, im2, secondCrop || crop, false);
        drawArchUnit(cx + 425, cy + 24, size * 0.86, size * 1.16, im3, thirdCrop || crop, false);
        drawArchUnit(cx + 65, cy - 12, size * 1.08, size * 1.44, img, crop, true);
      }
      return;
    }

    // 32. Triple Royal Medallion (ស៊ុមរូប ៣ មេដាយរាជវាំង — 3-PHOTO COLLAGE!)
    if (frameType === 'royalTripleMedallion') {
      const drawMedallionUnit = (ox, oy, rx, ry, im, cr, isCenter = false) => {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.58)'; ctx.shadowBlur = 32;
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.save(); ctx.beginPath(); ctx.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
        this.drawImageCover(im, ox - rx, oy - ry, rx * 2, ry * 2, zoom, panX, 0, cr);
        ctx.restore();
        const rg = ringGrad(ox - rx, oy - ry, ox + rx, oy + ry);
        ctx.strokeStyle = rg; ctx.lineWidth = isCenter ? 10 : 7.5;
        ctx.beginPath(); ctx.ellipse(ox, oy, rx + 3, ry + 3, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(ox, oy, rx + 15, ry + 15, 0, 0, Math.PI * 2); ctx.stroke();
        drawKbachFlame(ox, oy - ry - 14, isCenter ? 0.8 : 0.56, 0);
        drawRumduol(ox, oy + ry + 12, isCenter ? 22 : 17, t * 0.05);
      };
      const im2 = secondImg || img;
      const im3 = thirdImg || secondImg || img;
      if (this.H > this.W) {
        drawMedallionUnit(cx - 190, cy + 80, size * 0.44, size * 0.56, im2, secondCrop || crop, false);
        drawMedallionUnit(cx + 190, cy + 80, size * 0.44, size * 0.56, im3, thirdCrop || crop, false);
        drawMedallionUnit(cx, cy - 55, size * 0.62, size * 0.74, img, crop, true);
      } else {
        drawMedallionUnit(cx - 285, cy + 20, size * 0.52, size * 0.66, im2, secondCrop || crop, false);
        drawMedallionUnit(cx + 415, cy + 20, size * 0.52, size * 0.66, im3, thirdCrop || crop, false);
        drawMedallionUnit(cx + 65, cy - 10, size * 0.72, size * 0.84, img, crop, true);
      }
      return;
    }

    // Default: circleFloral or baroqueDouble
    const isBaroque = frameType === 'baroqueDouble';
    const drawCircle = (x, y, r, im, cr) => {
      const glow = ctx.createRadialGradient(x, y, r * 0.85, x, y, r * 1.26);
      glow.addColorStop(0, 'rgba(255,215,110,0.4)');
      glow.addColorStop(1, 'rgba(255,215,110,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, r * 1.26, 0, Math.PI * 2); ctx.fill();

      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
      this.drawImageCover(im, x - r, y - r, r * 2, r * 2, zoom, panX, 0, cr);
      ctx.restore();

      const rg = ringGrad(x - r, y - r, x + r, y + r);
      ctx.strokeStyle = rg;
      ctx.lineWidth = isBaroque ? 12 : 9;
      ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(x, y, r + (isBaroque ? 22 : 16), 0, Math.PI * 2); ctx.stroke();

      if (isBaroque) {
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2 + t * 0.04;
          ctx.beginPath();
          ctx.arc(x + Math.cos(ang) * (r + 22), y + Math.sin(ang) * (r + 22), 12, ang - 1.1, ang + 1.1);
          ctx.stroke();
        }
      } else {
        this.drawBlossom(x - r * 0.7, y - r * 0.72, 28, t * 0.1, '#ffd9e8', style.accent2);
        this.drawBlossom(x + r * 0.74, y + r * 0.68, 30, -t * 0.1, '#ffd9e8', style.accent2);
      }
      const ga = t * 0.85;
      this.drawStarSparkle(x + Math.cos(ga) * (r + 4), y + Math.sin(ga) * (r + 4), 16, 0.95, '#fffbe6');
    };

    if (isBaroque) {
      const im2 = secondImg || img;
      const cr2 = secondCrop || crop;
      if (this.H > this.W) {
        drawCircle(cx - 125, cy - 115, size * 0.82, img, crop);
        drawCircle(cx + 165, cy + 145, size * 0.62, im2, cr2);
      } else {
        drawCircle(cx - 110, cy - 35, size * 0.88, img, crop);
        drawCircle(cx + 310, cy + 20, size * 0.58, im2, cr2);
      }
    } else {
      drawCircle(cx, cy, size, img, crop);
    }
  }

  // =========================================================================
  // 20 CURATED KHMER WEDDING TRANSITIONS (TRUE DUAL-BUFFER A -> B COMPOSITING)
  // =========================================================================
  compositeWeddingTransition(tr, bufA, bufB, prog, style) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const maxD = Math.max(W, H);
    const p = clamp(prog);
    const easeP = p * p * (3 - 2 * p); // smoothstep: 0 -> 1 with zero snap at endpoints
    const k = Math.sin(p * Math.PI);   // smooth bell: 0 -> 1 -> 0 with C1 continuity
    const cx = W / 2;
    const cy = H / 2;
    const acc = style?.accent || '#f2c96b';
    const acc2 = style?.accent2 || '#ffbfd6';

    if (!tr || tr === 'none') {
      ctx.drawImage(p < 0.5 ? bufA : bufB, 0, 0, W, H);
      return;
    }

    const drawDissolveBase = () => {
      ctx.drawImage(bufA, 0, 0, W, H);
      if (easeP > 0.001) {
        ctx.save();
        ctx.globalAlpha = easeP;
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
      }
    };

    ctx.save();
    switch (tr) {
      case 'crossfade': {
        drawDissolveBase();
        if (k > 0.001) {
          ctx.fillStyle = `rgba(6, 10, 22, ${(k * 0.32).toFixed(3)})`;
          ctx.fillRect(0, 0, W, H);
        }
        break;
      }
      case 'softBloom': {
        drawDissolveBase();
        const lg = ctx.createRadialGradient(cx, cy, 40, cx, cy, maxD * 0.85);
        lg.addColorStop(0, `rgba(255,255,255,${(k * 0.88).toFixed(3)})`);
        lg.addColorStop(0.55, `rgba(255,245,235,${(k * 0.56).toFixed(3)})`);
        lg.addColorStop(1, `rgba(255,230,220,${(k * 0.18).toFixed(3)})`);
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'silkWipe': {
        const edgeX = lerp(-W * 0.08, W * 1.08, easeP);
        ctx.drawImage(bufA, 0, 0, W, H);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, Math.max(0, edgeX), H);
        ctx.clip();
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        const sg = ctx.createLinearGradient(edgeX - 360, 0, edgeX + 360, H * 0.25);
        sg.addColorStop(0, 'rgba(255,220,130,0)');
        sg.addColorStop(0.32, `rgba(242,201,107,${(k * 0.78).toFixed(3)})`);
        sg.addColorStop(0.5, `rgba(255,252,235,${(k * 0.96).toFixed(3)})`);
        sg.addColorStop(0.68, `rgba(242,201,107,${(k * 0.78).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(255,220,130,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'roseBloom': {
        drawDissolveBase();
        const rg = ctx.createRadialGradient(cx, cy, 40, cx, cy, maxD * 0.82);
        rg.addColorStop(0, `rgba(255,236,245,${(k * 0.86).toFixed(3)})`);
        rg.addColorStop(0.48, `rgba(255,155,196,${(k * 0.62).toFixed(3)})`);
        rg.addColorStop(1, `rgba(180,60,115,${(k * 0.2).toFixed(3)})`);
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'curtainOpen': {
        ctx.drawImage(p < 0.5 ? bufA : bufB, 0, 0, W, H);
        const ck = Math.pow(k, 0.68);
        const w = (W / 2) * ck * 1.04;
        const gl = ctx.createLinearGradient(0, 0, Math.max(1, w), 0);
        gl.addColorStop(0, '#1a0a06');
        gl.addColorStop(0.75, '#6b3e0d');
        gl.addColorStop(1, '#ffe28a');
        ctx.fillStyle = gl;
        ctx.fillRect(0, 0, w, H);
        const gr = ctx.createLinearGradient(W - w, 0, W, 0);
        gr.addColorStop(0, '#ffe28a');
        gr.addColorStop(0.25, '#6b3e0d');
        gr.addColorStop(1, '#1a0a06');
        ctx.fillStyle = gr;
        ctx.fillRect(W - w, 0, w, H);
        break;
      }
      case 'curtainClose': {
        ctx.drawImage(p < 0.5 ? bufA : bufB, 0, 0, W, H);
        const ck = Math.pow(k, 0.68);
        const h = (H / 2) * ck * 1.04;
        const gt = ctx.createLinearGradient(0, 0, 0, Math.max(1, h));
        gt.addColorStop(0, '#12081c');
        gt.addColorStop(0.8, '#4a2e08');
        gt.addColorStop(1, acc);
        ctx.fillStyle = gt;
        ctx.fillRect(0, 0, W, h);
        const gb = ctx.createLinearGradient(0, H - h, 0, H);
        gb.addColorStop(0, acc);
        gb.addColorStop(0.2, '#4a2e08');
        gb.addColorStop(1, '#12081c');
        ctx.fillStyle = gb;
        ctx.fillRect(0, H - h, W, h);
        break;
      }
      case 'heartIris': {
        ctx.drawImage(bufA, 0, 0, W, H);
        const s = Math.max(2, easeP * maxD * 1.12);
        const traceH = () => {
          ctx.beginPath();
          ctx.moveTo(cx, cy + s * 0.85);
          ctx.bezierCurveTo(cx - s * 1.35, cy + s * 0.15, cx - s * 1.1, cy - s * 0.95, cx, cy - s * 0.35);
          ctx.bezierCurveTo(cx + s * 1.1, cy - s * 0.95, cx + s * 1.35, cy + s * 0.15, cx, cy + s * 0.85);
          ctx.closePath();
        };
        ctx.save();
        traceH();
        ctx.clip();
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        if (k > 0.01) {
          ctx.strokeStyle = `rgba(255, 222, 138, ${(k * 0.95).toFixed(3)})`;
          ctx.lineWidth = 10;
          traceH();
          ctx.stroke();
        }
        break;
      }
      case 'circleIris': {
        ctx.drawImage(bufA, 0, 0, W, H);
        const r = Math.max(2, easeP * Math.hypot(cx, cy) * 1.06);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        if (k > 0.01) {
          ctx.strokeStyle = `rgba(255, 226, 138, ${(k * 0.95).toFixed(3)})`;
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }
      case 'diamondIris': {
        ctx.drawImage(bufA, 0, 0, W, H);
        const r = Math.max(2, easeP * (W + H) * 0.82);
        const traceD = () => {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r * 0.78);
          ctx.lineTo(cx + r, cy);
          ctx.lineTo(cx, cy + r * 0.78);
          ctx.lineTo(cx - r, cy);
          ctx.closePath();
        };
        ctx.save();
        traceD();
        ctx.clip();
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        if (k > 0.01) {
          ctx.strokeStyle = `rgba(255, 232, 150, ${(k * 0.95).toFixed(3)})`;
          ctx.lineWidth = 10;
          traceD();
          ctx.stroke();
        }
        break;
      }
      case 'sunburst': {
        drawDissolveBase();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(p * 0.85);
        const rays = 16;
        for (let r = 0; r < rays; r++) {
          ctx.rotate((Math.PI * 2) / rays);
          const g = ctx.createLinearGradient(0, 0, maxD * 0.78, 0);
          g.addColorStop(0, `rgba(255, 250, 220, ${(k * 0.92).toFixed(3)})`);
          g.addColorStop(0.55, `rgba(242, 201, 107, ${(k * 0.48).toFixed(3)})`);
          g.addColorStop(1, 'rgba(242, 201, 107, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(maxD * 0.8, -68 * k);
          ctx.lineTo(maxD * 0.8, 68 * k);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        break;
      }
      case 'petalSweep': {
        // Smooth left-to-right cross-reveal hidden under a sweeping sakura petal wave!
        const edgeX = lerp(-W * 0.1, W * 1.1, easeP);
        ctx.drawImage(bufA, 0, 0, W, H);
        ctx.save();
        ctx.globalAlpha = easeP * 0.25;
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, Math.max(0, edgeX), H);
        ctx.clip();
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        // Soft blush veil right along the moving petal front
        const rg = ctx.createLinearGradient(edgeX - 320, 0, edgeX + 320, 0);
        rg.addColorStop(0, 'rgba(255, 224, 236, 0)');
        rg.addColorStop(0.5, `rgba(255, 214, 230, ${(k * 0.75).toFixed(3)})`);
        rg.addColorStop(1, 'rgba(255, 224, 236, 0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.globalAlpha = Math.min(1, k * 1.35);
        for (let i = 0; i < 46; i++) {
          const pt = PETALS[i % PETALS.length];
          const spread = ((i % 11) - 5) * 44;
          const px = edgeX + spread + Math.sin(p * 8 + pt.phase) * 35;
          const py = ((pt.y * (H / CANVAS_H) + Math.sin(p * 6 + pt.phase) * 80) % H + H) % H;
          this.drawBlossom(px, py, 20 + (i % 4) * 10, p * 5 + pt.phase, '#ffe4ef', acc2);
        }
        ctx.restore();
        break;
      }
      case 'sparkleBurst': {
        drawDissolveBase();
        const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, maxD * 0.72);
        bg.addColorStop(0, `rgba(255, 252, 232, ${(k * 0.78).toFixed(3)})`);
        bg.addColorStop(1, 'rgba(255, 210, 110, 0)');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2 + p * 0.5;
          const distR = (120 + (i % 5) * 185) * (0.25 + p * 0.95);
          this.drawStarSparkle(cx + Math.cos(a) * distR, cy + Math.sin(a) * distR, 18 + (i % 3) * 14, k, i % 2 === 0 ? '#ffffff' : acc);
        }
        break;
      }
      case 'bokehWash': {
        drawDissolveBase();
        ctx.fillStyle = `rgba(255, 238, 205, ${(k * 0.36).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < BOKEH.length; i++) {
          const b = BOKEH[i];
          const bx = ((b.x + p * 260) % (W + 200)) - 100;
          const by = b.y * (H / CANVAS_H);
          const br = (b.r * 1.9) * (0.6 + k * 0.8);
          const g = ctx.createRadialGradient(bx, by, 4, bx, by, br);
          g.addColorStop(0, `rgba(255, 245, 210, ${(k * 0.72).toFixed(3)})`);
          g.addColorStop(0.6, `rgba(242, 201, 107, ${(k * 0.35).toFixed(3)})`);
          g.addColorStop(1, 'rgba(242, 201, 107, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'filmBurn': {
        drawDissolveBase();
        const fx = lerp(W * 0.15, W * 0.85, p);
        const g1 = ctx.createRadialGradient(fx, cy * 0.65, 30, fx, cy * 0.65, maxD * 0.75);
        g1.addColorStop(0, `rgba(255, 245, 195, ${(k * 0.92).toFixed(3)})`);
        g1.addColorStop(0.35, `rgba(255, 128, 38, ${(k * 0.72).toFixed(3)})`);
        g1.addColorStop(0.75, `rgba(185, 32, 22, ${(k * 0.42).toFixed(3)})`);
        g1.addColorStop(1, 'rgba(90, 10, 8, 0)');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'verticalVeil': {
        const edgeY = lerp(-H * 0.08, H * 1.08, easeP);
        ctx.drawImage(bufA, 0, 0, W, H);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, Math.max(0, edgeY));
        ctx.clip();
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        const vg = ctx.createLinearGradient(0, edgeY - 300, 0, edgeY + 300);
        vg.addColorStop(0, 'rgba(255,255,255,0)');
        vg.addColorStop(0.35, `rgba(255,248,242,${(k * 0.78).toFixed(3)})`);
        vg.addColorStop(0.5, `rgba(255,255,255,${(k * 0.96).toFixed(3)})`);
        vg.addColorStop(0.65, `rgba(255,235,210,${(k * 0.78).toFixed(3)})`);
        vg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'radialSpin': {
        drawDissolveBase();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(p * Math.PI * 1.5);
        for (let i = 0; i < 6; i++) {
          ctx.rotate(Math.PI / 3);
          const sg = ctx.createLinearGradient(0, -140, maxD * 0.7, 140);
          sg.addColorStop(0, `rgba(255, 250, 225, ${(k * 0.85).toFixed(3)})`);
          sg.addColorStop(0.6, `rgba(242, 201, 107, ${(k * 0.48).toFixed(3)})`);
          sg.addColorStop(1, 'rgba(242, 201, 107, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.ellipse(maxD * 0.3, 0, maxD * 0.38, 120 * k, 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        break;
      }
      case 'shimmerBlinds': {
        ctx.drawImage(p < 0.5 ? bufA : bufB, 0, 0, W, H);
        const ck = Math.pow(k, 0.68);
        const cols = 10;
        const colW = W / cols;
        for (let i = 0; i < cols; i++) {
          const w = colW * ck * 1.06;
          const bg = ctx.createLinearGradient(i * colW, 0, i * colW + Math.max(1, w), 0);
          bg.addColorStop(0, '#3a2204');
          bg.addColorStop(0.5, acc);
          bg.addColorStop(1, '#fff6d6');
          ctx.fillStyle = bg;
          ctx.fillRect(i * colW + (colW - w) / 2, 0, w, H);
        }
        break;
      }
      case 'lotusReveal': {
        drawDissolveBase();
        const maxR = maxD * 0.72 * k;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(p * 0.6);
        const petals = 12;
        for (let i = 0; i < petals; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI * 2) / petals);
          const lg = ctx.createLinearGradient(0, 0, 0, -Math.max(1, maxR));
          lg.addColorStop(0, `rgba(255, 248, 220, ${(k * 0.92).toFixed(3)})`);
          lg.addColorStop(0.55, `rgba(242, 201, 107, ${(k * 0.74).toFixed(3)})`);
          lg.addColorStop(1, `rgba(255, 191, 214, ${(k * 0.48).toFixed(3)})`);
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(maxR * 0.34, -maxR * 0.5, 0, -maxR);
          ctx.quadraticCurveTo(-maxR * 0.34, -maxR * 0.5, 0, 0);
          ctx.fill();
          ctx.restore();
        }
        this.drawStarSparkle(0, 0, 85 * k, k, '#ffffff');
        ctx.restore();
        break;
      }
      case 'pageTurn': {
        const foldX = lerp(W * 1.04, -W * 0.04, easeP);
        ctx.drawImage(bufA, 0, 0, W, H);
        ctx.save();
        ctx.beginPath();
        ctx.rect(Math.max(0, foldX), 0, Math.max(0, W - foldX), H);
        ctx.clip();
        ctx.drawImage(bufB, 0, 0, W, H);
        ctx.restore();
        const shadowG = ctx.createLinearGradient(foldX - 240, 0, foldX + 120, 0);
        shadowG.addColorStop(0, 'rgba(0,0,0,0)');
        shadowG.addColorStop(0.55, `rgba(20, 12, 4, ${(k * 0.68).toFixed(3)})`);
        shadowG.addColorStop(0.75, `rgba(255, 246, 224, ${(k * 0.92).toFixed(3)})`);
        shadowG.addColorStop(0.88, `rgba(242, 201, 107, ${(k * 0.62).toFixed(3)})`);
        shadowG.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shadowG;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      default: {
        // goldFlash
        drawDissolveBase();
        const lg = ctx.createRadialGradient(cx, cy, 40, cx, cy, maxD * 0.78);
        lg.addColorStop(0, `rgba(255,250,232,${(k * 0.88).toFixed(3)})`);
        lg.addColorStop(0.5, `rgba(255,215,130,${(k * 0.54).toFixed(3)})`);
        lg.addColorStop(1, `rgba(255,175,70,${(k * 0.18).toFixed(3)})`);
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, W, H);
        break;
      }
    }
    ctx.restore();
  }

  _resolveCutTransition(project, segments, segIndex) {
    if (segIndex <= 0 || segIndex >= segments.length) return 'none';
    const segNext = segments[segIndex];
    const perCut = project.cutTransitions?.[segNext.id];
    let tr = (perCut && perCut !== 'auto') ? perCut : (project.transitionOverride || 'auto');
    if (tr === 'cycle20') {
      tr = WEDDING_TRANSITION_IDS[(segIndex - 1) % WEDDING_TRANSITION_IDS.length];
    } else if (tr === 'auto') {
      tr = segNext.style?.transition || 'goldFlash';
    }
    return tr || 'goldFlash';
  }

  _getCutHalf(project, segments, segIndex) {
    if (segIndex <= 0 || segIndex >= segments.length) return 0;
    const reqHalf = Math.max(0.2, Math.min(0.95, (Number(project.transitionDuration) || 1.1) / 2));
    const prevDur = Math.max(0.5, segments[segIndex - 1].end - segments[segIndex - 1].start);
    const nextDur = Math.max(0.5, segments[segIndex].end - segments[segIndex].start);
    return Math.min(reqHalf, prevDur * 0.44, nextDur * 0.44);
  }

  _renderSegment(project, seg, t, entryLead = 0) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const isPortrait = H > W;
    ctx.clearRect(0, 0, W, H);

    const lt = Math.max(0, (t - seg.start) + entryLead);
    const dur = Math.max(1, seg.end - seg.start);
    const style = seg.style;
    const fontPreset = FONT_PRESETS.find((f) => f.id === project.fontPreset) || FONT_PRESETS[0];
    const fontScale = Number(project.fontScale) || 1.0;
    const palette = project.textPalette === 'auto' ? style.textPalette : project.textPalette;
    const sweep = project.lightSweep !== false;

    const bgImg = this.getImage(seg.photoObj?.src || project.photos[0]?.src);
    this.drawBackdrop(style, bgImg, lt);
    const cornerType = (project.cornerOverride && project.cornerOverride !== 'auto') ? project.cornerOverride : style.corner;
    this.drawCorners(cornerType, style.accent, style.accent2, easeOutCubic(lt / 1.2));

    const p1 = easeOutCubic(lt / 1.1);
    const p2 = easeOutCubic((lt - 0.45) / 1.1);
    const p3 = easeOutCubic((lt - 0.95) / 1.1);
    const subCol = style.subColor;
    const occasion = project.occasion || 'wedding';
    const occDef = OCCASION_DEFAULTS[occasion] || OCCASION_DEFAULTS.wedding;
    const lang = project.uiLang || 'km';
    const sep = '  ♥  ';

    if (isPortrait) {
      // =====================================================================
      // BESPOKE PORTRAIT 9:16 (1080×1920 TIKTOK / REELS) LAYOUT
      // =====================================================================
      const maxTextW = W - 110;
      const wideFrames = new Set(['polaroid3d', 'splitCard', 'ribbonBanner', 'filmstripCinema', 'postcardStamp', 'glassModern', 'scrapbookTape', 'kbachPhniTes', 'palaceCurtain']);

      if (seg.type === 'intro') {
        const subText = lang === 'zh' ? (occDef.titleZh || project.subtitleEn) : (project.subtitleEn || occDef.titleEn);
        this.drawSubText(subText, W / 2, 330 + (1 - p1) * 24, `italic ${Math.round(46 * fontScale)}px ${fontPreset.enFont}`, subCol, p1, 'center', !style.lightBg, maxTextW);
        this.drawDivider(W / 2, 405, 460 * p1, style.accent, p1);

        // Ornate vertical-balanced title banner
        ctx.save();
        ctx.globalAlpha = p2 * 0.9;
        const bx = 70, by = 465, bw = W - 140, bh = 210;
        ctx.fillStyle = style.lightBg ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.34)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = style.accent; ctx.lineWidth = 3; ctx.strokeRect(bx, by, bw, bh);
        ctx.lineWidth = 1.2; ctx.strokeRect(bx + 10, by + 10, bw - 20, bh - 20);
        ctx.restore();

        this.drawGoldText(project.titleKm || occDef.titleKm, W / 2, 570, `${Math.round(70 * fontScale)}px ${fontPreset.titleFont}`, t, {
          alpha: p2, scale: lerp(0.93, 1, p2), palette, sweep, lightBg: style.lightBg, maxWidth: bw - 48
        });

        this.drawSubText(project.welcomeKm || occDef.welcomeKm, W / 2, 775, `${Math.round(34 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p3, 'center', !style.lightBg, maxTextW);

        // Couple names stacked cleanly for vertical TikTok framing
        if (project.groomKm && project.brideKm) {
          this.drawGoldText(project.groomKm, W / 2, 915, `${Math.round(58 * fontScale)}px ${fontPreset.titleFont}`, t, {
            alpha: p3, palette, sweep: false, lightBg: style.lightBg, maxWidth: maxTextW
          });
          this.drawGoldText(occasion === 'wedding' ? '♥' : '✦', W / 2, 1000, `${Math.round(44 * fontScale)}px Georgia, serif`, t, {
            alpha: p3, palette, sweep: false, lightBg: style.lightBg
          });
          this.drawGoldText(project.brideKm, W / 2, 1085, `${Math.round(58 * fontScale)}px ${fontPreset.titleFont}`, t, {
            alpha: p3, palette, sweep: false, lightBg: style.lightBg, maxWidth: maxTextW
          });
        } else {
          this.drawGoldText(project.groomKm || project.brideKm || '', W / 2, 980, `${Math.round(58 * fontScale)}px ${fontPreset.titleFont}`, t, {
            alpha: p3, palette, sweep: false, lightBg: style.lightBg, maxWidth: maxTextW
          });
        }

        this.drawDivider(W / 2, 1195, 520 * p3, style.accent, p3);
        const d = project.dateFormatted || { solarFullKm: '', lunarLine1: '', lunarLine2: '', englishDate: '' };
        this.drawSubText(d.solarFullKm, W / 2, 1285, `${Math.round(31 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p3, 'center', !style.lightBg, maxTextW);
        this.drawSubText(`${d.lunarLine1} ${d.lunarLine2}`, W / 2, 1352, `${Math.round(28 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p3 * 0.94, 'center', !style.lightBg, maxTextW);
        this.drawSubText(d.englishDate, W / 2, 1425, `italic ${Math.round(30 * fontScale)}px ${fontPreset.enFont}`, subCol, p3 * 0.9, 'center', !style.lightBg, maxTextW);
      } else if (seg.type === 'groom' || seg.type === 'bride') {
        const isGroom = seg.type === 'groom';
        const img = this.getImage(seg.photoObj?.src);
        const roleObj = isGroom ? occDef.person1Role : occDef.person2Role;
        const slotFrame = (seg.photoObj?.customFrame && seg.photoObj.customFrame !== 'auto')
          ? seg.photoObj.customFrame
          : 'circleFloral';
        const kb = seg.photoObj?.kenBurns && seg.photoObj.kenBurns !== 'auto' ? seg.photoObj.kenBurns : (project.kenBurnsGlobal || 'auto');
        const fSize = wideFrames.has(slotFrame) ? 385 : 355;
        ctx.save(); ctx.globalAlpha = p1;
        this.drawFramedPhoto(slotFrame, W / 2, H * 0.37 + (1 - p1) * 40, fSize, img, seg.photoObj?.crop, style, lt, dur, t, null, null, null, null, kb);
        ctx.restore();

        this.drawSubText(lang === 'zh' ? roleObj.zh : roleObj.km, W / 2, H * 0.665, `${Math.round(42 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p2, 'center', !style.lightBg, maxTextW);
        this.drawGoldText(isGroom ? project.groomKm : project.brideKm, W / 2, H * 0.74, `${Math.round(78 * fontScale)}px ${fontPreset.titleFont}`, t, {
          alpha: p2, palette, sweep, lightBg: style.lightBg, maxWidth: maxTextW
        });
        this.drawDivider(W / 2, H * 0.805, 420 * p2, style.accent, p2);
        this.drawSubText(isGroom ? project.groomEn : project.brideEn, W / 2, H * 0.855, `italic ${Math.round(46 * fontScale)}px ${fontPreset.enFont}`, subCol, p2, 'center', !style.lightBg, maxTextW);
        this.drawSubText(roleObj.en, W / 2, H * 0.905, `600 24px ${fontPreset.enFont}`, subCol, p2 * 0.85, 'center', !style.lightBg, maxTextW);
      } else if (seg.type === 'photo') {
        const img = this.getImage(seg.photoObj?.src);
        const img2 = this.getImage(seg.secondPhotoObj?.src);
        const img3 = this.getImage(seg.thirdPhotoObj?.src);
        const frame = seg.frame || style.frame;
        const isMulti = isDoubleFrame(frame) || isTripleFrame(frame);
        const fSize = isMulti ? 315 : (wideFrames.has(frame) ? 405 : 370);
        const mainQuote = lang === 'zh' ? (seg.quote.zh || seg.quote.km) : seg.quote.km;

        ctx.save(); ctx.globalAlpha = p1;
        this.drawFramedPhoto(frame, W / 2, H * 0.40 + (1 - p1) * 35, fSize, img, seg.photoObj?.crop, style, lt, dur, t, img2, seg.secondPhotoObj?.crop, img3, seg.thirdPhotoObj?.crop, seg.kenBurns || 'auto');
        ctx.restore();

        const hasKaraoke = Boolean(project.karaoke?.enabled && project.karaoke?.cues?.length);
        const hasCustomCeremonyQuote = Boolean(seg.photoObj?.customQuoteKm || seg.photoObj?.customQuoteEn);
        const hideForKaraoke = hasKaraoke && project.karaoke?.hideAutoQuotes !== false && !hasCustomCeremonyQuote;
        if (!hideForKaraoke) {
          this.drawGoldText(mainQuote, W / 2, H * 0.755, `${Math.round(58 * fontScale)}px ${fontPreset.titleFont}`, t, {
            alpha: p2, palette, sweep, lightBg: style.lightBg, maxWidth: maxTextW
          });
          this.drawDivider(W / 2, H * 0.818, 400 * p2, style.accent, p2);
          this.drawSubText(seg.quote.en, W / 2, H * 0.868, `italic ${Math.round(36 * fontScale)}px ${fontPreset.enFont}`, subCol, p2, 'center', !style.lightBg, maxTextW);
        }
      } else if (seg.type === 'closing') {
        const img = this.getImage(seg.photoObj?.src);
        if (img) {
          const closingFrame = (seg.photoObj?.customFrame && seg.photoObj.customFrame !== 'auto')
            ? seg.photoObj.customFrame
            : 'khmerArch';
          const kb = seg.photoObj?.kenBurns && seg.photoObj.kenBurns !== 'auto' ? seg.photoObj.kenBurns : (project.kenBurnsGlobal || 'auto');
          const fSize = wideFrames.has(closingFrame) ? 350 : 285;
          ctx.save(); ctx.globalAlpha = p1;
          this.drawFramedPhoto(closingFrame, W / 2, H * 0.30, fSize, img, seg.photoObj?.crop, style, lt, dur, t, null, null, null, null, kb);
          ctx.restore();
        }
        this.drawGoldText(project.closingKm || occDef.closingKm, W / 2, H * 0.59, `${Math.round(62 * fontScale)}px ${fontPreset.titleFont}`, t, {
          alpha: p2, palette, sweep, lightBg: style.lightBg, maxWidth: maxTextW
        });
        this.drawSubText(project.closingEn || occDef.closingEn, W / 2, H * 0.655, `italic ${Math.round(38 * fontScale)}px ${fontPreset.enFont}`, subCol, p2, 'center', !style.lightBg, maxTextW);
        this.drawDivider(W / 2, H * 0.708, 460 * p3, style.accent, p3);
        this.drawSubText(project.thankYouKm || occDef.thankYouKm, W / 2, H * 0.765, `${Math.round(32 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p3, 'center', !style.lightBg, maxTextW);
        this.drawGoldText(`${project.groomKm}${project.brideKm ? sep + project.brideKm : ''}`, W / 2, H * 0.85, `${Math.round(44 * fontScale)}px ${fontPreset.titleFont}`, t, {
          alpha: p3, palette, sweep: false, lightBg: style.lightBg, maxWidth: maxTextW
        });
      }
    } else if (seg.type === 'intro') {
      const maxLandW = CANVAS_W - 180;
      const subText = lang === 'zh' ? (occDef.titleZh || project.subtitleEn) : (project.subtitleEn || occDef.titleEn);
      this.drawSubText(subText, CANVAS_W / 2, 215 + (1 - p1) * 20, `italic ${Math.round(50 * fontScale)}px ${fontPreset.enFont}`, subCol, p1, 'center', !style.lightBg, maxLandW);
      this.drawDivider(CANVAS_W / 2, 275, 420 * p1, style.accent, p1);

      // Ornate title banner
      ctx.save();
      ctx.globalAlpha = p2 * 0.9;
      const bx = CANVAS_W / 2 - 580, by = 318, bw = 1160, bh = 188;
      ctx.fillStyle = style.lightBg ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.34)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = style.accent; ctx.lineWidth = 3; ctx.strokeRect(bx, by, bw, bh);
      ctx.lineWidth = 1.2; ctx.strokeRect(bx + 10, by + 10, bw - 20, bh - 20);
      ctx.restore();

      this.drawGoldText(project.titleKm || occDef.titleKm, CANVAS_W / 2, 412, `${Math.round(76 * fontScale)}px ${fontPreset.titleFont}`, t, {
        alpha: p2, scale: lerp(0.93, 1, p2), palette, sweep, lightBg: style.lightBg, maxWidth: bw - 60
      });
      this.drawSubText(project.welcomeKm || occDef.welcomeKm, CANVAS_W / 2, 585, `${Math.round(36 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p3, 'center', !style.lightBg, maxLandW);
      this.drawGoldText(`${project.groomKm}${project.brideKm ? sep + project.brideKm : ''}`, CANVAS_W / 2, 685, `${Math.round(48 * fontScale)}px ${fontPreset.titleFont}`, t, {
        alpha: p3, palette, sweep: false, lightBg: style.lightBg, maxWidth: maxLandW
      });
      this.drawDivider(CANVAS_W / 2, 755, 500 * p3, style.accent, p3);
      const d = project.dateFormatted || { solarFullKm: '', lunarLine1: '', lunarLine2: '', englishDate: '' };
      this.drawSubText(`${d.solarFullKm} • ${d.lunarLine1} ${d.lunarLine2}`, CANVAS_W / 2, 818, `${Math.round(28 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p3, 'center', !style.lightBg, maxLandW);
      this.drawSubText(d.englishDate, CANVAS_W / 2, 872, `italic ${Math.round(28 * fontScale)}px ${fontPreset.enFont}`, subCol, p3 * 0.9, 'center', !style.lightBg, maxLandW);
    } else if (seg.type === 'groom' || seg.type === 'bride') {
      const isGroom = seg.type === 'groom';
      const img = this.getImage(seg.photoObj?.src);
      const fx = isGroom ? CANVAS_W * 0.67 + (1 - p1) * 75 : CANVAS_W * 0.33 - (1 - p1) * 75;
      const tx = isGroom ? CANVAS_W * 0.27 - (1 - p2) * 60 : CANVAS_W * 0.72 + (1 - p2) * 60;
      const roleObj = isGroom ? occDef.person1Role : occDef.person2Role;
      const slotFrame = (seg.photoObj?.customFrame && seg.photoObj.customFrame !== 'auto')
        ? seg.photoObj.customFrame
        : 'circleFloral';
      const kb = seg.photoObj?.kenBurns && seg.photoObj.kenBurns !== 'auto' ? seg.photoObj.kenBurns : (project.kenBurnsGlobal || 'auto');
      ctx.save(); ctx.globalAlpha = p1;
      this.drawFramedPhoto(slotFrame, fx, CANVAS_H * 0.51, 325, img, seg.photoObj?.crop, style, lt, dur, t, null, null, null, null, kb);
      ctx.restore();
      this.drawSubText(lang === 'zh' ? roleObj.zh : roleObj.km, tx, CANVAS_H * 0.36, `${Math.round(40 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p2, 'center', !style.lightBg, 760);
      this.drawGoldText(isGroom ? project.groomKm : project.brideKm, tx, CANVAS_H * 0.49, `${Math.round(78 * fontScale)}px ${fontPreset.titleFont}`, t, {
        alpha: p2, palette, sweep, lightBg: style.lightBg, maxWidth: 760
      });
      this.drawDivider(tx, CANVAS_H * 0.59, 340 * p2, style.accent, p2);
      this.drawSubText(isGroom ? project.groomEn : project.brideEn, tx, CANVAS_H * 0.66, `italic ${Math.round(44 * fontScale)}px ${fontPreset.enFont}`, subCol, p2, 'center', !style.lightBg, 760);
      this.drawSubText(roleObj.en, tx, CANVAS_H * 0.73, `600 22px ${fontPreset.enFont}`, subCol, p2 * 0.85, 'center', !style.lightBg, 760);
    } else if (seg.type === 'photo') {
      const img = this.getImage(seg.photoObj?.src);
      const img2 = this.getImage(seg.secondPhotoObj?.src);
      const img3 = this.getImage(seg.thirdPhotoObj?.src);
      const frame = seg.frame || style.frame;
      const isMulti = isDoubleFrame(frame) || isTripleFrame(frame);
      const fx = isMulti ? CANVAS_W * 0.46 : (seg.photoIndex % 2 === 0 ? CANVAS_W * 0.35 : CANVAS_W * 0.65);
      const tx = isMulti ? CANVAS_W * 0.5 : (seg.photoIndex % 2 === 0 ? CANVAS_W * 0.75 : CANVAS_W * 0.25);
      const mainQuote = lang === 'zh' ? (seg.quote.zh || seg.quote.km) : seg.quote.km;

      ctx.save(); ctx.globalAlpha = p1;
      this.drawFramedPhoto(frame, fx, isMulti ? CANVAS_H * 0.44 : CANVAS_H * 0.5, isMulti ? 300 : 315, img, seg.photoObj?.crop, style, lt, dur, t, img2, seg.secondPhotoObj?.crop, img3, seg.thirdPhotoObj?.crop, seg.kenBurns || 'auto');
      ctx.restore();

      const hasKaraoke = Boolean(project.karaoke?.enabled && project.karaoke?.cues?.length);
      const hasCustomCeremonyQuote = Boolean(seg.photoObj?.customQuoteKm || seg.photoObj?.customQuoteEn);
      const hideForKaraoke = hasKaraoke && project.karaoke?.hideAutoQuotes !== false && !hasCustomCeremonyQuote;

      if (!hideForKaraoke) {
        if (isMulti) {
          this.drawGoldText(mainQuote, CANVAS_W / 2, CANVAS_H * 0.84, `${Math.round(58 * fontScale)}px ${fontPreset.titleFont}`, t, {
            alpha: p2, palette, sweep, lightBg: style.lightBg, maxWidth: CANVAS_W - 220
          });
          this.drawSubText(seg.quote.en.toUpperCase(), CANVAS_W / 2, CANVAS_H * 0.92, `600 24px ${fontPreset.enFont}`, subCol, p2, 'center', !style.lightBg, CANVAS_W - 220);
        } else {
          this.drawGoldText(mainQuote, tx, CANVAS_H * 0.44, `${Math.round(52 * fontScale)}px ${fontPreset.titleFont}`, t, {
            alpha: p2, palette, sweep, lightBg: style.lightBg, maxWidth: 820
          });
          this.drawDivider(tx, CANVAS_H * 0.535, 320 * p2, style.accent, p2);
          this.drawSubText(seg.quote.en, tx, CANVAS_H * 0.61, `italic ${Math.round(34 * fontScale)}px ${fontPreset.enFont}`, subCol, p2, 'center', !style.lightBg, 820);
        }
      }
    } else if (seg.type === 'closing') {
      const img = this.getImage(seg.photoObj?.src);
      if (img) {
        const closingFrame = (seg.photoObj?.customFrame && seg.photoObj.customFrame !== 'auto')
          ? seg.photoObj.customFrame
          : 'khmerArch';
        const kb = seg.photoObj?.kenBurns && seg.photoObj.kenBurns !== 'auto' ? seg.photoObj.kenBurns : (project.kenBurnsGlobal || 'auto');
        ctx.save(); ctx.globalAlpha = p1;
        this.drawFramedPhoto(closingFrame, CANVAS_W / 2, 295, 225, img, seg.photoObj?.crop, style, lt, dur, t, null, null, null, null, kb);
        ctx.restore();
      }
      const maxCloseW = CANVAS_W - 200;
      this.drawGoldText(project.closingKm || occDef.closingKm, CANVAS_W / 2, 600, `${Math.round(64 * fontScale)}px ${fontPreset.titleFont}`, t, {
        alpha: p2, palette, sweep, lightBg: style.lightBg, maxWidth: maxCloseW
      });
      this.drawSubText(project.closingEn || occDef.closingEn, CANVAS_W / 2, 682, `italic ${Math.round(38 * fontScale)}px ${fontPreset.enFont}`, subCol, p2, 'center', !style.lightBg, maxCloseW);
      this.drawDivider(CANVAS_W / 2, 742, 460 * p3, style.accent, p3);
      this.drawSubText(project.thankYouKm || occDef.thankYouKm, CANVAS_W / 2, 808, `${Math.round(32 * fontScale)}px ${fontPreset.bodyFont}`, subCol, p3, 'center', !style.lightBg, maxCloseW);
      this.drawGoldText(`${project.groomKm}${project.brideKm ? sep + project.brideKm : ''}`, CANVAS_W / 2, 890, `${Math.round(40 * fontScale)}px ${fontPreset.titleFont}`, t, {
        alpha: p3, palette, sweep: false, lightBg: style.lightBg, maxWidth: maxCloseW
      });
    }

    // Atmosphere particles on top + optional layered Floating Wedding Prop (with custom Color/Size/Speed/Count/Motion)
    const pOpts = project.particleOpts || null;
    this.drawParticles(project.particleOverride || 'auto', style, t, occasion, pOpts);
    if (project.floatingProp && project.floatingProp !== 'none') {
      this.drawParticles(project.floatingProp, style, t + 1.7, occasion, pOpts);
    }
  }

  _renderSegmentToBuffer(bufCanvas, project, seg, t, entryLead) {
    const prevCanvas = this.canvas;
    const prevCtx = this.ctx;
    const bctx = bufCanvas.getContext('2d');
    this.canvas = bufCanvas;
    this.ctx = bctx;
    bctx.save();
    bctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    try {
      this._renderSegment(project, seg, t, entryLead);
    } finally {
      bctx.restore();
      this.canvas = prevCanvas;
      this.ctx = prevCtx;
    }
  }

  // =========================================================================
  // MASTER FRAME RENDERER (TRUE SEAMLESS A -> B TRANSITIONS, ZERO POP/SNAP!)
  // =========================================================================
  _renderScene(project, timeline, t) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const { segments, totalDuration } = timeline;

    // Check if current time t falls inside any segment-to-segment transition window [tp - half, tp + half]
    let activeCut = null;
    for (let i = 1; i < segments.length; i++) {
      const tp = segments[i].start;
      const half = this._getCutHalf(project, segments, i);
      if (half > 0 && Math.abs(t - tp) < half) {
        const tr = this._resolveCutTransition(project, segments, i);
        if (tr && tr !== 'none') {
          activeCut = { idxA: i - 1, idxB: i, tp, half, tr };
          break;
        }
      }
    }

    const entryLeadFor = (idx) => {
      if (idx <= 0) return 0;
      const tr = this._resolveCutTransition(project, segments, idx);
      if (!tr || tr === 'none') return 0;
      return Math.max(this._getCutHalf(project, segments, idx) * 1.45, 0.95);
    };

    if (activeCut && this._ensureTransBuffers(W, H)) {
      const { idxA, idxB, tp, half, tr } = activeCut;
      const prog = clamp((t - (tp - half)) / (half * 2));
      this._renderSegmentToBuffer(this._transBufA, project, segments[idxA], t, entryLeadFor(idxA));
      this._renderSegmentToBuffer(this._transBufB, project, segments[idxB], t, entryLeadFor(idxB));
      ctx.clearRect(0, 0, W, H);
      this.compositeWeddingTransition(tr, this._transBufA, this._transBufB, prog, segments[idxB].style);
    } else {
      let segIdx = segments.findIndex((s) => t >= s.start && t < s.end);
      if (segIdx < 0) segIdx = segments.length - 1;
      this._renderSegment(project, segments[segIdx], t, entryLeadFor(segIdx));
    }

    // V3 Blank Track Custom Overlays (Text / Photo / Video with Frame & In/Out Effects)
    this.drawOverlays(project, t);

    // Studio / Bridal Shop Corner Logo Watermark (visible in Preview, 4K Cover, and MP4 Export)
    this.drawStudioWatermark(project);

    // Karaoke Word-Wipe Lyrics from external .SRT / .LRC file
    this.drawKaraokeLyrics(project, t);

    // Fade-in & Fade-out
    if (t < 0.7) {
      ctx.fillStyle = `rgba(0,0,0,${(1 - t / 0.7).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    } else if (t > totalDuration - 1.5) {
      ctx.fillStyle = `rgba(0,0,0,${clamp((t - (totalDuration - 1.5)) / 1.5).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  render(project, timeline, t, opts = {}) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const { segments } = timeline;
    if (!segments.length) return;

    ctx.save();
    ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    const prevBypass = this.bypassColor;
    try {
      if (this.compareSplit && !opts.forExport && !prevBypass) {
        // 1. Render graded full scene (After)
        this.bypassColor = false;
        this._renderScene(project, timeline, t);

        // 2. Render ungraded scene clipped to left half (Before)
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W * 0.5, H);
        ctx.clip();
        this.bypassColor = true;
        this._renderScene(project, timeline, t);
        ctx.restore();
        this.bypassColor = false;

        // 3. Draw Before | After split divider & crisp badges
        const sx = W * 0.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(242, 201, 107, 0.95)';
        ctx.lineWidth = Math.max(2, Math.round(W * 0.0022));
        ctx.shadowColor = 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, H);
        ctx.stroke();

        const badgeFontPx = Math.max(18, Math.round(Math.min(W, H) * 0.022));
        ctx.font = `700 ${badgeFontPx}px system-ui, sans-serif`;
        ctx.textBaseline = 'middle';
        const drawBadge = (label, bx, align) => {
          const padX = 14;
          const bw = ctx.measureText(label).width + padX * 2;
          const bh = Math.round(badgeFontPx * 1.75);
          const rx = align === 'right' ? bx - bw : bx;
          const ry = Math.round(H * 0.03);
          ctx.fillStyle = align === 'right' ? 'rgba(15, 22, 42, 0.82)' : 'rgba(180, 128, 22, 0.90)';
          ctx.beginPath();
          ctx.roundRect(rx, ry, bw, bh, 8);
          ctx.fill();
          ctx.fillStyle = align === 'right' ? '#e8eefc' : '#0b0f1c';
          ctx.textAlign = 'center';
          ctx.fillText(label, rx + bw / 2, ry + bh / 2);
        };
        drawBadge('BEFORE', sx - 16, 'right');
        drawBadge('AFTER', sx + 16, 'left');
        ctx.restore();
      } else {
        this._renderScene(project, timeline, t);
      }
    } finally {
      this.bypassColor = prevBypass;
      ctx.restore();
    }
  }

  drawOverlays(project, t) {
    const overlays = Array.isArray(project?.overlays) ? project.overlays : [];
    if (!overlays.length) return;
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const style = STYLES_100.find((s) => s.id === project?.styleId) || STYLES_100[0];

    for (const ov of overlays) {
      if (!ov) continue;
      const st = Number(ov.start) || 0;
      const dur = Math.max(0.4, Number(ov.duration) || 4);
      if (t < st || t > st + dur) continue;

      const lt = t - st;
      const rem = (st + dur) - t;
      const fadeDur = Math.min(0.75, dur * 0.34);
      const inP = easeOutCubic(clamp(lt / Math.max(0.08, fadeDur)));
      const outP = easeOutCubic(clamp(rem / Math.max(0.08, fadeDur)));
      const effP = Math.min(inP, outP);

      const eff = ov.effect || 'fade';
      let alpha = effP;
      let sc = 1.0;
      let dy = 0;
      if (eff === 'pop') {
        const u = clamp(lt / Math.max(0.08, fadeDur)) - 1;
        const back = 1 + 2.70158 * u * u * u + 1.70158 * u * u;
        sc = lt < fadeDur ? (0.35 + 0.65 * back) : (0.5 + 0.5 * outP);
      } else if (eff === 'zoom') {
        sc = lt < fadeDur ? (0.45 + 0.55 * inP) : (rem < fadeDur ? (1.0 + 0.22 * (1 - outP)) : (1.0 + 0.04 * Math.sin((lt - fadeDur) * 2.2)));
      } else if (eff === 'slideUp') {
        dy = ((1 - inP) * 140 - (1 - outP) * 100) * (H / 1080);
      } else if (eff === 'slideDown') {
        dy = (-(1 - inP) * 140 + (1 - outP) * 100) * (H / 1080);
      }

      const cx = ((ov.xPct !== undefined ? Number(ov.xPct) : 50) / 100) * W;
      const cy = ((ov.yPct !== undefined ? Number(ov.yPct) : 50) / 100) * H + dy;

      if (ov.type === 'text') {
        const txt = String(ov.text || '').trim();
        if (!txt) continue;
        const targetFontId = ov.fontPreset || project.fontPreset || 'royal';
        const fp = FONT_PRESETS.find((f) => f.id === targetFontId) || FONT_PRESETS[0];
        const px = Math.max(16, Math.round((Number(ov.fontSize) || 52) * (W / 1920)));
        const font = `700 ${px}px ${fp.titleFont}`;
        const tStyle = ov.textStyle || 'gold';
        if (tStyle === 'white') {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(cx, cy);
          ctx.scale(sc, sc);
          ctx.font = font;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(0,0,0,0.85)';
          ctx.shadowBlur = 12;
          ctx.lineWidth = Math.max(3, Math.round(px * 0.12));
          ctx.strokeStyle = 'rgba(12, 8, 18, 0.92)';
          ctx.strokeText(txt, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(txt, 0, 0);
          ctx.restore();
        } else {
          this.drawGoldText(txt, cx, cy, font, t, {
            alpha,
            scale: sc,
            palette: tStyle,
            sweep: project?.lightSweep !== false
          });
        }
      } else if ((ov.type === 'photo' || ov.type === 'video') && ov.src) {
        const img = this.getImage(ov.src);
        if (!img) continue;
        const baseSize = Math.round(Math.min(W, H) * ((Number(ov.scale) || 34) / 100) * sc);
        if (!ov.frame || ov.frame === 'none') {
          const mw = img.videoWidth || img.width || 16;
          const mh = img.videoHeight || img.height || 9;
          const asp = Math.max(0.5, Math.min(2.0, mw / mh));
          const bw = asp >= 1 ? baseSize : Math.round(baseSize * asp);
          const bh = asp >= 1 ? Math.round(baseSize / asp) : baseSize;
          const x = cx - bw / 2;
          const y = cy - bh / 2;
          const rad = Math.round(Math.min(bw, bh) * 0.08);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.shadowColor = 'rgba(0,0,0,0.55)';
          ctx.shadowBlur = 18;
          ctx.beginPath();
          ctx.roundRect(x, y, bw, bh, rad);
          ctx.clip();
          this.drawImageCover(img, x, y, bw, bh, 1.0, 0, 0, null);
          ctx.restore();
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = 'rgba(242, 201, 107, 0.85)';
          ctx.lineWidth = Math.max(2, Math.round(W * 0.002));
          ctx.beginPath();
          ctx.roundRect(x, y, bw, bh, rad);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          ctx.globalAlpha = alpha;
          this.drawFramedPhoto(ov.frame, cx, cy, baseSize, img, null, style, lt, dur, t);
          ctx.restore();
        }
      }
    }
  }

  drawStudioWatermark(project) {
    const logo = project?.studioLogo;
    if (!logo || logo.enabled === false || !logo.src) return;
    const img = this.getImage(logo.src);
    if (!img) return;
    const iw = img.naturalWidth || img.width || 200;
    const ih = img.naturalHeight || img.height || 200;
    if (!iw || !ih) return;

    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const scale = Math.max(0.4, Math.min(2.2, Number(logo.scale) || 1.0));
    const opacity = Math.max(0.1, Math.min(1.0, Number(logo.opacity) ?? 0.85));
    const maxBox = Math.round(145 * scale);
    const ratio = Math.min(maxBox / iw, maxBox / ih);
    const dw = Math.round(iw * ratio);
    const dh = Math.round(ih * ratio);
    const padX = W < H ? 52 : 74;
    const padY = W < H ? 52 : 66;
    const pos = logo.position || 'top-right';
    const x = (pos === 'top-left' || pos === 'bottom-left') ? padX : (W - padX - dw);
    const y = (pos === 'bottom-left' || pos === 'bottom-right') ? (H - padY - dh) : padY;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 12;
    ctx.drawImage(img, x, y, dw, dh);
    ctx.restore();
  }

  // =========================================================================
  // KARAOKE WORD-BY-WORD WIPE LYRICS RENDERER (.SRT / .LRC)
  // =========================================================================
  drawKaraokeLyrics(project, t) {
    const kr = project?.karaoke;
    if (!kr || kr.enabled === false || !Array.isArray(kr.cues) || !kr.cues.length) {
      this._karaokeHitBox = null;
      return;
    }

    const KARAOKE_THEMES = {
      goldWipe:       { border: 'rgba(242, 201, 107, 0.55)', glow: 'rgba(255, 200, 60, 0.85)',  stroke: '#3b2200', spark: '#fff7cc', stops: ['#fffbe6', '#ffd866', '#d49216', '#fff0b3'] },
      duetTwoLine:    { border: 'rgba(242, 201, 107, 0.55)', glow: 'rgba(255, 200, 60, 0.85)',  stroke: '#3b2200', spark: '#fff7cc', stops: ['#fffbe6', '#ffd866', '#d49216', '#fff0b3'], twoLine: true },
      pinkRoseWipe:   { border: 'rgba(255, 165, 205, 0.55)', glow: 'rgba(255, 110, 175, 0.85)', stroke: '#4a0c28', spark: '#ffd6ea', stops: ['#fff0f7', '#ff85b8', '#e04888', '#ffd1e6'] },
      emeraldJade:    { border: 'rgba(72, 235, 168, 0.55)',  glow: 'rgba(46, 232, 154, 0.85)',  stroke: '#063320', spark: '#c8fff0', stops: ['#e8fff6', '#5cf2b4', '#12b874', '#b8ffe4'] },
      sapphireBlue:   { border: 'rgba(96, 195, 255, 0.55)',  glow: 'rgba(56, 189, 248, 0.85)',  stroke: '#092447', spark: '#d6f2ff', stops: ['#eef9ff', '#67d1ff', '#1684d4', '#bfe9ff'] },
      rubyCrimson:    { border: 'rgba(255, 110, 130, 0.55)', glow: 'rgba(255, 77, 109, 0.85)',  stroke: '#470614', spark: '#ffd4dc', stops: ['#fff0f3', '#ff758f', '#d91c45', '#ffc2ce'] },
      violetAmethyst: { border: 'rgba(198, 138, 255, 0.55)', glow: 'rgba(192, 132, 252, 0.85)', stroke: '#2c0a4a', spark: '#f2e0ff', stops: ['#faf0ff', '#cf96ff', '#8b3fd9', '#ead1ff'] },
      sunsetAmber:    { border: 'rgba(255, 168, 92, 0.55)',  glow: 'rgba(251, 146, 60, 0.85)',  stroke: '#451a03', spark: '#ffedd5', stops: ['#fff7ed', '#fdba74', '#ea580c', '#fef08a'] },
      silverIce:      { border: 'rgba(203, 213, 225, 0.6)',  glow: 'rgba(226, 232, 240, 0.85)', stroke: '#1e293b', spark: '#ffffff', stops: ['#ffffff', '#e2e8f0', '#94a3b8', '#f8fafc'] },
      neonCyan:       { border: 'rgba(0, 245, 212, 0.6)',    glow: 'rgba(0, 245, 212, 0.9)',    stroke: '#032b2b', spark: '#b5fff4', stops: ['#e6fffa', '#00f5d4', '#00bbf9', '#a5fff8'] },
      champagnePearl: { border: 'rgba(243, 229, 171, 0.55)', glow: 'rgba(243, 229, 171, 0.8)',  stroke: '#3a2d12', spark: '#fffbeb', stops: ['#fffdf5', '#f3e5ab', '#c9b06b', '#fff8dc'] },
      duetGoldPink:   { border: 'rgba(255, 184, 210, 0.55)', glow: 'rgba(255, 198, 90, 0.85)',  stroke: '#3d1924', spark: '#ffe6f0', stops: ['#fffbe6', '#ffd166', '#ff70a6', '#ffe0ec'], twoLine: true },
      rainbowFestival:{ border: 'rgba(255, 215, 130, 0.6)',  glow: 'rgba(255, 180, 120, 0.85)', stroke: '#1f1035', spark: '#ffffff', stops: ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff'], horizontal: true }
    };

    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const isPortrait = H > W;
    const fontPreset = FONT_PRESETS.find((f) => f.id === project.fontPreset) || FONT_PRESETS[0];
    const tempo = Math.max(0.5, Math.min(2.0, Number(kr.tempoScale) || 1.0));
    const offset = Number(kr.offsetSec) || 0;
    const wipeSpeed = Math.max(0.25, Math.min(3.0, Number(kr.wipeSpeed) || 1.0));
    const sizeScale = Math.max(0.6, Math.min(1.6, Number(kr.fontSize) || 1.0));
    const kStyle = kr.style || 'goldWipe';
    const theme = KARAOKE_THEMES[kStyle] || KARAOKE_THEMES.goldWipe;

    // Map each cue to effective timeline timestamps using tempoScale & offsetSec
    let activeIdx = -1;
    let activeStart = 0;
    let activeEnd = 0;
    for (let i = 0; i < kr.cues.length; i++) {
      const c = kr.cues[i];
      const st = (Number(c.start) / tempo) + offset;
      const en = (Number(c.end) / tempo) + offset;
      if (t >= st - 0.12 && t <= en + 0.18) {
        activeIdx = i;
        activeStart = st;
        activeEnd = Math.max(st + 0.2, en);
        break;
      }
    }
    if (activeIdx < 0) {
      this._karaokeHitBox = null;
      return;
    }

    const cue = kr.cues[activeIdx];
    const nextCue = (theme.twoLine && activeIdx + 1 < kr.cues.length) ? kr.cues[activeIdx + 1] : null;
    const text = String(cue.text || '').replace(/\s+/g, ' ').trim();
    if (!text) return;

    const cueDur = Math.max(0.2, activeEnd - activeStart);
    const rawProg = clamp((t - activeStart) / cueDur);
    // Calculate word-accurate or smooth wipe progress (0..1) adjusted by wipeSpeed
    let fillRatio = clamp(rawProg * wipeSpeed);
    const wordTimeline = (Array.isArray(cue.words) && cue.words.length > 1)
      ? cue.words.map((w) => ({ text: w.word, start: w.start, end: w.end }))
      : (Array.isArray(cue.khmerWords) && cue.khmerWords.length > 1
        ? cue.khmerWords.map((w) => ({ text: w.text, start: Number(cue.start) + w.start, end: Number(cue.start) + w.end }))
        : null);

    if (wordTimeline) {
      let charTotal = 0;
      const spans = wordTimeline.map((w) => {
        const len = Math.max(1, String(w.text || '').length);
        const s = { ...w, charStart: charTotal, charLen: len };
        charTotal += len + 1;
        return s;
      });
      const tOrig = (t - offset) * tempo;
      for (const sp of spans) {
        if (tOrig >= sp.start && tOrig <= sp.end) {
          const wp = clamp(((tOrig - sp.start) / Math.max(0.08, sp.end - sp.start)) * wipeSpeed);
          fillRatio = clamp((sp.charStart + sp.charLen * wp) / Math.max(1, charTotal));
          break;
        } else if (tOrig > sp.end) {
          fillRatio = clamp((sp.charStart + sp.charLen) / Math.max(1, charTotal));
        }
      }
    }

    // Smooth entry/exit fade for the lyric bar
    const fadeIn = clamp((t - (activeStart - 0.12)) / 0.18);
    const fadeOut = clamp(((activeEnd + 0.18) - t) / 0.20);
    const alpha = Math.min(fadeIn, fadeOut);
    if (alpha <= 0.01) return;

    const basePx = Math.round((isPortrait ? 44 : 48) * sizeScale);
    const fontStr = `700 ${basePx}px ${fontPreset.titleFont}`;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = fontStr;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxLineW = W - (isPortrait ? 120 : 240);
    const tm = ctx.measureText(text);
    const measuredW = Math.max(80, tm.width);
    const fitScale = measuredW > maxLineW ? (maxLineW / measuredW) : 1;
    const drawW = measuredW * fitScale;
    const cy = kr.yPct !== undefined
      ? (Number(kr.yPct) / 100) * H
      : (isPortrait ? (nextCue ? H * 0.885 : H * 0.915) : (nextCue ? H * 0.875 : H * 0.915));
    const cx = kr.xPct !== undefined ? (Number(kr.xPct) / 100) * W : W / 2;

    // Exact Khmer glyph ink bounds (including tall upper vowels ី/់ and lower subscripts ូ/្ដ)
    const rawAscent = (tm.actualBoundingBoxAscent && tm.actualBoundingBoxAscent > basePx * 0.35)
      ? tm.actualBoundingBoxAscent
      : basePx * 0.78;
    const rawDescent = (tm.actualBoundingBoxDescent && tm.actualBoundingBoxDescent > basePx * 0.18)
      ? tm.actualBoundingBoxDescent
      : basePx * 0.48;

    let maxVisualW = drawW;
    let extraSecondLineH = 0;
    if (nextCue && nextCue.text) {
      const nextTextTmp = String(nextCue.text).replace(/\s+/g, ' ').trim();
      if (nextTextTmp) {
        const subPxTmp = Math.round(basePx * 0.72);
        ctx.save();
        ctx.font = `600 ${subPxTmp}px ${fontPreset.bodyFont}`;
        const nwTmp = Math.min(maxLineW, Math.max(60, ctx.measureText(nextTextTmp).width));
        ctx.restore();
        maxVisualW = Math.max(drawW, nwTmp);
        extraSecondLineH = basePx * 1.02;
      }
    }

    // 1. Sleek Pill Backdrop & Border with 100% EQUAL PADDING ALL AROUND (Top = Bottom = Left = Right!)
    const showBg = kr.showBg !== false;
    const showBorder = kr.showBorder !== false;
    const strokeHalf = 5 * fitScale;
    const pad = Math.round(20 * sizeScale); // Identical padding on all 4 sides!
    const inkTop = -rawAscent * fitScale - strokeHalf;
    const inkBot = rawDescent * fitScale + strokeHalf + extraSecondLineH;
    const inkHalfW = maxVisualW / 2 + strokeHalf;
    const pillX = cx - inkHalfW - pad;
    const pillW = (inkHalfW + pad) * 2;
    const pillY = cy + inkTop - pad;
    const pillH = (inkBot - inkTop) + pad * 2;
    this._karaokeHitBox = { x: pillX, y: pillY, w: pillW, h: pillH, cx, cy };

    if (showBg || showBorder) {
      const pillRadius = Math.min(26, Math.round(pillH * 0.32));

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, pillRadius);
      if (showBg) {
        ctx.fillStyle = 'rgba(8, 10, 24, 0.62)';
        ctx.fill();
      }
      if (showBorder) {
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Render Active Karaoke Line (Base Pearl-White + Clipped Metallic Word-Wipe Fill)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(fitScale, fitScale);

    // Unsung base stroke + white fill
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeStyle = 'rgba(6, 4, 14, 0.94)';
    ctx.lineWidth = 9;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(text, 0, 0);

    // Progressive Karaoke Word-Wipe Fill (Left -> Right across the words!)
    if (fillRatio > 0.002) {
      const leftX = -measuredW / 2 - 14;
      const wipeW = (measuredW + 28) * fillRatio;
      const clipTop = -rawAscent - 24;
      const clipH = rawAscent + rawDescent + 48;
      ctx.save();
      ctx.beginPath();
      ctx.rect(leftX, clipTop, wipeW, clipH);
      ctx.clip();

      // Glowing stroke + 3D metallic / themed fill
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = theme.stroke;
      ctx.lineWidth = 9;
      ctx.strokeText(text, 0, 0);

      const kg = theme.horizontal
        ? ctx.createLinearGradient(-measuredW / 2, 0, measuredW / 2, 0)
        : ctx.createLinearGradient(0, -basePx * 0.55, 0, basePx * 0.55);
      kg.addColorStop(0, theme.stops[0]);
      kg.addColorStop(0.38, theme.stops[1]);
      kg.addColorStop(0.72, theme.stops[2]);
      kg.addColorStop(1, theme.stops[3]);
      ctx.fillStyle = kg;
      ctx.fillText(text, 0, 0);
      ctx.restore();

      // Sparkling Karaoke Singing Cursor right at the active word edge
      if (fillRatio > 0.02 && fillRatio < 0.98) {
        const sparkX = -measuredW / 2 + measuredW * fillRatio;
        this.drawStarSparkle(sparkX, -basePx * 0.08, 16, 0.92, theme.spark);
      }
    }
    ctx.restore();

    // 3. Optional 2nd KTV Upcoming Line (for 2-Line KTV mode)
    if (nextCue && nextCue.text) {
      const nextText = String(nextCue.text).replace(/\s+/g, ' ').trim();
      if (nextText) {
        const subPx = Math.round(basePx * 0.72);
        ctx.save();
        ctx.font = `600 ${subPx}px ${fontPreset.bodyFont}`;
        const nw = Math.max(60, ctx.measureText(nextText).width);
        const nScale = nw > maxLineW ? (maxLineW / nw) : 1;
        ctx.translate(cx, cy + basePx * 0.98);
        ctx.scale(nScale, nScale);
        ctx.strokeStyle = 'rgba(6, 4, 14, 0.9)';
        ctx.lineWidth = 6;
        ctx.strokeText(nextText, 0, 0);
        ctx.fillStyle = 'rgba(215, 225, 245, 0.78)';
        ctx.fillText(nextText, 0, 0);
        ctx.restore();
      }
    }

    ctx.restore();
  }
}

// =========================================================================
// UNIVERSAL .SRT / .LRC / .VTT KARAOKE PARSER (SUPPORTS WORD TAGS & UTF-8 KHMER)
// =========================================================================
export function parseSrtOrLrcContent(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const clean = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return [];

  const parseTimeToken = (str) => {
    // Matches HH:MM:SS,mmm or MM:SS.mmm or HH:MM:SS.mmm
    const m = String(str).trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?$/);
    if (!m) return null;
    const hh = Number(m[1] || 0);
    const mm = Number(m[2] || 0);
    const ss = Number(m[3] || 0);
    const msStr = (m[4] || '0').padEnd(3, '0').slice(0, 3);
    return hh * 3600 + mm * 60 + ss + Number(msStr) / 1000;
  };

  // Detect .LRC format ([mm:ss.xx]lyric line)
  if (/^\[\d{1,2}:\d{2}(?:[.,]\d{1,3})?\]/m.test(clean) && !clean.includes('-->')) {
    const lines = clean.split('\n');
    const lrcCues = [];
    for (const line of lines) {
      const m = line.match(/^\[(\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\](.*)$/);
      if (!m) continue;
      const st = parseTimeToken(m[1]);
      const txt = m[2].replace(/<\d{1,2}:\d{2}(?:[.,]\d{1,3})?>/g, '').trim();
      if (st !== null && txt) {
        lrcCues.push({ start: Number(st.toFixed(2)), end: Number((st + 4.0).toFixed(2)), text: txt });
      }
    }
    lrcCues.sort((a, b) => a.start - b.start);
    for (let i = 0; i < lrcCues.length - 1; i++) {
      lrcCues[i].end = Number(Math.min(lrcCues[i].start + 6.5, Math.max(lrcCues[i].start + 0.5, lrcCues[i + 1].start - 0.08)).toFixed(2));
    }
    return lrcCues;
  }

  // Standard .SRT / .VTT blocks
  const blocks = clean.split(/\n\s*\n/);
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx < 0) continue;
    const timeLine = lines[arrowIdx];
    const parts = timeLine.split('-->');
    if (parts.length < 2) continue;
    const st = parseTimeToken(parts[0].trim().split(/\s+/)[0]);
    const en = parseTimeToken(parts[1].trim().split(/\s+/)[0]);
    if (st === null || en === null) continue;

    const rawBody = lines.slice(arrowIdx + 1).join(' ');
    // Check for inline word timestamps like <00:00:05,400>word
    const wordTagRe = /<(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)>([^<]+)/g;
    const words = [];
    let wm;
    while ((wm = wordTagRe.exec(rawBody)) !== null) {
      const wst = parseTimeToken(wm[1]);
      const wtxt = wm[2].trim();
      if (wst !== null && wtxt) {
        words.push({ start: wst, end: en, word: wtxt });
      }
    }
    for (let i = 0; i < words.length - 1; i++) {
      words[i].end = Math.max(words[i].start + 0.08, words[i + 1].start);
    }

    const plainText = rawBody
      .replace(/<[^>]+>/g, '')
      .replace(/\{[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (plainText) {
      cues.push({
        start: Number(st.toFixed(2)),
        end: Number(Math.max(st + 0.3, en).toFixed(2)),
        text: plainText,
        ...(words.length > 1 ? { words } : {})
      });
    }
  }
  return cues;
}

let sharedThumbEng = null;

export function renderFrameThumbCanvas(canvas, frameId, style, img, img2, img3) {
  const ctx = canvas.getContext('2d');
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);

  const bg = ctx.createRadialGradient(cw / 2, ch / 2, 8, cw / 2, ch / 2, cw * 0.75);
  bg.addColorStop(0, style?.bg?.[0] || '#2b1b0a');
  bg.addColorStop(0.6, style?.bg?.[1] || '#120b05');
  bg.addColorStop(1, style?.bg?.[2] || '#060403');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cw, ch);

  const slots = getFrameSlotCount(frameId);
  if (!sharedThumbEng) sharedThumbEng = new WeddingCanvasEngine(canvas);
  sharedThumbEng.canvas = canvas;
  sharedThumbEng.ctx = ctx;
  ctx.save();
  // Virtual 1000x660 stage scaled cleanly into thumbnail canvas
  const sx = cw / 1000;
  const sy = ch / 660;
  ctx.scale(sx, sy);
  const cx = slots === 3 ? 445 : (slots === 2 ? 450 : 500);
  const cy = 335;
  const size = slots === 3 ? 185 : (slots === 2 ? 210 : 230);
  sharedThumbEng.drawFramedPhoto(frameId, cx, cy, size, img || null, null, style, 0.5, 7, 1.2, img2 || img || null, null, img3 || img2 || img || null, null, 'static');
  ctx.restore();
}

// =========================================================================
// 100% FREE OFFLINE ON-DEVICE SMART FACE / PORTRAIT DETECTOR ($0, NO API KEY)
// Uses Chromium FaceDetector when available + fast skin-tone & upper-head saliency analysis
// =========================================================================
export async function autoDetectPortraitCrop(img) {
  if (!img) return { zoom: 1, panX: 0, panY: 0 };
  const iw = img.naturalWidth || img.width || 0;
  const ih = img.naturalHeight || img.height || 0;
  if (!iw || !ih) return { zoom: 1, panX: 0, panY: 0 };

  // 1. Try Chromium's native on-device FaceDetector API first (if enabled in OS/Chromium)
  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
      const faces = await detector.detect(img);
      if (faces && faces.length > 0) {
        let minX = iw, minY = ih, maxX = 0, maxY = 0;
        for (const f of faces) {
          const b = f.boundingBox;
          minX = Math.min(minX, b.x);
          minY = Math.min(minY, b.y);
          maxX = Math.max(maxX, b.x + b.width);
          maxY = Math.max(maxY, b.y + b.height);
        }
        const fcx = (minX + maxX) / 2 / iw; // 0..1
        const fcy = (minY + maxY) / 2 / ih; // 0..1
        const panX = clamp((0.5 - fcx) * 1.4, -0.85, 0.85);
        const panY = clamp((0.46 - fcy) * 1.55, -0.85, 0.95);
        return { zoom: 1.08, panX: Number(panX.toFixed(2)), panY: Number(panY.toFixed(2)) };
      }
    } catch (_) {}
  }

  // 2. Fast 100% Offline Skin-Tone & Upper-Head Portrait Saliency Analyzer (72x72 offscreen canvas)
  if (typeof document !== 'undefined') {
    try {
      const sw = 72, sh = 72;
      const cv = document.createElement('canvas');
      cv.width = sw;
      cv.height = sh;
      const c = cv.getContext('2d');
      c.drawImage(img, 0, 0, sw, sh);
      const data = c.getImageData(0, 0, sw, sh).data;

      let sumX = 0, sumY = 0, sumW = 0;
      for (let y = Math.floor(sh * 0.08); y < Math.floor(sh * 0.72); y++) {
        for (let x = Math.floor(sw * 0.12); x < Math.floor(sw * 0.88); x++) {
          const i = (y * sw + x) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          // Warm human skin chromaticity + portrait head-zone prior (upper-center bias)
          const isSkin = r > 85 && g > 45 && b > 25 && r > g && g > b && (r - b) > 22 && (r - g) < 115;
          if (isSkin) {
            const headPrior = y < sh * 0.48 ? 1.85 : 0.75;
            const centerPrior = 1.2 - Math.abs(x / sw - 0.5);
            const w = headPrior * centerPrior;
            sumX += (x / sw) * w;
            sumY += (y / sh) * w;
            sumW += w;
          }
        }
      }

      if (sumW > 14) {
        const cx = sumX / sumW;
        const cy = sumY / sumW;
        const isVertical = ih > iw * 1.08;
        const targetY = isVertical ? 0.44 : 0.47;
        const panX = clamp((0.5 - cx) * 1.15, -0.65, 0.65);
        const panY = clamp((targetY - cy) * (isVertical ? 1.65 : 1.2), -0.65, 0.85);
        const zoom = isVertical ? 1.08 : 1.04;
        return { zoom, panX: Number(panX.toFixed(2)), panY: Number(panY.toFixed(2)) };
      }
    } catch (_) {}
  }

  // 3. Aspect-ratio fallback for vertical portraits
  if (ih > iw * 1.15) {
    return { zoom: 1.06, panX: 0, panY: 0.24 };
  }
  return { zoom: 1, panX: 0, panY: 0 };
}
