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

  // 宝箱/特殊掉落用更大的发光体
  const specials = [];
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat);
    m.visible = false;
    scene.add(m);
    specials.push({ mesh: m, active: false, x: 0, z: 0, kind: 'chest', phase: rand(TAU), age: 0 });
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

  function spawnSpecial(x, z, kind) {
    const p = specials[specCursor]; specCursor = (specCursor + 1) % specials.length;
    p.active = true;
    p.x = x; p.z = z; p.kind = kind;
    p.phase = rand(TAU); p.age = 0;
    p.mesh.visible = true;
    const colors = { chest: 0xffd166, bigchest: 0xff8a1e, heal: 0x5dff9a, magnet: 0x49c8ff, nuke: 0xff4a4a };
    p.mesh.material.color.set(colors[kind] || 0xffd166);
    fx.ring(x, z, { r0: 0.2, r1: 1.6, dur: 0.5, color: colors[kind] || 0xffd166, opacity: 0.8 });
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

  function update(dt, playerPos, pickupRadius, onFrag, onSpecial) {
    // 碎片
    for (const p of pickups) {
      if (!p.active) continue;
      p.age += dt;
      p.phase += dt * 3;
      const dx = playerPos.x - p.x, dz = playerPos.z - p.z;
      const d2 = dx * dx + dz * dz;
      const d = Math.sqrt(d2) || 0.001;
      const nx = dx / d, nz = dz / d;

      if (d < pickupRadius) {
        // 磁吸加速
        const pull = 14 * (1 + (pickupRadius - d) / pickupRadius * 1.5);
        p.x += nx * pull * dt;
        p.z += nz * pull * dt;
      } else {
        p.x += p.vx * dt; p.z += p.vz * dt;
        p.vx *= Math.exp(-2.5 * dt); p.vz *= Math.exp(-2.5 * dt);
      }
      // 漂浮 + 旋转
      p.mesh.position.set(p.x, 0.45 + Math.sin(p.phase) * 0.12 + p.age * 0.15, p.z);
      p.mesh.rotation.y += dt * 3.2;
      p.mesh.rotation.x += dt * 1.4;
      if (d < 0.9) {
        p.active = false; p.mesh.visible = false;
        onFrag(p.value, p.x, p.z);
      }
    }

    // 特殊掉落
    for (const p of specials) {
      if (!p.active) continue;
      p.age += dt;
      p.phase += dt * 2.4;
      const dx = playerPos.x - p.x, dz = playerPos.z - p.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d < pickupRadius) {
        const pull = 12;
        p.x += (dx / d) * pull * dt;
        p.z += (dz / d) * pull * dt;
      }
      p.mesh.position.set(p.x, 0.6 + Math.sin(p.phase) * 0.15, p.z);
      p.mesh.rotation.y += dt * 1.8;
      p.mesh.scale.setScalar(1 + Math.sin(p.phase * 2) * 0.08);
      if (d < 1.1) {
        p.active = false; p.mesh.visible = false;
        onSpecial(p.kind, p.x, p.z);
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
