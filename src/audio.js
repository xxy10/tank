// ============================================================
// audio.js — WebAudio 程序化音效 (无外部资源)
// ============================================================
let ctx = null, master = null, muted = false;
let noiseBuf = null;

function ensure() {
  if (ctx) return true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.28;
    // 轻度压缩避免爆音
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 20; comp.ratio.value = 6;
    master.connect(comp); comp.connect(ctx.destination);
    // 白噪声 buffer
    const len = ctx.sampleRate * 1.2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  } catch (e) { return false; }
}

export function resumeAudio() {
  if (!ensure()) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.28; }
export function isMuted() { return muted; }
export function toggleMute() { setMuted(!muted); return muted; }

function now() { return ctx.currentTime; }

function envGain(t0, a, d, peak) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  return g;
}

function osc(type, f0, f1, t0, dur, peak, dest) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  const g = envGain(t0, 0.005, dur, peak);
  o.connect(g); g.connect(dest || master);
  o.start(t0); o.stop(t0 + dur + 0.05);
  return o;
}

function noise(t0, dur, peak, filterType, f0, f1, q = 0.8) {
  if (!noiseBuf) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filterType || 'lowpass';
  f.frequency.setValueAtTime(f0, t0);
  if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  f.Q.value = q;
  const g = envGain(t0, 0.004, dur, peak);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0); src.stop(t0 + dur + 0.05);
}

// 节流: 某些音效每帧可能触发多次
let lastPlay = {};
function throttle(key, minGap) {
  const t = performance.now();
  if (lastPlay[key] && t - lastPlay[key] < minGap) return false;
  lastPlay[key] = t; return true;
}

export const sfx = {
  shoot() {
    if (!ensure() || muted || !throttle('shoot', 40)) return;
    const t = now();
    osc('square', 220, 60, t, 0.16, 0.35);
    noise(t, 0.14, 0.4, 'bandpass', 900, 300, 0.7);
  },
  mg() {
    if (!ensure() || muted || !throttle('mg', 45)) return;
    const t = now();
    osc('square', 600, 180, t, 0.05, 0.12);
    noise(t, 0.04, 0.12, 'highpass', 1500, 800, 0.5);
  },
  explosion(size = 1) {
    if (!ensure() || muted) return;
    const t = now();
    const s = Math.min(2, Math.max(0.5, size));
    noise(t, 0.35 * s, 0.55 * Math.min(1.4, s + 0.3), 'lowpass', 900, 60, 0.6);
    osc('sine', 120, 30, t, 0.35 * s, 0.45);
  },
  bigExplosion() {
    if (!ensure() || muted) return;
    const t = now();
    noise(t, 0.9, 0.75, 'lowpass', 700, 40, 0.5);
    osc('sine', 90, 24, t, 0.8, 0.6);
    osc('sawtooth', 70, 20, t, 0.5, 0.25);
  },
  hit() {
    if (!ensure() || muted || !throttle('hit', 35)) return;
    const t = now();
    osc('triangle', 320, 120, t, 0.05, 0.1);
  },
  zap() {
    if (!ensure() || muted || !throttle('zap', 60)) return;
    const t = now();
    osc('sawtooth', 1800, 400, t, 0.12, 0.14);
    noise(t, 0.1, 0.16, 'highpass', 2600, 1200, 0.4);
  },
  laser() {
    if (!ensure() || muted || !throttle('laser', 120)) return;
    const t = now();
    osc('sawtooth', 1400, 500, t, 0.22, 0.13);
    osc('sine', 2800, 1200, t, 0.18, 0.07);
  },
  pickup(v = 1) {
    if (!ensure() || muted || !throttle('pickup', 45)) return;
    const t = now();
    const f = 620 + Math.min(v, 10) * 45 + Math.random() * 60;
    osc('sine', f, f * 1.6, t, 0.09, 0.1);
  },
  levelup() {
    if (!ensure() || muted) return;
    const t = now();
    [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, t + i * 0.09, 0.3, 0.2));
    osc('sine', 1568, 1568, t + 0.36, 0.45, 0.12);
  },
  hurt() {
    if (!ensure() || muted || !throttle('hurt', 90)) return;
    const t = now();
    osc('sawtooth', 180, 70, t, 0.2, 0.3);
    noise(t, 0.18, 0.3, 'lowpass', 500, 120, 0.8);
  },
  shield() {
    if (!ensure() || muted || !throttle('shield', 100)) return;
    const t = now();
    osc('sine', 900, 1500, t, 0.15, 0.12);
    osc('sine', 1350, 2100, t, 0.12, 0.07);
  },
  boss() {
    if (!ensure() || muted) return;
    const t = now();
    osc('sawtooth', 70, 55, t, 1.4, 0.5);
    osc('sawtooth', 105, 82, t, 1.4, 0.3);
    osc('sawtooth', 140, 104, t, 1.4, 0.22);
    noise(t, 1.2, 0.3, 'bandpass', 300, 100, 1.2);
  },
  click() {
    if (!ensure() || muted) return;
    const t = now();
    osc('triangle', 700, 1000, t, 0.06, 0.14);
  },
  select() {
    if (!ensure() || muted) return;
    const t = now();
    osc('triangle', 520, 780, t, 0.1, 0.16);
    osc('sine', 1040, 1560, t + 0.05, 0.14, 0.1);
  },
  dash() {
    if (!ensure() || muted) return;
    const t = now();
    noise(t, 0.25, 0.28, 'bandpass', 400, 1800, 0.9);
  },
  die() {
    if (!ensure() || muted) return;
    const t = now();
    noise(t, 0.8, 0.6, 'lowpass', 600, 40, 0.6);
    osc('sawtooth', 160, 30, t, 0.9, 0.4);
  },
};
