// ============================================================
// enemyMeshes.js — 敌人的程序化几何构建 (共享 geometry, 每类材质)
// ============================================================
import * as THREE from 'three';
import { getLoadedEnemyModelMesh } from './enemyModels.js';

const SHARED = {};
function geo(key, make) { if (!SHARED[key]) SHARED[key] = make(); return SHARED[key]; }
const sphereGeo = () => geo('sph', () => new THREE.SphereGeometry(0.5, 12, 10));
const boxGeo = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const cylGeo = () => geo('cyl', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
const coneGeo = () => geo('cone', () => new THREE.ConeGeometry(0.5, 1, 8));
const torusGeo = () => geo('tor', () => new THREE.TorusGeometry(0.5, 0.16, 8, 20));
const octaGeo = () => geo('oct', () => new THREE.OctahedronGeometry(0.5, 0));
const capsuleGeo = () => geo('cap', () => new THREE.CapsuleGeometry(0.35, 0.6, 4, 10));

const MATS = {};
function mat(key, color, opts = {}) {
  if (!MATS[key]) {
    MATS[key] = new THREE.MeshStandardMaterial({
      color, roughness: 0.55, metalness: 0.25,
      ...(opts.emissive ? { emissive: opts.emissive, emissiveIntensity: opts.ei ?? 1 } : {}),
    });
  }
  return MATS[key];
}
const mMonster = () => mat('monster', 0x2f4a1e, { emissive: 0x7d3aff, ei: 0.55 });
const mMonster2 = () => mat('monster2', 0x24401e, { emissive: 0x39ff6a, ei: 0.6 });
const mMech = () => mat('mech', 0x23262e, { emissive: 0xff2a2a, ei: 0.5 });
const mMech2 = () => mat('mech2', 0x1a1d24, { emissive: 0xff5a1e, ei: 0.5 });
const mEye = () => mat('eye', 0x110a00, { emissive: 0xffcc33, ei: 2.2 });
const mEyeR = () => mat('eyer', 0x110a00, { emissive: 0xff3020, ei: 2.2 });
const mEyeC = () => mat('eyec', 0x110a00, { emissive: 0x5ce1ff, ei: 2.2 });
const mCore = () => mat('core', 0x100808, { emissive: 0xff2a2a, ei: 2.0 });
const mSteel = () => mat('steel', 0x3a3f4a, {});
const mShield = () => mat('shield', 0x2244aa, { emissive: 0x3a6cff, ei: 1.1, transparent: true, opacity: 0.45 });
const mLens = () => mat('lens', 0x080808, { emissive: 0xff2244, ei: 2.4 });

function addPart(group, geo, mat, sx, sy, sz, x, y, z, ry = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x || 0, y || 0, z || 0);
  m.rotation.y = ry;
  group.add(m);
  return m;
}

// ---------------- 通用怪物 ----------------
function buildCreature(def, elite) {
  const g = new THREE.Group();
  const M = def.behavior === 'summoner' || def.id === 'hive_grub' || def.id === 'colossus' ? mMonster2() : mMonster();
  const s = elite ? 1.35 : 1;
  const r = def.radius * s;
  // 身体
  const body = addPart(g, sphereGeo(), M, r * 1.2, r * 0.85, r * 1.2, 0, r * 0.75, 0);
  // 头
  addPart(g, sphereGeo(), M, r * 0.62, r * 0.5, r * 0.62, 0, r * 1.15, r * 0.55, 0);
  // 眼睛 (发光)
  const eyeM = def.type === 'monster' && (def.id === 'wraith' || def.id === 'stalker') ? mEyeC() : mEye();
  addPart(g, sphereGeo(), eyeM, r * 0.1, r * 0.1, r * 0.1, r * 0.18, r * 1.18, r * 1.02);
  addPart(g, sphereGeo(), eyeM, r * 0.1, r * 0.1, r * 0.1, -r * 0.18, r * 1.18, r * 1.02);
  // 腿
  const legN = def.id === 'alpha_hound' || def.id === 'armored_crab' || def.id === 'colossus' ? 4 : 6;
  const legM = def.id === 'armored_crab' ? mSteel() : M;
  for (let i = 0; i < legN; i++) {
    const a = (i / legN) * Math.PI * 2;
    const lx = Math.cos(a) * r * 0.8, lz = Math.sin(a) * r * 0.8;
    const leg = addPart(g, cylGeo(), legM, r * 0.09, r * 0.55, r * 0.09, lx, r * 0.28, lz, a);
    leg.userData.phase = i * 1.1;
  }
  // 背刺/尖刺
  if (def.id === 'bone_spiker') {
    for (let i = 0; i < 5; i++) addPart(g, coneGeo(), mEyeR(), r * 0.14, r * 0.9, r * 0.14, (i - 2) * r * 0.3, r * 1.5, 0);
  }
  if (def.id === 'splitter' || def.id === 'hive_grub') {
    addPart(g, sphereGeo(), mMonster2(), r * 0.5, r * 0.4, r * 0.5, 0, r * 0.4, -r * 0.7);
  }
  g.userData.anim = 'crawl';
  return g;
}

