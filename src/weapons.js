// ============================================================
// weapons.js — 11 种武器的自动索敌与发射
// ============================================================
import * as THREE from 'three';
import { TAU, rand, pointSegDist2 } from './util.js';
import { sfx } from './audio.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _aim = { x: 0, z: 0 };

// 固定伤害系数: 每 1 点 flatDmg 对每种武器按攻速/强度折算, 保持不同武器收益接近
const FLAT_K = {
  cannon: 2.0, mg: 0.35, missile: 1.0, laser: 0.4, chain: 1.2, drone: 0.35,
  mine: 2.0, flamer: 0.25, tesla: 0.5, mortar: 2.0, nova: 1.2,
};
const flatOf = (s, w) => (s.flatDmg || 0) * (FLAT_K[w] || 1);
const sizeAoe = (s) => 1 + (((s.projSize || 1) - 1) * 0.3);

/** 一阶提前量: 按目标当前移动速度与弹速求拦截点 (迭代 2 次, 最长预判 0.6s) */
function predictPos(fromX, fromZ, target, speed) {
  const tvx = target.vx || 0, tvz = target.vz || 0;
  let tx = target.pos.x, tz = target.pos.z;
  for (let i = 0; i < 2; i++) {
    const d = Math.hypot(tx - fromX, tz - fromZ);
    const t = Math.min(0.6, d / Math.max(1, speed));
    tx = target.pos.x + tvx * t;
    tz = target.pos.z + tvz * t;
  }
  _aim.x = tx; _aim.z = tz;
  return _aim;
}

// ---------------- 炮弹外观: 随获得的 buff 变色 / 变大 / 加拖尾 / 加范围 ----------------
function mixHex(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  // 量化到 4 的倍数, 限制材质/粒子颜色缓存数量 (随 buff 变化的颜色组合有限)
  return ((r & 0xFC) << 16) | ((g & 0xFC) << 8) | (bl & 0xFC);
}

/** 每帧根据当前属性生成一套外观参数 (纯数字运算, 无对象分配过量) */
function buildPaint(s) {
  const dmgT = Math.min(1, Math.max(0, (s.damage - 1) / 1.8));
  const areaT = Math.min(1, Math.max(0, (s.area - 1) / 1.5));
  const critT = Math.min(1, Math.max(0, (s.crit - 0.05) / 0.45));
  const speedT = Math.min(1, Math.max(0, (s.projSpeed - 1) / 0.8));
  const asc = s.wepAsc || {};
  let ascAll = 0;
  for (const k in asc) if (asc[k] > ascAll) ascAll = asc[k];
  // 元素色: 燃烧→赤焰, 冷冻→寒冰, 电磁→紫电 (可叠加混合)
  const elems = [];
  if (s.burnOnHit) elems.push(0xff5a1a);
  if (s.slowOnHit) elems.push(0x7fe0ff);
  if (s.chainOnHit) elems.push(0xb47cff);
  const paintColor = (base, ascLv) => {
    let c = mixHex(base, 0xfff3d0, Math.min(0.6, dmgT * 0.65 + critT * 0.25 + ascLv * 0.06));
    for (let i = 0; i < elems.length; i++) c = mixHex(c, elems[i], elems.length > 1 ? 0.34 : 0.45);
    c = mixHex(c, 0xffd75e, Math.min(0.35, ascLv * 0.09)); // 升华金辉
    return c;
  };
  const sizeMul = 1 + 0.22 * areaT + 0.14 * dmgT + 0.05 * ascAll + (((s.projSize || 1) - 1) * 0.75);
  const trailLv = Math.min(3, Math.floor(dmgT * 1.5 + areaT * 1.2 + ascAll * 0.55 + speedT * 0.7 + (elems.length ? 0.6 : 0)));
  const trailColor = elems.length ? mixHex(elems[0], 0xfff0c8, 0.25) : paintColor(0xffb060, ascAll);
  const col = (base, key) => paintColor(base, asc[key] || 0);
  return {
    sizeMul, trailLv, trailColor, elems,
    cannon: col(0xffc060, 'cannon'),
    mg: col(0xffe9b0, 'mg'),
    missile: col(0xff9a3a, 'missile'),
    drone: col(0x9fd8ff, 'drone'),
    laser: col(0x9fe8ff, 'laser'),
    chain: col(0x7fd6ff, 'chain'),
    mortar: col(0xffd166, 'mortar'),
    nova: col(0x8ef2ff, 'nova'),
  };
}

