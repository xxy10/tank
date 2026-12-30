// Build a portable, directly runnable STEEL STORM folder for Windows x64.
//
// It downloads the Electron runtime from the npmmirror binary mirror (the
// official GitHub release host is not reachable in every environment), trims
// unused locales/licences, embeds the icon and version info, and creates a zip.
//
// Usage: node scripts/build-windows.mjs [--skip-zip] [--electron-zip <path>]
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { pipeline } from 'node:stream/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const ELECTRON_VERSION = '28.3.3';
const APP_VERSION = '1.0.0';
const PRODUCT = 'STEEL-STORM';
const OUT_NAME = `${PRODUCT}-win32-x64`;

const args = process.argv.slice(2);
const skipZip = args.includes('--skip-zip');
const zipArgIdx = args.indexOf('--electron-zip');
const customZip = zipArgIdx >= 0 ? args[zipArgIdx + 1] : null;

const CACHE = path.join(ROOT, '.tooling', 'cache');
const ZIP = customZip ? path.resolve(ROOT, customZip) : path.join(CACHE, `electron-v${ELECTRON_VERSION}-win32-x64.zip`);
const BUILD = path.join(ROOT, 'build');
const RUNTIME = path.join(BUILD, 'electron-runtime');
const RCEDIT_DIR = path.join(BUILD, 'rcedit');
const RELEASE = path.join(ROOT, 'release');
const OUT = path.join(RELEASE, OUT_NAME);
const KEEP_LOCALES = new Set(['en-US.pak', 'zh-CN.pak', 'zh-TW.pak']);
const MIRROR = `https://registry.npmmirror.com/-/binary/electron/v${ELECTRON_VERSION}/electron-v${ELECTRON_VERSION}-win32-x64.zip`;
const RCEDIT_TGZ = 'https://registry.npmmirror.com/rcedit/-/rcedit-5.0.2.tgz';
// Windows ships bsdtar in System32. Git Bash's GNU tar misreads "C:\..." as a
// remote host, so always call the Windows binary by absolute path.
const TAR = process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  : 'tar';

function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { stdio: 'inherit', ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} exited with ${r.status}`);
}

// ---------- web build (Vite) ----------
function buildWeb() {
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) throw new Error('vite not installed; run npm install first');
  console.log('[web] vite build');
  run(process.execPath, [viteBin, 'build']);
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('vite build produced no dist/index.html');
  if (!fs.existsSync(path.join(DIST, 'tank.glb'))) throw new Error('dist/tank.glb missing (public/ not copied?)');
  console.log('[web] dist/ ready');
}

// ---------- 下载 (Node 16: 无全局 fetch, 用 https 模块 + 重定向跟随) ----------
function download(url, dest, minBytes) {
  return new Promise((resolve, reject) => {
    const attempt = (u, redirects) => {
      if (redirects > 5) return reject(new Error(`too many redirects: ${url}`));
      https.get(u, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, u).toString();
          return attempt(next, redirects + 1);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`download failed: HTTP ${res.statusCode} for ${u}`));
        }
        const tmp = dest + '.part';
        const ws = fs.createWriteStream(tmp);
        pipeline(res, ws).then(() => {
          const size = fs.statSync(tmp).size;
          if (size < minBytes) {
            fs.unlinkSync(tmp);
            return reject(new Error(`download looks incomplete: ${size} bytes for ${u}`));
          }
          fs.renameSync(tmp, dest);
          console.log(`[download] ${path.basename(dest)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
          resolve(dest);
        }).catch(reject);
      }).on('error', reject);
    };
    attempt(url, 0);
  });
}

async function ensureElectronZip() {
  if (fs.existsSync(ZIP) && fs.statSync(ZIP).size > 50 * 1024 * 1024) {
    console.log(`[electron] using ${ZIP}`);
    return;
  }
  if (customZip) throw new Error(`--electron-zip not found or incomplete: ${ZIP}`);
  fs.mkdirSync(CACHE, { recursive: true });
  console.log(`[electron] downloading ${MIRROR}`);
  await download(MIRROR, ZIP, 50 * 1024 * 1024);
}

async function ensureRcedit() {
  const exe = path.join(RCEDIT_DIR, 'package', 'bin', 'rcedit-x64.exe');
  if (fs.existsSync(exe)) return exe;
  const tgz = path.join(ROOT, '.tooling', 'rcedit-5.0.2.tgz');
  if (!fs.existsSync(tgz)) {
    fs.mkdirSync(path.dirname(tgz), { recursive: true });
    console.log('[rcedit] downloading from npmmirror');
    await download(RCEDIT_TGZ, tgz, 100 * 1024);
  }
  fs.rmSync(RCEDIT_DIR, { recursive: true, force: true });
  fs.mkdirSync(RCEDIT_DIR, { recursive: true });
  run(TAR, ['-xzf', tgz, '-C', RCEDIT_DIR]);
  if (!fs.existsSync(exe)) throw new Error('rcedit binary missing after extraction');
  return exe;
}

