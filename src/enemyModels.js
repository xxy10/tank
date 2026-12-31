// ============================================================
// enemyModels.js — 敌人 GLB 模型: 预加载 / 动画姿态烘焙 / 合并材质 / 释放构建
// ============================================================
// 模型来源: Quaternius / Kenney (CC0) 低多边形模型包, 文件位于 public/models/enemies/
// 每个模型加载后:
//   1. 采样一段待机/移动动画并烘焙为静态姿态 (避免 280 个敌人各跑一个 AnimationMixer)
//   2. 把所有无贴图材质合并为单一顶点色 Mesh (每个模型 1~2 个 draw call)
//   3. 统一归一化: 水平最大边 = 2.0, 底面贴地 y=0, 中心对齐 xz=0
// 生成时只需 clone(true) 共享几何与材质, 再按敌人半径缩放 → 开销极低
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ENEMY_DEFS, BOSS_DEFS } from './enemyDefs.js';

const M = (file, opts = {}) => ({ file: 'models/enemies/' + file, ...opts });

// 敌人/BOSS -> 模型映射 (所有路径均为 public/models/enemies/ 下的本地 GLB)
export const ENEMY_MODEL_MAP = {
  // ---------------- 怪物 ----------------
  crawler:       M('rat.glb', { clip: 'Rat_Run', tint: 0xd8c8b0 }),
  mutant:        M('mint_zombie_char.glb', { tint: 0xb8d0a8 }),
  spitter:       M('mint_dart_frog.glb', { tint: 0xb8ff90 }),
  splitter:      M('mint_fantasy_slime.glb', { tint: 0xb0ff90 }),
  bloater:       M('mint_mushroom_creature.glb', { tint: 0xffc0b0 }),
  stalker:       M('mint_shadow_imp.glb', { tint: 0xc0a8ff }),
  toxic_moth:    M('mint_cave_bat.glb', { tint: 0xb8ffa0 }),
  brood:         M('mint_octopus.glb', { tint: 0xd0a0ff }),
  bone_spiker:   M('mint_cactus_monster.glb', { tint: 0xcfd8b0 }),
  alpha_hound:   M('mint_gray_wolf.glb', { tint: 0xd0c8b8 }),
  wraith:        M('mint_skull_phantom.glb', { tint: 0xc8b0ff }),
  armored_crab:  M('crab_platformer.glb', { clip: 'Idle', tint: 0xb0c8ff }),
  hive_grub:     M('frog.glb', { clip: 'Frog_Idle', tint: 0xc8ff90, scaleMul: 0.88 }),
  colossus:      M('mint_trex.glb', { tint: 0xffb090 }),
  acid_spitter:  M('snake_angry.glb', { clip: 'Snake_Idle', tint: 0xc0ff70 }),
  lava_worm:     M('snake.glb', { clip: 'Snake_Idle', tint: 0xffb070 }),
  slag_brute:    M('mint_orc_warrior.glb', { tint: 0xffb090 }),
  hornet:        M('mint_cute_bee.glb', { tint: 0xffe080, scaleMul: 0.9 }),
  arc_dragonfly: M('us_enemy_fly.glb', { clip: 'Flying_Idle', tint: 0x9fe8ff }),
  hiveguard:     M('mint_mushroom_king.glb', { tint: 0xc8ff90 }),
  shard_golem:   M('mint_blue_imp.glb', { tint: 0x9fe0ff }),
  shrapnel_crab: M('mint_cute_crab.glb', { tint: 0xffb090 }),
  tarantula:     M('spider.glb', { clip: 'Spider_Walk', tint: 0xd8ff90 }),

  // ---------------- 机械 ----------------
  drone:         M('cp_flying.glb', { clip: 'Idle', tint: 0xbfe0ff }),
  bot:           M('cp_2legs_gun.glb', { clip: 'Idle', tint: 0xc8d4e6 }),
  rammer:        M('cp_2legs.glb', { clip: 'Run', tint: 0xffb090 }),
  swarm_wasp:    M('us_enemy_xs.glb', { clip: 'Flying_Idle', tint: 0xffe080 }),
  aa_mech:       M('cp_turret_double.glb', { tint: 0xffd0a0 }),
  shield_bot:    M('mint_humanoid_robot.glb', { tint: 0x9fd8ff }),
  turret_walker: M('us_mech_finn.glb', { clip: 'Idle', tint: 0xc8d4e6 }),
  sentinel:      M('cp_turret_gun.glb', { tint: 0xffd0a0 }),
  hover_tank:    M('cp_tank.glb', { tint: 0xc8d4e6, noGait: true }),
  phase_drone:   M('cp_flying_gun.glb', { clip: 'Idle', tint: 0xb8a0ff }),
  bomber:        M('us_ship_barbara.glb', { rotY: -Math.PI / 2, tint: 0xffb090, noGait: true }),
  mine_layer:    M('mint_small_robot.glb', { clip: 'walk', tint: 0xffd0a0 }),
  mortar_mech:   M('us_mech_fernando.glb', { clip: 'Idle', tint: 0xffc8a0 }),
  laser_mech:    M('cp_large_gun.glb', { clip: 'Idle', tint: 0xffa0a0 }),
  pyro_mech:     M('mint_walking_mech.glb', { tint: 0xff9a5a }),
  heavy_mech:    M('mint_heavy_mech.glb', { tint: 0xc0c8d8 }),
  pyro_drone:    M('us_ship_finn.glb', { rotY: -Math.PI / 2, tint: 0xff9a5a }),
  rail_sentinel: M('cp_turret_cannon.glb', { tint: 0x9fe0ff }),
  emp_hound:     M('us_mech_rae.glb', { clip: 'Idle', tint: 0x9fc8ff }),

  // ---------------- BOSS ----------------
  ironjaw:         M('tank1.glb', { clip: 'Tank_Forward', rotY: -Math.PI / 2 }),
  rotmaw:          M('mint_cyclops.glb', { scaleMul: 1.05 }),
  hivequeen:       M('bee_platformer.glb', { clip: 'Flying' }),
  titancannon:     M('tank2.glb', { clip: 'Tank_Forward', rotY: -Math.PI / 2 }),
  magmalord:       M('mint_orange_dragon.glb', { scaleMul: 1.08 }),
  voltstorm:       M('us_mech_barbara.glb', { clip: 'Idle' }),
  voidmaw:         M('mint_skull_monster.glb', { scaleMul: 1.15 }),
  swarmfather:     M('wasp.glb', { clip: 'Wasp_Flying' }),
  prismcolossus:   M('us_enemy_large.glb', { clip: 'Idle' }),
  forgeking:       M('tank4.glb', { clip: 'Tank_Forward', rotY: -Math.PI / 2 }),
  hivemind:        M('mint_tree_creature.glb', { scaleMul: 1.1 }),
  railfortress:    M('tank3.glb', { clip: 'Tank_Forward', rotY: -Math.PI / 2 }),
  duneterror:      M('mint_scorpion.glb', { scaleMul: 1.12 }),
  abomination:     M('mint_zombie.glb', { clip: 'walk' }),
  omega_engine:    M('cp_large.glb', { clip: 'Idle' }),
  steel_sovereign: M('mint_battle_robot.glb', { scaleMul: 1.05 }),
};

