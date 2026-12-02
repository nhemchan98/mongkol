const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fileURLToPath } = require('url');
const { spawn } = require('child_process');
const securityManager = require('./securityManager');

let cachedAddon = null;
let loadAttempted = false;

const PACK_HEADER = Buffer.from('MKPK1', 'utf8');
const PACK_FALLBACK_KEY = crypto.createHash('sha256').update('mongkol-pack-aes256-v1:khmer-wedding-studio').digest();

function getAddon() {
  if (loadAttempted) return cachedAddon;
  loadAttempted = true;
  const candidates = [
    path.join(__dirname, '..', '..', 'rust-core', 'kcut-turbo-core.node'),
    path.join(process.resourcesPath || '', 'bin', 'kcut-turbo-core.node'),
    path.join(__dirname, '..', '..', 'resources-bin', 'kcut-turbo-core.node')
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      try {
        cachedAddon = require(p);
        return cachedAddon;
      } catch (err) {
        console.warn('[turboBridge] Failed loading addon at', p, err.message);
      }
    }
  }
  return null;
}

function getTurboInfo() {
  const addon = getAddon();
  if (!addon) return { available: false, fallback: 'js-dsp' };
  try {
    return { available: true, ...addon.getTurboEngineInfo() };
  } catch (err) {
    return { available: false, error: err.message };
  }
}

function resolveLocalPath(pathOrUrl) {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return '';
  if (pathOrUrl.startsWith('file://')) {
    try {
      return fileURLToPath(pathOrUrl);
    } catch (_) {
      return decodeURIComponent(pathOrUrl.replace(/^file:\/\/\/?/, ''));
    }
  }
  return pathOrUrl;
}

/**
 * Decode audio file to raw PCM (f32le @ sampleRate) using bundled ffmpeg.
 */
function decodeAudioToPcmF32(ffmpegBin, audioPath, sampleRate = 22050, channels = 1) {
  return new Promise((resolve, reject) => {
    const args = [
      '-hide_banner', '-loglevel', 'error',
      '-i', audioPath,
      '-vn',
      '-ac', String(channels),
      '-ar', String(sampleRate),
      '-f', 'f32le',
      'pipe:1'
    ];
    const proc = spawn(ffmpegBin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: securityManager.getSanitizedChildEnv()
    });
    const chunks = [];
    let errText = '';
    proc.stdout.on('data', (c) => chunks.push(c));
    proc.stderr.on('data', (d) => { errText += d.toString(); });
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(errText || `ffmpeg decode failed (${code})`));
      resolve(Buffer.concat(chunks));
    });
    proc.on('error', reject);
  });
}

/**
 * Decode audio file to s16le PCM buffer for extractWaveformPeaksFast.
 */
function decodeAudioToPcmS16(ffmpegBin, audioPath, sampleRate = 22050, channels = 1) {
  return new Promise((resolve, reject) => {
    const args = [
      '-hide_banner', '-loglevel', 'error',
      '-i', audioPath,
      '-vn',
      '-ac', String(channels),
      '-ar', String(sampleRate),
      '-f', 's16le',
      'pipe:1'
    ];
    const proc = spawn(ffmpegBin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: securityManager.getSanitizedChildEnv()
    });
    const chunks = [];
    let errText = '';
    proc.stdout.on('data', (c) => chunks.push(c));
    proc.stderr.on('data', (d) => { errText += d.toString(); });
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(errText || `ffmpeg s16 decode failed (${code})`));
      resolve(Buffer.concat(chunks));
    });
    proc.on('error', reject);
  });
}

/**
 * JS DSP fallback for waveform peaks + BPM beat detection when native .node addon is unavailable (e.g. macOS).
 */
