// Build the Android APK: copy the Vite web bundle into the native shell's
// assets, then let Gradle assemble a signed debug APK.
//
// Usage: node scripts/build-android.mjs [--release]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, buildWeb, countFiles, dirSize } from './build-web.mjs';

const ANDROID_DIR = path.join(ROOT, 'android');
const ASSETS = path.join(ANDROID_DIR, 'app', 'src', 'main', 'assets');
const RELEASE = path.join(ROOT, 'release');
const releaseBuild = process.argv.includes('--release');
const variant = releaseBuild ? 'release' : 'debug';
const task = releaseBuild ? 'assembleRelease' : 'assembleDebug';
const apkName = releaseBuild ? 'app-release-unsigned.apk' : 'app-debug.apk';
const apkPath = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', variant, apkName);

function fail(message) {
  console.error(`[android] ${message}`);
  process.exit(1);
}

function ensureLocalProperties() {
  const file = path.join(ANDROID_DIR, 'local.properties');
  if (fs.existsSync(file)) return;
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) fail('android/local.properties is missing; set ANDROID_HOME or create it with sdk.dir=');
  fs.writeFileSync(file, `sdk.dir=${sdk.replace(/\\/g, '/')}\n`, 'utf8');
}

function copyWebAssets() {
  fs.rmSync(ASSETS, { recursive: true, force: true });
  fs.mkdirSync(ASSETS, { recursive: true });
  for (const entry of fs.readdirSync(path.join(ROOT, 'dist'))) {
    fs.cpSync(path.join(ROOT, 'dist', entry), path.join(ASSETS, entry), { recursive: true });
  }
  console.log(`[android] assets: ${countFiles(ASSETS)} files, ${(dirSize(ASSETS) / 1024 / 1024).toFixed(2)} MB`);
}

function runGradle() {
  const isWin = process.platform === 'win32';
  const gradlew = path.join(ANDROID_DIR, isWin ? 'gradlew.bat' : 'gradlew');
  if (!fs.existsSync(gradlew)) fail('Gradle wrapper missing; run `gradle wrapper` in android/');
  console.log(`[android] gradle ${task}`);
  const r = spawnSync(gradlew, [task], {
    cwd: ANDROID_DIR,
    stdio: 'inherit',
    shell: isWin
  });
  if (r.error) fail(r.error.message);
  if (r.status !== 0) fail(`gradle exited with ${r.status}`);
}

function copyApk() {
  if (!fs.existsSync(apkPath)) fail(`missing APK: ${apkPath}`);
  fs.mkdirSync(RELEASE, { recursive: true });
  const out = path.join(RELEASE, releaseBuild ? 'STEEL-STORM-android-release-unsigned.apk' : 'STEEL-STORM-android.apk');
  fs.copyFileSync(apkPath, out);
  console.log(`[android] ${out} (${(fs.statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);
  return out;
}

console.log(`[android] STEEL STORM · ${variant}`);
buildWeb();
ensureLocalProperties();
copyWebAssets();
runGradle();
copyApk();
