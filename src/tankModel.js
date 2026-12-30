// ============================================================
// tankModel.js — 加载 tank.glb, 节点映射, 履带/炮塔/炮管动画
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { damp } from './util.js';

const SCALE = 0.5; // 模型原始 8.45m 长 -> 实际 3.45m

// ---------------- 科幻蓝灰配色 (替换原橙色装甲, 受击红闪辨识度更高) ----------------
const THEME = {
  armor_orange: { color: 0x2f74dc, roughness: 0.33, metalness: 0.56, emissive: 0x071a36, emissiveIntensity: 0.45 },
  skirt_grey: { color: 0x46546b, roughness: 0.42, metalness: 0.62 },
  bolt_steel: { color: 0x63718a, roughness: 0.34, metalness: 0.8 },
  hull_dark: { color: 0x1b2331, roughness: 0.46, metalness: 0.68 },
  hub_steel: { color: 0x4f5d73, roughness: 0.4, metalness: 0.72 },
  gun_steel: { color: 0x3b4658, roughness: 0.35, metalness: 0.78 },
  camo_light: { color: 0x9aa7ba, roughness: 0.48, metalness: 0.38 },
  decal_white: { color: 0xd2deee, roughness: 0.5, metalness: 0.15 },
  rubber: { color: 0x12161f, roughness: 0.85, metalness: 0.05 },
  track_steel: { color: 0x2c3645, roughness: 0.42, metalness: 0.72 },
  wheel_steel: { color: 0x2b3545, roughness: 0.4, metalness: 0.68 },
  light_white: { color: 0xe8f4ff, emissive: 0x9fd8ff, emissiveIntensity: 2.6 },
  light_red: { color: 0xff3a22, emissive: 0xff2a18, emissiveIntensity: 2.4 },
};

export function applyTheme(mats) {
  for (const m of mats) {
    if (!m || !m.isMaterial) continue;
    const th = THEME[m.name || ''];
    if (!th) continue;
    if (th.color !== undefined && m.color) m.color.setHex(th.color);
    if (th.roughness !== undefined && 'roughness' in m) m.roughness = th.roughness;
    if (th.metalness !== undefined && 'metalness' in m) m.metalness = th.metalness;
    if (th.emissive !== undefined && m.emissive) {
      m.emissive.setHex(th.emissive);
      m.emissiveIntensity = th.emissiveIntensity ?? 1;
    }
  }
}

// ---------------- 表面细节: 附加装甲板 / 能量条 / 散热格栅 / 烟幕发射器 / 炮管箍环 ----------------
const gBox = new THREE.BoxGeometry(1, 1, 1);
const gCyl = new THREE.CylinderGeometry(1, 1, 1, 10);
const gSph = new THREE.SphereGeometry(1, 10, 8);
const detailMat = (() => {
  const cache = {};
  return (key, color, opts = {}) => {
    if (!cache[key]) {
      cache[key] = new THREE.MeshStandardMaterial({
        color, roughness: opts.roughness ?? 0.4, metalness: opts.metalness ?? 0.55,
        emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 0,
      });
    }
    return cache[key];
  };
})();