function analyzeAudioJsFallback(f32Arr, sampleRate, duration, targetBars = 260) {
  const sampleCount = f32Arr.length;
  const samplesPerPeak = Math.max(64, Math.floor(sampleCount / targetBars));
  const peaks = [];
  let globalPeak = 0.0001;
  for (let i = 0; i < sampleCount; i += samplesPerPeak) {
    const end = Math.min(sampleCount, i + samplesPerPeak);
    let maxAbs = 0;
    for (let j = i; j < end; j++) {
      const a = Math.abs(f32Arr[j]);
      if (a > maxAbs) maxAbs = a;
    }
    if (maxAbs > globalPeak) globalPeak = maxAbs;
    peaks.push(Math.min(1, maxAbs));
  }

  // Energy flux onset & autocorrelation BPM estimator (60..170 BPM)
  const hop = 512;
  const frames = Math.floor(sampleCount / hop);
  const flux = new Float32Array(frames);
  let prevE = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const base = f * hop;
    for (let k = 0; k < hop; k++) {
      const v = f32Arr[base + k];
      sum += v * v;
    }
    const e = Math.sqrt(sum / hop);
    flux[f] = Math.max(0, e - prevE);
    prevE = e;
  }
  const envRate = sampleRate / hop;
  const minLag = Math.max(1, Math.round((60 / 170) * envRate));
  const maxLag = Math.min(frames - 1, Math.round((60 / 65) * envRate));
  let bestLag = Math.round((60 / 110) * envRate);
  let bestScore = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let acc = 0;
    for (let i = 0; i + lag < frames; i++) {
      acc += flux[i] * flux[i + lag];
    }
    if (acc > bestScore) {
      bestScore = acc;
      bestLag = lag;
    }
  }
  const bpm = bestLag > 0 ? Math.round((60 * envRate) / bestLag) : 110;
  const beatStep = 60 / Math.max(60, Math.min(180, bpm));
  const beats = [];
  for (let t = beatStep; t < duration; t += beatStep) {
    beats.push(Number(t.toFixed(3)));
  }
  const targetLinear = Math.pow(10, -1.0 / 20);
  const gainLinear = Math.min(2.8, Math.max(0.4, targetLinear / globalPeak));
  return {
    peaks,
    bpm,
    beats,
    onsets: beats,
    normalization: { gainLinear }
  };
}

/**
 * Analyze an audio file in Rust (with pure-JS DSP fallback):
 * - Fast Waveform Peaks (extractWaveformPeaksFast)
 * - BPM & Beat Timestamps (detectAudioBeatsNative)
 * - Normalization Peak Gain (calculateAudioNormalizationNative)
 */
async function analyzeAudio(ffmpegBin, audioPath) {
  const resolved = resolveLocalPath(audioPath);
  if (!resolved || !fs.existsSync(resolved)) {
    return { ok: false, reason: 'unavailable' };
  }

  const sampleRate = 22050;
  const f32Buf = await decodeAudioToPcmF32(ffmpegBin, resolved, sampleRate, 1);
  const sampleCount = Math.floor(f32Buf.length / 4);
  if (sampleCount < 256) {
    return { ok: false, reason: 'empty_audio' };
  }

  const duration = sampleCount / sampleRate;
  const f32Arr = new Float32Array(f32Buf.buffer, f32Buf.byteOffset, sampleCount);
  const addon = getAddon();

  if (!addon) {
    const fb = analyzeAudioJsFallback(f32Arr, sampleRate, duration);
    return { ok: true, duration, ...fb };
  }

  const samples = Array.from(f32Arr);
  const s16Buf = Buffer.allocUnsafe(sampleCount * 2);
  for (let i = 0; i < sampleCount; i++) {
    const clamped = Math.max(-1, Math.min(1, f32Arr[i]));
    s16Buf.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }

  const targetBars = 260;
  const samplesPerPeak = Math.max(64, Math.floor(sampleCount / targetBars));
  const peaks = addon.extractWaveformPeaksFast(s16Buf, 1, samplesPerPeak);
  const beatInfo = addon.detectAudioBeatsNative(samples, sampleRate, duration);
  const normInfo = addon.calculateAudioNormalizationNative(samples, -1.0);

  return {
    ok: true,
    duration,
    peaks,
    bpm: beatInfo?.bpm || 0,
    beats: Array.isArray(beatInfo?.beats) ? beatInfo.beats : [],
    onsets: Array.isArray(beatInfo?.onsets) ? beatInfo.onsets : [],
    normalization: normInfo
  };
}

