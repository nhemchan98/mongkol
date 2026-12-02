/**
 * Mongkol Studio — Portable App-Protection Security Manager
 * Implements Layers 8, 10, 11, 12, 14, and 16 safely with zero-config standalone default:
 *  - Layer 8:  Encrypted at-rest store (safeStorage DPAPI/Keychain + atomic write + quarantine on failure)
 *  - Layer 10: Subprocess env sanitization (drop ELECTRON_*, NODE_OPTIONS, SSLKEYLOGFILE)
 *  - Layer 11: Purge TLS keylog / MITM env vars + SPKI-pinned HTTPS requests
 *  - Layer 12: Durable HWID + monotonic anti-clock-rollback guard
 *  - Layer 14: Ed25519 signed license lease verification (enforced when LICENSE_ENDPOINT is configured)
 *  - Layer 16: Strict semver minSupportedVersion remote revocation check
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync } = require('child_process');

// Configure these two values when enabling online licensing (Layers 14 & 16).
// When empty, the app runs standalone without locking out offline users.
const LICENSE_ENDPOINT = process.env.MONGKOL_LICENSE_ENDPOINT || '';
const ED25519_PUBLIC_KEY_PEM = process.env.MONGKOL_ED25519_PUBKEY || '';
const PINNED_SPKI_SHA256 = []; // Add base64 SPKI SHA-256 hashes when pinning TLS certs
const OFFLINE_GRACE_DAYS = 7;
const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000;

function purgeUnsafeEnv() {
  for (const key of ['SSLKEYLOGFILE', 'NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE']) {
    if (process.env[key]) delete process.env[key];
  }
}

function getSanitizedChildEnv() {
  const clean = { ...process.env };
  for (const k of Object.keys(clean)) {
    if (k.startsWith('ELECTRON_') || k.startsWith('NODE_') || k === 'SSLKEYLOGFILE') {
      delete clean[k];
    }
  }
  return clean;
}

function getDurableMachineId() {
  try {
    if (process.platform === 'win32') {
      const out = execSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid', {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 2000
      });
      const m = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
      if (m && m[1]) return m[1].trim();
    } else if (process.platform === 'darwin') {
      const out = execSync('ioreg -rd1 -c IOPlatformExpertDevice', { encoding: 'utf8', timeout: 2000 });
      const m = out.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/);
      if (m && m[1]) return m[1].trim();
    } else if (fs.existsSync('/etc/machine-id')) {
      return fs.readFileSync('/etc/machine-id', 'utf8').trim();
    }
  } catch (_) {}
  return `${process.platform}-${process.arch}-fallback`;
}

function getHwid() {
  return crypto.createHash('sha256').update(`mongkol-hwid-v1:${getDurableMachineId()}`).digest('hex');
}

function deriveFallbackKey(hwid) {
  return crypto.createHash('sha256').update(`mongkol-store-v1:${hwid}`).digest();
}

function encryptStorePayload(obj, safeStorage, hwid) {
  const json = JSON.stringify(obj);
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    return Buffer.concat([Buffer.from('MKSS1:', 'utf8'), safeStorage.encryptString(json)]);
  }
  const key = deriveFallbackKey(hwid);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from('MKAE1:', 'utf8'), iv, tag, ct]);
}

function decryptStorePayload(buf, safeStorage, hwid) {
  if (!buf || buf.length < 8) throw new Error('Empty store');
  const head = buf.subarray(0, 6).toString('utf8');
  if (head === 'MKSS1:') {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      throw new Error('safeStorage unavailable');
    }
    return JSON.parse(safeStorage.decryptString(buf.subarray(6)));
  }
  if (head === 'MKAE1:') {
    const iv = buf.subarray(6, 18);
    const tag = buf.subarray(18, 34);
    const ct = buf.subarray(34);
    const key = deriveFallbackKey(hwid);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    return JSON.parse(pt);
  }
  throw new Error('Unknown store header');
}

function atomicWriteFile(targetPath, dataBuf) {
  const tmp = `${targetPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, dataBuf);
  fs.renameSync(tmp, targetPath);
}

function loadEncryptedStore(storePath, safeStorage, hwid) {
  if (!fs.existsSync(storePath)) return { ok: true, data: {} };
  try {
    const raw = fs.readFileSync(storePath);
    return { ok: true, data: decryptStorePayload(raw, safeStorage, hwid) };
  } catch (_) {
    // Layer 8 rule: NEVER overwrite a store that failed to decrypt — quarantine it!
    try {
      const qPath = `${storePath}.corrupt.${Date.now()}`;
      fs.renameSync(storePath, qPath);
    } catch (_) {}
    return { ok: false, data: {} };
  }
}

function compareSemver(a, b) {
  const parse = (v) => {
    const clean = String(v || '0.0.0').trim().replace(/^v/i, '');
    const [main, pre] = clean.split('-');
    const nums = main.split('.').map((n) => parseInt(n, 10) || 0);
    return { nums: [nums[0] || 0, nums[1] || 0, nums[2] || 0], pre: pre || '' };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] > pb.nums[i] ? 1 : -1;
  }
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  if (pa.pre === pb.pre) return 0;
  return pa.pre > pb.pre ? 1 : -1;
}

function verifySignedLease(lease, expectedNonce, hwid, appVersion, publicKeyPem = ED25519_PUBLIC_KEY_PEM) {
  if (!lease || typeof lease !== 'object' || !lease.signature || !publicKeyPem) {
    return { valid: false, reason: 'missing_lease_or_key' };
  }
  if (expectedNonce && lease.nonce !== expectedNonce) {
    return { valid: false, reason: 'nonce_mismatch' };
  }
  if (lease.hwid && lease.hwid !== hwid) {
    return { valid: false, reason: 'hwid_mismatch' };
  }
  if (lease.minSupportedVersion && compareSemver(appVersion, lease.minSupportedVersion) < 0) {
    return { valid: false, reason: 'version_revoked', minSupportedVersion: lease.minSupportedVersion };
  }
  if (lease.expiresAt && Date.now() > Number(lease.expiresAt)) {
    return { valid: false, reason: 'lease_expired' };
  }
  const canonical = JSON.stringify({
    nonce: lease.nonce || '',
    hwid: lease.hwid || '',
    version: lease.version || '',
    minSupportedVersion: lease.minSupportedVersion || '',
    expiresAt: Number(lease.expiresAt) || 0
  });
  const ok = crypto.verify(null, Buffer.from(canonical, 'utf8'), publicKeyPem, Buffer.from(lease.signature, 'base64'));
  return ok ? { valid: true } : { valid: false, reason: 'invalid_signature' };
}

function postPinnedJson(urlStr, bodyObj) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const payload = Buffer.from(JSON.stringify(bodyObj), 'utf8');
    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': payload.length },
      timeout: 6000
    }, (res) => {
      if (PINNED_SPKI_SHA256.length > 0 && res.socket?.getPeerCertificate) {
        try {
          const cert = res.socket.getPeerCertificate(true);
          const spki = cert?.raw ? crypto.createPublicKey(cert.raw).export({ type: 'spki', format: 'der' }) : null;
          const hash = spki ? crypto.createHash('sha256').update(spki).digest('base64') : '';
          if (!PINNED_SPKI_SHA256.includes(hash)) {
            req.destroy();
            return reject(new Error('SPKI pin mismatch'));
          }
        } catch (err) {
          req.destroy();
          return reject(err);
        }
      }
      let out = '';
      res.on('data', (d) => { out += d.toString('utf8'); });
      res.on('end', () => {
        try { resolve(JSON.parse(out)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('License request timeout')); });
    req.write(payload);
    req.end();
  });
}

async function initSecurityAfterReady(app, safeStorage) {
  const userDataDir = app.getPath('userData');
  const storePath = path.join(userDataDir, 'mongkol-sec.dat');
  const hwid = getHwid();
  const appVersion = app.getVersion();
  const loaded = loadEncryptedStore(storePath, safeStorage, hwid);
  const store = loaded.data || {};

  // Layer 12: Monotonic clock rollback guard
  const now = Date.now();
  const maxSeen = Number(store.maxClockMs) || 0;
  const clockTampered = maxSeen > 0 && now + CLOCK_ROLLBACK_TOLERANCE_MS < maxSeen;
  if (!clockTampered && now > maxSeen) {
    store.maxClockMs = now;
  }

  let status = { allowed: true, mode: 'standalone', hwid, clockTampered, appVersion };

  if (LICENSE_ENDPOINT && ED25519_PUBLIC_KEY_PEM) {
    const nonce = crypto.randomBytes(16).toString('hex');
    try {
      const lease = await postPinnedJson(LICENSE_ENDPOINT, { nonce, hwid, version: appVersion, timestamp: now });
      const check = verifySignedLease(lease, nonce, hwid, appVersion);
      if (check.valid) {
        store.cachedLease = lease;
        store.lastOnlineMs = now;
        status = { allowed: true, mode: 'licensed', hwid, clockTampered: false, appVersion };
      } else {
        status = { allowed: false, mode: 'licensed', reason: check.reason, minSupportedVersion: check.minSupportedVersion, hwid, appVersion };
      }
    } catch (_) {
      // Offline grace window if a valid cached lease exists and clock wasn't rolled back
      const cached = store.cachedLease;
      const graceMs = OFFLINE_GRACE_DAYS * 86400 * 1000;
      const withinGrace = cached && !clockTampered && (now - (Number(store.lastOnlineMs) || 0) <= graceMs);
      const cachedOk = withinGrace && verifySignedLease(cached, null, hwid, appVersion).valid;
      status = cachedOk
        ? { allowed: true, mode: 'offline-grace', hwid, appVersion }
        : { allowed: false, mode: 'offline-locked', reason: clockTampered ? 'clock_rollback' : 'no_valid_lease', hwid, appVersion };
    }
  }

  try {
    atomicWriteFile(storePath, encryptStorePayload(store, safeStorage, hwid));
  } catch (_) {}

  return status;
}

module.exports = {
  purgeUnsafeEnv,
  getSanitizedChildEnv,
  getHwid,
  compareSemver,
  verifySignedLease,
  encryptStorePayload,
  decryptStorePayload,
  initSecurityAfterReady
};
