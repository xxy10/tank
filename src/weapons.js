// ============================================================
// weapons.js — 11 种武器的自动索敌与发射
// ============================================================
import * as THREE from 'three';
import { TAU, rand, pointSegDist2 } from './util.js';
import { sfx } from './audio.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _aim = { x: 0, z: 0 };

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

export function createWeapons(tank, projectiles, enemies, fx, world) {
  const state = {
    cd: {},          // 各武器冷却剩余
    droneAngles: [], // 无人机环绕角
    laserT: 0,       // 激光剩余持续时间
    laserSlot: 0,
    novaCd: 0,
    mineN: 0,
  };

  let fr = 1; // 本帧有效射速 (含狂暴协议 +50%)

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
    const pos = tank.root.position;
    const target = targetIn(34);
    if (!target) return;
    const shots = 1 + s.multishot + (L >= 4 ? 1 : 0);
    const baseDmg = 26 * (1 + 0.35 * (L - 1)) * s.damage;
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
        dmg: baseDmg, radius: 0.35, kind: 'rocket',
        color: 0xffc060, size: 0.34,
        crit: Math.random() < s.crit,
        sparkColor: 0xffd080,
      });
    }
    fx.muzzleFlash(barrel.x, barrel.y, barrel.z, ux, uz, 0xffb347, 1 + L * 0.08);
    tank.kickRecoil(0.28 + L * 0.04);
    world.shake(0.06 + L * 0.012);
    sfx.shoot();
  }

  // ---------------- 机枪 ----------------
  function fireMG(G) {
    const s = G.stats, L = s.wep.mg;
    const pos = tank.root.position;
    const target = targetIn(32);
    if (!target) return;
    const barrel = tank.mgMuzzle ? tank.mgMuzzle.getWorldPosition(_v) : pos;
    const speed = 60 * s.projSpeed;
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
    const baseDmg = 5 * (1 + 0.25 * (L - 1)) * s.damage;
    for (let i = 0; i < shots; i++) {
      const spread = rand(0.06, -0.06) + (L >= 4 ? 0.02 : 0);
      const a = aim + spread;
      const off = shots > 1 ? (i ? 0.18 : -0.18) : 0;
      projectiles.spawnBullet({
        x: sx0 + perpX * off, y: barrel.y, z: sz0 + perpZ * off,
        vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
        dmg: baseDmg, radius: 0.14, color: 0xffe9b0, size: 0.12,
        pierce: s.pierce + (L >= 3 ? 1 : 0),
        crit: Math.random() < s.crit,
      });
    }
    fx.muzzleFlash(barrel.x, barrel.y, barrel.z, ux, uz, 0xffd080, 0.55);
    sfx.mg();
  }

  // ---------------- 导弹 ----------------
  function fireMissile(G) {
    const s = G.stats, L = s.wep.missile;
    const pos = tank.root.position;
    const n = 1 + L;
    const baseDmg = 22 * (1 + 0.3 * (L - 1)) * s.damage;
    const bay = tank.missileBay ? tank.missileBay.getWorldPosition(_v) : pos;
    const targets = enemies.nearest(n, pos);
    for (let i = 0; i < n; i++) {
      const t = targets[i % Math.max(1, targets.length)] || targetIn(9999);
      const a = rand(TAU);
      const speed = 20;
      projectiles.spawnBullet({
        x: bay.x + rand(0.3, -0.3), y: bay.y + 0.4, z: bay.z + rand(0.3, -0.3),
        vx: Math.cos(a) * speed * 0.4, vz: Math.sin(a) * speed * 0.4,
        dmg: baseDmg, radius: 0.3, kind: 'missile',
        color: 0xff9a3a, size: 0.3,
        target: t, turnRate: 3 + 0.5 * L, accel: 26,
        crit: Math.random() < s.crit,
        sparkColor: 0xffb060,
      });
    }
    fx.burst(bay.x, bay.y + 0.4, bay.z, { count: 8, color: 0xff9a3a, size: 0.3, life: 0.35, speedMin: 2, speedMax: 6 });
    sfx.shoot();
  }

  // ---------------- 激光 ----------------
  function updateLaser(G, dt) {
    const s = G.stats, L = s.wep.laser;
    if (state.laserT > 0) {
      state.laserT -= dt;
      const pos = tank.root.position;
      const target = targetIn(22);
      if (target) {
        const from = tank.getMuzzleWorld(_v);
        const dx = target.pos.x - pos.x, dz = target.pos.z - pos.z;
        const len = Math.hypot(dx, dz) || 1;
        const to = _v2.set(pos.x + (dx / len) * 22, 0.95, pos.z + (dz / len) * 22);
        const width = 1.2 * (1 + 0.2 * (L - 1)) * Math.min(1.4, s.area);
        const color = L >= 5 ? 0x66d9ff : 0x9fe8ff;
        fx.beam(state.laserSlot, from, to, width, color, 1);
        // 持续伤害: 沿整条光束线段判定 (中点大范围查询 + 线段距离)
        const midX = (pos.x + to.x) * 0.5, midZ = (pos.z + to.z) * 0.5;
        const near = projectiles.query(midX, midZ, 11 + width + 2);
        const nx = dx / len, nz = dz / len;
        for (const e of near) {
          if (e.dead || e.state === 'spawn') continue;
          const seg = pointSegDist2(e.pos.x, e.pos.z, pos.x, pos.z, to.x, to.z);
          const rr = width + e.radius;
          if (seg.d2 < rr * rr) {
            enemies.damage(e, 7 * (1 + 0.3 * (L - 1)) * s.damage * dt / 0.07, { dirX: nx, dirZ: nz });
            if (Math.random() < dt * 8) fx.hitSpark(e.pos.x, e.pos.y + e.radius, e.pos.z, color, nx, nz);
          }
        }
        if (Math.random() < dt * 20) fx.trail(to.x + rand(0.8, -0.8), rand(1.4, 0.5), to.z, color, 0.3, 0.3);
      } else {
        // 无目标: 炮口处只留一小团待机辉光
        const from = tank.getMuzzleWorld(_v);
        _v2.copy(from);
        fx.beam(state.laserSlot, from, _v2, 0.25, 0x9fe8ff, 0.3);
      }
      if (state.laserT <= 0) { fx.beam(state.laserSlot, _v, _v, 0.1, 0, 0); }
    }
  }

  // ---------------- 闪电链 ----------------
  function fireChain(G) {
    const s = G.stats, L = s.wep.chain;
    const pos = tank.root.position;
    const n = 2 + L;
    const targets = enemies.nearest(n, pos, (e) => {
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
      return dx * dx + dz * dz < 12 * 12;
    });
    if (!targets.length) return;
    const baseDmg = 14 * (1 + 0.3 * (L - 1)) * s.damage;
    let prev = tank.getMuzzleWorld(_v);
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      const from = prev;
      fx.lightning(from.x, from.y, from.z, e.pos.x, e.pos.y + e.radius * 0.9, e.pos.z, L >= 5 ? 0xc0e8ff : 0x7fd6ff, 0.16);
      enemies.damage(e, baseDmg, { dirX: 1, dirZ: 0, stun: L >= 5 ? 0.4 : 0, burn: s.burnOnHit || 0, slow: s.slowOnHit || 0 });
      prev = _v.set(e.pos.x, e.pos.y + e.radius * 0.9, e.pos.z);
      fx.burst(e.pos.x, e.pos.y + e.radius, e.pos.z, { count: 4, color: 0x9fd8ff, size: 0.24, life: 0.3, speedMin: 1, speedMax: 4 });
    }
    sfx.zap();
  }

  // ---------------- 无人机 ----------------
  function updateDrones(G, dt) {
    const s = G.stats, L = s.wep.drone;
    const n = L;
    const pos = tank.root.position;
    const orbitR = 2.7;
    const angular = 2.2 + 0.2 * L;
    const baseDmg = 8 * (1 + 0.3 * (L - 1)) * s.damage;
    while (state.droneAngles.length < n) state.droneAngles.push((state.droneAngles.length / n) * TAU);
    state.droneAngles.length = n;
    for (let i = 0; i < n; i++) {
      state.droneAngles[i] += angular * dt;
      const a = state.droneAngles[i];
      const dx = pos.x + Math.cos(a) * orbitR, dz = pos.z + Math.sin(a) * orbitR;
      state['cd_d' + i] = (state['cd_d' + i] ?? 0) - dt;
      if ((state['cd_d' + i] ?? 0) <= 0) {
        state['cd_d' + i] = 0.42 / fr;
        const t = targetIn(16);
        if (t) {
          const ap = predictPos(dx, dz, t, 24);
          const ddx = ap.x - dx, ddz = ap.z - dz;
          const len = Math.hypot(ddx, ddz) || 1;
          projectiles.spawnBullet({
            x: dx, y: 1.1, z: dz,
            vx: (ddx / len) * 24, vz: (ddz / len) * 24,
            dmg: baseDmg, radius: 0.12, color: 0x9fd8ff, size: 0.11,
            pierce: L >= 4 ? 1 : 0,
            crit: Math.random() < s.crit,
          });
          fx.trail(dx, 1.1, dz, 0x9fd8ff, 0.16, 0.2);
          sfx.mg();
        }
      }
      if (Math.random() < dt * 6) fx.trail(dx, 1.1 + Math.sin(a * 2) * 0.15, dz, 0x66c8ff, 0.18, 0.3);
    }
  }

  // ---------------- 地雷 ----------------
  function updateMines(G, dt) {
    const s = G.stats, L = s.wep.mine;
    state.mineN += dt;
    const cap = 5 + Math.min(6, L * 1.3);
    let active = 0;
    for (const m of projectiles.mines) if (m.active && m.owner === 'player') active++;
    if (state.mineN >= 1.6 / fr / (L >= 3 ? 1.4 : 1) && active < cap) {
      state.mineN = 0;
      const pos = tank.root.position;
      const back = tank.root.rotation.y;
      const bx = pos.x - Math.cos(back) * 1.9, bz = pos.z + Math.sin(back) * 1.9;
      const count = L >= 5 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        projectiles.dropPlayerMine(bx + rand(0.5, -0.5) + (i ? 0.6 : -0.6), bz + rand(0.5, -0.5), 45 * (1 + 0.3 * (L - 1)) * s.damage, 3.2 * (1 + 0.15 * (L - 1)) * s.area);
      }
      fx.burst(bx, 0.3, bz, { count: 5, color: 0xff8a3a, size: 0.25, life: 0.3 });
    }
  }

  // ---------------- 喷火器 ----------------
  function updateFlamer(G, dt) {
    const s = G.stats, L = s.wep.flamer;
    const range = 5.5 * (1 + 0.15 * (L - 1));
    const halfAngle = (24 + 3 * (L - 1)) * Math.PI / 180;
    const pos = tank.root.position;
    const target = targetIn(range);
    if (!target) { state.cd.flamer = 0.1; return; }
    const dx = target.pos.x - pos.x, dz = target.pos.z - pos.z;
    const yaw = Math.atan2(-dz, -dx);
    const len = Math.hypot(dx, dz) || 1;
    state.cd.flamer = (state.cd.flamer ?? 0) - dt;
    if (state.cd.flamer > 0) return;
    state.cd.flamer = 0.07 / fr;
    const baseDmg = 5 * (1 + 0.3 * (L - 1)) * s.damage;
    const burnDps = 4 * (1 + 0.5 * (L - 1)) * s.damage;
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
        L >= 5 ? 0.3 : 0.95, L >= 5 ? 0.6 : 0.45, L >= 5 ? 1.0 : 0.2,
        0.85, 0, 1.2, -1.5);
    }
    if (Math.random() < dt * 10) sfx.mg();
  }

  // ---------------- 特斯拉光环 ----------------
  function updateTesla(G, dt) {
    const s = G.stats, L = s.wep.tesla;
    const range = 3.4 * (1 + 0.2 * (L - 1)) * s.area;
    const pos = tank.root.position;
    state.cd.tesla = (state.cd.tesla ?? 0) - dt * fr * (L >= 3 ? 1.4 : 1);
    if ((state.cd.tesla ?? 0) > 0) return;
    state.cd.tesla = 0.34;
    const dmg = 8 * (1 + 0.3 * (L - 1)) * s.damage;
    const near = projectiles.query(pos.x, pos.z, range + 1);
    let any = false;
    for (const e of near) {
      if (e.dead || e.state === 'spawn') continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (d > range + e.radius) continue;
      any = true;
      enemies.damage(e, dmg, { stun: L >= 4 ? 0.25 : 0, slow: L >= 5 ? 0.3 : 0 });
      fx.lightning(_v.set(pos.x, 1.1, pos.z), _v2.set(e.pos.x, e.pos.y + e.radius, e.pos.z), L >= 5 ? 0xc0e8ff : 0x7fd6ff, 0.12);
      if (Math.random() < 0.4) fx.hitSpark(e.pos.x, e.pos.y + e.radius, e.pos.z, 0x9fd8ff, 0, 0);
    }
    if (any) {
      fx.ring(pos.x, pos.z, { r0: 0.4, r1: range, dur: 0.3, color: 0x7fd6ff, opacity: 0.5 });
      sfx.zap();
    }
  }

  // ---------------- 迫击炮 ----------------
  function fireMortar(G) {
    const s = G.stats, L = s.wep.mortar;
    const pos = tank.root.position;
    const shots = 1 + L;
    const dmg = 30 * (1 + 0.3 * (L - 1)) * s.damage;
    const radius = 2.6 * (1 + 0.15 * (L - 1)) * s.area;
    // 目标: 敌群中心或最近敌人
    const cluster = enemies.nearest(5, pos);
    const cx = cluster.length ? cluster[0].pos.x : pos.x + rand(12, 4);
    const cz = cluster.length ? cluster[0].pos.z : pos.z + rand(12, 4);
    for (let i = 0; i < shots; i++) {
      const tx = cx + rand(4, -4) + i * 1.2, tz = cz + rand(4, -4);
      projectiles.warnLanding(tx, tz, dmg, radius, 1.0 + Math.random() * 0.3, { owner: 'player' });
    }
    fx.burst(pos.x, 1.3, pos.z, { count: 8, color: 0xffb060, size: 0.4, life: 0.4 });
    sfx.shoot();
  }

  // ---------------- 冲击新星 ----------------
  function fireNova(G) {
    const s = G.stats, L = s.wep.nova;
    const radius = 6.5 * (1 + 0.2 * (L - 1)) * s.area;
    const dmg = 18 * (1 + 0.35 * (L - 1)) * s.damage;
    const pos = tank.root.position;
    projectiles.explodeDamage(pos.x, pos.z, radius, dmg, { knock: true });
    fx.ring(pos.x, pos.z, { r0: 1.5, r1: radius, dur: 0.5, color: L >= 5 ? 0xffd166 : 0x8ef2ff, opacity: 1 });
    fx.ring(pos.x, pos.z, { r0: 0.8, r1: radius * 0.6, dur: 0.35, color: 0xffffff, opacity: 0.6 });
    fx.explode(pos.x, pos.z, { radius: radius * 0.7, color: 0x8ef2ff, shake: 0.5 });
    world.shake(0.4);
    world.fovKick(1.2);
    sfx.explosion(1.2);
  }

  // ---------------- 每帧驱动 ----------------
  function update(G, dt) {
    const s = G.stats;
    fr = s.fireRate * (G._frenzy || 1); // 狂暴协议: 低血量射速 +50%

    if (s.wep.cannon > 0) {
      state.cd.cannon = (state.cd.cannon ?? 0) - dt;
      if ((state.cd.cannon ?? 0) <= 0) {
        state.cd.cannon = 0.85 / fr / s.cooldown;
        fireCannon(G);
      }
    }
    if (s.wep.mg > 0) {
      state.cd.mg = (state.cd.mg ?? 0) - dt;
      if ((state.cd.mg ?? 0) <= 0) {
        state.cd.mg = 0.11 / fr / s.cooldown / (1 + 0.2 * (s.wep.mg - 1));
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
      state.cd.laser = (state.cd.laser ?? 0) - dt;
      if ((state.cd.laser ?? 0) <= 0 && state.laserT <= 0) {
        state.cd.laser = 2.0 / fr / s.cooldown * (s.wep.laser >= 4 ? 0.75 : 1);
        state.laserT = 0.55 + 0.1 * (s.wep.laser - 1);
        state.laserSlot = (state.laserSlot + 1) % 6;
      }
      updateLaser(G, dt);
    }
    if (s.wep.chain > 0) {
      state.cd.chain = (state.cd.chain ?? 0) - dt;
      if ((state.cd.chain ?? 0) <= 0) {
        state.cd.chain = 1.4 / fr / s.cooldown * (s.wep.chain >= 4 ? 0.7 : 1);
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
        state.cd.mortar = 2.5 / fr / s.cooldown * (s.wep.mortar >= 3 ? 0.75 : 1);
        fireMortar(G);
      }
    }
    if (s.wep.nova > 0) {
      state.cd.nova = (state.cd.nova ?? 0) - dt;
      if ((state.cd.nova ?? 0) <= 0) {
        state.cd.nova = 3.0 / fr / s.cooldown * (s.wep.nova >= 3 ? 0.75 : 1);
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