function createEqualPowerLoopJs(samples, channels, sampleRate, xfadeSec) {
  const totalFrames = Math.floor(samples.length / channels);
  const xfadeFrames = Math.min(Math.floor(totalFrames * 0.25), Math.max(64, Math.floor(xfadeSec * sampleRate)));
  const loopFrames = totalFrames - xfadeFrames;
  if (loopFrames <= sampleRate) return samples;
  const out = new Float32Array(loopFrames * channels);
  for (let f = 0; f < loopFrames; f++) {
    if (f < xfadeFrames) {
      const u = f / xfadeFrames;
      const gainIn = Math.sin(u * Math.PI * 0.5);
      const gainTail = Math.cos(u * Math.PI * 0.5);
      const tailFrame = loopFrames + f;
      for (let ch = 0; ch < channels; ch++) {
        out[f * channels + ch] = samples[f * channels + ch] * gainIn + samples[tailFrame * channels + ch] * gainTail;
      }
    } else {
      for (let ch = 0; ch < channels; ch++) {
        out[f * channels + ch] = samples[f * channels + ch];
      }
    }
  }
  return out;
}

/**
 * Create a seamless crossfaded, normalized, volume-scaled & video-sound-mixed WAV file for MP4 export.
 */
async function buildSeamlessNormalizedAudio(ffmpegBin, audioPath, targetDurationSec, outWavPath, duckRegions = [], bgVolume = 0.9) {
  const sampleRate = 44100;
  const channels = 2;
  const resolvedBg = resolveLocalPath(audioPath);
  const hasBgAudio = Boolean(resolvedBg && fs.existsSync(resolvedBg) && bgVolume > 0.001);
  const validDuckRegions = Array.isArray(duckRegions) ? duckRegions : [];
  if (!hasBgAudio && validDuckRegions.length === 0) {
    return { ok: false, path: audioPath };
  }

  const addon = getAddon();
  const userVol = Math.max(0, Math.min(1.5, Number(bgVolume ?? 0.9)));
  let bgSamples = null;
  let gainLinear = 1.0;

  if (hasBgAudio) {
    const f32Buf = await decodeAudioToPcmF32(ffmpegBin, resolvedBg, sampleRate, channels);
    const totalFloats = Math.floor(f32Buf.length / 4);
    if (totalFloats >= sampleRate * channels * 0.5) {
      const f32Arr = new Float32Array(f32Buf.buffer, f32Buf.byteOffset, totalFloats);
      const srcDur = totalFloats / (sampleRate * channels);

      if (addon) {
        let arr = Array.from(f32Arr);
        const norm = addon.calculateAudioNormalizationNative(arr, -1.0);
        gainLinear = Math.min(2.8, Math.max(0.4, Number(norm?.gainLinear || 1.0)));
        const combinedGain = gainLinear * userVol;
        for (let i = 0; i < arr.length; i++) {
          arr[i] = Math.max(-0.98, Math.min(0.98, arr[i] * combinedGain));
        }
        if (srcDur < targetDurationSec && srcDur > 6) {
          const xfadeSec = Math.min(2.5, srcDur * 0.15);
          const looped = addon.createSeamlessAudioLoopNative(arr, channels, sampleRate, xfadeSec, 'equal_power');
          if (Array.isArray(looped) && looped.length > sampleRate * channels) {
            arr = looped;
          }
        }
        bgSamples = Float32Array.from(arr);
      } else {
        let peak = 0.0001;
        for (let i = 0; i < f32Arr.length; i++) {
          const a = Math.abs(f32Arr[i]);
          if (a > peak) peak = a;
        }
        gainLinear = Math.min(2.8, Math.max(0.4, Math.pow(10, -1.0 / 20) / peak));
        const combinedGain = gainLinear * userVol;
        const scaled = new Float32Array(f32Arr.length);
        for (let i = 0; i < f32Arr.length; i++) {
          scaled[i] = Math.max(-0.98, Math.min(0.98, f32Arr[i] * combinedGain));
        }
        bgSamples = (srcDur < targetDurationSec && srcDur > 6)
          ? createEqualPowerLoopJs(scaled, channels, sampleRate, Math.min(2.5, srcDur * 0.15))
          : scaled;
      }
    }
  }

  // Decode original audio for any video clips that have playVideoSound enabled
  const decodedClipCache = new Map();
  const activeClipAudio = [];
  for (const reg of validDuckRegions) {
    const st = Number(reg?.start) || 0;
    const en = Number(reg?.end) || 0;
    if (en <= st) continue;
    const vPath = resolveLocalPath(reg?.videoPath || reg?.src || '');
    let clipPcm = null;
    if (vPath && fs.existsSync(vPath)) {
      if (decodedClipCache.has(vPath)) {
        clipPcm = decodedClipCache.get(vPath);
      } else {
        try {
          const vBuf = await decodeAudioToPcmF32(ffmpegBin, vPath, sampleRate, channels);
          const floats = Math.floor(vBuf.length / 4);
          if (floats >= channels * 64) {
            clipPcm = new Float32Array(vBuf.buffer, vBuf.byteOffset, floats).slice();
          }
        } catch (_) {
          clipPcm = null;
        }
        decodedClipCache.set(vPath, clipPcm);
      }
    }
    activeClipAudio.push({ start: st, end: en, pcm: clipPcm });
  }

  let finalSamples;
  if (activeClipAudio.length > 0 || !bgSamples) {
    const totalFramesNeeded = Math.max(sampleRate, Math.ceil(targetDurationSec * sampleRate));
    finalSamples = new Float32Array(totalFramesNeeded * channels);
    const bgFrames = bgSamples ? Math.floor(bgSamples.length / channels) : 0;

    // 1. Lay down background music with smooth S-curve Auto-Ducking envelope
    if (bgSamples && bgFrames > 0) {
      for (let f = 0; f < totalFramesNeeded; f++) {
        const t = f / sampleRate;
        let mult = 1.0;
        for (const reg of activeClipAudio) {
          const st = reg.start;
          const en = reg.end;
          if (t >= st - 0.55 && t <= en + 0.90) {
            let amt = 1.0;
            if (t < st + 0.45) {
              const u = Math.max(0, Math.min(1, (t - (st - 0.55)) / 1.0));
              amt = u * u * (3 - 2 * u);
            } else if (t > en - 0.25) {
              const u = Math.max(0, Math.min(1, (t - (en - 0.25)) / 1.15));
              amt = 1.0 - (u * u * (3 - 2 * u));
            }
            mult = Math.min(mult, 1.0 - amt * 0.82);
          }
        }
        const srcBase = (f % bgFrames) * channels;
        const dstBase = f * channels;
        for (let ch = 0; ch < channels; ch++) {
          finalSamples[dstBase + ch] = bgSamples[srcBase + ch] * mult;
        }
      }
    }

    // 2. Mix in original audio from each video clip (matching live preview fade-in / fade-out)
    for (const reg of activeClipAudio) {
      if (!reg.pcm || reg.pcm.length < channels) continue;
      const clipFrames = Math.floor(reg.pcm.length / channels);
      const dur = Math.max(0.5, reg.end - reg.start);
      const fadeSec = Math.min(0.55, dur * 0.22);
      const fStart = Math.max(0, Math.floor(reg.start * sampleRate));
      const fEnd = Math.min(totalFramesNeeded, Math.ceil(reg.end * sampleRate));
      for (let f = fStart; f < fEnd; f++) {
        const lt = (f / sampleRate) - reg.start;
        const rem = reg.end - (f / sampleRate);
        const uIn = Math.max(0, Math.min(1, lt / Math.max(0.1, fadeSec)));
        const uOut = Math.max(0, Math.min(1, rem / Math.max(0.1, fadeSec)));
        const env = Math.min(uIn * uIn * (3 - 2 * uIn), uOut * uOut * (3 - 2 * uOut));
        const localFrame = (f - fStart) % clipFrames;
        const srcBase = localFrame * channels;
        const dstBase = f * channels;
        for (let ch = 0; ch < channels; ch++) {
          const sum = finalSamples[dstBase + ch] + reg.pcm[srcBase + ch] * env;
          finalSamples[dstBase + ch] = sum > 0.98 ? 0.98 : (sum < -0.98 ? -0.98 : sum);
        }
      }
    }
  } else {
    finalSamples = bgSamples;
  }

  const outF32 = Buffer.from(finalSamples.buffer, finalSamples.byteOffset, finalSamples.byteLength);

  await new Promise((resolve, reject) => {
    const ff = spawn(ffmpegBin, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'f32le', '-ar', String(sampleRate), '-ac', String(channels), '-i', 'pipe:0',
      '-c:a', 'pcm_s16le', outWavPath
    ], {
      stdio: ['pipe', 'ignore', 'pipe'],
      windowsHide: true,
      env: securityManager.getSanitizedChildEnv()
    });
    let err = '';
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err || `wav encode failed (${code})`))));
    ff.on('error', reject);
    ff.stdin.end(outF32);
  });

  return { ok: true, path: outWavPath, normalizedGain: gainLinear };
}

