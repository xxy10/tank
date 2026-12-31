// ============================================================
// util.js — 数学 / 随机 / 空间哈希
// ============================================================
export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smoothstep = (a, b, v) => { const t = invLerp(a, b, v); return t * t * (3 - 2 * t); };
/** 每帧阻尼插值 (帧率无关) */
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

export const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const randSign = () => (Math.random() < 0.5 ? -1 : 1);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** 带权随机: items: [[val, weight], ...] 或 (val, idx) 回调 */
export function weightedPick(items, weightOf) {
  let total = 0;
  const ws = [];
  for (let i = 0; i < items.length; i++) {
    const w = Math.max(0, typeof weightOf === 'function' ? weightOf(items[i], i) : items[i].weight);
    ws.push(w); total += w;
  }
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** 两向量(2D xz)角度差/插值: 返回最短角插值 */
export function angleLerp(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
/** 朝向 -> 局部 +X 指向 (dx,dz) 的 rotation.y (three.js: 绕Y正旋转把+X转向-Z) */
export const yawFromDir = (dx, dz) => Math.atan2(-dz, dx);
export const dirFromYaw = (y, out) => { out.x = Math.cos(y); out.z = -Math.sin(y); return out; };

export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const dist = (ax, az, bx, bz) => Math.sqrt(dist2(ax, az, bx, bz));

/** 圆与线段最近距离平方 (用于激光/闪电之类) */
export function pointSegDist2(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const len2 = vx * vx + vz * vz;
  let t = len2 > 1e-9 ? (wx * vx + wz * vz) / len2 : 0;
  t = clamp(t, 0, 1);
  const cx = ax + vx * t, cz = az + vz * t;
  const dx = px - cx, dz = pz - cz;
  return { d2: dx * dx + dz * dz, t };
}

/** 颜色辅助 */
export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbStr = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

/** 简易对象池 */
export class Pool {
  constructor(create, reset) { this.create = create; this.reset = reset; this.free = []; this.active = []; }
  get() {
    const o = this.free.pop() || this.create();
    this.active.push(o);
    return o;
  }
  release(o) { this.reset && this.reset(o); }
  /** 把 active 中不再需要的对象放回 free (根据 keepIf(o) 返回 true 表示保留) */
  sweep(keepIf) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const o = this.active[i];
      if (!keepIf(o)) { this.active.splice(i, 1); this.free.push(o); this.reset && this.reset(o); }
    }
  }
}

/** 空间哈希网格 (重建式, 用于子弹/爆炸/光环的邻近查询) */
export class SpatialHash {
  constructor(cell = 4) { this.cell = cell; this.map = new Map(); }
  clear() { this.map.clear(); }
  // 位移拼接成唯一数字键 (XOR 散列在相邻格 (-1,1)/(1,-1) 等会碰撞, 导致一次查询返回同一对象两份)
  _key(cx, cz) { return (cx + 32768) * 65536 + (cz + 32768); }
  insert(obj) {
    const cx = Math.floor(obj.pos.x / this.cell), cz = Math.floor(obj.pos.z / this.cell);
    const k = this._key(cx, cz);
    let arr = this.map.get(k);
    if (!arr) { arr = []; this.map.set(k, arr); }
    arr.push(obj);
  }
  rebuild(list) {
    this.clear();
    for (const o of list) if (o.alive !== false && !o.dead) this.insert(o);
  }
  /** 返回 radius 范围内候选对象 (粗略: 查询所覆盖格子) */
  query(x, z, radius, out = []) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - radius) / c), x1 = Math.floor((x + radius) / c);
    const z0 = Math.floor((z - radius) / c), z1 = Math.floor((z + radius) / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = this.map.get(this._key(cx, cz));
        if (arr) for (let i = 0; i < arr.length; i++) out.push(arr[i]);
      }
    }
    return out;
  }
}

/** 数字简写 12.3k / 1.2m */
export function fmt(n) {
  n = Math.round(n);
  if (n >= 1e8) return (n / 1e8).toFixed(1) + '亿';
  if (n >= 1e4) return (n / 1e4).toFixed(1) + '万';
  return String(n);
}
export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
/** 小数显示: 四舍五入到 digits 位并去掉末尾多余的 0, 避免 0.30000000000000004 之类浮点尾巴 */
export function fmtDec(n, digits = 2) {
  if (!Number.isFinite(n)) return '0';
  const s = Number(n).toFixed(digits);
  if (!s.includes('.')) return s;
  return s.replace(/0+$/, '').replace(/\.$/, '');
}
