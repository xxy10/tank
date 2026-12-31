// Build the portable STEEL STORM desktop app with Tauri 2.
//
// The game assets are compiled into the exe; WebView2 is provided by the
// system Evergreen runtime (Chromium, GPU accelerated). Only WebView2Loader.dll
// sits next to the exe, so the whole folder is a few MB.
//
// Toolchain: the .tooling/ folder (git-ignored) holds a Rust GNU toolchain and
// LLVM binutils; run `node scripts/setup-toolchain.mjs` once to install it.
//
// Usage: node scripts/build-tauri.mjs [--skip-build] [--skip-zip] [--debug]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { ROOT, buildWeb, countFiles, dirSize } from './build-web.mjs';

const PRODUCT = 'STEEL-STORM';
const APP_VERSION = '1.0.1';
const OUT_NAME = `${PRODUCT}-win64`;
const TAURI_DIR = path.join(ROOT, 'desktop-tauri');
const TOOLING = path.join(ROOT, '.tooling');
const CARGO_HOME = path.join(TOOLING, 'cargo');
const RUSTUP_HOME = path.join(TOOLING, 'rustup');
const TOOLCHAIN = path.join(RUSTUP_HOME, 'toolchains', 'stable-x86_64-pc-windows-gnu');
const RUST_LLD = path.join(TOOLCHAIN, 'lib', 'rustlib', 'x86_64-pc-windows-gnu', 'bin', 'rust-lld.exe');
const WEBVIEW2_DIR = path.join(TAURI_DIR, 'webview2');
const RELEASE = path.join(ROOT, 'release');
const OUT = path.join(RELEASE, OUT_NAME);
// Assembled here first: the zip is taken from the staged folder, so it never
// picks up files parked by deploy(), and a failed build leaves the released
// folder untouched.
const STAGE = path.join(ROOT, 'build', 'stage');
const STAGE_OUT = path.join(STAGE, OUT_NAME);
const RCEDIT_DIR = path.join(TOOLING, 'rcedit');
const TARGET_DIR = path.join(TAURI_DIR, 'target');
// Windows ships bsdtar in System32. Git Bash's GNU tar treats "E:\..." as a
// remote host, so always call the Windows binary by absolute path.
const TAR = process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  : 'tar';

const args = process.argv.slice(2);
const skipBuild = args.includes('--skip-build');
const skipZip = args.includes('--skip-zip');
const profile = args.includes('--debug') ? 'debug' : 'release';

function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { stdio: 'inherit', ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} exited with ${r.status}`);
}

function buildEnv() {
  const cargoBin = path.join(CARGO_HOME, 'bin');
  const shimBin = path.join(TOOLING, 'bin');
  const env = {
    ...process.env,
    CARGO_HOME,
    RUSTUP_HOME,
    PATH: [cargoBin, shimBin, process.env.PATH].join(path.delimiter),
    CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER: RUST_LLD,
    RUSTFLAGS: ['-C link-self-contained=yes', `-L native=${WEBVIEW2_DIR}`].join(' ')
  };
  // Never depend on a machine-wide Rust installation.
  delete env.RUSTC;
  delete env.RUSTFLAGS_EXTRA;
  return env;
}

function assertToolchain() {
  const missing = [RUST_LLD, path.join(CARGO_HOME, 'bin', 'cargo.exe')].filter((p) => !fs.existsSync(p));
  if (missing.length) {
    throw new Error(
      `local toolchain missing:\n  ${missing.join('\n  ')}\nrun: node scripts/setup-toolchain.mjs`
    );
  }
}

async function ensureRcedit() {
  const exe = path.join(RCEDIT_DIR, 'package', 'bin', 'rcedit-x64.exe');
  if (fs.existsSync(exe)) return exe;
  const tgz = path.join(TOOLING, 'rcedit-5.0.2.tgz');
  if (!fs.existsSync(tgz)) {
    fs.mkdirSync(path.dirname(tgz), { recursive: true });
    console.log('[rcedit] downloading from npmmirror');
    const res = await fetch('https://registry.npmmirror.com/rcedit/-/rcedit-5.0.2.tgz', { redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(`rcedit download failed: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tgz));
  }
  fs.mkdirSync(RCEDIT_DIR, { recursive: true });
  run(TAR, ['-xzf', tgz, '-C', RCEDIT_DIR]);
  if (!fs.existsSync(exe)) throw new Error('rcedit binary missing after extraction');
  return exe;
}