const defById = new Map();
for (const d of ENEMY_DEFS) defById.set(d.id, d);
for (const d of BOSS_DEFS) defById.set(d.id, { ...d, behavior: 'boss' });

const prototypes = new Map(); // id -> { proto, height }
let _preloadPromise = null;

// ---------------- 工具 ----------------
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _white = new THREE.Color(1, 1, 1);

function pickClip(animations, wanted) {
  if (!animations || !animations.length) return null;
  const list = animations.map((a) => [a, (a.name || '').toLowerCase()]);
  const find = (w) => {
    const wl = String(w).toLowerCase();
    for (const [a, n] of list) if (n.includes(wl)) return a;
    return null;
  };
  if (wanted) {
    const hit = find(wanted);
    if (hit) return hit;
  }
  for (const pref of ['idle', 'flying', 'forward', 'walk', 'run']) {
    const hit = find(pref);
    if (hit) return hit;
  }
  for (const [a, n] of list) if (!/death|die|dead|hit|fall/.test(n)) return a;
  return animations[0];
}

/** 按关键词优先级挑动画片段 (跳过死亡/受击等不适合循环的片段) */
function findClip(animations, prefs, exclude = []) {
  if (!animations || !animations.length) return null;
  const list = animations.map((a) => [a, (a.name || '').toLowerCase()]);
  for (const w of prefs) {
    if (!w) continue;
    const wl = String(w).toLowerCase();
    for (const [a, n] of list) {
      if (!n.includes(wl)) continue;
      if (exclude.some((e) => n.includes(e))) continue;
      if (!(a.duration > 0.05)) continue;
      return a;
    }
  }
  return null;
}

/**
 * 为带骨骼动画的 GLB 构建运行时原型:
 * 保留原始蒙皮骨架与 idle/move/attack 三个片段, 克隆时用 SkeletonUtils.clone 独立骨架,
 * 每个敌人一个轻量 AnimationMixer (30Hz 更新), 移动/开火时切换对应动画。
 * 统一归一化到与静态烘焙原型相同的尺度 (水平最长边 2.0, 底面贴地, 水平居中)。
 */