/**
 * Tokenize Khmer SRT cues into syllable-safe word timings using khmer.rs (with Intl.Segmenter fallback).
 */
function tokenizeKhmerCues(cues) {
  if (!Array.isArray(cues)) return [];
  const addon = getAddon();
  const segmenter = (!addon && typeof Intl !== 'undefined' && Intl.Segmenter)
    ? new Intl.Segmenter('km', { granularity: 'word' })
    : null;

  return cues.map((cue) => {
    const text = String(cue?.text || '').trim();
    const dur = Math.max(0.25, (Number(cue?.end) || 1) - (Number(cue?.start) || 0));
    if (!text) return cue;
    if (addon) {
      try {
        const isKhmer = addon.isMostlyKhmerNative(text);
        const words = addon.khmerKaraokeWordsNative(text, dur);
        const clusters = addon.khmerClustersNative(text);
        return {
          ...cue,
          isKhmer,
          clusters,
          khmerWords: Array.isArray(words) ? words : []
        };
      } catch (_) {
        return cue;
      }
    }
    if (segmenter) {
      try {
        const isKhmer = /[\u1780-\u17FF]/.test(text);
        const segs = [...segmenter.segment(text)].map((s) => s.segment.trim()).filter(Boolean);
        if (segs.length > 1) {
          const totalLen = Math.max(1, segs.reduce((acc, w) => acc + w.length, 0));
          let tCur = 0;
          const khmerWords = segs.map((w) => {
            const wDur = (w.length / totalLen) * dur;
            const entry = { text: w, start: Number(tCur.toFixed(3)), end: Number((tCur + wDur).toFixed(3)) };
            tCur += wDur;
            return entry;
          });
          return { ...cue, isKhmer, khmerWords };
        }
      } catch (_) {}
    }
    return cue;
  });
}