function writePortableReadme() {
  const text = `钢铁狂潮 STEEL STORM  v${APP_VERSION}

启动
  双击 STEEL-STORM.exe 即可运行（免安装，无需浏览器，无地址栏）。
  首次启动若被 Windows SmartScreen 提示，选择“更多信息 → 仍要运行”。
  本程序需要 Microsoft Edge WebView2 运行时（Windows 10/11 一般已自带）。
  若启动时提示缺少 WebView2，请安装：
  https://developer.microsoft.com/microsoft-edge/webview2/

操作
  WASD / 方向键 / 手柄左摇杆   移动坦克（所有武器自动索敌开火）
  V / 手柄 Y                  切换视角（战术斜视 / 垂直俯视）
  1 2 3 / 手柄 A B X          升级时三选一
  Q / Z / 手柄 Y（选牌时）    重抽
  B / 手柄 X（战斗中）        打开攒着的待选强化（累计手动模式）
  T                          快速切换选牌方式（自动弹出 ⇄ 累计手动）
  P / Esc / 手柄 ✕ (Start)   暂停（可查看已获强化与敌人图鉴）
  R / 手柄 A                  结算或暂停后重新开始
  M / 手柄 ☰ (Select)         静音
  Enter / Space / 手柄 A      菜单开始作战
  F11                         全屏切换

说明
  游戏会优先使用独立显卡，窗口失焦时也不会降频。
  选牌方式可在选牌页 / 暂停面板切换，并自动记住上次选择。
  每局最佳存活纪录保存在本机（存档在 WebView 的 localStorage 中）。
  本目录可整体复制到任意位置；删除目录即可卸载。

故障排查
  - 若黑屏，请确认显卡驱动支持 DirectX 11 / WebGL2，并尝试更新驱动。
  - 若提示缺少 DLL，请确认压缩包已完整解压，不要直接在压缩包内运行。
  - 手柄无反应时，先在系统“设置 → 蓝牙和其他设备”中确认手柄已连接。
`;
  fs.writeFileSync(path.join(STAGE_OUT, 'README.txt'), text, 'utf8');
}

function makeZip() {
  const zipPath = path.join(RELEASE, `${OUT_NAME}.zip`);
  fs.rmSync(zipPath, { force: true });
  console.log('[zip] compressing portable folder');
  const tar = spawnSync(TAR, ['-a', '-c', '-f', zipPath, '-C', STAGE, OUT_NAME], { stdio: 'inherit' });
  if (tar.status !== 0) {
    run('powershell', [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${path.join(STAGE_OUT, '*').replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -CompressionLevel Optimal`
    ]);
  }
  console.log(`[zip] ${zipPath} (${(fs.statSync(zipPath).size / 1024 / 1024).toFixed(1)} MB)`);
  return zipPath;
}

// Copy the staged files over the released folder. Windows keeps a running exe
// (and the DLLs it has loaded) mapped: those cannot be deleted or overwritten,
// only renamed, so park them and delete whatever is no longer in use. Returns
// the parked files that are still locked.
function deploy() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const name of fs.readdirSync(STAGE_OUT)) {
    const dst = path.join(OUT, name);
    try {
      fs.rmSync(dst, { force: true });
    } catch (err) {
      let parked = `${dst}.old`;
      for (let n = 1; fs.existsSync(parked); n++) parked = `${dst}.${n}.old`;
      try {
        fs.renameSync(dst, parked);
      } catch (err2) {
        throw new Error(`cannot replace ${name} (file in use?): ${err2.message}`);
      }
    }
    fs.copyFileSync(path.join(STAGE_OUT, name), dst);
  }
  const locked = [];
  for (const name of fs.readdirSync(OUT)) {
    if (!name.endsWith('.old')) continue;
    try {
      fs.unlinkSync(path.join(OUT, name));
    } catch (err) {
      locked.push(name);
    }
  }
  return locked;
}

async function main() {
  console.log(`[build] ${PRODUCT} ${APP_VERSION} · Tauri 2 · ${profile}`);
  assertToolchain();
  buildWeb();

  if (!skipBuild) {
    console.log('[cargo] building desktop bundle');
    run('cargo', ['build', ...(profile === 'release' ? ['--release'] : [])], {
      cwd: TAURI_DIR,
      env: buildEnv()
    });
  }

  const built = path.join(TARGET_DIR, profile, 'steelstorm.exe');
  if (!fs.existsSync(built)) throw new Error(`missing build artifact: ${built}`);

  fs.rmSync(STAGE_OUT, { recursive: true, force: true });
  fs.mkdirSync(STAGE_OUT, { recursive: true });
  const exeDst = path.join(STAGE_OUT, `${PRODUCT}.exe`);
  fs.copyFileSync(built, exeDst);
  fs.copyFileSync(path.join(WEBVIEW2_DIR, 'WebView2Loader.dll'), path.join(STAGE_OUT, 'WebView2Loader.dll'));

  const rcedit = await ensureRcedit();
  try {
    run(rcedit, [
      exeDst,
      '--set-icon', path.join(TAURI_DIR, 'icons', 'icon.ico'),
      '--set-file-version', `${APP_VERSION}.0`,
      '--set-product-version', `${APP_VERSION}.0`,
      '--set-version-string', 'CompanyName', 'STEEL STORM',
      '--set-version-string', 'FileDescription', '钢铁狂潮 STEEL STORM · 坦克肉鸽',
      '--set-version-string', 'ProductName', 'STEEL STORM',
      '--set-version-string', 'OriginalFilename', `${PRODUCT}.exe`,
      '--set-version-string', 'LegalCopyright', 'STEEL STORM (MIT)'
    ]);
    console.log('[icon] exe icon and version info embedded');
  } catch (err) {
    console.warn('[icon] rcedit failed, keeping the default icon:', err.message);
  }

  writePortableReadme();

  if (!skipZip) makeZip();

  const locked = deploy();
  if (locked.length) {
    console.warn(`[build] in use by a running game, left behind: ${locked.join(', ')} `
      + '(safe to delete once the game is closed)');
  }
  const files = countFiles(STAGE_OUT);
  const bytes = dirSize(STAGE_OUT);
  console.log(`[build] ${OUT}`);
  console.log(`[build] ${files} files, ${(bytes / 1024 / 1024).toFixed(1)} MB unpacked`);
}

main().catch((err) => {
  console.error('[build] failed:', err);
  process.exit(1);
});
