// ============================================================
// world.js — 渲染器 / 场景 / 灯光 / 地面 / postprocessing 特效链
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { clamp, damp, lerp, rand } from './util.js';
import { BIOMES, biomeAt } from './biomes.js';

// -------------------- 视角预设 --------------------
// 所有视角共用同一跟随逻辑, 只混合相机偏移/注视点/FOV
const VIEWS = [
  { id: 'tactical', name: '战术视角', sub: 'TACTICAL VIEW', posY: 21, posZ: 15.5, lookY: 0.9, lookZ: -2.2, fov: 50 },
  { id: 'top', name: '俯视角', sub: 'TOP-DOWN VIEW', posY: 38, posZ: 1.2, lookY: 0, lookZ: 0, fov: 48 },
];

// -------------------- 地面着色器 --------------------
const GROUND_VERT = /* glsl */`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// 逐像素按世界坐标计算生态区 (与 biomes.js 的 JS 判定同一份规则):
// 中心废土圆盘 + 四象限大区块, 因此站在分界线上能同时看到两块地形拼在一起。
const GROUND_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld;
uniform float uTime;
uniform vec3 uPlayer;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uAccent;
// 五大生态区配色 (显式 uniform, 避免 GLSL ES 1.0 动态索引数组的兼容问题):
// 0 废土 / 1 熔岩 / 2 晶簇 / 3 机械 / 4 虫巢
uniform vec3 uB0; uniform vec3 uA0;
uniform vec3 uB1; uniform vec3 uA1;
uniform vec3 uB2; uniform vec3 uA2;
uniform vec3 uB3; uniform vec3 uA3;
uniform vec3 uB4; uniform vec3 uA4;

float hash21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1, 0)), c = hash21(i + vec2(0, 1)), d = hash21(i + vec2(1, 1));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float gridLine(vec2 p, float cell, float width) {
  vec2 g = abs(fract(p / cell - 0.5) - 0.5) / fwidth(p / cell);
  return 1.0 - min(min(g.x, g.y) / width, 1.0);
}

// 返回世界坐标所属生态区索引 (0..4), 与 biomes.js 的 biomeAt() 保持一致
float biomeIndexAt(vec2 p) {
  float r = length(p);
  float ang = atan(p.y, p.x);
  float edge = 116.0 + sin(ang * 3.0) * 10.0;   // 中心废土圆盘的波浪边缘
  if (r < edge) return 0.0;
  float qx = p.x + sin(p.y * 0.021) * 9.0;       // 象限边界的正弦扰动
  float qz = p.y + sin(p.x * 0.019) * 9.0;
  if (qz >= 0.0) return qx >= 0.0 ? 1.0 : 4.0;   // +x+z 熔岩 | -x+z 虫巢
  return qx >= 0.0 ? 2.0 : 3.0;                  // +x-z 晶簇 | -x-z 机械
}

void main() {
  vec2 p = vWorld.xz;
  float bi = biomeIndexAt(p);
  vec3 baseC; vec3 accentC;
  if (bi < 0.5)      { baseC = uB0; accentC = uA0; }
  else if (bi < 1.5) { baseC = uB1; accentC = uA1; }
  else if (bi < 2.5) { baseC = uB2; accentC = uA2; }
  else if (bi < 3.5) { baseC = uB3; accentC = uA3; }
  else               { baseC = uB4; accentC = uA4; }

  float cellN = hash21(floor(p / 16.0));
  baseC += (baseC * 0.45 + accentC * 0.03) * (cellN - 0.5) * 2.0;
  float n = noise2(p * 0.16) * 0.6 + noise2(p * 0.55) * 0.4;
  baseC += vec3(0.028, 0.034, 0.042) * n;

  float minor = gridLine(p, 2.0, 1.2);
  float major = gridLine(p, 10.0, 1.6);
  baseC += accentC * minor * 0.13;
  baseC += accentC * major * 0.34;

  vec2 g10 = abs(fract(p / 10.0 - 0.5) - 0.5);
  float node = smoothstep(0.06, 0.0, max(g10.x, g10.y));
  baseC += (accentC * 1.25 + vec3(0.14)) * node * 0.22;

  // 生态区分界线: 两侧索引不同的像素勾一条微光描边, 直观呈现拼图边界
  float biR = biomeIndexAt(p + vec2(1.5, 0.0));
  float biU = biomeIndexAt(p + vec2(0.0, 1.5));
  if (biR != bi || biU != bi) {
    baseC += accentC * 0.30 + vec3(0.04, 0.06, 0.08);
  }

  float d = length(p - uPlayer.xz);
  float ring = smoothstep(0.08, 0.0, abs(fract(d / 8.0) - 0.5) * 8.0);
  float ringFade = smoothstep(22.0, 4.0, d);
  baseC += uAccent * ring * ringFade * 0.10;
  float glow = smoothstep(9.0, 0.0, d);
  baseC += uAccent * glow * 0.35;

  float fogF = 1.0 - exp(-pow(length(cameraPosition - vWorld) * uFogDensity, 2.0));
  vec3 col = mix(baseC, uFogColor, fogF);
  gl_FragColor = vec4(col, 1.0);
}`;