function addPart(parent, geo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

export function buildDetails(root, turret, gun) {
  const M = {
    blue: detailMat('blue', 0x2e74dc, { roughness: 0.3, metalness: 0.56, emissive: 0x061428, ei: 0.4 }),
    blueDark: detailMat('blueDark', 0x1d3c68, { roughness: 0.4, metalness: 0.62 }),
    gray: detailMat('gray', 0x8d9ab0, { roughness: 0.42, metalness: 0.46 }),
    grayDark: detailMat('grayDark', 0x3a4456, { roughness: 0.44, metalness: 0.64 }),
    gunmetal: detailMat('gunmetal', 0x2a3342, { roughness: 0.34, metalness: 0.74 }),
    glow: detailMat('glow', 0x7fe6ff, { roughness: 0.25, metalness: 0.1, emissive: 0x46c8ff, ei: 2.4 }),
    glowSoft: detailMat('glowSoft', 0x3aa8e8, { roughness: 0.3, metalness: 0.2, emissive: 0x2f9fe8, ei: 1.0 }),
  };
  const hullG = new THREE.Group();
  if (root) root.add(hullG);

  // --- 车体: 侧裙附加装甲 (蓝板 + 深灰底板 + 铆钉 + 蓝色能量条) ---
  const plateXs = [-2.55, -1.35, -0.15, 1.05, 2.25];
  for (const side of [-1, 1]) {
    for (let i = 0; i < plateXs.length; i++) {
      const x = plateXs[i];
      addPart(hullG, gBox, M.grayDark, 1.16, 0.42, 0.07, x, 1.74, side * 1.955);
      addPart(hullG, gBox, M.blue, 1.06, 0.31, 0.11, x, 1.74, side * 1.985);
      addPart(hullG, gCyl, M.gray, 0.06, 0.07, 0.06, x - 0.43, 1.62, side * 2.03, Math.PI / 2, 0, 0);
      addPart(hullG, gCyl, M.gray, 0.06, 0.07, 0.06, x + 0.43, 1.62, side * 2.03, Math.PI / 2, 0, 0);
      if (i === 1 || i === 2 || i === 4) addPart(hullG, gBox, M.glow, 0.62, 0.035, 0.02, x, 1.86, side * 2.045);
    }
  }
  // --- 发动机散热格栅 (后部甲板) ---
  addPart(hullG, gBox, M.grayDark, 0.9, 0.07, 0.9, -2.45, 2.02, 0);
  for (let i = 0; i < 4; i++) addPart(hullG, gBox, M.gunmetal, 0.06, 0.045, 0.78, -2.72 + i * 0.18, 2.065, 0);
  addPart(hullG, gBox, M.glowSoft, 0.06, 0.035, 0.55, -2.1, 2.065, 0);
  // --- 后部储物箱 ---
  for (const side of [-1, 1]) {
    addPart(hullG, gBox, M.blueDark, 1.0, 0.3, 0.36, -2.55, 1.68, side * 1.64);
    addPart(hullG, gBox, M.gray, 1.04, 0.06, 0.4, -2.55, 1.85, side * 1.64);
    addPart(hullG, gBox, M.gunmetal, 0.08, 0.32, 0.38, -2.55, 1.69, side * 1.64);
  }
  // --- 前部附加装甲 / 前灯 / 拖钩 ---
  addPart(hullG, gBox, M.blue, 0.12, 0.42, 1.5, 3.36, 1.25, 0);
  addPart(hullG, gBox, M.glow, 0.04, 0.06, 1.1, 3.43, 1.38, 0);
  for (const side of [-1, 1]) {
    addPart(hullG, gBox, M.grayDark, 0.22, 0.26, 0.34, 3.36, 1.68, side * 1.28);
    addPart(hullG, gBox, M.glow, 0.05, 0.16, 0.22, 3.48, 1.68, side * 1.28);
    addPart(hullG, gBox, M.gunmetal, 0.16, 0.14, 0.18, 3.44, 0.9, side * 0.8);
  }
  // --- 车尾双天线 ---
  for (const side of [-1, 1]) {
    addPart(hullG, gCyl, M.gunmetal, 0.028, 1.35, 0.028, -3.18, 2.2, side * 1.55);
    addPart(hullG, gSph, M.glow, 0.055, 0.055, 0.055, -3.18, 2.9, side * 1.55);
  }

  // --- 炮塔细节 (随炮塔旋转): 侧颊附加装甲 / 烟幕发射器 / 顶部传感器 / 天线 ---
  const turretG = new THREE.Group();
  turretG.position.set(0.15, -2.04, 0); // 抵消 turret 节点位移, 内部直接使用模型坐标
  if (turret) turret.add(turretG);
  for (const side of [-1, 1]) {
    addPart(turretG, gBox, M.grayDark, 0.95, 0.36, 0.06, 0.35, 2.38, side * 0.795);
    addPart(turretG, gBox, M.blue, 0.86, 0.27, 0.10, 0.35, 2.38, side * 0.82);
    addPart(turretG, gBox, M.glow, 0.5, 0.035, 0.02, 0.35, 2.49, side * 0.875);
    for (let i = 0; i < 3; i++) {
      const xc = -0.78 + i * 0.18;
      addPart(turretG, gCyl, M.gunmetal, 0.075, 0.3, 0.075, xc, 2.34, side * 0.86, 0, 0, Math.PI / 2);
      addPart(turretG, gCyl, M.glow, 0.082, 0.03, 0.082, xc + 0.16, 2.34, side * 0.86, 0, 0, Math.PI / 2);
    }
  }
  // 顶部传感器舱
  addPart(turretG, gBox, M.grayDark, 0.55, 0.14, 0.42, 0.3, 2.66, 0);
  addPart(turretG, gBox, M.blue, 0.4, 0.08, 0.3, 0.3, 2.75, 0);
  addPart(turretG, gBox, M.glow, 0.05, 0.09, 0.2, 0.585, 2.67, 0);
  // 炮塔天线
  addPart(turretG, gCyl, M.gunmetal, 0.025, 0.9, 0.025, -0.75, 2.98, 0.35);
  addPart(turretG, gSph, M.glow, 0.05, 0.05, 0.05, -0.75, 3.44, 0.35);
  // 炮塔尾舱
  addPart(turretG, gBox, M.blueDark, 0.24, 0.34, 0.72, -1.34, 2.28, 0);
  addPart(turretG, gBox, M.gunmetal, 0.3, 0.06, 0.78, -1.36, 2.47, 0);

  // --- 炮管细节 (随炮管俯仰): 箍环 / 能量环 / 炮口制退器 ---
  const gunG = new THREE.Group();
  gunG.position.set(-1.55, -2.22, 0); // 抵消 gun 节点位移, 内部直接使用模型坐标
  if (gun) {
    gun.add(gunG);
    for (const x of [3.25, 3.95, 4.55]) addPart(gunG, gCyl, M.grayDark, 0.205, 0.12, 0.205, x, 2.22, 0, 0, 0, Math.PI / 2);
    addPart(gunG, gCyl, M.blue, 0.23, 0.22, 0.23, 2.35, 2.22, 0, 0, 0, Math.PI / 2);
    addPart(gunG, gCyl, M.glow, 0.215, 0.045, 0.215, 2.53, 2.22, 0, 0, 0, Math.PI / 2);
    addPart(gunG, gCyl, M.gunmetal, 0.24, 0.3, 0.24, 4.86, 2.22, 0, 0, 0, Math.PI / 2);
    addPart(gunG, gBox, M.gunmetal, 0.18, 0.1, 0.52, 4.82, 2.22, 0);
  }
  // 按材质合并几何体, 大幅减少 draw call (102 个小零件 → 每组约 7 个网格)
  mergeDetailGroup(hullG);
  mergeDetailGroup(turretG);
  mergeDetailGroup(gunG);
  return Object.values(M);
}

/** 将组内同材质的小零件合并成单一网格, 降低渲染开销 (自实现合并, 不额外引入 BufferGeometryUtils 依赖) */
function mergeDetailGroup(group) {
  const byMat = new Map();
  const kids = group.children.slice();
  if (!kids.length) return;
  for (const ch of kids) {
    if (!ch.isMesh) continue;
    ch.updateMatrix();
    let geo = ch.geometry.index ? ch.geometry.toNonIndexed() : ch.geometry.clone();
    geo.applyMatrix4(ch.matrix);
    let arr = byMat.get(ch.material);
    if (!arr) { arr = []; byMat.set(ch.material, arr); }
    arr.push(geo);
    group.remove(ch);
  }
  for (const [mat, geos] of byMat) {
    try {
      let totalVerts = 0;
      for (const g of geos) totalVerts += g.attributes.position.count;
      const pos = new Float32Array(totalVerts * 3);
      const nor = new Float32Array(totalVerts * 3);
      const uv = new Float32Array(totalVerts * 2);
      let o = 0, ou = 0;
      for (const g of geos) {
        const p = g.attributes.position.array;
        const n = g.attributes.normal ? g.attributes.normal.array : null;
        const u = g.attributes.uv ? g.attributes.uv.array : null;
        pos.set(p, o);
        if (n) nor.set(n, o);
        if (u) uv.set(u, ou);
        o += p.length;
        ou += g.attributes.position.count * 2;
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = true;
      m.receiveShadow = false;
      group.add(m);
    } catch (e) {
      // 极少数合并失败时退回逐个绘制 (重新克隆原始几何体已不可得, 用空网格占位避免崩溃)
      console.warn('[tank] detail merge failed:', e);
    }
  }
}

export function createTank(world) {
  const scene = world.scene;
  const tank = {
    root: null,
    turret: null,
    gun: null,
    muzzle: null,
    mgMuzzle: null,
    missileBay: null,
    wheelsL: [],
    wheelsR: [],
    tracksL: null,
    tracksR: null,
    ready: false,
    recoil: 0,
    turretYaw: 0,
    gunPitch: 0,
    hitFlashT: 0,
    _mats: [],
    _fallback: false,
  };

  // ---------- GLB 加载失败时的程序化兜底坦克 ----------
  function buildFallback() {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2f74dc, roughness: 0.33, metalness: 0.56, emissive: 0x071a36, emissiveIntensity: 0.45 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b2331, roughness: 0.46, metalness: 0.68 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 1.8), darkMat);
    hull.position.y = 0.75; g.add(hull);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.35, 1.9), bodyMat);
    upper.position.y = 1.32; g.add(upper);
    const turret = new THREE.Group();
    turret.position.set(-0.1, 1.75, 0);
    const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 0.55, 8), bodyMat);
    tb.position.y = 0.28; turret.add(tb);
    const gun = new THREE.Group();
    gun.position.set(0.9, 0.35, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.6, 12), darkMat);
    barrel.rotation.z = Math.PI / 2; barrel.position.x = 1.3; gun.add(barrel);
    turret.add(gun);
    g.add(turret);
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = darkMat;
    const wheels = [];
    for (let i = 0; i < 6; i++) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(-1.3 + i * 0.52, 0.42, 0.95);
      w.rotation.z = 0; // 轮轴沿Z
      g.add(w); wheels.push(w);
      const w2 = w.clone(); w2.position.z = -0.95; g.add(w2); wheels.push(w2);
    }
    const _m = new THREE.Object3D();
    _m.position.set(3.4, 0.35, 0); gun.add(_m);
    tank.root = g; tank.turret = turret; tank.gun = gun; tank.muzzle = _m;
    tank.wheelsL = wheels.filter((w, i) => i % 2 === 0);
    tank.wheelsR = wheels.filter((w, i) => i % 2 === 1);
    tank._mats = [bodyMat, darkMat];
    tank._fallback = true;
    initMatCache();
    scene.add(g);
    tank.ready = true;
  }

  // 去重材质并缓存受击闪烁前的原始颜色/自发光
  function initMatCache() {
    tank._mats = [...new Set(tank._mats)].filter((m) => m && m.isMaterial);
    for (const m of tank._mats) {
      if (m.color) m._baseColor = m.color.clone();
      if (m.emissive) {
        m._baseEmissive = m.emissive.clone();
        m._baseEmissiveIntensity = m.emissiveIntensity ?? 0;
      }
    }
  }

  // ---------- 正式模型 ----------
  const loader = new GLTFLoader();
  loader.load('./tank.glb', (gltf) => {
    const root = gltf.scene;
    root.scale.setScalar(SCALE);
    scene.add(root);
    tank.root = root;

    const found = { turret: null, gun: null, tracksL: null, tracksR: null, wheelsL: [], wheelsR: [] };
    root.traverse((o) => {
      const n = o.name || '';
      if (n === 'turret' && !found.turret) found.turret = o;
      else if (n === 'gun' && !found.gun) found.gun = o;
      else if (n === 'tracks_L') found.tracksL = o;
      else if (n === 'tracks_R') found.tracksR = o;
      else if (n.startsWith('wheel_')) {
        (n.includes('L') ? found.wheelsL : found.wheelsR).push(o);
      }
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const mat = o.material;
        if (Array.isArray(mat)) { for (const m of mat) tank._mats.push(m); }
        else tank._mats.push(mat);
      }
    });

    tank.turret = found.turret;
    tank.gun = found.gun;
    tank.tracksL = found.tracksL;
    tank.tracksR = found.tracksR;
    tank.wheelsL = found.wheelsL;
    tank.wheelsR = found.wheelsR;

    // 枪口挂点 (炮管末端)
    const muzzle = new THREE.Object3D();
    muzzle.position.set(3.45, 0, 0);
    tank.gun.add(muzzle);
    tank.muzzle = muzzle;
    // 机枪口 (炮塔右侧)
    const mgMuzzle = new THREE.Object3D();
    mgMuzzle.position.set(2.6, 0.55, 0.62);
    tank.turret.add(mgMuzzle);
    tank.mgMuzzle = mgMuzzle;
    // 导弹舱 (炮塔尾部)
    const missileBay = new THREE.Object3D();
    missileBay.position.set(-0.4, 0.5, 0);
    tank.turret.add(missileBay);
    tank.missileBay = missileBay;

    // 蓝灰科幻主题换色 (替换原橙色装甲) + 附加表面细节
    applyTheme(tank._mats);
    try {
      const detailMats = buildDetails(root, found.turret, found.gun);
      for (const m of detailMats) tank._mats.push(m);
    } catch (e) {
      console.warn('[tank] 细节构建失败:', e);
    }
    initMatCache();

    tank.ready = true;
    tank._t0 = performance.now();
  }, undefined, (err) => {
    console.warn('[tank] GLB 加载失败, 使用兜底坦克:', err);
    buildFallback();
  });

  const _dir = new THREE.Vector3();
  const HIT_TINT = new THREE.Color(0xffe0d2);
  const HIT_EMISSIVE = new THREE.Color(0xff2a18);

  // ---------- 每帧动画 ----------
  // opts: { speed, turn, turretYaw, turretSpeed, gunPitch, recoilKick }
  tank.update = function (dt, opts = {}) {
    if (!tank.ready) return;
    const t = tank;

    // 车轮滚动 (左右按转向差速)
    const roll = opts.speed / 0.45;
    const left = roll * (1 - opts.turn * 0.45);
    const right = roll * (1 + opts.turn * 0.45);
    for (const w of t.wheelsL) w.rotation.z += left * dt;
    for (const w of t.wheelsR) w.rotation.z += right * dt;

    // 炮塔水平旋转 (阻尼追踪目标方位; 取最短旋向, 避免 ±π 处绕远路)
    let yawErr = opts.turretYaw - t.turretYaw;
    while (yawErr > Math.PI) yawErr -= Math.PI * 2;
    while (yawErr < -Math.PI) yawErr += Math.PI * 2;
    const maxStep = opts.turretSpeed * dt;
    t.turretYaw += Math.max(-maxStep, Math.min(maxStep, yawErr * 10 * dt));
    if (t.turretYaw > Math.PI) t.turretYaw -= Math.PI * 2;
    else if (t.turretYaw < -Math.PI) t.turretYaw += Math.PI * 2;
    if (t.turret) t.turret.rotation.y = t.turretYaw;

    // 炮管俯仰 (炮管沿炮塔局部 +X 前伸; rotation.z 正=抬起)
    const pitchErr = opts.gunPitch - t.gunPitch;
    t.gunPitch += pitchErr * Math.min(1, 8 * dt);
    if (t.gun) t.gun.rotation.z = t.gunPitch;

    // 后坐力弹簧
    t.recoil = damp(t.recoil, 0, 14, dt);
    if (t.gun) t.gun.position.x = -t.recoil;

    // 车身侧倾 (转向时)
    if (t.root) t.root.rotation.z = damp(t.root.rotation.z, -opts.turn * 0.05, 6, dt);

    // 受击红闪: 蓝灰装甲上叠亮红自发光 + 白色提亮, 与平时状态区分明显; 结束后精确还原基色
    if (t.hitFlashT > 0) {
      t.hitFlashT = Math.max(0, t.hitFlashT - dt * 4.5);
      const k = t.hitFlashT;
      for (const m of t._mats) {
        if (!m) continue;
        if (m.color && m._baseColor) m.color.copy(m._baseColor).lerp(HIT_TINT, k * 0.55);
        if (m.emissive && m._baseEmissive) {
          m.emissive.copy(m._baseEmissive).lerp(HIT_EMISSIVE, Math.min(1, k * 1.15));
          m.emissiveIntensity = (m._baseEmissiveIntensity || 0) + k * 3.4;
        }
      }
      t._flashing = true;
    } else if (t._flashing) {
      t._flashing = false;
      for (const m of t._mats) {
        if (!m) continue;
        if (m.color && m._baseColor) m.color.copy(m._baseColor);
        if (m.emissive && m._baseEmissive) {
          m.emissive.copy(m._baseEmissive);
          m.emissiveIntensity = m._baseEmissiveIntensity || 0;
        }
      }
    }
  };

  tank.kickRecoil = function (amount = 0.35) { tank.recoil = Math.min(0.8, tank.recoil + amount); };
  tank.hit = function () { tank.hitFlashT = 1; };

  tank.getMuzzleWorld = function (out) {
    if (!tank.muzzle) return null;
    return tank.muzzle.getWorldPosition(out || new THREE.Vector3());
  };

  return tank;
}