function buildRigGLTF(gltf, def, cfg) {
  const scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  const anims = gltf.animations;
  if (!scene || !anims || !anims.length) return null;

  const bad = ['death', 'die', 'dead', 'hit', 'receive', 'recieve', 'react', 'yes', 'no', 'dance', 'wave', 'hello', 'pickup', 'jump'];
  const idle = findClip(anims, ['idle', 'flying'], bad)
    || findClip(anims, [cfg && cfg.clip, 'flying', 'walk'], bad);
  const move = findClip(anims, [cfg && cfg.clip, 'run', 'walk', 'forward', 'fast_flying', 'flying', 'sprint', 'move'], bad.concat(['idle']))
    || idle;
  const attack = findClip(anims, ['attack', 'shoot', 'bite', 'weapon', 'punch', 'headbutt', 'melee', 'kick'], bad);
  if (!idle && !move && !attack) return null;

  const cfgTint = new THREE.Color(1, 1, 1);
  if (cfg && cfg.tint != null) cfgTint.multiply(new THREE.Color(cfg.tint));
  let glowColor = null, glowI = 0;
  if (def.behavior === 'boss') {
    const ca = new THREE.Color(def.colorA || 0xffffff);
    cfgTint.multiply(new THREE.Color(1, 1, 1).lerp(ca, 0.26));
    glowColor = ca; glowI = 0.16;
  } else if (cfg && cfg.glow != null) {
    glowColor = new THREE.Color(cfg.glow); glowI = cfg.ei ?? 0.22;
  }
  const isMech = def.type === 'mech';
  const matCache = new Map();
  const prepMat = (m) => {
    if (!m) return m;
    const key = m.uuid || m;
    let nm = matCache.get(key);
    if (nm) return nm;
    nm = m.clone();
    if (nm.color) nm.color.multiply(cfgTint);
    if (glowColor && nm.emissive) { nm.emissive.copy(glowColor); nm.emissiveIntensity = glowI; }
    if ('roughness' in nm) nm.roughness = Math.min(0.85, Math.max(0.35, nm.roughness ?? 0.6));
    if ('metalness' in nm) nm.metalness = isMech ? Math.max(0.2, Math.min(0.6, nm.metalness ?? 0.3)) : Math.min(0.2, nm.metalness ?? 0.05);
    nm.needsUpdate = true;
    matCache.set(key, nm);
    return nm;
  };
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(prepMat) : prepMat(o.material);
  });

  let template;
  try { template = cloneSkeleton(scene); } catch (e) { return null; }

  // 顶点读写必须走下面两个带 stride 的辅助函数:
  // GLTFLoader 会对交错缓冲 (interleaved buffer, byteStride>itemSize*4, 如 Kenney Mint 系列) 生成
  // InterleavedBufferAttribute, 此时 a.array 是整段交错数据而不是紧凑的每顶点数组;
  // 若仍按 vi*itemSize+k 直接写 array, 会把法线/位置/权重互相覆盖写坏 → 出现零法线 →
  // PBR 着色器 normalize(0) 产生 NaN → Bloom 模糊扩散成覆盖全屏的黑块。
  const attrGet = (a, i, k) => (a.isInterleavedBufferAttribute
    ? a.data.array[i * a.data.stride + a.offset + k]
    : a.array[i * a.itemSize + k]);
  const attrSet = (a, i, k, v) => {
    if (a.isInterleavedBufferAttribute) a.data.array[i * a.data.stride + a.offset + k] = v;
    else a.array[i * a.itemSize + k] = v;
  };
  const markAttrDirty = (a) => {
    a.needsUpdate = true;
    if (a.isInterleavedBufferAttribute && a.data) a.data.needsUpdate = true;
  };

  template.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false;
    const g = o.geometry;
    if (!g) return;
    if (o.isSkinnedMesh) {
      o.frustumCulled = false;
      // 个别 CC0 模型存在 NaN / 全零蒙皮权重或非有限顶点, 运行时骨架直接渲染会产生 NaN 包围盒/拉丝三角形;
      // 这里把非法权重修复为绑定到根骨骼, 非法顶点归零。
      const w = g.attributes.skinWeight;
      const idx = g.attributes.skinIndex;
      if (w && idx) {
        const ws = w.itemSize, is = idx.itemSize;
        const boneN = (o.skeleton && o.skeleton.bones) ? o.skeleton.bones.length : 0;
        const count = Math.min(w.count, idx.count);
        let changedW = false;
        for (let vi = 0; vi < count; vi++) {
          let total = 0, bad = false;
          for (let k = 0; k < ws; k++) {
            let val = attrGet(w, vi, k);
            const bi = k < is ? attrGet(idx, vi, k) : 0;
            if (!Number.isFinite(val) || val < 0 || !Number.isFinite(bi) || (boneN > 0 && (bi < 0 || bi >= boneN || bi !== Math.floor(bi)))) {
              attrSet(w, vi, k, 0);
              if (k < is) attrSet(idx, vi, k, 0);
              val = 0;
              bad = true;
            }
            total += val;
          }
          if (bad || !Number.isFinite(total) || total <= 1e-6) {
            attrSet(w, vi, 0, 1);
            for (let k = 1; k < ws; k++) attrSet(w, vi, k, 0);
            for (let k = 0; k < is; k++) attrSet(idx, vi, k, 0);
            changedW = true;
          } else if (Math.abs(total - 1) > 1e-4) {
            const inv = 1 / total;
            for (let k = 0; k < ws; k++) attrSet(w, vi, k, attrGet(w, vi, k) * inv);
            changedW = true;
          }
        }
        if (changedW) { markAttrDirty(w); markAttrDirty(idx); }
      }
    }
    // 清理非法 / 零长度法线 (必须放在权重修复之后, 且按 stride 读写)
    for (const key of ['position', 'normal', 'uv']) {
      const a = g.attributes[key];
      if (!a) continue;
      let ch = false;
      const isNormal = key === 'normal';
      const dims = isNormal ? Math.min(3, a.itemSize) : a.itemSize;
      for (let vi = 0; vi < a.count; vi++) {
        let len2 = 0;
        for (let k = 0; k < a.itemSize; k++) {
          let v = attrGet(a, vi, k);
          if (!Number.isFinite(v)) { v = 0; attrSet(a, vi, k, 0); ch = true; }
          if (isNormal && k < dims) len2 += v * v;
        }
        if (isNormal && dims >= 3 && !(len2 > 1e-10)) {
          // 零法线: normalize(0) = NaN, 会在 Bloom 中扩散; 用朝上的单位法线兜底
          attrSet(a, vi, 0, 0); attrSet(a, vi, 1, 1); attrSet(a, vi, 2, 0);
          ch = true;
        }
      }
      if (ch) markAttrDirty(a);
    }
  });

  // 归一化: 在旋转后的坐标系里量包围盒, 水平最长边缩放到 2.0, 底面 y=0, 中心对齐 xz
  const probe = new THREE.Group();
  probe.rotation.y = (cfg && cfg.rotY) || 0;
  probe.add(template);
  probe.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(probe);
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  const footprint = Math.max(size.x, size.z, 0.001);
  const scale = 2.0 / footprint;
  const center = box.getCenter(new THREE.Vector3());
  probe.remove(template);
  return {
    template, idle, move, attack, rotY: (cfg && cfg.rotY) || 0,
    height: size.y * scale,
    norm: { scale, x: -center.x * scale, y: -box.min.y * scale, z: -center.z * scale },
  };
}