// -------------------- FinalFX: 受击红边 / 低血量脉动 / 闪白 / 噪点 --------------------
const FinalFXShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uLowHp: { value: 0 },
    uFlash: { value: 0 },
    uRed: { value: 0 },
  },
  vertexShader: `varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uLowHp, uFlash, uRed;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      float edge = smoothstep(0.05, 0.55, r2 * 1.9);
      // 轻微径向色散 (屏幕边缘更明显)
      float ca = 0.0022 * edge;
      vec2 off = c * ca;
      vec4 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      col.a = 1.0;
      // 暗角, 把视线聚拢到画面中心
      col.rgb *= mix(1.0, 0.74, smoothstep(0.10, 0.78, r2 * 1.9));
      col.rgb += vec3(0.85, 0.05, 0.03) * uRed * edge * 1.6;
      col.rgb += vec3(0.55, 0.05, 0.03) * uLowHp * edge * (0.5 + 0.5 * sin(uTime * 5.5));
      col.rgb += vec3(1.0, 0.94, 0.8) * uFlash * 0.45;
      float n = fract(sin(dot(vUv * vec2(1234.5, 987.6) + uTime * 41.7, vec2(12.9898, 78.233))) * 43758.5453);
      col.rgb += (n - 0.5) * 0.022;
      gl_FragColor = col;
    }`,
};

