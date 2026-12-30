// ============================================================
// fx.js — 视觉特效系统 (粒子 / 冲击波 / 爆炸 / 闪电 / 光束 / 震光 / 飘字)
// ============================================================
import * as THREE from 'three';
import { rand, TAU, clamp, hexToRgb } from './util.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const FORWARD_Z = new THREE.Vector3(0, 0, 1);

// -------------------- 粒子系统 (GPU Points) --------------------
class ParticleSystem {
  constructor(scene, max, additive) {
    this.max = max;
    this.cursor = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(this.col, 4); colAttr.setUsage(THREE.DynamicDrawUsage);
    const sizeAttr = new THREE.BufferAttribute(this.size, 1); sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', posAttr);
    this.geo.setAttribute('aColor', colAttr);
    this.geo.setAttribute('aSize', sizeAttr);
    this.posAttr = posAttr; this.colAttr = colAttr; this.sizeAttr = sizeAttr;
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.alpha1 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.baseCol = new Float32Array(max * 3);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 900 } },
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute vec4 aColor;
        varying vec4 vColor;
        uniform float uScale;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: additive ? /* glsl */`
        precision highp float;
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d);
          a *= a;
          gl_FragColor = vec4(vColor.rgb, vColor.a * a);
        }` : /* glsl */`
        precision highp float;
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.12, d);
          gl_FragColor = vec4(vColor.rgb, vColor.a * a * 0.9);
        }`,
    });
    this.mat = mat;
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 10 : 9;
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a0, a1, drag, grav) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size0[i] = s0; this.size1[i] = s1;
    this.alpha0[i] = a0; this.alpha1[i] = a1;
    this.drag[i] = drag; this.grav[i] = grav;
    this.baseCol[i * 3] = r; this.baseCol[i * 3 + 1] = g; this.baseCol[i * 3 + 2] = b;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a0;
    this.size[i] = s0;
  }

  update(dt) {
    const n = this.max;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; continue; }
      const t = 1 - this.life[i] / this.maxLife[i];
      // 速度更新
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 2] *= d;
      this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.02) { this.pos[i3 + 1] = 0.02; this.vel[i3 + 1] *= -0.35; }
      // 大小/透明度
      const s = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      this.size[i] = s;
      const a = this.alpha0[i] + (this.alpha1[i] - this.alpha0[i]) * t;
      this.col[i * 4] = this.baseCol[i3];
      this.col[i * 4 + 1] = this.baseCol[i3 + 1];
      this.col[i * 4 + 2] = this.baseCol[i3 + 2];
      this.col[i * 4 + 3] = a;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }
}

// -------------------- 发光贴图 (径向渐变) --------------------
function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const colorCache = new Map();
function col3(c) {
  if (Array.isArray(c)) return c;
  let v = colorCache.get(c);
  if (!v) {
    v = hexToRgb('#' + c.toString(16).padStart(6, '0')).map((x) => x / 255);
    colorCache.set(c, v);
  }
  return v;
}

