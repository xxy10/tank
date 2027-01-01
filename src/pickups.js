// ============================================================
// pickups.js — 碎片 / 宝箱 / 特殊掉落 / 磁吸取
// ============================================================
import * as THREE from 'three';
import { TAU, rand } from './util.js';

const fragGeo = new THREE.OctahedronGeometry(0.22, 0);
const CORE_COLORS = { 1: 0x49c8ff, 5: 0x5dff9a, 25: 0xffd166, 60: 0xb47bff, 300: 0xff4a4a };
const FRAG_MATS = new Map();
function fragMat(value) {
  const col = CORE_COLORS[value] || 0x49c8ff;
  let mat = FRAG_MATS.get(col);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95 });
    FRAG_MATS.set(col, mat);
  }
  return mat;
}

// 坦克车体包围盒 (沿车头方向半长 / 垂直车头方向半宽), 用于"贴到车体即拾取"
const TANK_HALF_L = 1.72;
const TANK_HALF_W = 0.95;
const COLLECT_GAP = 0.42;
const SPECIAL_GAP = 0.55;

/** 掉落物到坦克车体 OBB 的最短距离 (0 = 已在车体投影内); 坦克模型局部 +X 为车头 */
function hullGap(dx, dz, yaw) {
  if (yaw == null) return Math.hypot(dx, dz);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // 车头方向 (cos yaw, -sin yaw), 车体右侧方向 (sin yaw, cos yaw)
  const fwd = dx * c - dz * s;
  const side = dx * s + dz * c;
  const ex = Math.max(0, Math.abs(fwd) - TANK_HALF_L);
  const ez = Math.max(0, Math.abs(side) - TANK_HALF_W);
  return Math.hypot(ex, ez);
}