export function createWorld(canvas) {
  const _v = new THREE.Vector3();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // 生态区配色 (平滑过渡): 初始为 0 号生态区「废土荒原」
  // 地表基色已改为着色器逐像素取各区颜色, 这里只保留雾/尘埃/强调色的氛围过渡
  const BIOME0 = BIOMES[0];
  const _curAccent = new THREE.Color().setRGB(...BIOME0.accent);
  const _curFog = new THREE.Color(BIOME0.fog);
  const _curDust = new THREE.Color(BIOME0.dust);
  const _tgtAccent = _curAccent.clone();
  const _tgtFog = _curFog.clone();
  const _tgtDust = _curDust.clone();
  let curBiome = BIOME0;

  const scene = new THREE.Scene();
  scene.background = _curFog;
  scene.fog = new THREE.FogExp2(BIOME0.fog, 0.0095);
  scene.fog.color = _curFog;

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 420);
  camera.position.set(0, 21, 15.5);

  // ---------------- 灯光 ----------------
  const hemi = new THREE.HemisphereLight(0x8fb0ff, 0x241a33, 0.75);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
  sun.position.set(14, 26, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 95;
  const sc = 27;
  sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x7f9cff, 1.1);
  rim.position.set(-12, 14, -16);
  scene.add(rim);

  const fill = new THREE.PointLight(0xff8a1e, 34, 60, 2);
  fill.position.set(0, 6, 8);
  scene.add(fill);

  // ---------------- 地面 ----------------
  const BIOME_IDX = { wasteland: 0, lava: 1, crystal: 2, industrial: 3, hive: 4 };
  const biomeU = {};
  for (const b of BIOMES) {
    const i = BIOME_IDX[b.id] ?? 0;
    biomeU['uB' + i] = { value: new THREE.Color().setRGB(...b.ground) };
    biomeU['uA' + i] = { value: new THREE.Color().setRGB(...b.accent) };
  }
  const groundMat = new THREE.ShaderMaterial({
    vertexShader: GROUND_VERT,
    fragmentShader: GROUND_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector3() },
      uFogColor: { value: _curFog },
      uFogDensity: { value: 0.0105 },
      uAccent: { value: _curAccent },
      ...biomeU,
    },
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // ---------------- 场景道具: 岩石 / 能量水晶 / 熔岩池 / 玄武岩柱 / 废墟 / 残骸 / 弹坑 ----------------
  const propGroup = new THREE.Group();
  scene.add(propGroup);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x141b2e, roughness: 0.92, metalness: 0.1 });
  const basaltMat = new THREE.MeshStandardMaterial({ color: 0x0d1016, roughness: 0.88, metalness: 0.15 });
  const ruinMat = new THREE.MeshStandardMaterial({ color: 0x2a3040, roughness: 0.85, metalness: 0.25 });
  const wreckMat = new THREE.MeshStandardMaterial({ color: 0x232019, roughness: 0.7, metalness: 0.5 });
  const craterMat = new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: 0.95, metalness: 0.05 });
  const lavaMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff3c08, emissiveIntensity: 1.5, roughness: 0.6, metalness: 0 });
  const lavaDeepMat = new THREE.MeshStandardMaterial({ color: 0xffd23a, emissive: 0xffa01a, emissiveIntensity: 2.0, roughness: 0.5, metalness: 0 });
  const rockGeos = [
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.ConeGeometry(0.9, 1.8, 5),
  ];
  const discGeo = new THREE.CircleGeometry(1, 18);
  const craterRimGeo = new THREE.RingGeometry(0.78, 1.12, 18);
  const pillarGeo = new THREE.BoxGeometry(1, 1, 1);
  const crystalMats = [
    new THREE.MeshStandardMaterial({ color: 0x1a6cff, emissive: 0x1e6cff, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0xff7a1e, emissive: 0xff6a10, emissiveIntensity: 1.5, roughness: 0.25, metalness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0x43e0b0, emissive: 0x1fd0a0, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.3 }),
  ];
  const crystalGeo = new THREE.OctahedronGeometry(0.42, 0);
  function propMesh(g, geo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    g.add(m);
    return m;
  }
  // 各生态区按 props 权重从模板克隆道具: 熔岩区多熔岩池/玄武岩, 晶簇区多水晶, 机械区多废墟/残骸...
  function buildPropTemplate(kind, variant = 0) {
    const g = new THREE.Group();
    if (kind === 'rock' || kind === 'crystal') {
      const rock = propMesh(g, rockGeos[variant % 3], rockMat, rand(1.2, 0.6), rand(0.9, 0.4), rand(1.2, 0.6), 0, 0.25, 0, rand(0.4, 0), rand(3, 0), rand(0.4, 0));
      if (kind === 'crystal') {
        const cm = crystalMats[variant % crystalMats.length];
        const n = 2 + variant;
        for (let k = 0; k < n; k++) {
          const c = propMesh(g, crystalGeo, cm, rand(1.1, 0.5), rand(2.4, 1.2), rand(1.1, 0.5), rand(0.7, -0.7), rand(1.5, 0.6), rand(0.7, -0.7), rand(0.5, -0.5), rand(3, 0), rand(0.5, -0.5));
          c.position.y = rock.position.y + c.position.y * 0.5;
        }
      }
    } else if (kind === 'lava') {
      // 熔岩池: 发光岩浆盘 + 更亮的中心 + 焦黑围岩 + 地表裂纹
      propMesh(g, discGeo, lavaMat, 1.2, 1.2, 1, 0, 0.02, 0, -Math.PI / 2, 0, 0);
      propMesh(g, discGeo, lavaDeepMat, 0.55, 0.55, 1, 0.08, 0.035, 0.06, -Math.PI / 2, 0, 0);
      propMesh(g, pillarGeo, lavaMat, 1.5, 0.02, 0.12, 0.5, 0.03, 0.2, 0, rand(3, 0), 0);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rand(0.4, -0.4);
        propMesh(g, rockGeos[k % 3], rockMat, rand(0.5, 0.3), rand(0.4, 0.2), rand(0.5, 0.3), Math.cos(a) * 1.15, 0.1, Math.sin(a) * 1.15, rand(0.4, 0), rand(3, 0), rand(0.4, 0));
      }
    } else if (kind === 'basalt') {
      // 玄武岩柱群
      propMesh(g, rockGeos[2], basaltMat, rand(0.8, 0.5), rand(2.6, 1.8), rand(0.8, 0.5), 0, 1.2, 0, rand(0.15, -0.15), rand(3, 0), rand(0.15, -0.15));
      propMesh(g, rockGeos[2], basaltMat, rand(0.6, 0.35), rand(1.4, 0.8), rand(0.6, 0.35), rand(0.7, -0.7), 0.55, rand(0.7, -0.7), rand(0.3, -0.3), rand(3, 0), rand(0.3, -0.3));
      propMesh(g, rockGeos[0], basaltMat, rand(0.5, 0.3), rand(0.3, 0.15), rand(0.5, 0.3), rand(0.9, -0.9), 0.12, rand(0.9, -0.9));
    } else if (kind === 'ruin') {
      // 残破建筑: 基座 + 断柱 + 塌角
      propMesh(g, pillarGeo, ruinMat, 1.5, 0.28, 1.5, 0, 0.14, 0);
      propMesh(g, pillarGeo, ruinMat, 0.55, 2.1, 0.55, 0, 1.2, 0, 0, rand(0.3, -0.3), 0);
      propMesh(g, pillarGeo, ruinMat, 0.62, 0.4, 0.62, rand(0.15, -0.15), 2.35, rand(0.15, -0.15), 0, rand(3, 0), rand(0.6, -0.6));
      propMesh(g, pillarGeo, ruinMat, 1.1, 0.22, 0.5, rand(0.9, 0.5), 0.3, rand(0.8, -0.8), 0, rand(3, 0), rand(0.2, -0.2));
    } else if (kind === 'wreck') {
      // 被击毁的坦克残骸
      propMesh(g, pillarGeo, wreckMat, 1.7, 0.55, 0.95, 0, 0.42, 0, 0, 0, rand(0.25, -0.25));
      propMesh(g, rockGeos[1], wreckMat, 0.55, 0.45, 0.55, 0.1, 0.85, 0, 0, 0, 0);
      propMesh(g, rockGeos[2], wreckMat, 0.12, 0.9, 0.12, 0.55, 0.8, 0, 0, 0, Math.PI / 2 - 0.18);
      propMesh(g, discGeo, craterMat, 0.9, 0.9, 1, 0.4, 0.015, 0.3, -Math.PI / 2, 0, 0);
    } else {
      // 弹坑: 暗坑 + 环形隆起 + 崩落碎块
      propMesh(g, discGeo, craterMat, 1.3, 1.3, 1, 0, 0.015, 0, -Math.PI / 2, 0, 0);
      propMesh(g, craterRimGeo, basaltMat, 1, 1, 1, 0, 0.05, 0, -Math.PI / 2, 0, 0);
      for (let k = 0; k < 3; k++) {
        propMesh(g, rockGeos[k % 3], rockMat, rand(0.35, 0.2), rand(0.25, 0.12), rand(0.35, 0.2), rand(1.2, -1.2), 0.08, rand(1.2, -1.2), rand(0.4, 0), rand(3, 0), rand(0.4, 0));
      }
    }
    return g;
  }
  const propTemplates = {
    rock: [buildPropTemplate('rock', 0), buildPropTemplate('rock', 1)],
    crystal: [buildPropTemplate('crystal', 0), buildPropTemplate('crystal', 1), buildPropTemplate('crystal', 2)],
    lava: [buildPropTemplate('lava')],
    basalt: [buildPropTemplate('basalt')],
    ruin: [buildPropTemplate('ruin')],
    wreck: [buildPropTemplate('wreck')],
    crater: [buildPropTemplate('crater')],
  };
  const props = [];
  function pickPropKind(biome) {
    const list = biome.props;
    let total = 0;
    for (const [, w] of list) total += w;
    let r = Math.random() * total;
    for (const [kind, w] of list) {
      r -= w;
      if (r <= 0) return kind;
    }
    return list[0][0];
  }
  /** 该道具类型是否属于此生态区的道具配比表 (跨区遗留道具判定) */
  function kindInBiome(kind, biome) {
    for (const [k] of biome.props) if (k === kind) return true;
    return false;
  }
  function setPropKind(p, kind) {
    if (p.kind === kind) return;
    if (p.inner) p.group.remove(p.inner);
    const variants = propTemplates[kind] || propTemplates.rock;
    p.inner = variants[(Math.random() * variants.length) | 0].clone(true);
    p.group.add(p.inner);
    p.kind = kind;
  }
  // 各道具的碰撞半径系数 (× 缩放 s; 0 = 可穿行的平面贴地道具)
  const PROP_COLLIDE = { rock: 1.05, crystal: 0.95, lava: 1.2, basalt: 0.75, ruin: 1.15, wreck: 0.95, crater: 0 };
  function respawnProp(p, around, initial) {
    const a = Math.random() * Math.PI * 2;
    const r = initial ? rand(66, 14) : rand(58, 30);
    const x = around.x + Math.cos(a) * r;
    const z = around.z + Math.sin(a) * r;
    p.group.position.set(x, 0, z);
    p.group.rotation.y = Math.random() * 6.28;
    const s = rand(1.7, 0.5);
    p.group.scale.setScalar(s);
    const kind = pickPropKind(biomeAt(x, z));
    setPropKind(p, kind);
    // 碰撞体: 按类型估算半径 (弹坑可踩, 其余为实体障碍)
    p.radius = (PROP_COLLIDE[kind] || 0) * s;
    p.group.visible = true;
  }
  const PROP_N = 84;
  for (let i = 0; i < PROP_N; i++) {
    const container = new THREE.Group();
    propGroup.add(container);
    const p = { group: container, inner: null, kind: '' };
    respawnProp(p, new THREE.Vector3(0, 0, 0), true);
    props.push(p);
  }

  // ---------------- 氛围尘埃 ----------------
  const DUST_N = 220;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST_N * 3);
  const dustSeed = new Float32Array(DUST_N);
  for (let i = 0; i < DUST_N; i++) {
    dustPos[i * 3] = rand(34, -34);
    dustPos[i * 3 + 1] = rand(12, 0.3);
    dustPos[i * 3 + 2] = rand(34, -34);
    dustSeed[i] = Math.random() * 100;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0x8fc8ff, size: 0.09, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // ---------------- 熔岩余烬 (橙红火星缓缓上飘) ----------------
  const EMBER_N = 110;
  const emberGeo = new THREE.BufferGeometry();
  const emberPos = new Float32Array(EMBER_N * 3);
  const emberSeed = new Float32Array(EMBER_N);
  for (let i = 0; i < EMBER_N; i++) {
    emberPos[i * 3] = rand(30, -30);
    emberPos[i * 3 + 1] = rand(7, 0.2);
    emberPos[i * 3 + 2] = rand(30, -30);
    emberSeed[i] = Math.random() * 100;
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({
    color: 0xff8a3a, size: 0.13, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  scene.add(embers);

  // ---------------- 后处理链 (three 自带 + 自定义 FinalFX) ----------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.85, 0.65, 0.6
  );
  composer.addPass(bloomPass);
  const finalFXPass = new ShaderPass(FinalFXShader);
  composer.addPass(finalFXPass);
  composer.addPass(new OutputPass());

  // ---------------- 状态 ----------------
  const camState = {
    target: new THREE.Vector3(),
    shake: 0, shakeTime: 0, fovKick: 0, ready: false,
    view: 0,     // 目标视角索引
    blend: 0,    // 当前混合值 (0=战术斜视, 1=垂直俯视)
  };
  // 记忆上次选择的视角
  try {
    const saved = parseInt(localStorage.getItem('steelstorm_view') || '0', 10);
    if (saved >= 0 && saved < VIEWS.length && saved !== 0) { camState.view = saved; camState.blend = saved; }
  } catch (e) { /* ignore */ }
  const fx = { flash: 0, red: 0, lowHp: 0 };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  const world = {
    renderer, scene, camera, composer, sun, hemi, ground, dust, props,
    fogColor: _curFog,
    get currentBiome() { return curBiome; },

    shake(amount) { camState.shake = Math.min(1.6, camState.shake + amount); },
    flash(amount) { fx.flash = Math.min(1, fx.flash + amount); },
    redFlash(amount) { fx.red = Math.min(1, fx.red + amount); },
    setLowHp(v) { fx.lowHp = v; },

    /** 切换视角: 不传参数则在预设间轮换; 返回新视角信息 */
    toggleView(force) {
      const n = VIEWS.length;
      const next = (typeof force === 'number') ? ((Math.round(force) % n) + n) % n : (camState.view + 1) % n;
      camState.view = next;
      try { localStorage.setItem('steelstorm_view', String(next)); } catch (e) { /* ignore */ }
      return { index: next, ...VIEWS[next] };
    },
    getView() { return { index: camState.view, ...VIEWS[camState.view] }; },

    updateCamera(target, dt, opts = {}) {
      if (!camState.ready) { camState.target.copy(target); camState.ready = true; }
      const k = 1 - Math.exp(-6.5 * dt);
      camState.target.x += (target.x - camState.target.x) * k;
      camState.target.z += (target.z - camState.target.z) * k;

      // 视角平滑混合 (战术斜视 <-> 俯视)
      camState.blend = damp(camState.blend, camState.view, 5.5, dt);
      const b = clamp(camState.blend, 0, 1);
      const A = VIEWS[0], B = VIEWS[1];
      const posY = lerp(A.posY, B.posY, b);
      const posZ = lerp(A.posZ, B.posZ, b);
      const lookY = lerp(A.lookY, B.lookY, b);
      const lookZ = lerp(A.lookZ, B.lookZ, b);
      const baseFov = lerp(A.fov, B.fov, b);

      // 俯视角下减少镜头前瞻偏移
      const leadS = 1 - 0.6 * b;
      const tx = camState.target.x + (opts.leadX || 0) * leadS;
      const tz = camState.target.z + (opts.leadZ || 0) * leadS;

      camState.shakeTime += dt;
      let sx = 0, sy = 0, sz = 0;
      if (camState.shake > 0.001) {
        const s = camState.shake * camState.shake * 0.55;
        const t = camState.shakeTime * 46;
        sx = (Math.sin(t * 1.31) + Math.sin(t * 2.73 + 1.2)) * s;
        sy = (Math.cos(t * 1.83) + Math.sin(t * 3.11 + 0.5)) * s * 0.8;
        sz = (Math.sin(t * 2.11 + 2.2)) * s;
        camState.shake = Math.max(0, camState.shake - dt * (2.2 + camState.shake * 2.2));
      }

      camState.fovKick = damp(camState.fovKick, 0, 6, dt);
      const fov = baseFov + camState.fovKick;
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

      camera.position.set(tx + sx, posY + sy, tz + posZ + sz);
      camera.lookAt(tx + sx * 0.5, lookY, tz + lookZ + sz * 0.5);

      sun.position.set(tx + 14, 26, tz + 10);
      sun.target.position.set(tx, 0, tz - 2);
      fill.position.set(tx, 5.5, tz + 7);
    },

    fovKick(amount) { camState.fovKick = Math.min(6, camState.fovKick + amount); },

    update(dt, time, playerPos) {
      groundMat.uniforms.uTime.value = time;
      groundMat.uniforms.uPlayer.value.copy(playerPos);
      ground.position.x = playerPos.x;
      ground.position.z = playerPos.z;

      // 生态区切换: 平滑过渡雾气/尘埃/余烬; 道具不再瞬间全部重排,
      // 而是按各自位置的生态区渐进重排 (视野外的旧主题道具逐批换新)
      const bio = biomeAt(playerPos.x, playerPos.z);
      if (bio !== curBiome) {
        curBiome = bio;
        _tgtAccent.setRGB(...bio.accent);
        _tgtFog.set(bio.fog);
        _tgtDust.set(bio.dust);
      }
      const ck = 1 - Math.exp(-2.6 * Math.max(0.001, dt || 0.016));
      _curAccent.lerp(_tgtAccent, ck);
      _curFog.lerp(_tgtFog, ck);
      _curDust.lerp(_tgtDust, ck);
      dustMat.color.copy(_curDust);
      const emberT = Math.max(0.04, bio.ember + Math.sin(time * 2.1) * 0.04 * (bio.ember > 0.2 ? 1 : 0.4));
      emberMat.opacity += (emberT - emberMat.opacity) * ck;

      // 道具维护: 离玩家太远的重生到前方; 位置落入新生态区、且类型不属于
      // 该区的旧主题道具一并换装。每帧最多 2 个, 渐进过渡且无卡顿尖峰。
      let recycled = 0;
      for (const p of props) {
        const dx = p.group.position.x - playerPos.x, dz = p.group.position.z - playerPos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 82 * 82) {
          if (recycled < 2) { respawnProp(p, playerPos, false); recycled++; }
          continue;
        }
        if (recycled < 2 && d2 > 45 * 45) {
          const here = biomeAt(p.group.position.x, p.group.position.z);
          if (!kindInBiome(p.kind, here)) {
            respawnProp(p, playerPos, false);
            recycled++;
          }
        }
      }

      dust.position.set(playerPos.x, 0, playerPos.z);
      const pos = dustGeo.attributes.position.array;
      for (let i = 0; i < DUST_N; i++) {
        const s = dustSeed[i];
        pos[i * 3] += Math.sin(time * 0.3 + s) * 0.008 + 0.004;
        pos[i * 3 + 1] += Math.cos(time * 0.25 + s * 1.7) * 0.004;
        if (pos[i * 3] > 34) pos[i * 3] = -34;
        if (pos[i * 3 + 1] < 0.2) pos[i * 3 + 1] = 12;
        if (pos[i * 3 + 1] > 12) pos[i * 3 + 1] = 0.3;
      }
      dustGeo.attributes.position.needsUpdate = true;

      // 熔岩池呼吸 + 余烬上飘
      lavaMat.emissiveIntensity = 1.35 + Math.sin(time * 1.7) * 0.3;
      lavaDeepMat.emissiveIntensity = 1.9 + Math.sin(time * 2.3 + 1) * 0.35;
      embers.position.set(playerPos.x, 0, playerPos.z);
      const ep = emberGeo.attributes.position.array;
      for (let i = 0; i < EMBER_N; i++) {
        const s = emberSeed[i];
        ep[i * 3] += Math.sin(time * 0.5 + s) * 0.012;
        ep[i * 3 + 1] += 0.02 + Math.sin(s) * 0.006;
        ep[i * 3 + 2] += Math.cos(time * 0.4 + s) * 0.01;
        if (ep[i * 3] > 30) ep[i * 3] = -30;
        if (ep[i * 3] < -30) ep[i * 3] = 30;
        if (ep[i * 3 + 2] > 30) ep[i * 3 + 2] = -30;
        if (ep[i * 3 + 2] < -30) ep[i * 3 + 2] = 30;
        if (ep[i * 3 + 1] > 7) ep[i * 3 + 1] = 0.2;
      }
      emberGeo.attributes.position.needsUpdate = true;

      fx.flash = Math.max(0, fx.flash - dt * 3.2);
      fx.red = Math.max(0, fx.red - dt * 2.4);
      finalFXPass.uniforms.uTime.value = time;
      finalFXPass.uniforms.uFlash.value = fx.flash;
      finalFXPass.uniforms.uRed.value = fx.red;
      finalFXPass.uniforms.uLowHp.value = fx.lowHp;
    },

    render() { composer.render(); },

    worldToScreen(v3, out) {
      _v.copy(v3).project(camera);
      out.x = (_v.x * 0.5 + 0.5) * window.innerWidth;
      out.y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      out.visible = _v.z < 1 && _v.z > -1;
      return out;
    },
  };
  return world;
}