// =========================================================================
// BUILT-IN WEDDING 3D LUT PRESETS (.cube format parsed by Rust lut.rs or JS)
// =========================================================================
function generatePresetCube(name) {
  const N = 9;
  const lines = [`TITLE "${name}"`, `LUT_3D_SIZE ${N}`];
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smoothS = (x) => clamp01(x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        let rf = r / (N - 1);
        let gf = g / (N - 1);
        let bf = b / (N - 1);
        const luma = 0.2126 * rf + 0.7152 * gf + 0.0722 * bf;
        if (name === 'goldenHour') {
          // Rich sunset honey warmth + golden highlights + warm shadow lift
          rf = clamp01(rf * 1.15 + 0.055 * (1 - luma) + 0.03 * luma);
          gf = clamp01(gf * 1.03 + 0.025 * luma);
          bf = clamp01(bf * 0.70 - 0.015 * (1 - luma));
        } else if (name === 'royalFilm') {
          // Cinema film S-curve contrast + warm champagne highlights + cool teal shadows
          const shadowW = Math.pow(1 - luma, 1.6);
          const hiW = Math.pow(luma, 1.4);
          rf = clamp01(rf * 0.52 + smoothS(rf) * 0.48 + hiW * 0.065 - shadowW * 0.035);
          gf = clamp01(gf * 0.55 + smoothS(gf) * 0.45 + hiW * 0.03 + shadowW * 0.015);
          bf = clamp01(bf * 0.58 + smoothS(bf) * 0.42 - hiW * 0.055 + shadowW * 0.065);
        } else if (name === 'pastelSilk') {
          // Airy pastel wedding film: lifted milky shadows, bright creamy whites, soft muted greens
          rf = clamp01(rf * 0.86 + 0.13);
          gf = clamp01(gf * 0.85 + 0.125);
          bf = clamp01(bf * 0.90 + 0.115);
        } else if (name === 'romanticRose') {
          // Luminous rose-blush wedding look: rose-magenta midtones/highlights + warm soft lift
          rf = clamp01(rf * 1.16 + 0.055);
          gf = clamp01(gf * 0.86 + 0.02);
          bf = clamp01(bf * 1.04 + 0.065);
        } else if (name === 'emeraldCinema') {
          // Moody cool emerald-teal cinema: rich cyan/emerald shadows & mids, crisp highlights
          rf = clamp01(rf * 0.78 - 0.015 * (1 - luma));
          gf = clamp01(gf * 1.09 + 0.025);
          bf = clamp01(bf * 1.10 + 0.04);
        }
        lines.push(`${rf.toFixed(5)} ${gf.toFixed(5)} ${bf.toFixed(5)}`);
      }
    }
  }
  return lines.join('\n');
}