// ---------------- 飞行怪物 (毒蛾) ----------------
function buildMoth(def, elite) {
  const g = new THREE.Group();
  const M = mMonster2();
  const s = elite ? 1.35 : 1;
  addPart(g, sphereGeo(), M, 0.5 * s, 0.4 * s, 0.5 * s, 0, 1.1, 0);
  for (const side of [-1, 1]) {
    const wing = addPart(g, sphereGeo(), M, 0.9 * s, 0.08 * s, 0.55 * s, side * 0.7 * s, 1.15, 0, 0);
    wing.rotation.z = side * 0.5;
    wing.userData.wing = side;
  }
  addPart(g, sphereGeo(), mEye(), 0.09, 0.09, 0.09, 0, 1.1, 0.42);
  addPart(g, sphereGeo(), mEye(), 0.09, 0.09, 0.09, -0.12, 1.1, 0.42);
  g.userData.anim = 'fly';
  return g;
}

// ---------------- 通用机械 ----------------
function buildMech(def, elite) {
  const g = new THREE.Group();
  const M = def.id === 'laser_mech' || def.id === 'sentinel' || def.id === 'mortar_mech' || def.id === 'bone_spiker' ? mMech2() : mMech();
  const s = elite ? 1.35 : 1;
  const r = def.radius * s;
  // 躯干
  addPart(g, boxGeo(), M, r * 1.3, r * 0.9, r * 1.0, 0, r * 0.85, 0);
  // 腿/履带
  if (def.id === 'heavy_mech') {
    addPart(g, boxGeo(), mSteel(), r * 1.6, r * 0.4, r * 1.6, 0, r * 0.3, 0);
    addPart(g, cylGeo(), mSteel(), r * 0.35, r * 1.5, r * 0.35, r * 0.55, r * 0.3, r * 0.55);
    addPart(g, cylGeo(), mSteel(), r * 0.35, r * 1.5, r * 0.35, -r * 0.55, r * 0.3, r * 0.55);
    addPart(g, cylGeo(), mSteel(), r * 0.35, r * 1.5, r * 0.35, r * 0.55, r * 0.3, -r * 0.55);
    addPart(g, cylGeo(), mSteel(), r * 0.35, r * 1.5, r * 0.35, -r * 0.55, r * 0.3, -r * 0.55);
  } else if (def.id === 'turret_walker') {
    addPart(g, boxGeo(), mSteel(), r * 1.5, r * 0.45, r * 1.5, 0, r * 0.3, 0); // 履带
    addPart(g, cylGeo(), mSteel(), r * 0.3, r * 1.2, r * 0.3, r * 0.6, r * 0.55, r * 0.6);
    addPart(g, cylGeo(), mSteel(), r * 0.3, r * 1.2, r * 0.3, -r * 0.6, r * 0.55, r * 0.6);
    // 炮塔
    const turret = addPart(g, boxGeo(), M, r * 0.9, r * 0.6, r * 0.9, 0, r * 1.35, 0);
    addPart(g, cylGeo(), mCore(), r * 0.22, r * 1.4, r * 0.22, 0, r * 1.45, r * 0.55);
  } else {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      addPart(g, cylGeo(), mSteel(), r * 0.14, r * 0.7, r * 0.14, Math.cos(a) * r * 0.65, r * 0.35, Math.sin(a) * r * 0.65);
    }
  }
  // 发光核心
  addPart(g, sphereGeo(), mCore(), r * 0.22, r * 0.22, r * 0.22, 0, r * 1.05, 0);
  // 传感器眼
  const eyeM = def.id === 'phase_drone' || def.id === 'hover_tank' ? mEyeC() : mEyeR();
  addPart(g, sphereGeo(), eyeM, r * 0.12, r * 0.12, r * 0.12, 0, r * 1.3, r * 0.62);
  g.userData.anim = 'walk';
  return g;
}