/** 将 GLTF 场景烘焙为归一化的静态几何原型 (供测试与预加载共用) */
export function bakeEnemyGLTF(gltf, def, cfg) {
  const scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!scene) return null;
  scene.updateMatrixWorld(true);

  // 采样动画中的自然姿态: 避免每个敌人实例都维护骨骼与 AnimationMixer
  if (gltf.animations && gltf.animations.length) {
    const clip = pickClip(gltf.animations, cfg && cfg.clip);
    if (clip) {
      try {
        const mixer = new THREE.AnimationMixer(scene);
        const action = mixer.clipAction(clip);
        action.play();
        const dur = clip.duration || 0;
        const t = dur > 0 ? Math.min(dur * 0.25, 1.5) : 0;
        mixer.setTime(t);
        scene.updateMatrixWorld(true);
      } catch (e) { /* 采样失败则使用绑定姿态 */ }
    }
  }

  const cfgTint = new THREE.Color(1, 1, 1);
  if (cfg && cfg.tint != null) cfgTint.multiply(new THREE.Color(cfg.tint));
  let glowColor = null;
  let glowI = 0;
  if (def.behavior === 'boss') {
    const ca = new THREE.Color(def.colorA || 0xffffff);
    cfgTint.multiply(new THREE.Color(1, 1, 1).lerp(ca, 0.26));
    glowColor = ca;
    glowI = 0.16;
  } else if (cfg && cfg.glow != null) {
    glowColor = new THREE.Color(cfg.glow);
    glowI = cfg.ei ?? 0.22;
  }

  const rotMat = new THREE.Matrix4().makeRotationY((cfg && cfg.rotY) || 0);
  const rotNormalMat = new THREE.Matrix3().setFromMatrix4(rotMat);
  const groupMap = new Map();
  const groups = [];
  const _n = new THREE.Vector3();

  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const geo = o.geometry;
    const pos = geo.attributes.position;
    if (!pos || pos.count === 0) return;
    let mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat) mat = new THREE.MeshStandardMaterial({ color: 0x9aa0aa });
    const hasMap = !!(mat.map || mat.emissiveMap || mat.alphaMap);
    const key = hasMap ? (mat.uuid || mat.name || 'tex') : '__vc__';
    let g = groupMap.get(key);
    if (!g) {
      g = { key, mat, textured: hasMap, pos: [], uv: [], col: [], norm: [], flat: false };
      groupMap.set(key, g);
      groups.push(g);
    }
    const idx = geo.index ? geo.index.array : null;
    const count = idx ? idx.length : pos.count;
    const uvAttr = geo.attributes.uv;
    const colAttr = geo.attributes.color;
    const normAttr = geo.attributes.normal;
    const skinned = !!o.isSkinnedMesh;
    // 静态网格保留平滑法线; 蒙皮网格或缺失法线时回退为合并后重算
    const normalMat = !skinned ? new THREE.Matrix3().getNormalMatrix(o.matrixWorld) : null;
    if (skinned || !normAttr) g.flat = true;
    // 逐三角形烘焙; 个别模型存在 NaN 蒙皮权重顶点, 跳过含 NaN 的退化三角形
    const tri = [_v, new THREE.Vector3(), new THREE.Vector3()];
    const triUv = [0, 0, 0, 0, 0, 0];
    const triCol = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const triN = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let t = 0; t + 2 < count; t += 3) {
      let valid = true;
      for (let j = 0; j < 3; j++) {
        const vi = idx ? idx[t + j] : t + j;
        const v = tri[j];
        if (skinned && o.getVertexPosition) o.getVertexPosition(vi, v);
        else v.fromBufferAttribute(pos, vi);
        v.applyMatrix4(o.matrixWorld);
        v.applyMatrix4(rotMat);
        if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) { valid = false; break; }
        if (hasMap) {
          triUv[j * 2] = uvAttr ? uvAttr.getX(vi) : 0;
          triUv[j * 2 + 1] = uvAttr ? uvAttr.getY(vi) : 0;
        } else {
          _c.copy(mat.color || _white).multiply(cfgTint);
          if (colAttr) {
            _c.r *= colAttr.getX(vi);
            _c.g *= colAttr.getY(vi);
            _c.b *= colAttr.getZ(vi);
          }
          triCol[j * 3] = _c.r;
          triCol[j * 3 + 1] = _c.g;
          triCol[j * 3 + 2] = _c.b;
        }
        if (!g.flat && normAttr && normalMat) {
          _n.fromBufferAttribute(normAttr, vi).applyMatrix3(normalMat).applyMatrix3(rotNormalMat);
          const len2 = _n.lengthSq();
          // 零/非法法线会让 PBR 着色器 normalize(0) 出 NaN, 经 Bloom 扩散成黑块; 该分组退回重算法线
          if (!Number.isFinite(len2) || len2 < 1e-10) { g.flat = true; }
          else {
            _n.multiplyScalar(1 / Math.sqrt(len2));
            triN[j * 3] = _n.x; triN[j * 3 + 1] = _n.y; triN[j * 3 + 2] = _n.z;
          }
        }
      }
      if (!valid) continue;
      for (let j = 0; j < 3; j++) {
        g.pos.push(tri[j].x, tri[j].y, tri[j].z);
      }
      if (hasMap) {
        for (let i = 0; i < 6; i++) g.uv.push(triUv[i]);
      } else {
        for (let i = 0; i < 9; i++) g.col.push(triCol[i]);
      }
      if (!g.flat) {
        for (let i = 0; i < 9; i++) g.norm.push(triN[i]);
      }
    }
  });
  if (!groups.length) return null;

  // 统一归一化: 旋转后取包围盒, 水平最长边缩放到 2.0, 底面贴地 y=0, 水平居中
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const g of groups) {
    const p = g.pos;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  const sizeX = maxX - minX, sizeY = maxY - minY, sizeZ = maxZ - minZ;
  const footprint = Math.max(sizeX, sizeZ, 0.001);
  const scale = 2.0 / footprint;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  for (const g of groups) {
    const p = g.pos;
    for (let i = 0; i < p.length; i += 3) {
      p[i] = (p[i] - cx) * scale;
      p[i + 1] = (p[i + 1] - minY) * scale;
      p[i + 2] = (p[i + 2] - cz) * scale;
    }
  }

  const proto = new THREE.Group();
  proto.name = 'enemyModel_' + (def.id || 'unknown');
  const isMech = def.type === 'mech';
  const normH = sizeY * scale;
  // 静态模型没有骨骼: 把下半身按左右分成两片"腿"枢轴, 移动时交替前后摆动, 不再整体平移.
  // 仅对无动画、地面移动类模型做拆分 (飞行/固定炮台/履带坦克跳过).
  const hasAnim = !!(gltf.animations && gltf.animations.length);
  const doGaitSplit = !hasAnim && !def.flying && def.behavior !== 'stationary'
    && !(cfg && (cfg.noGait || cfg.gait === false)) && normH > 0.4;
  const legH = normH * 0.42;
  let gaitIdx = 0;
  for (const g of groups) {
    let material;
    if (g.textured) {
      material = g.mat.clone();
      if (material.color) material.color.multiply(cfgTint);
      if (glowColor && material.emissive) {
        material.emissive.copy(glowColor);
        material.emissiveIntensity = glowI;
      }
      if ('roughness' in material) material.roughness = Math.min(0.85, Math.max(0.35, material.roughness ?? 0.6));
      if ('metalness' in material) material.metalness = isMech ? Math.max(0.2, Math.min(0.6, material.metalness ?? 0.3)) : Math.min(0.2, material.metalness ?? 0.05);
      material.needsUpdate = true;
    } else {
      material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: isMech ? 0.5 : 0.72,
        metalness: isMech ? 0.38 : 0.08,
        emissive: glowColor ? glowColor.clone() : new THREE.Color(0x000000),
        emissiveIntensity: glowI || 0,
      });
    }
    const makeGeo = (partPos, partUv, partCol, partNorm) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(partPos, 3));
      if (g.textured) geo.setAttribute('uv', new THREE.Float32BufferAttribute(partUv, 2));
      else geo.setAttribute('color', new THREE.Float32BufferAttribute(partCol, 3));
      if (!g.flat && partNorm.length === partPos.length && partNorm.length > 0) {
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(partNorm, 3));
      } else {
        geo.computeVertexNormals();
      }
      geo.computeBoundingSphere();
      return geo;
    };
    if (!doGaitSplit) {
      const mesh = new THREE.Mesh(makeGeo(g.pos, g.uv, g.col, g.norm), material);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      proto.add(mesh);
      continue;
    }
    const parts = {
      body: { pos: [], uv: [], col: [], norm: [] },
      legL: { pos: [], uv: [], col: [], norm: [] },
      legR: { pos: [], uv: [], col: [], norm: [] },
    };
    const hasNorm = g.norm.length === g.pos.length && g.norm.length > 0;
    const triN = g.pos.length / 9;
    for (let t = 0; t < triN; t++) {
      const o9 = t * 9;
      const cx = (g.pos[o9] + g.pos[o9 + 3] + g.pos[o9 + 6]) / 3;
      const cy = (g.pos[o9 + 1] + g.pos[o9 + 4] + g.pos[o9 + 7]) / 3;
      // 下半身且明显偏左/偏右的三角形归入对应腿; 中间区域与上半身留在 body
      const key = (cy < legH && Math.abs(cx) > 0.06) ? (cx < 0 ? 'legL' : 'legR') : 'body';
      const pt = parts[key];
      for (let k = 0; k < 9; k++) {
        pt.pos.push(g.pos[o9 + k]);
        if (hasNorm) pt.norm.push(g.norm[o9 + k]);
      }
      if (g.textured) {
        for (let k = 0; k < 6; k++) pt.uv.push(g.uv[t * 6 + k]);
      } else {
        for (let k = 0; k < 9; k++) pt.col.push(g.col[o9 + k]);
      }
    }
    if (parts.body.pos.length) {
      const mesh = new THREE.Mesh(makeGeo(parts.body.pos, parts.body.uv, parts.body.col, parts.body.norm), material);
      mesh.castShadow = true; mesh.receiveShadow = false;
      mesh.name = 'gaitBody_' + gaitIdx;
      proto.add(mesh);
    }
    for (const [key, label] of [['legL', 'L'], ['legR', 'R']]) {
      const pt = parts[key];
      if (!pt.pos.length) continue;
      const pivot = new THREE.Group();
      pivot.name = 'gaitLeg' + label + '_' + gaitIdx;
      pivot.position.y = legH;
      const mesh = new THREE.Mesh(makeGeo(pt.pos, pt.uv, pt.col, pt.norm), material);
      mesh.castShadow = true; mesh.receiveShadow = false;
      mesh.position.y = -legH; // 顶点仍以地面 y=0 建模, 平移回枢轴下方使旋转发生在髋部
      pivot.add(mesh);
      proto.add(pivot);
      gaitIdx++;
    }
  }
  return { proto, height: normH };
}