function parseCubeJs(cubeText) {
  let size = 0;
  const table = [];
  for (const rawLine of String(cubeText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('TITLE') || line.startsWith('DOMAIN_')) continue;
    if (line.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10) || 0;
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = parseFloat(parts[0]);
      const g = parseFloat(parts[1]);
      const b = parseFloat(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        table.push(r, g, b);
      }
    }
  }
  if (size < 2 || table.length < size * size * size * 3) return null;
  return { size, data: new Float32Array(table) };
}

const parsedLutCache = new Map();
const parsedJsLutCache = new Map();

function getParsedLut(presetOrCubeText) {
  const addon = getAddon();
  if (!addon || !presetOrCubeText || presetOrCubeText === 'none') return null;
  if (parsedLutCache.has(presetOrCubeText)) return parsedLutCache.get(presetOrCubeText);
  const cubeText = presetOrCubeText.includes('LUT_3D_SIZE')
    ? presetOrCubeText
    : generatePresetCube(presetOrCubeText);
  const parsed = addon.parse3DLutNative(cubeText);
  if (!parsed) return null;
  const jsonStr = JSON.stringify(parsed);
  parsedLutCache.set(presetOrCubeText, jsonStr);
  return jsonStr;
}

function getParsedJsLut(presetOrCubeText) {
  if (!presetOrCubeText || presetOrCubeText === 'none') return null;
  if (parsedJsLutCache.has(presetOrCubeText)) return parsedJsLutCache.get(presetOrCubeText);
  const cubeText = presetOrCubeText.includes('LUT_3D_SIZE')
    ? presetOrCubeText
    : generatePresetCube(presetOrCubeText);
  const parsed = parseCubeJs(cubeText);
  if (parsed) parsedJsLutCache.set(presetOrCubeText, parsed);
  return parsed;
}

