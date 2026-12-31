// Install the local Windows build toolchain used by build-tauri.mjs.
//
// Everything lands in .tooling/ (git-ignored), so the machine-wide PATH is
// never modified:
//   .tooling/rustup   Rust 1.100+ toolchain (x86_64-pc-windows-gnu)
//   .tooling/cargo    cargo home + Tsinghua crates mirror config
//   .tooling/bin      windres / clang / ar / dlltool shims
//   .tooling/rcedit   rcedit binary (icon + version resources)
//
// The GNU linker is rust-lld from the Rust toolchain itself, so no MSVC or
// full MinGW installation is required. windres/clang come from an Android NDK
// or an MSYS2 mingw64 installation already on the machine.
//
// Usage: node scripts/setup-toolchain.mjs [--force]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLING = path.join(ROOT, '.tooling');
const CARGO_HOME = path.join(TOOLING, 'cargo');
const RUSTUP_HOME = path.join(TOOLING, 'rustup');
const BIN = path.join(TOOLING, 'bin');
const DL = path.join(TOOLING, 'dl');
const RUSTUP_INIT = path.join(DL, 'rustup-init.exe');
const TOOLCHAIN = path.join(RUSTUP_HOME, 'toolchains', 'stable-x86_64-pc-windows-gnu');
const CARGO_EXE = path.join(CARGO_HOME, 'bin', 'cargo.exe');
const force = process.argv.includes('--force');
const DIST_SERVER = 'https://mirrors.tuna.tsinghua.edu.cn/rustup';
const TAR = process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  : 'tar';

function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { stdio: 'inherit', ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} exited with ${r.status}`);
}

function exists(p) {
  return fs.existsSync(p);
}

function download(url, dest, redirects = 0) {
  console.log(`[download] ${url}`);
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'steel-storm-build/1.0' } }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (redirects >= 8) {
          reject(new Error(`too many redirects for ${url}`));
          return;
        }
        resolve(download(new URL(res.headers.location, url).href, dest, redirects + 1));
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(`HTTP ${status} for ${url}`));
        return;
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const tmp = `${dest}.part`;
      pipeline(res, fs.createWriteStream(tmp))
        .then(() => {
          fs.renameSync(tmp, dest);
          resolve();
        })
        .catch(reject);
    });
    req.on('error', reject);
  });
}

async function ensureRustup() {
  if (exists(CARGO_EXE) && !force) {
    console.log('[rust] toolchain already installed');
    return;
  }
  if (!exists(RUSTUP_INIT)) {
    const mirrors = [
      `${DIST_SERVER}/rustup/dist/x86_64-pc-windows-gnu/rustup-init.exe`,
      'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-gnu/rustup-init.exe'
    ];
    let lastErr = null;
    for (const url of mirrors) {
      try {
        await download(url, RUSTUP_INIT);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        fs.rmSync(`${RUSTUP_INIT}.part`, { force: true });
        console.warn(`[download] failed: ${err.message}`);
      }
    }
    if (lastErr) throw lastErr;
  }
  console.log('[rust] installing stable-x86_64-pc-windows-gnu (minimal)');
  run(RUSTUP_INIT, ['-y', '--default-host', 'x86_64-pc-windows-gnu', '--profile', 'minimal', '--default-toolchain', 'stable', '--no-modify-path'], {
    env: {
      ...process.env,
      RUSTUP_HOME,
      CARGO_HOME,
      RUSTUP_DIST_SERVER: DIST_SERVER,
      RUSTUP_UPDATE_ROOT: `${DIST_SERVER}/rustup`
    }
  });
}

function writeCargoConfig() {
  const dir = path.join(CARGO_HOME);
  fs.mkdirSync(dir, { recursive: true });
  const config = path.join(dir, 'config.toml');
  fs.writeFileSync(config, `[source.crates-io]
replace-with = "ustc"

[source.ustc]
registry = "sparse+https://mirrors.ustc.edu.cn/crates.io-index/"