// ---------------- 无人机 / 飞行机械 ----------------
function buildDrone(def, elite) {
  const g = new THREE.Group();
  const M = def.id === 'phase_drone' ? mEyeC() : mCore();
  const s = elite ? 1.35 : 1;
  addPart(g, octaGeo(), M, 0.5 * s, 0.42 * s, 0.5 * s, 0, 1.0, 0);
  addPart(g, torusGeo(), mSteel(), 1.1 * s, 1.1 * s, 1.1 * s, 0, 1.0, 0).rotation.x = Math.PI / 2;
  addPart(g, sphereGeo(), mEye(), 0.1, 0.1, 0.1, 0, 1.0, 0.35);
  g.userData.anim = 'fly';
  return g;
}

// ---------------- 轰炸机 ----------------
function buildBomber(def, elite) {
  const g = new THREE.Group();
  const M = mMech2();
  const s = elite ? 1.35 : 1;
  const r = def.radius * s;
  addPart(g, boxGeo(), M, r * 1.4, r * 0.35, r * 0.9, 0, 1.4, 0);
  addPart(g, boxGeo(), mSteel(), r * 0.5, r * 0.1, r * 1.5, 0, 1.3, 0);
  addPart(g, cylGeo(), mSteel(), r * 0.35, r * 0.16, r * 0.35, r * 0.75, 1.3, r * 0.3);
  addPart(g, cylGeo(), mSteel(), r * 0.35, r * 0.16, r * 0.35, -r * 0.75, 1.3, r * 0.3);
  addPart(g, sphereGeo(), mEyeR(), 0.12, 0.12, 0.12, 0, 1.4, r * 0.5);
  g.userData.anim = 'fly';
  return g;
}

// ---------------- 蜂群机 ----------------
function buildSwarm(def, elite) {
  const g = new THREE.Group();
  const s = elite ? 1.35 : 1;
  addPart(g, octaGeo(), mCore(), 0.4 * s, 0.35 * s, 0.4 * s, 0, 1.0, 0);
  addPart(g, cylGeo(), mEyeC(), 0.08, 0.5, 0.08, 0, 0.7, 0);
  addPart(g, cylGeo(), mEyeC(), 0.08, 0.5, 0.08, 0, 0.7, 0).rotation.z = Math.PI / 2;
  g.userData.anim = 'fly';
  return g;
}

// ---------------- 护盾机兵 ----------------
function buildShieldBot(def, elite) {
  const g = buildMech(def, elite);
  const r = def.radius * (elite ? 1.35 : 1);
  const ring = addPart(g, torusGeo(), mShield(), 1.9, 1.9, 1.9, 0, r * 0.9, 0);
  ring.rotation.x = Math.PI / 2;
  ring.userData.shield = true;
  return g;
}

// ---------------- 激光机甲 ----------------
function buildLaserMech(def, elite) {
  const g = new THREE.Group();
  const M = mMech2();
  const s = elite ? 1.35 : 1;
  const r = def.radius * s;
  addPart(g, cylGeo(), M, r * 0.9, r * 0.5, r * 0.9, 0, r * 0.35, 0);
  addPart(g, cylGeo(), M, r * 1.2, r * 0.3, r * 1.2, 0, r * 0.9, 0);
  const head = addPart(g, sphereGeo(), M, r * 0.8, r * 0.6, r * 0.8, 0, r * 1.5, 0);
  addPart(g, cylGeo(), mLens(), r * 0.3, r * 1.1, r * 0.3, 0, r * 1.7, r * 0.35);
  addPart(g, cylGeo(), mLens(), r * 0.16, r * 1.6, r * 0.16, 0, r * 1.9, r * 0.55);
  g.userData.anim = 'walk';
  return g;
}