// ---------------- 运行时生成 ----------------
const RING_GEO = new THREE.TorusGeometry(1, 0.045, 8, 40);
const ringMats = new Map();
function ringMat(color, opacity) {
  const key = color + ':' + opacity;
  let m = ringMats.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    ringMats.set(key, m);
  }
  return m;
}

/** 构建骨骼动画实例: 独立骨架克隆 + 轻量 AnimationMixer (idle/move/attack) */
function buildRigInstance(rigProto, sizeScale) {
  let inst;
  try { inst = cloneSkeleton(rigProto.template); } catch (e) { return null; }
  inst.name = 'rig';
  const pivot = new THREE.Group();
  pivot.rotation.y = rigProto.rotY;
  pivot.scale.setScalar(sizeScale);
  const normG = new THREE.Group();
  normG.scale.setScalar(rigProto.norm.scale);
  normG.position.set(rigProto.norm.x, rigProto.norm.y, rigProto.norm.z);
  normG.add(inst);
  pivot.add(normG);

  const mixer = new THREE.AnimationMixer(inst);
  const actions = {};
  const mk = (key, clip) => {
    if (!clip) return;
    const a = mixer.clipAction(clip);
    if (key === 'attack') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    actions[key] = a;
  };
  mk('idle', rigProto.idle);
  mk('move', rigProto.move);
  mk('attack', rigProto.attack);
  const init = actions.idle || actions.move || actions.attack;
  if (init) { init.reset(); init.setEffectiveWeight(1); init.play(); }
  return { pivot, rigAnim: { mixer, actions, cur: init } };
}

