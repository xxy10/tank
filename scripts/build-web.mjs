// Shared helpers for the STEEL STORM build scripts: run the Vite web build and
// walk directories. Mirrors boom-man's build-web.mjs, but for a Vite project.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = path.join(ROOT, 'dist');

export function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { stdio: 'inherit', ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} exited with ${r.status}`);
}

/** Vite build the web bundle into dist/. */
export function buildWeb() {
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) throw new Error('vite not installed; run npm install first');
  console.log('[web] vite build');
  run(process.execPath, [viteBin, 'build']);
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('vite build produced no dist/index.html');
  const bytes = dirSize(DIST);
  console.log(`[web] dist/ ready: ${countFiles(DIST)} files, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
  return { dist: DIST, bytes };
}

export function countFiles(dir) {
  const st = fs.statSync(dir);
  if (st.isFile()) return 1;
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    n += entry.isDirectory() ? countFiles(p) : 1;
  }
  return n;
}

export function dirSize(dir) {
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    n += entry.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return n;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  buildWeb();
}
