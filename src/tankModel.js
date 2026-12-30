// ============================================================
// tankModel.js — 加载 tank.glb, 节点映射, 履带/炮塔/炮管动画
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { damp } from './util.js';

const SCALE = 0.5; // 模型原始 8.45m 长 -> 实际 3.45m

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
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff8a1e, roughness: 0.4, metalness: 0.3 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.5, metalness: 0.6 });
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
    scene.add(g);
    tank.ready = true;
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

    // 材质增强: 灯光类自发光
    for (const m of tank._mats) {
      if (!m || !m.isMaterial) continue;
      const name = m.name || '';
      if (name === 'light_white') { m.emissive = new THREE.Color(0xffe9c0); m.emissiveIntensity = 2.6; }
      else if (name === 'light_red') { m.emissive = new THREE.Color(0xff3020); m.emissiveIntensity = 2.2; }
      else if (name === 'armor_orange') { m.color && m.color.multiplyScalar(1.12); }
    }

    tank.ready = true;
    tank._t0 = performance.now();
  }, undefined, (err) => {
    console.warn('[tank] GLB 加载失败, 使用兜底坦克:', err);
    buildFallback();
  });

  const _dir = new THREE.Vector3();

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

    // 受击红色脉冲
    if (t.hitFlashT > 0) {
      t.hitFlashT = Math.max(0, t.hitFlashT - dt * 4);
      const k = t.hitFlashT;
      for (const m of t._mats) {
        if (m && m.emissive) {
          if (!m._baseEmissive) m._baseEmissive = m.emissiveIntensity ?? 0;
          m.emissiveIntensity = m._baseEmissive + k * 2.2;
          m.emissive && m.emissive.setRGB(0.9 * k + m.emissive.r * (1 - k), m.emissive.g * (1 - k), m.emissive.b * (1 - k));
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