/** 返回已加载模型的外层 Group (scale=1, 内部按 def.radius 缩放); 未加载返回 null */
export function getLoadedEnemyModelMesh(def) {
  const entry = prototypes.get(def.id);
  if (!entry) return null;
  const cfg = ENEMY_MODEL_MAP[def.id] || {};
  const outer = new THREE.Group();
  outer.name = 'enemy_' + def.id;
  const animRoot = new THREE.Group();
  animRoot.name = 'animRoot';
  outer.add(animRoot);
  const sizeScale = (def.radius || 1) * (cfg.scaleMul ?? 1);

  let rigAnim = null;
  if (entry.rig) {
    const built = buildRigInstance(entry.rig, sizeScale);
    if (built) {
      animRoot.add(built.pivot);
      rigAnim = built.rigAnim;
    }
  }
  if (!rigAnim) {
    const inner = entry.proto.clone(true);
    inner.scale.setScalar(sizeScale);
    animRoot.add(inner);
    // 收集烘焙时拆出的左右腿摆动枢轴 (静态有脚模型)
    const legsL = [], legsR = [];
    inner.traverse((o) => {
      if (!o.name) return;
      if (o.name.startsWith('gaitLegL_')) legsL.push(o);
      else if (o.name.startsWith('gaitLegR_')) legsR.push(o);
    });
    if (legsL.length || legsR.length) outer.userData.gaitLegs = { L: legsL, R: legsR };
  }
  outer.userData.animRoot = animRoot;
  outer.userData.rig = rigAnim;
  outer.userData.animSize = sizeScale;
  outer.userData.animHeight = (rigAnim ? (entry.rig.height || entry.height || 1.6) : (entry.height || 1.6)) * sizeScale;

  if (def.behavior === 'boss') {
    const ring = new THREE.Mesh(RING_GEO, ringMat(def.colorA ?? 0xff4030, 0.3));
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar((def.radius || 1) * 1.08);
    ring.position.y = (def.radius || 1) * 0.55;
    ring.userData.ring = true;
    outer.add(ring);
  } else if (def.shield) {
    const ring = new THREE.Mesh(RING_GEO, ringMat(0x4a8cff, 0.36));
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar((def.radius || 1) * 1.28);
    ring.position.y = (def.radius || 1) * 0.85;
    ring.userData.shield = true;
    outer.add(ring);
  }
  return outer;
}

// ---------------- 敌人动画 (骨骼片段 + 全身程序化动作) ----------------
// 统一由 enemies.js 驱动: 移动时切换 walk/run 片段并叠加起伏/倾斜, 攻击时播放一次 attack 片段并前冲/后坐。
const ATK_KINDS = {
  melee:  [0.42, 1.0],
  ranged: [0.4, 0.95],
  windup: [0.55, 0.85],
  charge: [0.5, 1.12],
  slam:   [0.7, 1.2],
  summon: [0.7, 0.75],
  beam:   [0.8, 0.9],
  heavy:  [0.55, 1.1],
};

function ensureAnimState(mesh) {
  let st = mesh.userData.animState;
  if (st) return st;
  let root = mesh.userData.animRoot;
  if (!root) {
    // 兜底: 程序化几何模型没有 animRoot 时, 把模型部件包进动画层 (光环留在外层)
    root = new THREE.Group();
    root.name = 'animRoot';
    for (const c of mesh.children.slice()) {
      if (c.userData && (c.userData.ring || c.userData.shield || c.userData.eliteRing)) continue;
      root.add(c);
    }
    mesh.add(root);
    mesh.userData.animRoot = root;
  }
  st = {
    root, rig: mesh.userData.rig || null,
    size: mesh.userData.animSize || 0.6,
    height: mesh.userData.animHeight || ((mesh.userData.animSize || 0.6) * 1.6),
    legs: mesh.userData.gaitLegs || null,
    phase: Math.random() * TAU, seed: Math.random() * TAU,
    moving: 0, hit: 0, atkT: 0, atkDur: 0.45, atkKind: 'melee', atkScale: 1,
  };
  mesh.userData.animState = st;
  return st;
}