export function createFX(world) {
  const scene = world.scene;
  const camera = world.camera;
  const glowTex = makeGlowTexture();

  const sparks = new ParticleSystem(scene, 1600, true);
  const smoke = new ParticleSystem(scene, 420, false);

  // -------------------- 冲击波环 --------------------
  const ringGeo = new THREE.RingGeometry(0.82, 1.0, 64, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < 28; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    m.visible = false; m.renderOrder = 8;
    scene.add(m);
    rings.push({ mesh: m, active: false, t: 0, dur: 0, r0: 0, r1: 0, op: 0, vRise: 0, y: 0.06 });
  }
  let ringCursor = 0;

  // -------------------- 发光精灵 (flash) --------------------
  const flashes = [];
  for (let i = 0; i < 26; i++) {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true });
    const s = new THREE.Sprite(mat);
    s.visible = false; s.renderOrder = 11;
    scene.add(s);
    flashes.push({ sp: s, active: false, t: 0, dur: 0, s0: 1, s1: 1, op: 0 });
  }
  let flashCursor = 0;

  // -------------------- 动态点光源池 --------------------
  const lights = [];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 26, 2);
    l.position.set(0, 2, 0);
    scene.add(l);
    lights.push({ light: l, active: false, t: 0, dur: 0, peak: 0 });
  }
  let lightCursor = 0;

  // -------------------- 闪电线池 --------------------
  const bolts = [];
  for (let i = 0; i < 20; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    line.visible = false; line.frustumCulled = false; line.renderOrder = 12;
    scene.add(line);
    bolts.push({ line, geo, mat, active: false, t: 0, dur: 0, op: 1 });
  }
  let boltCursor = 0;

  // -------------------- 光束池 (激光) --------------------
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  beamGeo.translate(0, 0.5, 0); // 原点在底部
  beamGeo.rotateX(Math.PI / 2); // 沿 +Z 方向
  const beamCoreGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  beamCoreGeo.translate(0, 0.5, 0);
  beamCoreGeo.rotateX(Math.PI / 2);
  const beams = [];
  for (let i = 0; i < 6; i++) {
    const mk = (geo, op) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 7;
      scene.add(m); return m;
    };
    beams.push({ outer: mk(beamGeo, 0.5), core: mk(beamCoreGeo, 0.9), touched: false, alpha: 0, color: 0xffffff, width: 0.2, active: false });
  }

  // -------------------- 飘字 (DOM) --------------------
  const dmgLayer = document.getElementById('dmg-layer');
  const dmgs = [];
  for (let i = 0; i < 64; i++) {
    const el = document.createElement('div');
    el.className = 'dmg'; el.style.display = 'none';
    dmgLayer.appendChild(el);
    dmgs.push({ el, active: false, age: 0, life: 0.8, wx: 0, wy: 0, wz: 0, vx: 0, vy: 0, scale: 1 });
  }
  let dmgCursor = 0;
  const _scr = { x: 0, y: 0, visible: true };

  const fx = {
    sparks, smoke, rings, beams,

    update(dt, time) {
      sparks.mat.uniforms.uScale.value = window.innerHeight * 0.92;
      smoke.mat.uniforms.uScale.value = window.innerHeight * 0.92;
      sparks.update(dt);
      smoke.update(dt);

      // rings
      for (const r of rings) {
        if (!r.active) continue;
        r.t += dt;
        const k = r.t / r.dur;
        if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
        const ease = 1 - Math.pow(1 - k, 2.2);
        const rad = r.r0 + (r.r1 - r.r0) * ease;
        r.mesh.scale.set(rad, 1, rad);
        r.mesh.material.opacity = r.op * (1 - k) * (1 - k * 0.3);
        r.mesh.position.y = r.y + r.vRise * k;
      }
      // flashes
      for (const f of flashes) {
        if (!f.active) continue;
        f.t += dt;
        const k = f.t / f.dur;
        if (k >= 1) { f.active = false; f.sp.visible = false; continue; }
        const s = f.s0 + (f.s1 - f.s0) * k;
        f.sp.scale.set(s, s, 1);
        f.sp.material.opacity = f.op * (1 - k);
      }
      // lights
      for (const l of lights) {
        if (!l.active) continue;
        l.t += dt;
        const k = l.t / l.dur;
        if (k >= 1) { l.active = false; l.light.intensity = 0; continue; }
        l.light.intensity = l.peak * (1 - k) * (1 - k);
      }
      // bolts
      for (const b of bolts) {
        if (!b.active) continue;
        b.t += dt;
        const k = b.t / b.dur;
        if (k >= 1) { b.active = false; b.line.visible = false; continue; }
        b.mat.opacity = b.op * (1 - k);
      }
      // beams: 每帧若未触碰则淡出
      for (const b of beams) {
        if (!b.active) continue;
        if (!b.touched) {
          b.alpha -= dt * 7;
          if (b.alpha <= 0) { b.active = false; b.outer.visible = false; b.core.visible = false; continue; }
          b.outer.material.opacity = b.alpha * 0.34;
          b.core.material.opacity = b.alpha * 0.42;
        } else {
          b.outer.material.opacity = b.alpha * 0.34;
          b.core.material.opacity = b.alpha * 0.42;
          b.touched = false;
        }
      }
      // 飘字
      for (const d of dmgs) {
        if (!d.active) continue;
        d.age += dt;
        if (d.age >= d.life) { d.active = false; d.el.style.display = 'none'; continue; }
        const k = d.age / d.life;
        d.wy += d.vy * dt;
        d.wx += d.vx * dt;
        _v1.set(d.wx, d.wy, d.wz);
        world.worldToScreen(_v1, _scr);
        if (!_scr.visible) { d.el.style.opacity = '0'; continue; }
        const pop = k < 0.18 ? 1 + (1 - k / 0.18) * 0.55 : 1;
        const sc = d.scale * pop;
        d.el.style.transform = `translate(${_scr.x.toFixed(1)}px, ${_scr.y.toFixed(1)}px) translate(-50%,-50%) scale(${sc.toFixed(2)})`;
        d.el.style.opacity = String(k > 0.65 ? Math.max(0, 1 - (k - 0.65) / 0.35) : 1);
      }
    },

    // ---------- 基础特效 ----------
    ring(x, z, opts = {}) {
      const r = rings[ringCursor]; ringCursor = (ringCursor + 1) % rings.length;
      r.active = true; r.t = 0; r.dur = opts.dur || 0.45;
      r.r0 = opts.r0 ?? 0.3; r.r1 = opts.r1 ?? 4; r.op = opts.opacity ?? 0.9;
      r.y = opts.y ?? 0.07; r.vRise = opts.vRise ?? 0;
      r.mesh.material.color.set(opts.color ?? 0xffffff);
      r.mesh.position.set(x, r.y, z);
      r.mesh.scale.set(r.r0, 1, r.r0);
      r.mesh.material.opacity = r.op;
      r.mesh.visible = true;
    },

    flashSprite(x, y, z, size, color, dur = 0.18, opacity = 1) {
      const f = flashes[flashCursor]; flashCursor = (flashCursor + 1) % flashes.length;
      f.active = true; f.t = 0; f.dur = dur;
      f.s0 = size * 0.5; f.s1 = size; f.op = opacity;
      f.sp.position.set(x, y, z);
      f.sp.material.color.set(color);
      f.sp.scale.set(size * 0.5, size * 0.5, 1);
      f.sp.material.opacity = opacity;
      f.sp.visible = true;
    },

    light(x, y, z, color, intensity = 60, dur = 0.25) {
      const l = lights[lightCursor]; lightCursor = (lightCursor + 1) % lights.length;
      l.active = true; l.t = 0; l.dur = dur; l.peak = intensity;
      l.light.position.set(x, y, z);
      l.light.color.set(color);
      l.light.intensity = intensity;
    },

    /** 火花/粒子爆发 */
    burst(x, y, z, opts = {}) {
      const n = opts.count ?? 14;
      const c = col3(opts.color ?? 0xffaa44);
      const spMin = opts.speedMin ?? 2, spMax = opts.speedMax ?? 9;
      const size = opts.size ?? 0.35, life = opts.life ?? 0.5;
      const up = opts.up ?? 0.4;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const el = (Math.random() - 0.5) * 2;
        const sp = spMin + Math.random() * (spMax - spMin);
        const ce = Math.sqrt(Math.max(0, 1 - el * el * 0.6));
        sparks.spawn(
          x + rand(0.3, -0.3), y + rand(0.3, 0), z + rand(0.3, -0.3),
          Math.cos(a) * ce * sp, el * sp * 0.7 + up * sp * 0.5, Math.sin(a) * ce * sp,
          life * rand(1.3, 0.5), size * rand(1.4, 0.5), 0.02,
          c[0], c[1], c[2], 1, 0.2, opts.drag ?? 2.6, opts.gravity ?? 7,
        );
      }
    },

    smokePuff(x, y, z, opts = {}) {
      const n = opts.count ?? 5;
      const c = col3(opts.color ?? 0x20242e);
      const spread = opts.spread ?? 1.2;
      for (let i = 0; i < n; i++) {
        smoke.spawn(
          x + rand(spread, -spread), y + rand(0.6, 0.1), z + rand(spread, -spread),
          rand(0.8, -0.8), rand(1.8, 0.4), rand(0.8, -0.8),
          rand(1.3, 0.6), opts.size ?? 1.4, (opts.size ?? 1.4) * 2.2,
          c[0], c[1], c[2], 0.55, 0, 1.2, -0.4,
        );
      }
    },

    /** 通用爆炸: 核心闪光 + 冲击环 + 火花 + 烟 + 点光 + 震屏 */
    explode(x, z, opts = {}) {
      const radius = opts.radius ?? 2.5;
      const color = opts.color ?? 0xff8a1e;
      const c = col3(color);
      const y = opts.y ?? 0.5;
      const big = clamp(radius / 3, 0.6, 2.2);
      // 闪光/光环亮度整体收敛: 避免叠加 Bloom 后泛白刺眼
      this.flashSprite(x, y + 0.4, z, radius * 1.35, color, 0.14 + 0.04 * big, 0.68);
      this.flashSprite(x, y + 0.4, z, radius * 0.6, 0xffffff, 0.09, 0.48);
      this.ring(x, z, { r0: radius * 0.25, r1: radius * 1.5, dur: 0.42 + 0.1 * big, color, opacity: 0.78 });
      if (opts.ring2 !== false) this.ring(x, z, { r0: radius * 0.1, r1: radius * 1.05, dur: 0.3, color: 0xffffff, opacity: 0.38 });
      this.light(x, 2.2, z, color, 32 * big, 0.26);
      this.burst(x, 0.6, z, { count: Math.round(16 * big + 6), color, speedMin: 3, speedMax: 12 * big, size: 0.42, life: 0.55 });
      this.burst(x, 0.6, z, { count: Math.round(8 * big), color: 0xfff0c8, speedMin: 6, speedMax: 18, size: 0.26, life: 0.35, gravity: 10 });
      if (opts.smoke !== false) this.smokePuff(x, 0.5, z, { count: Math.round(4 * big), size: 1.2 * big, color: 0x1c1f2a });
      // 爆炸不再触发屏幕抖动 (仅保留轻微镜头推进)
      world.fovKick(0.4 * big);
    },

    /** 枪口焰 */
    muzzleFlash(x, y, z, dx, dz, color = 0xffb347, scale = 1) {
      const c = col3(color);
      this.flashSprite(x, y, z, 1.3 * scale, color, 0.08, 0.62);
      this.light(x, y + 0.3, z, color, 16 * scale, 0.1);
      for (let i = 0; i < 9; i++) {
        const sp = rand(14, 5) * scale;
        const sx = (Math.random() - 0.5) * 0.18, sz = (Math.random() - 0.5) * 0.18;
        sparks.spawn(x, y, z, (dx + sx) * sp, rand(1.2, -0.4), (dz + sz) * sp, rand(0.22, 0.1), 0.38 * scale, 0.03, c[0] * 1.2, c[1] * 1.1, c[2], 1, 0.1, 4.5, 1.5);
      }
      smoke.spawn(x, y, z, dx * 2 + rand(0.5, -0.5), 0.6, dz * 2 + rand(0.5, -0.5), 0.55, 0.7 * scale, 1.8 * scale, 0.25, 0.25, 0.28, 0.35, 0, 1.8, -0.3);
    },

    /** 命中火花 */
    hitSpark(x, y, z, color = 0xffd080, dirX = 0, dirZ = 0) {
      const c = col3(color);
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * TAU, sp = rand(5, 1.5);
        sparks.spawn(x, y, z, Math.cos(a) * sp + dirX * 2, rand(2.5, 0.5), Math.sin(a) * sp + dirZ * 2, rand(0.3, 0.12), 0.26, 0.02, c[0], c[1], c[2], 1, 0.1, 3, 8);
      }
    },

    /** 拖尾粒子 */
    trail(x, y, z, color, size = 0.22, life = 0.3) {
      const c = col3(color);
      sparks.spawn(x + rand(0.06, -0.06), y + rand(0.06, -0.06), z + rand(0.06, -0.06), rand(0.4, -0.4), rand(0.6, 0.1), rand(0.4, -0.4), life, size, 0.01, c[0], c[1], c[2], 0.9, 0, 1.5, -0.5);
    },

    /** 闪电链 */
    lightning(ax, ay, az, bx, by, bz, color = 0x7fd6ff, life = 0.16) {
      const b = bolts[boltCursor]; boltCursor = (boltCursor + 1) % bolts.length;
      b.active = true; b.t = 0; b.dur = life; b.op = 1;
      const arr = b.geo.attributes.position.array;
      const SEG = 8;
      const dx = bx - ax, dz = bz - az;
      const len = Math.sqrt(dx * dx + dz * dz) || 1;
      const px = -dz / len, pz = dx / len; // 水平垂直方向
      for (let i = 0; i <= SEG; i++) {
        const k = i / SEG;
        const j = i === 0 || i === SEG ? 0 : rand(1.6, -1.6) * Math.sin(k * Math.PI);
        arr[i * 3] = ax + dx * k + px * j;
        arr[i * 3 + 1] = ay + (by - ay) * k + rand(0.5, -0.5) * (i === 0 || i === SEG ? 0 : 1);
        arr[i * 3 + 2] = az + dz * k + pz * j;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.mat.color.set(color);
      b.mat.opacity = 1;
      b.line.visible = true;
    },

    /** 持续光束 (激光): 用 slot 复用, 每帧调用保持; a 为 alpha 0..1 */
    beam(slot, from, to, width, color, alpha = 1) {
      const b = beams[slot % beams.length];
      b.active = true; b.touched = true; b.alpha = alpha; b.color = color;
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
      _v1.set(from.x, from.y, from.z);
      _v2.set(dx / len, dy / len, dz / len);
      _q1.setFromUnitVectors(FORWARD_Z, _v2);
      const o = b.outer, co = b.core;
      o.visible = true; o.position.copy(_v1); o.quaternion.copy(_q1);
      co.visible = true; co.position.copy(_v1); co.quaternion.copy(_q1);
      // 细而清晰的光束: 外晕约 1.0× 半宽, 内芯约 0.32× 半宽; 降低加色不透明度避免过曝刺眼
      o.scale.set(width * 1.0, width * 1.0, len);
      co.scale.set(width * 0.32, width * 0.32, len);
      o.material.color.set(color);
      co.material.color.set(color);
      o.material.opacity = alpha * 0.34;
      co.material.opacity = alpha * 0.42;
    },

    /** Boss 击毁大爆炸: 多重闪光/冲击环/火花/浓烟 (亮度已收敛, 避免全屏过曝) */
    bigExplosion(x, z) {
      this.flashSprite(x, 2, z, 10, 0xffd6a0, 0.3, 0.72);
      this.flashSprite(x, 1.5, z, 5, 0xffffff, 0.18, 0.5);
      this.ring(x, z, { r0: 1, r1: 13, dur: 0.8, color: 0xffb060, opacity: 0.75 });
      this.ring(x, z, { r0: 0.5, r1: 8, dur: 0.6, color: 0xffffff, opacity: 0.42 });
      this.ring(x, z, { r0: 0.5, r1: 5.5, dur: 0.5, color: 0xff5a2a, opacity: 0.65 });
      this.light(x, 3, z, 0xffb060, 75, 0.5);
      this.burst(x, 1.2, z, { count: 75, color: 0xffb060, speedMin: 4, speedMax: 22, size: 0.5, life: 0.9 });
      this.burst(x, 1.2, z, { count: 40, color: 0xfff0c8, speedMin: 6, speedMax: 26, size: 0.34, life: 0.6, gravity: 12 });
      this.smokePuff(x, 1, z, { count: 15, size: 2.4, spread: 3.2, color: 0x1c1f2a });
      world.flash(0.2);
      world.fovKick(1.6);
    },

    /** 出生传送门 */
    spawnPortal(x, z, color = 0xb46bff) {
      const c = col3(color);
      this.ring(x, z, { r0: 0.1, r1: 1.5, dur: 0.5, color, opacity: 0.7 });
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * TAU, r = rand(1.0, 0.2);
        sparks.spawn(x + Math.cos(a) * r, 0.1, z + Math.sin(a) * r, 0, rand(4, 1.5), 0, rand(0.45, 0.25), 0.3, 0.02, c[0], c[1], c[2], 0.9, 0.1, 1.2, -1);
      }
    },

    /** 升级爆发 */
    levelUpBurst(x, z) {
      this.ring(x, z, { r0: 0.5, r1: 9, dur: 0.7, color: 0xffd166, opacity: 0.6 });
      this.ring(x, z, { r0: 0.2, r1: 4.5, dur: 0.45, color: 0xffffff, opacity: 0.45 });
      this.burst(x, 1.2, z, { count: 40, color: 0xffd166, speedMin: 3, speedMax: 11, size: 0.4, life: 0.9, gravity: 2 });
      this.burst(x, 1.2, z, { count: 18, color: 0x8ef2ff, speedMin: 2, speedMax: 8, size: 0.32, life: 0.8, gravity: 1 });
      this.flashSprite(x, 1.6, z, 6, 0xffe6a0, 0.3, 0.6);
      this.light(x, 3, z, 0xffd166, 55, 0.4);
      world.flash(0.18);
    },

    /** 飘字 */
    dmgText(x, y, z, text, cls = '', scale = 1) {
      const d = dmgs[dmgCursor]; dmgCursor = (dmgCursor + 1) % dmgs.length;
      d.active = true; d.age = 0; d.life = cls === 'crit' ? 1.0 : 0.78;
      d.wx = x + rand(0.4, -0.4); d.wy = y; d.wz = z;
      d.vx = rand(0.5, -0.5); d.vy = 2.4 + Math.random() * 0.8; d.scale = scale;
      d.el.className = 'dmg ' + cls;
      d.el.textContent = text;
      d.el.style.display = 'block';
      d.el.style.opacity = '1';
    },
  };

  return fx;
}
