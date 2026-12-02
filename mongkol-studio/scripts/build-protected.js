/**
 * Layer 1 Build Pipeline:
 *  1. Bundles main.js (+ turboBridge.js, securityManager.js) -> V8 bytecode (.jsc) -> AES-256-GCM encrypted (main.jsc.enc)
 *  2. Generates & obfuscates tiny RAM loader (boot.js) that decrypts main.jsc.enc into memory, runs it, and wipes the buffer
 *  3. Obfuscates preload.js
 *  4. Bundles & minifies renderer (app.js + canvasEngine.js + styles100.js + i18n.js) -> obfuscates app.min.js
 *  5. Minifies styles.css & strips comments from index.html
 *  6. Stages everything into build-protected/ so ZERO readable JS source ships inside app.asar!
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Module = require('module');
const esbuild = require('esbuild');
const bytenode = require('bytenode');
const JavaScriptObfuscator = require('javascript-obfuscator');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'build-protected');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirSync(src, dest) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirSync(s, d);
    else fs.copyFileSync(s, d);
  }
}

function obfuscateJs(code, heavy = false) {
  return JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    controlFlowFlattening: heavy,
    controlFlowFlatteningThreshold: heavy ? 0.65 : 0,
    deadCodeInjection: false,
    debugProtection: false,
    disableConsoleOutput: false,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    selfDefending: false,
    stringArray: true,
    stringArrayEncoding: ['rc4'],
    stringArrayThreshold: 0.85,
    splitStrings: heavy,
    splitStringsChunkLength: 8,
    transformObjectKeys: heavy,
    unicodeEscapeSequence: false
  }).getObfuscatedCode();
}

async function main() {
  console.log('🔒 [Layer 1] Building protected app staging directory...');
  if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
  ensureDir(path.join(OUT, 'src', 'main'));
  ensureDir(path.join(OUT, 'src', 'renderer'));

  // 1. Bundle Main Process (main.js + turboBridge.js + securityManager.js)
  const mainBundleRes = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'main', 'main.js')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    minify: true,
    legalComments: 'none',
    external: ['electron'],
    write: false
  });
  const mainBundleCode = mainBundleRes.outputFiles[0].text;
  const wrappedMainCode = Module.wrap(mainBundleCode);

  // 2. Compile to Electron 35 V8 Bytecode (.jsc)
  const electronPath = require('electron');
  console.log('⚡ [Layer 1] Compiling Main Process to Electron V8 bytecode...');
  const bytecodeBuf = await bytenode.compileElectronMainCode(wrappedMainCode, {
    electronPath,
    compress: true
  });

  // 3. AES-256-GCM Encrypt V8 Bytecode
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encCt = Buffer.concat([cipher.update(bytecodeBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  const encBlob = Buffer.concat([Buffer.from('MKBC1', 'utf8'), iv, tag, encCt]);
  fs.writeFileSync(path.join(OUT, 'src', 'main', 'main.jsc.enc'), encBlob);
  console.log(`🔐 [Layer 1] Encrypted V8 bytecode: ${encBlob.length} bytes`);

  // 4. Generate, Bundle (with bytenode runtime inline!), & Obfuscate RAM Loader (boot.js)
  const keyHex = key.toString('hex');
  const rawBoot = `
    const fs = require('fs');
    const path = require('path');
    const crypto = require('crypto');
    const bytenode = require('bytenode');
    const blob = fs.readFileSync(path.join(__dirname, 'main.jsc.enc'));
    if (blob.subarray(0, 5).toString('utf8') !== 'MKBC1') throw new Error('Corrupt bytecode container');
    const iv = blob.subarray(5, 17);
    const tag = blob.subarray(17, 33);
    const ct = blob.subarray(33);
    const k = Buffer.from('${keyHex}', 'hex');
    const dec = crypto.createDecipheriv('aes-256-gcm', k, iv);
    dec.setAuthTag(tag);
    const plain = Buffer.concat([dec.update(ct), dec.final()]);
    k.fill(0);
    const fn = bytenode.runBytecode(plain);
    plain.fill(0);
    fn(exports, require, module, __filename, __dirname);
  `;
  const bootBundled = await esbuild.build({
    stdin: {
      contents: rawBoot,
      resolveDir: ROOT,
      loader: 'js'
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    minify: true,
    legalComments: 'none',
    external: ['electron'],
    write: false
  });
  fs.writeFileSync(path.join(OUT, 'src', 'main', 'boot.js'), obfuscateJs(bootBundled.outputFiles[0].text, true), 'utf8');

  // 5. Obfuscate preload.js
  const preloadMin = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'main', 'preload.js')],
    bundle: false,
    minify: true,
    legalComments: 'none',
    write: false
  });
  fs.writeFileSync(
    path.join(OUT, 'src', 'main', 'preload.js'),
    obfuscateJs(preloadMin.outputFiles[0].text, true),
    'utf8'
  );

  // 6. Bundle & Obfuscate Renderer (app.js + canvasEngine.js + styles100.js + i18n.js)
  console.log('⚡ [Layer 1] Bundling & obfuscating Renderer...');
  const rendererRes = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'renderer', 'app.js')],
    bundle: true,
    format: 'iife',
    target: 'chrome132',
    minify: true,
    legalComments: 'none',
    write: false
  });
  fs.writeFileSync(
    path.join(OUT, 'src', 'renderer', 'app.min.js'),
    obfuscateJs(rendererRes.outputFiles[0].text, false),
    'utf8'
  );

  // 7. Minify styles.css & strip comments from index.html
  const cssRes = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'renderer', 'styles.css')],
    bundle: false,
    minify: true,
    legalComments: 'none',
    write: false
  });
  fs.writeFileSync(path.join(OUT, 'src', 'renderer', 'styles.css'), cssRes.outputFiles[0].text, 'utf8');

  let html = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8');
  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace('<script type="module" src="./app.js"></script>', '<script src="./app.min.js"></script>');
  fs.writeFileSync(path.join(OUT, 'src', 'renderer', 'index.html'), html, 'utf8');

  const themeInitSrc = path.join(ROOT, 'src', 'renderer', 'theme-init.js');
  if (fs.existsSync(themeInitSrc)) {
    fs.copyFileSync(themeInitSrc, path.join(OUT, 'src', 'renderer', 'theme-init.js'));
  }
  const vendorSrc = path.join(ROOT, 'src', 'renderer', 'vendor');
  if (fs.existsSync(vendorSrc)) {
    copyDirSync(vendorSrc, path.join(OUT, 'src', 'renderer', 'vendor'));
  }

  // 8. Copy assets + build icons (zero node_modules needed — bytenode is bundled inside boot.js!)
  copyDirSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
  copyDirSync(path.join(ROOT, 'build'), path.join(OUT, 'build'));

  // 9. Write staging package.json pointing extraResources/output to parent repo paths
  const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const electronVer = require('electron/package.json').version;
  const stagedPkg = {
    name: rootPkg.name,
    version: rootPkg.version,
    description: rootPkg.description,
    main: 'src/main/boot.js',
    author: rootPkg.author,
    license: rootPkg.license,
    build: {
      ...rootPkg.build,
      electronVersion: electronVer,
      directories: {
        buildResources: 'build',
        output: '../dist'
      },
      files: [
        'src/**/*',
        'assets/**/*',
        'build/icon.png',
        'package.json'
      ],
      extraResources: [
        {
          from: '../rust-core/target/release/',
          to: 'bin',
          filter: ['mongkol-render-core', 'mongkol-render-core.exe']
        },
        {
          from: '../rust-core/',
          to: 'bin',
          filter: ['kcut-turbo-core.node']
        },
        {
          from: '../resources-bin/',
          to: 'bin',
          filter: ['ffmpeg', 'ffmpeg.exe']
        }
      ]
    }
  };
  fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify(stagedPkg, null, 2), 'utf8');
  console.log('✅ [Layer 1] Protected staging ready at build-protected/');
}

main().catch((err) => {
  console.error('❌ Protected build failed:', err);
  process.exit(1);
});