const TAU = Math.PI * 2;

/** 触发一次攻击动作 (骨骼攻击片段 + 程序化前冲/后坐/挤压); kind 见 ATK_KINDS */
export function triggerEnemyAttack(mesh, kind = 'melee') {
  if (!mesh || !mesh.userData) return;
  const st = ensureAnimState(mesh);
  const k = ATK_KINDS[kind] || ATK_KINDS.melee;
  st.atkT = k[0]; st.atkDur = k[0];
  st.atkKind = ATK_KINDS[kind] ? kind : 'melee';
  st.atkScale = k[1];
  const rig = st.rig;
  if (rig && rig.actions && rig.actions.attack) {
    const a = rig.actions.attack;
    const prev = rig.cur;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.setEffectiveTimeScale(1);
    a.setEffectiveWeight(1);
    if (prev !== a) {
      a.fadeIn(0.08);
      if (prev) prev.fadeOut(0.1);
      rig.cur = a;
    }
    a.play();
    const durClip = a.getClip().duration || 0.5;
    a.setEffectiveTimeScale(Math.max(0.75, Math.min(2.4, durClip / Math.max(0.22, k[0]))));
  }
}

// 骨骼混合器每两帧更新一次 (30Hz), 降低大量敌人同屏时的骨骼计算开销
let animFrameNo = 0, animFrameDt = 0, mixerDtOut = 0;
export function beginEnemyFrame(dt) {
  animFrameDt += dt;
  animFrameNo++;
  if ((animFrameNo & 1) === 0) {
    mixerDtOut = Math.min(0.12, animFrameDt);
    animFrameDt = 0;
  } else {
    mixerDtOut = 0;
  }
  return mixerDtOut;
}

/** 每帧更新敌人动画: dt 用于程序化动作, mixerDt 为骨骼片段步长 (0 表示本帧跳过) */
export function updateEnemyAnimation(mesh, dt, moving, speedNorm = 0, flying = false, mixerDt) {
  if (!mesh || !mesh.userData) return;
  const st = ensureAnimState(mesh);
  if (!(dt > 0)) dt = 0;
  const md = mixerDt === undefined ? dt : mixerDt;

  st.moving += ((moving ? 1 : 0) - st.moving) * Math.min(1, dt * 8);
  const mv = st.moving;
  const spdN = Math.max(0, Math.min(1.5, speedNorm || 0));
  st.phase += dt * (1.9 + mv * (4.4 + 4.6 * Math.min(1.2, spdN)));

  let atkP = 0;
  if (st.atkT > 0) {
    st.atkT -= dt;
    atkP = 1 - Math.max(0, st.atkT) / st.atkDur;
    if (st.atkT <= 0) st.atkT = 0;
  }
  atkP = Math.max(0, Math.min(1, atkP));

  const hasSkel = !!(st.rig && st.rig.mixer);
  const hasDistinctMove = !!(st.rig && st.rig.actions && st.rig.actions.move && st.rig.actions.move !== st.rig.actions.idle);
  const amp = st.size;
  const hAmp = Math.max(0.45, st.height || 1.2);
  const procMul = hasSkel ? (hasDistinctMove ? 0.72 : 1.15) : 1.35;

  // 受击脉冲: 一次性衰减, 只作用在 animRoot 上 (最大约 +8%), 绝不改变外层精英体型
  const hitPulse = mesh.userData.hitPulse || 0;
  if (hitPulse > 0) { st.hit = Math.min(1.4, Math.max(st.hit, hitPulse)); mesh.userData.hitPulse = 0; }
  st.hit = Math.max(0, st.hit - dt * 6.5);
  const hitK = 1 + st.hit * 0.06;

  let px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1;

  if (flying) {
    py = Math.sin(st.phase * 0.9 + st.seed) * 0.075 * hAmp * (0.35 + 0.65 * mv) * procMul;
    rz = Math.sin(st.phase * 0.8 + st.seed) * 0.12 * mv * procMul;
    rx = Math.cos(st.phase * 0.7 + st.seed) * 0.06 * mv * procMul;
  } else {
    py = Math.abs(Math.sin(st.phase)) * 0.055 * hAmp * mv * procMul;
    rz = Math.sin(st.phase) * 0.09 * mv * procMul;
    rx = Math.max(0, Math.sin(st.phase)) * 0.035 * mv * procMul;
    // 有骨骼但只有 Idle (没有独立走/跑片段) 的模型: 用更明显的跳步起伏表现移动
    if (hasSkel && !hasDistinctMove && mv > 0.01) py += Math.abs(Math.sin(st.phase)) * 0.07 * hAmp * mv;
    const br = Math.sin(st.phase * 0.9 + st.seed) * (1 - mv * 0.7);
    sy *= 1 + br * 0.02;
    sx *= 1 - br * 0.01;
    sz *= 1 - br * 0.01;
  }
  rx += 0.09 * mv * procMul;
  if (mv > 0.01) {
    const sq = Math.sin(st.phase * 2) * 0.03 * mv;
    sy *= 1 + sq;
    sx *= 1 - sq * 0.5;
    sz *= 1 - sq * 0.5;
  }

  if (atkP > 0) {
    const env = Math.sin(atkP * Math.PI);
    const k = st.atkKind;
    if (k === 'ranged' || k === 'beam') {
      pz -= 0.16 * amp * env * st.atkScale;
      rx -= 0.08 * env;
      sy *= 1 + 0.06 * env;
      sx *= 1 + 0.04 * env;
    } else if (k === 'summon' || k === 'slam') {
      sx *= 1 + 0.08 * env; sz *= 1 + 0.08 * env; sy *= 1 - 0.1 * env;
    } else if (k === 'windup') {
      sx *= 1 + 0.07 * env; sz *= 1 + 0.07 * env; sy *= 1 - 0.11 * env;
      rx -= 0.14 * env;
      rz += Math.sin(atkP * 35 + st.seed) * 0.025 * env;
    } else {
      pz += 0.3 * amp * env * st.atkScale * procMul;
      rx += 0.14 * env;
      sz *= 1 + 0.1 * env; sx *= 1 - 0.05 * env; sy *= 1 - 0.05 * env;
    }
  }

  sx *= hitK; sy *= hitK; sz *= hitK;
  st.root.position.set(px, py, pz);
  st.root.rotation.set(rx, ry, rz);
  st.root.scale.set(sx, sy, sz);

  // 静态模型步态: 左右腿枢轴交替绕髋部前后摆动 (移动时脚真正迈步, 不再整体平移)
  if (st.legs) {
    if (!flying && mv > 0.01) {
      const stride = Math.sin(st.phase) * 0.65 * mv * (0.55 + 0.45 * Math.min(1, spdN));
      for (const p of st.legs.L) p.rotation.x = stride;
      for (const p of st.legs.R) p.rotation.x = -stride;
    } else {
      for (const p of st.legs.L) p.rotation.x = 0;
      for (const p of st.legs.R) p.rotation.x = 0;
    }
  }

  if (hasSkel) {
    const rig = st.rig;
    if (st.atkT > 0 && rig.actions.attack) {
      if (rig.cur !== rig.actions.attack) {
        const a = rig.actions.attack;
        const prev = rig.cur;
        a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
        a.setEffectiveWeight(1); a.fadeIn(0.08); a.play();
        if (prev && prev !== a) prev.fadeOut(0.1);
        rig.cur = a;
        const durClip = a.getClip().duration || 0.5;
        a.setEffectiveTimeScale(Math.max(0.75, Math.min(2.4, durClip / Math.max(0.22, st.atkDur))));
      }
    } else {
      const moveA = rig.actions.move;
      const idleA = rig.actions.idle;
      const wantMove = mv > 0.22 && moveA;
      const next = wantMove ? moveA : (idleA || moveA || rig.actions.attack);
      if (next && rig.cur !== next) {
        const prev = rig.cur;
        next.reset();
        next.setLoop(THREE.LoopRepeat, Infinity);
        next.clampWhenFinished = false;
        next.setEffectiveTimeScale(1);
        next.setEffectiveWeight(1);
        next.fadeIn(0.18);
        next.play();
        if (prev && prev !== next) prev.fadeOut(0.18);
        rig.cur = next;
      }
      // 移动片段播放速度跟随实际移速 (慢走/冲刺时步频同步)
      if (rig.cur === moveA && moveA !== idleA) {
        rig.cur.setEffectiveTimeScale(0.8 + 0.55 * Math.min(1, spdN));
      }
    }
    if (md > 0) rig.mixer.update(md);
  }
}