function applyLutRgba(rgbaBytes, lutPresetOrCube, intensity = 0.85) {
  if (!rgbaBytes || !lutPresetOrCube || lutPresetOrCube === 'none') return null;
  const rawI = Number(intensity);
  const mix = Number.isFinite(rawI) ? Math.max(0, Math.min(1, rawI)) : 0.85;
  const addon = getAddon();
  if (addon) {
    const lutJson = getParsedLut(lutPresetOrCube);
    if (!lutJson) return null;
    const buf = Buffer.from(rgbaBytes);
    return addon.applyLutToRgbaBuffer(buf, lutJson, mix);
  }

  // Pure-JS trilinear 3D LUT fallback (macOS / ARM64)
  const lut = getParsedJsLut(lutPresetOrCube);
  if (!lut) return null;
  const { size, data } = lut;
  const maxIdx = size - 1;
  const out = Buffer.from(rgbaBytes);
  const s2 = size * size;
  for (let i = 0; i + 3 < out.length; i += 4) {
    const r0 = out[i] / 255;
    const g0 = out[i + 1] / 255;
    const b0 = out[i + 2] / 255;
    const rx = r0 * maxIdx, gx = g0 * maxIdx, bx = b0 * maxIdx;
    const ri = Math.min(maxIdx - 1, Math.floor(rx));
    const gi = Math.min(maxIdx - 1, Math.floor(gx));
    const bi = Math.min(maxIdx - 1, Math.floor(bx));
    const rf = rx - ri, gf = gx - gi, bf = bx - bi;
    const idx000 = (bi * s2 + gi * size + ri) * 3;
    const idx100 = idx000 + 3;
    const idx010 = idx000 + size * 3;
    const idx110 = idx010 + 3;
    const idx001 = idx000 + s2 * 3;
    const idx101 = idx001 + 3;
    const idx011 = idx001 + size * 3;
    const idx111 = idx011 + 3;
    for (let c = 0; c < 3; c++) {
      const c00 = data[idx000 + c] * (1 - rf) + data[idx100 + c] * rf;
      const c10 = data[idx010 + c] * (1 - rf) + data[idx110 + c] * rf;
      const c01 = data[idx001 + c] * (1 - rf) + data[idx101 + c] * rf;
      const c11 = data[idx011 + c] * (1 - rf) + data[idx111 + c] * rf;
      const c0 = c00 * (1 - gf) + c10 * gf;
      const c1 = c01 * (1 - gf) + c11 * gf;
      const mapped = c0 * (1 - bf) + c1 * bf;
      const orig = c === 0 ? r0 : (c === 1 ? g0 : b0);
      out[i + c] = Math.max(0, Math.min(255, Math.round((orig + (mapped - orig) * mix) * 255)));
    }
  }
  return out;
}

function applyLumetriGrade(rgbaBytes, width, height, params) {
  if (!rgbaBytes || !params) return null;
  const addon = getAddon();
  if (addon) {
    const buf = Buffer.from(rgbaBytes);
    return addon.applyLumetriGradeNative(buf, width, height, JSON.stringify(params));
  }

  // Pure-JS Rec.709 DaVinci color grade fallback
  const out = Buffer.from(rgbaBytes);
  const expMult = Math.pow(2, Number(params.exposure) || 0);
  const contrast = 1 + (Number(params.contrast) || 0) / 100;
  const temp = (Number(params.temperature) || 0) / 250;
  const tint = (Number(params.tint) || 0) / 250;
  const hi = (Number(params.highlights) || 0) / 200;
  const sh = (Number(params.shadows) || 0) / 200;
  const sat = (params.saturation !== undefined ? Number(params.saturation) : 100) / 100;
  const vib = (Number(params.vibrance) || 0) / 100;
  const clamp01 = (v) => (v < 0 ? 0 : (v > 1 ? 1 : v));

  for (let i = 0; i + 3 < out.length; i += 4) {
    let r = (out[i] / 255) * expMult + temp + tint * 0.35;
    let g = (out[i + 1] / 255) * expMult - tint * 0.65;
    let b = (out[i + 2] / 255) * expMult - temp + tint * 0.35;
    let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const shMask = (1 - clamp01(luma)) * (1 - clamp01(luma));
    const hiMask = clamp01(luma) * clamp01(luma);
    const toneDelta = sh * shMask + hi * hiMask;
    r = (r + toneDelta - 0.5) * contrast + 0.5;
    g = (g + toneDelta - 0.5) * contrast + 0.5;
    b = (b + toneDelta - 0.5) * contrast + 0.5;
    luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
    const curSat = maxC - minC;
    const totalSat = Math.max(0, sat + vib * (1 - clamp01(curSat)));
    out[i] = Math.round(clamp01(luma + (r - luma) * totalSat) * 255);
    out[i + 1] = Math.round(clamp01(luma + (g - luma) * totalSat) * 255);
    out[i + 2] = Math.round(clamp01(luma + (b - luma) * totalSat) * 255);
  }
  return out;
}