// ---------------- 哨戒炮 (三脚架) ----------------
function buildSentinel(def, elite) {
  const g = new THREE.Group();
  const M = mMech2();
  const s = elite ? 1.35 : 1;
  const r = def.radius * s;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    addPart(g, cylGeo(), mSteel(), r * 0.16, r * 0.9, r * 0.16, Math.cos(a) * r * 0.5, r * 0.45, Math.sin(a) * r * 0.5, a);
  }
  addPart(g, sphereGeo(), M, r * 0.9, r * 0.7, r * 0.9, 0, r * 1.0, 0);
  addPart(g, cylGeo(), mCore(), r * 0.2, r * 1.2, r * 0.2, 0, r * 1.35, r * 0.3);
  addPart(g, cylGeo(), mCore(), r * 0.1, r * 1.7, r * 0.1, 0, r * 2.1, r * 0.5);
  g.userData.anim = 'walk';
  return g;
}

// ---------------- BOSS ----------------
function buildBoss(def, elite) {
  const g = new THREE.Group();
  const M = new THREE.MeshStandardMaterial({ color: def.colorB, roughness: 0.5, metalness: 0.35 });
  const G = new THREE.MeshStandardMaterial({ color: def.colorA, roughness: 0.4, metalness: 0.3, emissive: def.colorA, emissiveIntensity: 0.35 });
  const r = def.radius;
  // 主体
  addPart(g, sphereGeo(), M, r * 1.5, r * 0.9, r * 1.5, 0, r * 0.85, 0);
  addPart(g, sphereGeo(), G, r * 0.9, r * 0.7, r * 0.9, 0, r * 1.4, 0);
  // 巨眼
  addPart(g, sphereGeo(), mat('bossEye', 0x050505, { emissive: def.colorA, ei: 2.6 }), r * 0.35, r * 0.35, r * 0.3, 0, r * 1.45, r * 0.85);
  // 尖刺/炮管
  const gunN = def.guns || (def.id === 'titancannon' ? 4 : 3);
  for (let i = 0; i < gunN; i++) {
    const a = (i / gunN) * Math.PI * 2;
    addPart(g, cylGeo(), mSteel(), r * 0.18, r * 2.2, r * 0.18, Math.cos(a) * r * 0.9, r * 1.2, Math.sin(a) * r * 0.9, a);
    addPart(g, sphereGeo(), G, r * 0.2, r * 0.2, r * 0.2, Math.cos(a) * r * 1.6, r * 1.2, Math.sin(a) * r * 1.6);
  }
  // 旋转环
  const ring = addPart(g, torusGeo(), G, r * 2.0, r * 2.0, r * 2.0, 0, r * 0.85, 0);
  ring.rotation.x = Math.PI / 2;
  ring.userData.ring = true;
  g.userData.anim = 'walk';
  return g;
}

export function buildEnemyMesh(def, elite = false) {
  // 已预加载 GLB 模型时优先使用真实模型 (共享烘焙几何/材质, 每次仅 clone 外壳)
  const loaded = getLoadedEnemyModelMesh(def);
  if (loaded) return loaded;
  // 模型未加载/加载失败时回退到程序化几何兜底
  if (def.behavior === 'boss') return buildBoss(def, elite);
  switch (def.id) {
    case 'toxic_moth':
    case 'arc_dragonfly': return buildMoth(def, elite);
    case 'drone':
    case 'phase_drone':
    case 'pyro_drone': return buildDrone(def, elite);
    case 'swarm_wasp':
    case 'hornet': return buildSwarm(def, elite);
    case 'bomber': return buildBomber(def, elite);
    case 'shield_bot': return buildShieldBot(def, elite);
    case 'laser_mech': return buildLaserMech(def, elite);
    case 'sentinel':
    case 'rail_sentinel': return buildSentinel(def, elite);
    case 'bone_spiker': return buildCreature(def, elite);
    default: return def.type === 'mech' ? buildMech(def, elite) : buildCreature(def, elite);
  }
}