export function isEnemyModelLoaded(id) { return prototypes.has(id); }
export function enemyModelStats() {
  let rigged = 0;
  for (const p of prototypes.values()) if (p.rig) rigged++;
  return { loaded: prototypes.size, total: Object.keys(ENEMY_MODEL_MAP).length, rigged };
}

/** 预加载全部敌人与 BOSS 模型 (4 并发); 单个失败自动回退到程序化模型 */
export function preloadEnemyModels(onProgress) {
  if (_preloadPromise) return _preloadPromise;
  _preloadPromise = new Promise((resolve) => {
    const loader = new GLTFLoader();
    try {
      const draco = new DRACOLoader();
      draco.setDecoderPath('./draco/');
      loader.setDRACOLoader(draco);
    } catch (e) { console.warn('[enemyModels] Draco 初始化失败:', e); }
    const entries = Object.entries(ENEMY_MODEL_MAP);
    const total = entries.length;
    let next = 0, done = 0, finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (onProgress) { try { onProgress(done, total); } catch (e) {} }
      resolve();
    };
    const report = () => { if (onProgress) { try { onProgress(done, total); } catch (e) {} } };
    const worker = async () => {
      while (true) {
        const i = next++;
        if (i >= entries.length) return;
        const [id, cfg] = entries[i];
        const def = defById.get(id);
        try {
          const gltf = await loader.loadAsync('./' + cfg.file);
          const entry = def ? bakeEnemyGLTF(gltf, def, cfg) : null;
          // 带骨骼动画的模型额外保留一套可播放 idle/move/attack 的运行时骨架
          if (entry && def && gltf.animations && gltf.animations.length) {
            try {
              const rig = buildRigGLTF(gltf, def, cfg);
              if (rig) entry.rig = rig;
            } catch (e) { console.warn('[enemyModels] 骨骼动画构建失败, 使用静态模型:', id, e && e.message || e); }
          }
          if (entry) prototypes.set(id, entry);
          else console.warn('[enemyModels] 模型烘焙为空:', id, cfg.file);
        } catch (e) {
          console.warn('[enemyModels] 模型加载失败, 回退程序化模型:', id, cfg.file, e && e.message || e);
        }
        done++;
        report();
      }
    };
    Promise.all(Array.from({ length: 4 }, worker)).then(finish).catch((e) => {
      console.warn('[enemyModels] preload error:', e);
      finish();
    });
  });
  return _preloadPromise;
}