function matchColorProfiles(refRgba, refW, refH, targetRgba, targetW, targetH) {
  const addon = getAddon();
  if (addon) {
    return addon.matchColorProfilesNative(
      Buffer.from(refRgba), refW, refH,
      Buffer.from(targetRgba), targetW, targetH
    );
  }

  // Pure-JS color stats matcher fallback
  const stats = (buf) => {
    let sumL = 0, sumS = 0, sumRG = 0, sumBY = 0, n = Math.max(1, Math.floor(buf.length / 4));
    for (let i = 0; i + 3 < buf.length; i += 4) {
      const r = buf[i] / 255, g = buf[i + 1] / 255, b = buf[i + 2] / 255;
      sumL += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumS += Math.max(r, g, b) - Math.min(r, g, b);
      sumRG += r - b;
      sumBY += (r + b) * 0.5 - g;
    }
    return { l: sumL / n, s: Math.max(0.05, sumS / n), temp: sumRG / n, tint: sumBY / n };
  };
  const rs = stats(refRgba);
  const ts = stats(targetRgba);
  return {
    exposure: Math.max(-0.8, Math.min(0.8, Math.log2(Math.max(0.15, rs.l) / Math.max(0.15, ts.l)) * 0.65)),
    saturation: Math.max(0.75, Math.min(1.25, rs.s / ts.s)),
    midtones: {
      x: (rs.temp - ts.temp) * 0.5,
      y: (rs.tint - ts.tint) * 0.5
    }
  };
}

function encryptPackBuffer(jsonString) {
  const plainBuf = Buffer.from(String(jsonString || ''), 'utf-8');
  const addon = getAddon();
  if (addon) {
    try {
      return addon.encryptModelBufferNative(plainBuf);
    } catch (_) {}
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', PACK_FALLBACK_KEY, iv);
  const ct = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([PACK_HEADER, iv, tag, ct]);
}

function decryptPackBuffer(fileBuf) {
  if (!fileBuf || !fileBuf.length) return '';
  if (fileBuf.length >= 33 && fileBuf.subarray(0, 5).equals(PACK_HEADER)) {
    const iv = fileBuf.subarray(5, 17);
    const tag = fileBuf.subarray(17, 33);
    const ct = fileBuf.subarray(33);
    const decipher = crypto.createDecipheriv('aes-256-gcm', PACK_FALLBACK_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf-8');
  }
  const addon = getAddon();
  if (addon && addon.isEncryptedModelNative(fileBuf)) {
    const plain = addon.decryptModelBufferNative(fileBuf);
    return plain.toString('utf-8');
  }
  return fileBuf.toString('utf-8');
}

module.exports = {
  getTurboInfo,
  analyzeAudio,
  buildSeamlessNormalizedAudio,
  tokenizeKhmerCues,
  applyLutRgba,
  applyLumetriGrade,
  matchColorProfiles,
  encryptPackBuffer,
  decryptPackBuffer
};