function extract(zip, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  console.log(`[extract] ${path.basename(zip)} -> ${path.relative(ROOT, dest)}`);
  const tar = spawnSync(TAR, ['-xf', zip, '-C', dest], { stdio: 'inherit' });
  if (tar.status === 0) return;
  console.log('[extract] tar failed, falling back to PowerShell Expand-Archive');
  run('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`]);
}

function copyFiltered(src, dest) {
  const root = path.resolve(src);
  fs.cpSync(src, dest, {
    recursive: true,
    filter: (from) => {
      // Node16 在 Windows 会给 filter 传 \\?\ 前缀的扩展路径, 必须先归一化才能与 src 比较
      const norm = from.startsWith('\\\\?\\') ? from.slice(4) : from;
      const rel = path.relative(root, path.resolve(norm));
      if (!rel || rel.startsWith('..')) return true;
      if (rel === 'resources' || rel.startsWith('resources' + path.sep)) return false;
      if (rel.startsWith('locales' + path.sep)) return KEEP_LOCALES.has(path.basename(rel));
      if (rel === 'LICENSES.chromium.html') return false;
      return true;
    }
  });
}

function writePortableReadme() {
  const text = `钢铁狂潮 STEEL STORM  v${APP_VERSION}

启动
  双击 ${PRODUCT}.exe 即可运行（免安装，无需浏览器）。
  首次启动若被 Windows SmartScreen 提示，选择"更多信息 → 仍要运行"。

操作
  WASD / 方向键 / 手柄左摇杆   移动坦克
  V / 手柄 Y                  切换视角（战术斜视 / 垂直俯视）
  1 2 3 / 手柄 A B X          升级时三选一
  Q / 手柄 Y（选牌时）        重抽
  P / Esc / 手柄 ✕            暂停
  R                           结算后重开
  M / 手柄 ☰                  静音
  F11                         全屏

说明
  所有武器自动索敌开火，专注走位。
  击杀敌人拾取碎片升级，128 种强化构筑流派。
  每局最佳存活纪录保存在本机（浏览器 localStorage）。
  本目录可整体复制到任意位置；删除目录即可卸载。

故障排查
  - 若黑屏，请确认显卡驱动支持 DirectX 11 / WebGL2，并尝试更新驱动。
  - 若提示缺少 DLL，请确认压缩包已完整解压，不要直接在压缩包内运行。
`;
  fs.writeFileSync(path.join(OUT, 'README.txt'), text, 'utf8');
}

function makeZip() {
  const zipPath = path.join(RELEASE, `${OUT_NAME}.zip`);
  fs.rmSync(zipPath, { force: true });
  console.log('[zip] compressing portable folder');
  const tar = spawnSync(TAR, ['-a', '-c', '-f', zipPath, '-C', RELEASE, OUT_NAME], { stdio: 'inherit' });
  if (tar.status !== 0) {
    run('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${path.join(OUT, '*').replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -CompressionLevel Optimal`]);
  }
  console.log(`[zip] ${zipPath} (${(fs.statSync(zipPath).size / 1024 / 1024).toFixed(1)} MB)`);
  return zipPath;
}

function countFiles(dir) {
  const st = fs.statSync(dir);
  if (st.isFile()) return 1;
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    n += entry.isDirectory() ? countFiles(p) : 1;
  }
  return n;
}

function dirSize(dir) {
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    n += entry.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return n;
}

async function main() {
  console.log(`[build] ${PRODUCT} ${APP_VERSION} · Electron ${ELECTRON_VERSION} win32-x64`);
  buildWeb();
  await ensureElectronZip();

  // A previous QA launch or an antivirus scan can briefly hold default_app.asar;
  // fall back to a fresh extraction directory instead of failing the build.
  let runtimeDir = RUNTIME;
  try {
    fs.rmSync(runtimeDir, { recursive: true, force: true });
  } catch {
    runtimeDir = `${RUNTIME}-${Date.now()}`;
    console.warn('[extract] previous runtime is locked, using', path.basename(runtimeDir));
  }
  extract(ZIP, runtimeDir);

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  copyFiltered(runtimeDir, OUT);

  const exeSrc = path.join(OUT, 'electron.exe');
  const exeDst = path.join(OUT, `${PRODUCT}.exe`);
  if (!fs.existsSync(exeSrc)) throw new Error('electron.exe missing after extraction');
  fs.renameSync(exeSrc, exeDst);

  const appDir = path.join(OUT, 'resources', 'app');
  fs.mkdirSync(appDir, { recursive: true });
  for (const f of ['main.js', 'preload.js', 'package.json', 'icon.png']) {
    fs.copyFileSync(path.join(ROOT, 'desktop', f), path.join(appDir, f));
  }
  fs.cpSync(DIST, path.join(appDir, 'web'), { recursive: true });

  const rcedit = await ensureRcedit();
  try {
    run(rcedit, [
      exeDst,
      '--set-icon', path.join(ROOT, 'desktop', 'icon.ico'),
      '--set-file-version', `${APP_VERSION}.0`,
      '--set-product-version', `${APP_VERSION}.0`,
      '--set-version-string', 'CompanyName', PRODUCT,
      '--set-version-string', 'FileDescription', '钢铁狂潮 STEEL STORM · 坦克肉鸽',
      '--set-version-string', 'ProductName', 'STEEL STORM',
      '--set-version-string', 'OriginalFilename', `${PRODUCT}.exe`,
      '--set-version-string', 'LegalCopyright', 'STEEL STORM (MIT)'
    ]);
    console.log('[icon] exe icon and version info embedded');
  } catch (err) {
    console.warn('[icon] rcedit failed, keeping the default Electron icon:', err.message);
  }

  writePortableReadme();

  const files = countFiles(OUT);
  const bytes = dirSize(OUT);
  console.log(`[build] ${OUT}`);
  console.log(`[build] ${files} files, ${(bytes / 1024 / 1024).toFixed(1)} MB unpacked`);

  if (!skipZip) makeZip();
}

main().catch((err) => {
  console.error('[build] failed:', err);
  process.exit(1);
});