export function createWeapons(tank, projectiles, enemies, fx, world) {
  const state = {
    cd: {},          // 各武器冷却剩余
    droneAngles: [], // 无人机环绕角
    laserT: 0,       // 激光剩余持续时间
    laserSlot: 0,
    novaCd: 0,
    mineN: 0,
  };

  let fr = 1; // 本帧有效射速 (含狂暴协议)
  let paint = null; // 本帧外观 (由 buildPaint 根据当前 buff 计算)

  // 玩家索敌/攻击范围上限: 基础 16 米, 可被「雷达增幅」buff 提升
  function aimRange(s) { return Math.min(40, 16 * (s.atkRange || 1)); }

  function targetIn(range, filter) {
    const pos = tank.root ? tank.root.position : _v.set(0, 0, 0);
    return enemies.nearest(1, pos, (e) => {
      if (e.dead || e.state === 'spawn') return false;
      if (filter && !filter(e)) return false;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
      return dx * dx + dz * dz < range * range;
    })[0] || null;
  }

  function targetsIn(range, n, filter) {
    const pos = tank.root ? tank.root.position : _v;
    return enemies.nearest(n, pos, (e) => {
      if (e.dead || e.state === 'spawn') return false;
      if (filter && !filter(e)) return false;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
      return dx * dx + dz * dz < range * range;
    });
  }

  // ---------------- 主炮 ----------------
  function fireCannon(G) {
    const s = G.stats, L = s.wep.cannon;
    const A = (s.wepAsc && s.wepAsc.cannon) || 0; // 升华等级
    const pos = tank.root.position;
    const target = targetIn(Math.min(34, aimRange(s)));
    if (!target) return;
    const shots = 1 + s.multishot + (L >= 4 ? 1 : 0);
    const baseDmg = 22 * (1 + 0.16 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'cannon');
    const sizeMul = paint.sizeMul;
    const bulletR = 0.35 * (1 + 0.35 * (sizeMul - 1));
    const aoe = 2.2 * s.area * (1 + 0.08 * A) * (L >= 5 ? 1.3 : 1) * sizeAoe(s);
    const barrel = tank.getMuzzleWorld(_v);
    const speed = 34 * s.projSpeed;
    // 预判拦截点 (边移动边攻击时也瞄得准)
    const aimPt = predictPos(pos.x, pos.z, target, speed);
    const dx = aimPt.x - pos.x, dz = aimPt.z - pos.z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const aim = Math.atan2(uz, ux);
    // 出弹点: 正常取炮口位置; 目标贴脸时沿瞄准方向向车体中心回缩 (用真实距离判断),
    // 避免炮口已在目标身后导致子弹直接飞过
    const realD = Math.hypot(target.pos.x - pos.x, target.pos.z - pos.z);
    const muzzleD = Math.hypot(barrel.x - pos.x, barrel.z - pos.z) || 2.5;
    const startD = Math.max(0.25, Math.min(muzzleD, realD - (target.radius + 0.6)));
    const sx = pos.x + ux * startD, sz = pos.z + uz * startD;
    for (let i = 0; i < shots; i++) {
      const spread = shots > 1 ? (i - (shots - 1) / 2) * 0.035 : rand(0.02, -0.02);
      const a = aim + spread;
      projectiles.spawnBullet({
        x: sx, y: barrel.y + 0.15, z: sz,
        vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
        dmg: baseDmg, radius: bulletR, kind: 'rocket',
        color: paint.cannon, size: 0.34 * sizeMul,
        aoe, trailLv: paint.trailLv, trailColor: paint.trailColor,
        crit: Math.random() < s.crit,
        split: s.splitShards || 0,
        sparkColor: paint.cannon,
      });
    }
    fx.muzzleFlash(barrel.x, barrel.y, barrel.z, ux, uz, paint.cannon, (1 + L * 0.08) * (0.9 + 0.15 * sizeMul));
    if (paint.trailLv >= 2) {
      fx.burst(sx, barrel.y + 0.15, sz, { count: 4 + paint.trailLv * 2, color: paint.cannon, size: 0.22, life: 0.25, speedMin: 1, speedMax: 4 });
    }
    tank.kickRecoil(0.28 + L * 0.04);
    world.shake(0.06 + L * 0.012 + A * 0.008);
    sfx.shoot();
  }

  // ---------------- 机枪 ----------------
  function fireMG(G) {
    const s = G.stats, L = s.wep.mg;
    const A = (s.wepAsc && s.wepAsc.mg) || 0;
    const pos = tank.root.position;
    const target = targetIn(Math.min(32, aimRange(s)));
    if (!target) return;
    const barrel = tank.mgMuzzle ? tank.mgMuzzle.getWorldPosition(_v) : pos;
    const speed = 60 * s.projSpeed;
    const sizeMul = paint.sizeMul;
    const aimPt = predictPos(pos.x, pos.z, target, speed);
    const dx = aimPt.x - pos.x, dz = aimPt.z - pos.z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const aim = Math.atan2(uz, ux);
    const realD = Math.hypot(target.pos.x - pos.x, target.pos.z - pos.z);
    const muzzleD = Math.hypot(barrel.x - pos.x, barrel.z - pos.z) || 2.0;
    const startD = Math.max(0.25, Math.min(muzzleD, realD - (target.radius + 0.5)));
    const sx0 = pos.x + ux * startD, sz0 = pos.z + uz * startD;
    const perpX = -uz, perpZ = ux; // 双枪管横向错开
    const shots = 1 + (L >= 4 ? 1 : 0);
    const baseDmg = (4.0 * (1 + 0.12 * (L - 1)) * (1 + 0.08 * A) * s.damage + flatOf(s, 'mg')) * (shots > 1 ? 0.62 : 1);
    for (let i = 0; i < shots; i++) {
      const spread = rand(0.06, -0.06) + (L >= 4 ? 0.02 : 0);
      const a = aim + spread;
      const off = shots > 1 ? (i ? 0.18 : -0.18) : 0;
      projectiles.spawnBullet({
        x: sx0 + perpX * off, y: barrel.y, z: sz0 + perpZ * off,
        vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
        dmg: baseDmg, radius: 0.14 * (1 + 0.35 * (sizeMul - 1)),
        color: paint.mg, size: 0.12 * sizeMul,
        trailLv: Math.max(0, paint.trailLv - 1), trailColor: paint.trailColor,
        pierce: s.pierce + (L >= 3 ? 1 : 0) + (A >= 2 ? 1 : 0),
        crit: Math.random() < s.crit,
      });
    }
    fx.muzzleFlash(barrel.x, barrel.y, barrel.z, ux, uz, paint.mg, 0.55 * (0.9 + 0.2 * (sizeMul - 1)));
    sfx.mg();
  }

  // ---------------- 导弹 ----------------
  function fireMissile(G) {
    const s = G.stats, L = s.wep.missile;
    const A = (s.wepAsc && s.wepAsc.missile) || 0;
    const pos = tank.root.position;
    const n = Math.min(7, L + Math.floor(A / 2));
    const baseDmg = 18 * (1 + 0.14 * (L - 1)) * (1 + 0.08 * A) * s.damage + flatOf(s, 'missile');
    const bay = tank.missileBay ? tank.missileBay.getWorldPosition(_v) : pos;
    const targets = targetsIn(Math.min(32, aimRange(s)), n);
    if (!targets.length) return;
    for (let i = 0; i < n; i++) {
      const t = targets[i % targets.length];
      const a = rand(TAU);
      const speed = 20;
      projectiles.spawnBullet({
        x: bay.x + rand(0.3, -0.3), y: bay.y + 0.4, z: bay.z + rand(0.3, -0.3),
        vx: Math.cos(a) * speed * 0.4, vz: Math.sin(a) * speed * 0.4,
        dmg: baseDmg, radius: 0.3 * (1 + 0.3 * (paint.sizeMul - 1)), kind: 'missile',
        color: paint.missile, size: 0.3 * paint.sizeMul,
        aoe: 2.0 * s.area * (1 + 0.05 * A) * sizeAoe(s),
        trailLv: Math.max(1, paint.trailLv), trailColor: paint.trailColor,
        target: t, turnRate: 3 + 0.35 * L + 0.25 * A, accel: 24,
        crit: Math.random() < s.crit,
        split: s.splitShards || 0,
        sparkColor: paint.missile,
      });
    }
    fx.burst(bay.x, bay.y + 0.4, bay.z, { count: 8, color: paint.missile, size: 0.3 * paint.sizeMul, life: 0.35, speedMin: 2, speedMax: 6 });
    sfx.shoot();
  }

  // ---------------- 激光 ----------------
  function updateLaser(G, dt) {
    const s = G.stats, L = s.wep.laser;
    const A = (s.wepAsc && s.wepAsc.laser) || 0;
    if (state.laserT > 0) {
      state.laserT -= dt;
      const pos = tank.root.position;
      const target = targetIn(Math.min(22, aimRange(s)));
      if (target) {
        const from = tank.getMuzzleWorld(_v);
        const dx = target.pos.x - pos.x, dz = target.pos.z - pos.z;
        const len = Math.hypot(dx, dz) || 1;
        // 光束只延伸到目标身后一点, 不再横穿整屏
        const beamLen = Math.min(22, len + 1.2);
        const to = _v2.set(pos.x + (dx / len) * beamLen, 0.95, pos.z + (dz / len) * beamLen);
        // 细激光: 初始半宽约 0.15m, 随武器等级/范围/升华缓慢变粗, 上限 0.55m (原初始值即最终粗细)
        const width = Math.min(0.55, 0.15 * (1 + 0.12 * (L - 1)) * (1 + 0.05 * A) * Math.min(1.18, s.area) * (0.94 + 0.07 * paint.sizeMul));
        const color = paint.laser;
        fx.beam(state.laserSlot, from, to, width, color, 1);
        // 持续伤害: 沿整条光束线段判定 (中点大范围查询 + 线段距离)
        const midX = (pos.x + to.x) * 0.5, midZ = (pos.z + to.z) * 0.5;
        const near = projectiles.query(midX, midZ, beamLen * 0.5 + width + 2);
        const nx = dx / len, nz = dz / len;
        for (const e of near) {
          if (e.dead || e.state === 'spawn') continue;
          const seg = pointSegDist2(e.pos.x, e.pos.z, pos.x, pos.z, to.x, to.z);
          const rr = width + e.radius;
          if (seg.d2 < rr * rr) {
            enemies.damage(e, (5.0 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'laser')) * dt / 0.07, { dirX: nx, dirZ: nz });
            if (Math.random() < dt * 8) fx.hitSpark(e.pos.x, e.pos.y + e.radius, e.pos.z, color, nx, nz);
          }
        }
        if (Math.random() < dt * 20) fx.trail(to.x + rand(0.8, -0.8), rand(1.4, 0.5), to.z, color, 0.3, 0.3);
      } else {
        // 无目标: 炮口处只留一小团待机辉光
        const from = tank.getMuzzleWorld(_v);
        _v2.copy(from);
        fx.beam(state.laserSlot, from, _v2, 0.07, paint.laser, 0.25);
      }
      if (state.laserT <= 0) { fx.beam(state.laserSlot, _v, _v, 0.06, 0, 0); }
    }
  }

  // ---------------- 闪电链 ----------------
  function fireChain(G) {
    const s = G.stats, L = s.wep.chain;
    const A = (s.wepAsc && s.wepAsc.chain) || 0;
    const pos = tank.root.position;
    const n = Math.min(7, 1 + L + A);
    const chainR = Math.min(22, 12 * (s.atkRange || 1));
    const targets = enemies.nearest(n, pos, (e) => {
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
      return dx * dx + dz * dz < chainR * chainR;
    });
    if (!targets.length) return;
    const baseDmg = 12 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'chain');
    let prev = tank.getMuzzleWorld(_v);
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      const from = prev;
      fx.lightning(from.x, from.y, from.z, e.pos.x, e.pos.y + e.radius * 0.9, e.pos.z, paint.chain, 0.16);
      enemies.damage(e, baseDmg, { dirX: 1, dirZ: 0, stun: L >= 5 ? 0.3 : 0, burn: s.burnOnHit || 0, slow: s.slowOnHit || 0 });
      prev = _v.set(e.pos.x, e.pos.y + e.radius * 0.9, e.pos.z);
      fx.burst(e.pos.x, e.pos.y + e.radius, e.pos.z, { count: 4, color: 0x9fd8ff, size: 0.24, life: 0.3, speedMin: 1, speedMax: 4 });
    }
    sfx.zap();
  }

  // ---------------- 无人机 ----------------
  function updateDrones(G, dt) {
    const s = G.stats, L = s.wep.drone;
    const A = (s.wepAsc && s.wepAsc.drone) || 0;
    const n = Math.min(7, L + Math.floor(A / 2));
    const pos = tank.root.position;
    const orbitR = 2.7;
    const angular = 2.2 + 0.2 * L;
    const baseDmg = 4.5 * (1 + 0.14 * (L - 1)) * (1 + 0.08 * A) * s.damage + flatOf(s, 'drone');
    const dcd = 0.55 / fr / (1 + 0.08 * A) * (L >= 5 ? 0.8 : 1);
    while (state.droneAngles.length < n) state.droneAngles.push((state.droneAngles.length / n) * TAU);
    state.droneAngles.length = n;
    for (let i = 0; i < n; i++) {
      state.droneAngles[i] += angular * dt;
      const a = state.droneAngles[i];
      const dx = pos.x + Math.cos(a) * orbitR, dz = pos.z + Math.sin(a) * orbitR;
      state['cd_d' + i] = (state['cd_d' + i] ?? 0) - dt;
      if ((state['cd_d' + i] ?? 0) <= 0) {
        state['cd_d' + i] = dcd;
        const t = targetIn(Math.min(20, aimRange(s)));
        if (t) {
          const ap = predictPos(dx, dz, t, 24);
          const ddx = ap.x - dx, ddz = ap.z - dz;
          const len = Math.hypot(ddx, ddz) || 1;
          projectiles.spawnBullet({
            x: dx, y: 1.1, z: dz,
            vx: (ddx / len) * 24, vz: (ddz / len) * 24,
            dmg: baseDmg, radius: 0.12 * (1 + 0.35 * (paint.sizeMul - 1)),
            color: paint.drone, size: 0.11 * paint.sizeMul,
            trailLv: Math.max(0, paint.trailLv - 1), trailColor: paint.trailColor,
            pierce: L >= 4 ? 1 : 0,
            crit: Math.random() < s.crit,
            split: s.splitShards || 0,
          });
          fx.trail(dx, 1.1, dz, paint.drone, 0.16 * paint.sizeMul, 0.2);
          sfx.mg();
        }
      }
      if (Math.random() < dt * 6) fx.trail(dx, 1.1 + Math.sin(a * 2) * 0.15, dz, paint.drone, 0.18 * paint.sizeMul, 0.3);
    }
  }

  // ---------------- 地雷 ----------------
  function updateMines(G, dt) {
    const s = G.stats, L = s.wep.mine;
    const A = (s.wepAsc && s.wepAsc.mine) || 0;
    state.mineN += dt;
    const cap = 4 + Math.min(4, Math.floor(L * 0.8)) + Math.floor(A / 3);
    let active = 0;
    for (const m of projectiles.mines) if (m.active && m.owner === 'player') active++;
    if (state.mineN >= 1.8 / fr / (L >= 3 ? 1.2 : 1) / (1 + 0.06 * A) && active < cap) {
      state.mineN = 0;
      const pos = tank.root.position;
      const back = tank.root.rotation.y;
      const bx = pos.x - Math.cos(back) * 1.9, bz = pos.z + Math.sin(back) * 1.9;
      const count = L >= 5 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        projectiles.dropPlayerMine(bx + rand(0.5, -0.5) + (i ? 0.6 : -0.6), bz + rand(0.5, -0.5), 30 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'mine'), 3.0 * (1 + 0.10 * (L - 1)) * (1 + 0.05 * A) * s.area * sizeAoe(s));
      }
      fx.burst(bx, 0.3, bz, { count: 5, color: paint.cannon, size: 0.25, life: 0.3 });
    }
  }

  // ---------------- 喷火器 ----------------
  function updateFlamer(G, dt) {
    const s = G.stats, L = s.wep.flamer;
    const A = (s.wepAsc && s.wepAsc.flamer) || 0;
    const range = 5.5 * (1 + 0.12 * (L - 1)) * (1 + 0.06 * A);
    const halfAngle = (22 + 2 * (L - 1) + A) * Math.PI / 180;
    const pos = tank.root.position;
    const target = targetIn(range);
    if (!target) { state.cd.flamer = 0.1; return; }
    const dx = target.pos.x - pos.x, dz = target.pos.z - pos.z;
    const yaw = Math.atan2(-dz, -dx);
    const len = Math.hypot(dx, dz) || 1;
    state.cd.flamer = (state.cd.flamer ?? 0) - dt;
    if (state.cd.flamer > 0) return;
    state.cd.flamer = 0.08 / fr;
    const baseDmg = 3.5 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'flamer');
    const burnDps = 2.5 * (1 + 0.25 * (L - 1)) * (1 + 0.08 * A) * s.damage;
    // 火焰颜色随元素/强化变化: 冷冻→蓝焰, 电磁→紫焰, 高温/升华→炽白
    const blueFlame = L >= 5 || (s.slowOnHit && !s.burnOnHit);
    const violetFlame = !!s.chainOnHit && !blueFlame;
    const fcol = blueFlame
      ? [0.3, 0.6, 1.0]
      : violetFlame ? [0.7, 0.45, 1.0] : (s.burnOnHit || A > 0 ? [1.0, 0.55, 0.22] : [0.95, 0.45, 0.2]);
    const near = projectiles.query(pos.x, pos.z, range + 1);
    for (const e of near) {
      if (e.dead || e.state === 'spawn') continue;
      const ex = e.pos.x - pos.x, ez = e.pos.z - pos.z;
      const d = Math.hypot(ex, ez);
      if (d > range + e.radius) continue;
      const ang = Math.atan2(-ez, -ex);
      let diff = ang - yaw;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      if (Math.abs(diff) < halfAngle + (e.radius / Math.max(d, 1))) {
        enemies.damage(e, baseDmg * (1 - d / (range * 1.3)), { burn: s.burnOnHit || burnDps });
      }
    }
    // 火焰粒子
    for (let i = 0; i < 4; i++) {
      const t = Math.random();
      const a = yaw + rand(halfAngle, -halfAngle) * (0.4 + t * 0.6);
      const r = 1.4 + t * (range - 1.4);
      const px = pos.x - Math.cos(a) * r, pz = pos.z - Math.sin(a) * r;
      fx.sparks.spawn(px, 0.7 + rand(0.6, 0.2), pz,
        -Math.cos(a) * 3, rand(1.5, 0.3), -Math.sin(a) * 3,
        rand(0.4, 0.2), 0.5 + rand(0.4), 1.4,
        fcol[0], fcol[1], fcol[2],
        0.85, 0, 1.2, -1.5);
    }
    if (Math.random() < dt * 10) sfx.mg();
  }

  // ---------------- 特斯拉光环 ----------------
  function updateTesla(G, dt) {
    const s = G.stats, L = s.wep.tesla;
    const A = (s.wepAsc && s.wepAsc.tesla) || 0;
    const range = 3.4 * (1 + 0.15 * (L - 1)) * (1 + 0.05 * A) * s.area;
    const pos = tank.root.position;
    state.cd.tesla = (state.cd.tesla ?? 0) - dt * fr * (L >= 3 ? 1.2 : 1) * (1 + 0.08 * A);
    if ((state.cd.tesla ?? 0) > 0) return;
    state.cd.tesla = 0.34;
    const dmg = 6.5 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'tesla');
    const near = projectiles.query(pos.x, pos.z, range + 1);
    let any = false;
    for (const e of near) {
      if (e.dead || e.state === 'spawn') continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (d > range + e.radius) continue;
      any = true;
      enemies.damage(e, dmg, { stun: L >= 4 ? 0.2 : 0, slow: L >= 5 ? 0.25 : 0 });
      fx.lightning(pos.x, 1.1, pos.z, e.pos.x, e.pos.y + e.radius, e.pos.z, paint.chain, 0.12);
      if (Math.random() < 0.4) fx.hitSpark(e.pos.x, e.pos.y + e.radius, e.pos.z, paint.chain, 0, 0);
    }
    if (any) {
      fx.ring(pos.x, pos.z, { r0: 0.4, r1: range, dur: 0.3, color: paint.chain, opacity: 0.5 });
      sfx.zap();
    }
  }

  // ---------------- 迫击炮 ----------------
  function fireMortar(G) {
    const s = G.stats, L = s.wep.mortar;
    const A = (s.wepAsc && s.wepAsc.mortar) || 0;
    const pos = tank.root.position;
    const shots = L + Math.floor(A / 2);
    const dmg = 26 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'mortar');
    const radius = 2.5 * (1 + 0.10 * (L - 1)) * (1 + 0.05 * A) * s.area * sizeAoe(s);
    // 目标: 敌群中心或最近敌人
    const cluster = targetsIn(Math.min(24, aimRange(s)), 5);
    if (!cluster.length) return;
    const cx = cluster[0].pos.x;
    const cz = cluster[0].pos.z;
    for (let i = 0; i < shots; i++) {
      const tx = cx + rand(4, -4) + i * 1.2, tz = cz + rand(4, -4);
      projectiles.warnLanding(tx, tz, dmg, radius, 1.0 + Math.random() * 0.3, { owner: 'player', color: paint.mortar });
    }
    fx.burst(pos.x, 1.3, pos.z, { count: 8, color: paint.mortar, size: 0.4, life: 0.4 });
    sfx.shoot();
  }

  // ---------------- 冲击新星 ----------------
  function fireNova(G) {
    const s = G.stats, L = s.wep.nova;
    const A = (s.wepAsc && s.wepAsc.nova) || 0;
    const radius = 6.0 * (1 + 0.12 * (L - 1)) * (1 + 0.05 * A) * s.area * sizeAoe(s);
    const dmg = 14 * (1 + 0.20 * (L - 1)) * (1 + 0.10 * A) * s.damage + flatOf(s, 'nova');
    const pos = tank.root.position;
    projectiles.explodeDamage(pos.x, pos.z, radius, dmg, { knock: true });
    fx.ring(pos.x, pos.z, { r0: 1.5, r1: radius, dur: 0.5, color: paint.nova, opacity: 0.68 });
    fx.explode(pos.x, pos.z, { radius: radius * 0.7, color: paint.nova });
    world.fovKick(0.7);
    sfx.explosion(1.2);
  }

  // ---------------- 每帧驱动 ----------------
  function update(G, dt) {
    const s = G.stats;
    fr = s.fireRate * (G._frenzy || 1); // 狂暴协议: 低血量射速加成
    paint = buildPaint(s); // 外观随当前 buff 实时变化 (颜色/大小/拖尾/范围)

    if (s.wep.cannon > 0) {
      state.cd.cannon = (state.cd.cannon ?? 0) - dt;
      if ((state.cd.cannon ?? 0) <= 0) {
        state.cd.cannon = 0.85 / fr / s.cooldown;
        fireCannon(G);
      }
    }
    if (s.wep.mg > 0) {
      const Ag = (s.wepAsc && s.wepAsc.mg) || 0;
      state.cd.mg = (state.cd.mg ?? 0) - dt;
      if ((state.cd.mg ?? 0) <= 0) {
        state.cd.mg = 0.12 / fr / s.cooldown / (1 + 0.10 * (s.wep.mg - 1)) / (1 + 0.08 * Ag);
        fireMG(G);
      }
    }
    if (s.wep.missile > 0) {
      state.cd.missile = (state.cd.missile ?? 0) - dt;
      if ((state.cd.missile ?? 0) <= 0) {
        state.cd.missile = 1.8 / fr / s.cooldown;
        fireMissile(G);
      }
    }
    if (s.wep.laser > 0) {
      const Al = (s.wepAsc && s.wepAsc.laser) || 0;
      state.cd.laser = (state.cd.laser ?? 0) - dt;
      if ((state.cd.laser ?? 0) <= 0 && state.laserT <= 0) {
        state.cd.laser = 2.0 / fr / s.cooldown * (s.wep.laser >= 4 ? 0.8 : 1) / (1 + 0.04 * Al);
        state.laserT = 0.55 + 0.08 * (s.wep.laser - 1) + 0.03 * Al;
        state.laserSlot = (state.laserSlot + 1) % 6;
      }
      updateLaser(G, dt);
    }
    if (s.wep.chain > 0) {
      state.cd.chain = (state.cd.chain ?? 0) - dt;
      if ((state.cd.chain ?? 0) <= 0) {
        state.cd.chain = 1.4 / fr / s.cooldown * (s.wep.chain >= 4 ? 0.8 : 1);
        fireChain(G);
      }
    }
    if (s.wep.drone > 0) updateDrones(G, dt);
    if (s.wep.mine > 0) updateMines(G, dt);
    if (s.wep.flamer > 0) updateFlamer(G, dt);
    if (s.wep.tesla > 0) updateTesla(G, dt);
    if (s.wep.mortar > 0) {
      state.cd.mortar = (state.cd.mortar ?? 0) - dt;
      if ((state.cd.mortar ?? 0) <= 0) {
        state.cd.mortar = 2.5 / fr / s.cooldown * (s.wep.mortar >= 3 ? 0.85 : 1);
        fireMortar(G);
      }
    }
    if (s.wep.nova > 0) {
      const An = (s.wepAsc && s.wepAsc.nova) || 0;
      state.cd.nova = (state.cd.nova ?? 0) - dt;
      if ((state.cd.nova ?? 0) <= 0) {
        state.cd.nova = 3.2 / fr / s.cooldown * (s.wep.nova >= 3 ? 0.8 : 1) / (1 + 0.03 * An);
        fireNova(G);
      }
    }
  }

  function clear() {
    for (const k in state.cd) state.cd[k] = 0;
    state.laserT = 0;
    state.droneAngles.length = 0;
  }

  return { update, clear, state };
}