[net]
git-fetch-with-cli = true
`);
  console.log('[cargo] mirror config ->', path.relative(ROOT, config));
}

function findLlmTools() {
  const candidates = [];
  for (const key of ['ANDROID_NDK_HOME', 'ANDROID_NDK_ROOT', 'ANDROID_NDK']) {
    if (process.env[key]) candidates.push(process.env[key]);
  }
  for (const sdk of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, 'D:\\AndroidSDK', 'C:\\Android\\Sdk']) {
    if (!sdk) continue;
    const ndkRoot = path.join(sdk, 'ndk');
    if (exists(ndkRoot)) {
      for (const entry of fs.readdirSync(ndkRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) candidates.push(path.join(ndkRoot, entry.name));
      }
    }
  }
  for (const ndk of candidates) {
    const bin = path.join(ndk, 'toolchains', 'llvm', 'prebuilt', 'windows-x86_64', 'bin');
    if (exists(path.join(bin, 'llvm-windres.exe')) && exists(path.join(bin, 'clang.exe'))) return bin;
  }
  for (const msys of ['C:\\msys64\\mingw64\\bin', 'D:\\msys64\\mingw64\\bin']) {
    if (exists(path.join(msys, 'windres.exe'))) return msys;
  }
  return null;
}

function ensureBinutils() {
  const needed = ['windres.exe', 'clang.exe', 'ar.exe', 'dlltool.exe'];
  if (needed.every((n) => exists(path.join(BIN, n))) && !force) {
    console.log('[bin] resource/link shims already installed');
    return;
  }
  const src = findLlmTools();
  if (!src) {
    throw new Error(
      'no llvm-windres/clang found.\n' +
      'Install the Android NDK or MSYS2 mingw64 and re-run, or copy\n' +
      'windres.exe, clang.exe, ar.exe, dlltool.exe into .tooling/bin manually.'
    );
  }
  fs.mkdirSync(BIN, { recursive: true });
  const map = [['llvm-windres.exe', 'windres.exe'], ['clang.exe', 'clang.exe'], ['llvm-ar.exe', 'ar.exe'], ['llvm-dlltool.exe', 'dlltool.exe']];
  for (const [from, to] of map) {
    const srcFile = path.join(src, from);
    if (!exists(srcFile)) {
      // MSYS2 spells some tools differently.
      if (exists(path.join(src, to))) {
        fs.copyFileSync(path.join(src, to), path.join(BIN, to));
        continue;
      }
      throw new Error(`${from} not found in ${src}`);
    }
    fs.copyFileSync(srcFile, path.join(BIN, to));
  }
  console.log('[bin] windres/clang/ar/dlltool ->', path.relative(ROOT, BIN));
}

async function ensureRcedit() {
  const exe = path.join(TOOLING, 'rcedit', 'package', 'bin', 'rcedit-x64.exe');
  if (exists(exe) && !force) {
    console.log('[rcedit] already installed');
    return;
  }
  const tgz = path.join(TOOLING, 'rcedit-5.0.2.tgz');
  if (!exists(tgz) || force) {
    await download('https://registry.npmmirror.com/rcedit/-/rcedit-5.0.2.tgz', tgz);
  }
  fs.mkdirSync(path.join(TOOLING, 'rcedit'), { recursive: true });
  run(TAR, ['-xzf', tgz, '-C', path.join(TOOLING, 'rcedit')]);
  if (!exists(exe)) throw new Error('rcedit binary missing after extraction');
  console.log('[rcedit] ready');
}

async function main() {
  fs.mkdirSync(TOOLING, { recursive: true });
  fs.mkdirSync(DL, { recursive: true });
  await ensureRustup();
  writeCargoConfig();
  ensureBinutils();
  await ensureRcedit();

  const loader = path.join(ROOT, 'desktop-tauri', 'webview2', 'WebView2Loader.dll');
  const importLib = path.join(ROOT, 'desktop-tauri', 'webview2', 'libWebView2Loader.dll.a');
  if (!exists(loader) || !exists(importLib)) {
    throw new Error('desktop-tauri/webview2 is missing WebView2Loader.dll / import library');
  }
  console.log('[webview2] loader files present');
  console.log('[done] toolchain ready — run: node scripts/build-tauri.mjs');
}

main().catch((err) => {
  console.error('[setup] failed:', err);
  process.exit(1);
});