export function createPickups(world, fx) {
  const scene = world.scene;

  const pickups = [];
  const MAX_P = 380;
  for (let i = 0; i < MAX_P; i++) {
    const m = new THREE.Mesh(fragGeo, fragMat(1));
    m.visible = false;
    scene.add(m);
    pickups.push({
      mesh: m, active: false,
      x: 0, z: 0, value: 1, kind: 'frag',
      vx: 0, vz: 0, phase: rand(TAU),
      age: 0,
    });
  }
  let cursor = 0;

  // 宝箱/特殊掉落/增益卡用更大的发光体
  const specials = [];
  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat);
    m.visible = false;
    scene.add(m);
    specials.push({ mesh: m, active: false, x: 0, z: 0, kind: 'chest', meta: null, phase: rand(TAU), age: 0 });
  }
  let specCursor = 0;

  function spawnFrag(x, z, value) {
    const p = pickups[cursor]; cursor = (cursor + 1) % MAX_P;
    p.active = true;
    p.x = x + rand(0.6, -0.6); p.z = z + rand(0.6, -0.6);
    p.value = value; p.kind = 'frag';
    p.phase = rand(TAU); p.age = 0;
    p.mesh.material = fragMat(value);
    p.mesh.visible = true;
    p.mesh.scale.setScalar(0.8 + Math.min(1.2, value / 60));
  }

  function spawnSpecial(x, z, kind, meta) {
    const p = specials[specCursor]; specCursor = (specCursor + 1) % specials.length;
    p.active = true;
    p.x = x; p.z = z; p.kind = kind; p.meta = meta || null;
    p.phase = rand(TAU); p.age = 0;
    p.mesh.visible = true;
    p.mesh.rotation.set(0, 0, 0);
    const boost = (meta && meta.boost) || 0;
    const colors = {
      chest: 0xffd166, bigchest: 0xff8a1e, heal: 0x5dff9a, magnet: 0x49c8ff, nuke: 0xff4a4a, vacuum: 0xb47bff,
      card: boost >= 5 ? 0xff4adf : (boost >= 2 ? 0xff8a1e : 0x5ce1ff),
    };
    p.mesh.material.color.set(colors[kind] || 0xffd166);
    fx.ring(x, z, { r0: 0.2, r1: kind === 'card' ? 1.9 : 1.6, dur: 0.5, color: colors[kind] || 0xffd166, opacity: 0.8 });
  }

  /** 敌人死亡掉落: 按 xp 贪心拆分为碎片值 */
  function dropFromXP(x, z, xp) {
    const values = [300, 60, 25, 5, 1];
    let remain = xp;
    for (const v of values) {
      while (remain >= v) {
        spawnFrag(x, z, v);
        remain -= v;
      }
    }
  }

  function clear() {
    for (const p of pickups) { p.active = false; p.mesh.visible = false; }
    for (const p of specials) { p.active = false; p.mesh.visible = false; }
  }

  function update(dt, playerPos, pickupRadius, onFrag, onSpecial, playerYaw) {
    // 碎片
    for (const p of pickups) {
      if (!p.active) continue;
      p.age += dt;
      p.phase += dt * 3;
      let dx = playerPos.x - p.x, dz = playerPos.z - p.z;
      let d = Math.hypot(dx, dz) || 0.001;
      const gap0 = hullGap(-dx, -dz, playerYaw);

      if (d < pickupRadius || gap0 < 1.1) {
        // 磁吸加速: 进入拾取范围或贴近车体时直接吸向坦克中心
        const nx = dx / d, nz = dz / d;
        const pull = gap0 < 1.1 ? 22 : 15 * (1 + (pickupRadius - d) / pickupRadius * 1.5);
        p.x += nx * pull * dt;
        p.z += nz * pull * dt;
      } else {
        p.x += p.vx * dt; p.z += p.vz * dt;
        p.vx *= Math.exp(-2.5 * dt); p.vz *= Math.exp(-2.5 * dt);
      }
      // 漂浮 + 旋转 (只做上下浮动, 不随时间升高; 原先 age*0.15 会让碎片飘到空中)
      p.mesh.position.set(p.x, 0.45 + Math.sin(p.phase) * 0.12, p.z);
      p.mesh.rotation.y += dt * 3.2;
      p.mesh.rotation.x += dt * 1.4;
      // 移动后重新判定: 车体任意部位贴到碎片即拾取 (不再只看坦克中心距离)
      dx = playerPos.x - p.x; dz = playerPos.z - p.z;
      d = Math.hypot(dx, dz) || 0.001;
      if (d < 0.9 || hullGap(-dx, -dz, playerYaw) < COLLECT_GAP) {
        p.active = false; p.mesh.visible = false;
        onFrag(p.value, p.x, p.z);
      }
    }

    // 特殊掉落
    for (const p of specials) {
      if (!p.active) continue;
      p.age += dt;
      p.phase += dt * 2.4;
      let dx = playerPos.x - p.x, dz = playerPos.z - p.z;
      let d = Math.hypot(dx, dz) || 0.001;
      const gap0 = hullGap(-dx, -dz, playerYaw);
      if (d < pickupRadius || gap0 < 1.3) {
        const pull = gap0 < 1.3 ? 18 : 12;
        p.x += (dx / d) * pull * dt;
        p.z += (dz / d) * pull * dt;
      }
      const sc = 1 + Math.sin(p.phase * 2) * 0.08;
      if (p.kind === 'card') {
        // 增益卡: 竖立的发光卡片, 缓慢自转
        p.mesh.position.set(p.x, 0.85 + Math.sin(p.phase) * 0.15, p.z);
        p.mesh.rotation.y += dt * 2.4;
        p.mesh.rotation.x = Math.sin(p.phase * 0.8) * 0.18;
        p.mesh.scale.set(1.25 * sc, 2.05 * sc, 0.22 * sc);
      } else {
        p.mesh.position.set(p.x, 0.6 + Math.sin(p.phase) * 0.15, p.z);
        p.mesh.rotation.y += dt * 1.8;
        p.mesh.scale.setScalar((p.kind === 'vacuum' ? 1.4 : 1) * sc);
      }
      dx = playerPos.x - p.x; dz = playerPos.z - p.z;
      d = Math.hypot(dx, dz) || 0.001;
      if (d < 1.1 || hullGap(-dx, -dz, playerYaw) < SPECIAL_GAP) {
        p.active = false; p.mesh.visible = false;
        onSpecial(p.kind, p.x, p.z, p.meta);
      }
    }
  }

  return {
    pickups, specials,
    spawnFrag,
    spawnSpecial,
    dropFromXP,
    clear,
    update,
  };
}
