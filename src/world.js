// ============================================================
// world.js — 渲染器 / 场景 / 灯光 / 主题地面 / 主题道具 / 后处理链
// ============================================================
// 战场是独立关卡: 每次切换生态区由 setBiome() 整体替换
// 地面着色器风格 (沙丘/熔岩裂隙/晶格/废墟街道/丛林水洼)、雾气、灯光、
// 天空与粒子、全部场景道具都跟随当前生态区主题, 不再是同一张地图换色。
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { clamp, damp, lerp, rand, TAU } from './util.js';
import { BIOMES, biomeById } from './biomes.js';

// -------------------- 视角预设 --------------------
// 所有视角共用同一跟随逻辑, 只混合相机偏移/注视点/FOV
const VIEWS = [
  { id: 'tactical', name: '战术视角', sub: 'TACTICAL VIEW', posY: 21, posZ: 15.5, lookY: 0.9, lookZ: -2.2, fov: 50 },
  { id: 'top', name: '俯视角', sub: 'TOP-DOWN VIEW', posY: 38, posZ: 1.2, lookY: 0, lookZ: 0, fov: 48 },
];

// -------------------- 主题地面着色器 --------------------
const GROUND_VERT = /* glsl */`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// 0 沙海荒漠 / 1 熔岩裂谷 / 2 晶簇矿原 / 3 机械废墟 / 4 虫巢丛林
const GROUND_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld;
uniform float uTime;
uniform vec3 uPlayer;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uBaseColor;
uniform vec3 uAccent;
uniform float uStyle;

float hash21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  return noise2(p) * 0.62 + noise2(p * 2.07 + vec2(5.2, 1.3)) * 0.38;
}
float lineW(float v, float w) {
  float g = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 0.0001);
  return 1.0 - min(g / w, 1.0);
}

void main() {
  vec2 p = vWorld.xz;
  float style = floor(uStyle + 0.5);
  vec3 col = uBaseColor;
  float n = fbm2(p * 0.12);
  float detail = fbm2(p * 0.45 + 7.3);
  col *= 0.80 + 0.38 * n + 0.12 * (detail - 0.5);

  if (style < 0.5) {
    // ---------- 0 沙漠: 沙丘起伏 + 风蚀波纹 + 小碎石 ----------
    float dune = fbm2(p * 0.045 + 2.7);
    col *= 0.86 + 0.30 * dune;
    float rip = sin((p.x * 0.85 + p.y * 0.42) * 1.45 + dune * 7.0 + sin(p.y * 0.13) * 1.6);
    float band = smoothstep(0.35, 0.95, rip);
    col += uAccent * band * 0.075;
    col -= uAccent * (1.0 - band) * 0.018;
    float wind = noise2(vec2(p.x * 0.5 + p.y * 0.12, p.y * 0.06));
    col += uAccent * smoothstep(0.62, 0.86, wind) * 0.05;
    vec2 cell = floor(p * 2.2);
    float peb = step(0.972, hash21(cell));
    float pebMask = smoothstep(0.45, 0.18, length(fract(p * 2.2) - 0.5));
    col = mix(col, col * 0.62 + uAccent * 0.06, peb * pebMask * 0.65);
  } else if (style < 1.5) {
    // ---------- 1 熔岩: 黑曜玄武岩地壳 + 大片红橙/亮黄熔岩湖河 + 发光裂隙 ----------
    float plate = hash21(floor(p * 0.34));
    col = uBaseColor * (0.70 + 0.38 * plate);
    col *= 0.84 + 0.30 * detail;
    // 大尺度熔岩湖/河 (缓慢流动): 约三成地面被红黄熔岩覆盖
    float flowN = fbm2(p * 0.105 + vec2(2.3, 7.1));
    float flowN2 = noise2(p * 0.05 + 4.4);
    float lavaField = flowN * 0.60 + flowN2 * 0.40;
    float lv = lavaField + (noise2(p * 0.30 + 3.3) - 0.5) * 0.08; // 不规则岸线 (小熔岩池/熔岩溪流)
    float lavaMask = smoothstep(0.545, 0.595, lv);
    float lavaDeep = smoothstep(0.575, 0.66, lv);
    float lavaCore = smoothstep(0.625, 0.73, lv);
    float flow = 0.5 + 0.5 * sin(p.x * 0.55 + p.y * 0.35 + uTime * 1.25 + flowN * 8.0);
    // 熔岩表面缓慢漂移的冷却黑壳斑块 (把熔岩切碎成红黄相间的流动斑驳)
    float crust = smoothstep(0.48, 0.62, fbm2(p * 0.24 + vec2(1.1, 3.7) + vec2(uTime * 0.02, -uTime * 0.015)));
    // 红→橙→黄渐变 (亮度收敛): 暗红边缘 / 橙红主体 / 亮黄核心
    vec3 lavaCol = mix(vec3(0.42, 0.03, 0.004), vec3(0.78, 0.17, 0.02), lavaDeep);
    lavaCol = mix(lavaCol, vec3(0.98, 0.45, 0.06), lavaCore * (0.55 + 0.30 * flow));
    lavaCol *= 0.84 + 0.22 * flow;
    lavaCol += vec3(0.45, 0.16, 0.02) * smoothstep(0.62, 0.86, flow) * lavaDeep * 0.22;
    lavaCol = mix(lavaCol, vec3(0.06, 0.03, 0.024), crust * 0.62 * smoothstep(0.535, 0.61, lv));
    // 岸边灼热光晕
    float rimGlow = smoothstep(0.47, 0.545, lv) * (1.0 - lavaMask);
    col += uAccent * rimGlow * 0.22;
    col = mix(col, lavaCol, lavaMask);
    // 岩壳上的细窄发光裂缝 + 脉动
    float warp = noise2(p * 0.13 + 3.7);
    float c1 = abs(noise2(p * 0.26 + warp * 0.6) - 0.5);
    float c2 = abs(noise2(p * 0.52 + vec2(4.1, 1.7)) - 0.5);
    float crack = smoothstep(0.014, 0.002, c1) + smoothstep(0.009, 0.002, c2) * 0.5;
    float pulse = 0.62 + 0.38 * sin(uTime * 2.2 + n * 5.0 + p.x * 0.12);
    col += vec3(0.9, 0.24, 0.03) * crack * (1.0 - lavaMask * 0.85) * (0.42 + 0.42 * pulse);
    // 零星火星/熔渣亮点 (圆点掩码, 避免整格方块)
    vec2 emberC = floor(p * 2.4);
    float emberMask = smoothstep(0.34, 0.06, length(fract(p * 2.4) - 0.5));
    col += uAccent * step(0.988, hash21(emberC)) * emberMask * (0.35 + 0.30 * pulse);
  } else if (style < 2.5) {
    // ---------- 2 晶簇: 菱形晶格 + 切面明暗 + 晶脉 + 闪烁星点 ----------
    vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.7071;
    vec2 cq = q / 3.6;
    float facet = hash21(floor(cq));
    float ln = lineW(cq.x, 1.1) + lineW(cq.y, 1.1);
    float diag = lineW((cq.x + cq.y) * 0.5, 0.9);
    col *= 0.78 + 0.40 * facet;
    col += uAccent * (min(ln, 1.0) * 0.32 + diag * 0.12) * (0.7 + 0.3 * sin(uTime * 1.3 + facet * 9.0));
    float vein = smoothstep(0.55, 0.85, fbm2(p * 0.11 + 3.3));
    col += uAccent * vein * 0.12;
    vec2 starCell = floor(p * 1.7);
    float star = step(0.986, hash21(starCell + 11.0));
    float starMask = smoothstep(0.36, 0.06, length(fract(p * 1.7) - 0.5));
    float tw = 0.5 + 0.5 * sin(uTime * 3.5 + hash21(starCell) * 40.0);
    col += (uAccent * 1.6 + vec3(0.4)) * star * starMask * tw * 0.8;
    float glitMask = smoothstep(0.34, 0.06, length(fract(p * 3.1) - 0.5));
    col += uAccent * step(0.94, hash21(floor(p * 3.1))) * glitMask * 0.2;
  } else if (style < 3.5) {
    // ---------- 3 废墟: 破损混凝土地砖 + 裂缝 + 一条蜿蜒断损的旧公路 ----------
    vec2 tile = p / 3.4;
    float tileHash = hash21(floor(tile));
    float grout = lineW(tile.x, 1.35) + lineW(tile.y, 1.35);
    col *= 0.82 + 0.26 * tileHash;
    col -= vec3(0.022, 0.022, 0.024) * min(grout, 1.0);
    float crack = smoothstep(0.024, 0.0025, abs(noise2(p * 0.21 + 9.1) - 0.5));
    col -= uBaseColor * crack * 0.5;
    // 蜿蜒旧公路 (沿 X 方向缓慢摆动): 不再是 26m 十字路网, 路面被泥土/裂缝局部掩埋侵蚀
    float curve = (sin(p.x * 0.021 + 0.4) - sin(0.4)) * 10.0
                + (sin(p.x * 0.0065 - 1.2) - sin(-1.2)) * 20.0;
    float dRoad = p.y - curve;
    float edgeJitter = (noise2(p * 0.16 + 3.2) - 0.5) * 2.2 + (noise2(p * 0.05 + 8.0) - 0.5) * 2.0;
    float ad = abs(dRoad + edgeJitter);
    float broken = smoothstep(0.26, 0.46, fbm2(vec2(p.x * 0.035, p.y * 0.035) + 1.7));
    float road = smoothstep(5.0, 4.1, ad) * broken;
    vec3 asphalt = uBaseColor * 0.38 + vec3(0.010, 0.011, 0.013);
    col = mix(col, asphalt + vec3(0.010) * detail + vec3(0.012) * smoothstep(0.5, 0.8, fbm2(p * 0.3)), road * 0.88);
    float curb = smoothstep(0.55, 0.15, abs(ad - 4.55)) * broken * 0.45;
    col = mix(col, col + vec3(0.035, 0.032, 0.028), curb);
    float dash = step(0.45, fract(p.x / 5.0 + 0.2));
    float centerLine = smoothstep(0.24, 0.08, ad) * dash * broken;
    col += uAccent * centerLine * 0.42;
    float stain = smoothstep(0.60, 0.86, fbm2(p * 0.085 + 4.7));
    col = mix(col, col * 0.6 + uAccent * 0.035, stain * 0.32);
    float debMask = smoothstep(0.34, 0.06, length(fract(p * 2.6) - 0.5));
    col += uAccent * step(0.965, hash21(floor(p * 2.6))) * debMask * 0.12;
  } else {
    // ---------- 4 丛林: 苔藓斑块 + 根系纹 + 水洼反光 + 落叶孢子 ----------
    float moss = fbm2(p * 0.09 + 1.7);
    float moss2 = fbm2(p * 0.28 + 8.4);
    col *= 0.72 + 0.50 * moss;
    col += uAccent * smoothstep(0.48, 0.80, moss) * 0.12;
    float root = smoothstep(0.045, 0.008, abs(noise2(p * 0.13 + moss2 * 1.4 + 3.0) - 0.5));
    col = mix(col, uBaseColor * 0.42 + uAccent * 0.10, root * 0.55);
    float pd = fbm2(p * 0.075 + 6.2);
    float puddle = smoothstep(0.60, 0.67, pd);
    vec3 water = mix(vec3(0.02, 0.07, 0.065), uAccent * 0.45, 0.35 + 0.20 * sin(uTime * 1.2 + p.x * 0.4 + p.y * 0.3));
    float ripple = 0.5 + 0.5 * sin(length(p - uPlayer.xz) * 1.2 - uTime * 2.2);
    col = mix(col, water + uAccent * ripple * 0.06, puddle * 0.72);
    vec2 lc = floor(p * 1.9);
    float leaf = step(0.95, hash21(lc + 3.7));
    float leafMask = smoothstep(0.38, 0.08, length(fract(p * 1.9) - 0.5));
    col += uAccent * leaf * leafMask * (0.5 + 0.5 * sin(uTime * 1.5 + hash21(lc) * 20.0)) * 0.22;
  }

  // 玩家周围柔光 + 扫描环 (颜色取当前主题强调色)
  float d = length(p - uPlayer.xz);
  float ring = smoothstep(0.12, 0.0, abs(fract(d / 8.0 - 0.5) - 0.5) * 8.0);
  float ringFade = smoothstep(24.0, 5.0, d);
  col += uAccent * ring * ringFade * 0.09;
  float glow = smoothstep(10.0, 0.0, d);
  col += uAccent * glow * 0.16;

  float fogF = 1.0 - exp(-pow(length(cameraPosition - vWorld) * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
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
      float ca = 0.0022 * edge;
      vec2 off = c * ca;
      vec4 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      col.a = 1.0;
      col.rgb *= mix(1.0, 0.74, smoothstep(0.10, 0.78, r2 * 1.9));
      col.rgb += vec3(0.85, 0.05, 0.03) * uRed * edge * 1.2;
      col.rgb += vec3(0.55, 0.05, 0.03) * uLowHp * edge * (0.5 + 0.5 * sin(uTime * 5.5));
      col.rgb += vec3(1.0, 0.94, 0.8) * uFlash * 0.22;
      float n = fract(sin(dot(vUv * vec2(1234.5, 987.6) + uTime * 41.7, vec2(12.9898, 78.233))) * 43758.5453);
      col.rgb += (n - 0.5) * 0.022;
      gl_FragColor = col;
    }`,
};

// -------------------- 主题道具几何构建 (按材质合并, 每件 1~2 个 draw call) --------------------
function nonIndexed(g) { return g.index ? g.toNonIndexed() : g; }
const GEO = {
  box: nonIndexed(new THREE.BoxGeometry(1, 1, 1)),
  cyl: nonIndexed(new THREE.CylinderGeometry(0.5, 0.5, 1, 10)),
  cyl6: nonIndexed(new THREE.CylinderGeometry(0.5, 0.5, 1, 6)),
  cone: nonIndexed(new THREE.ConeGeometry(0.5, 1, 8)),
  cone6: nonIndexed(new THREE.ConeGeometry(0.5, 1, 6)),
  sph: nonIndexed(new THREE.SphereGeometry(0.5, 8, 6)),
  ico: nonIndexed(new THREE.IcosahedronGeometry(1, 0)),
  dod: nonIndexed(new THREE.DodecahedronGeometry(1, 0)),
  oct: nonIndexed(new THREE.OctahedronGeometry(1, 0)),
  torus: nonIndexed(new THREE.TorusGeometry(1, 0.12, 6, 14)),
  disc: nonIndexed(new THREE.CircleGeometry(1, 18)),
};

const _pm = new THREE.Matrix4();
const _pp = new THREE.Vector3();
const _pq = new THREE.Quaternion();
const _pe = new THREE.Euler();
const _ps = new THREE.Vector3();
const _pc = new THREE.Color();

function addPart(base, glow, geo, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, glowI = 0) {
  const g = geo.clone();
  _pm.compose(_pp.set(x, y, z), _pq.setFromEuler(_pe.set(rx, ry, rz)), _ps.set(sx, sy, sz));
  g.applyMatrix4(_pm);
  const src = g.attributes.position.array;
  _pc.set(color);
  if (glowI > 0) _pc.multiplyScalar(glowI);
  (glowI > 0 ? glow : base).push({ pos: src, col: [_pc.r, _pc.g, _pc.b] });
}

function mergeParts(parts, withNormals) {
  let total = 0;
  for (const p of parts) total += p.pos.length;
  const pos = new Float32Array(total);
  const col = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    pos.set(p.pos, o);
    const vCount = p.pos.length / 3;
    for (let i = 0; i < vCount; i++) {
      const k = o + i * 3;
      col[k] = p.col[0]; col[k + 1] = p.col[1]; col[k + 2] = p.col[2];
    }
    o += p.pos.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (withNormals) geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const PCOL = {
  sand: 0xb07a42, sandDark: 0x7a5230, sandLight: 0xd0a25e,
  cactus: 0x3f8f4c, cactusDark: 0x2c6a38, flower: 0xff5a9a,
  bone: 0xd8cfa8, boneDark: 0x9a8f6a, dark: 0x1a1410,
  wood: 0x5a3d26, woodDark: 0x3a2818, trunk: 0x4a3622, trunkDark: 0x352618,
  rust: 0x6a4026, rustDark: 0x4a2c1c, steel: 0x4a4f5a, steelDark: 0x2e323c,
  stone: 0x6e6d68, stoneDark: 0x464744, stoneLight: 0x8a8880,
  hazard: 0xd8a020, lamp: 0xffd68a, window: 0xffb050,
  rock: 0x3a3f4a, rockDark: 0x232732, basalt: 0x151922, basaltLight: 0x2a303c,
  lava: 0xff5a1a, lavaHot: 0xffc040,
  crystalBlue: 0x2aa0ff, crystalCyan: 0x4ae0ff, crystalViolet: 0xa06aff,
  leaf: 0x2f7a3a, leafDark: 0x1f5528, leafLight: 0x4fa84a,
  moss: 0x3a6a3a, mossDark: 0x264a2a, mossLight: 0x5a8f4a,
  purple: 0x6a3a9a, purpleDark: 0x3a2050, podGlow: 0xa8ff4a,
  mushStem: 0xcfc4a0, mushCap: 0x7a3a9a, mushGlow: 0xb46bff,
};

export const PROP_KINDS = [
  'rock', 'sandstone', 'cactus', 'bones', 'dead_tree', 'wreck', 'crater', 'ruin_pillar',
  'lava', 'mini_volcano', 'basalt', 'volcano_vent',
  'crystal_cluster', 'crystal_spire', 'crystal_fissure',
  'building', 'wall', 'barrier', 'lamp', 'rubble',
  'tree', 'tree_big', 'mushroom', 'bush', 'hive_pod', 'rock_moss', 'puddle',
];

// 各道具的碰撞半径系数 (× 实例缩放; 0 = 可穿行的平面贴地道具)
export const PROP_COLLIDE = {
  rock: 1.0, sandstone: 1.15, cactus: 0.55, bones: 0.5, dead_tree: 0.5, wreck: 1.0, crater: 0, ruin_pillar: 0.75,
  lava: 1.15, mini_volcano: 0.95, basalt: 0.85, volcano_vent: 1.1,
  crystal_cluster: 0.9, crystal_spire: 0.8, crystal_fissure: 0,
  building: 1.5, wall: 1.05, barrier: 0.75, lamp: 0.3, rubble: 0.9,
  tree: 0.65, tree_big: 1.05, mushroom: 0.55, bush: 0.35, hive_pod: 1.1, rock_moss: 0.95, puddle: 0,
};

/** 废墟旧公路中心线 (z 坐标) 与地面着色器保持完全一致 */
export function industrialRoadCurve(x) {
  return (Math.sin(x * 0.021 + 0.4) - Math.sin(0.4)) * 10.0
       + (Math.sin(x * 0.0065 - 1.2) - Math.sin(-1.2)) * 20.0;
}
export function industrialRoadDist(x, z) {
  return Math.abs(z - industrialRoadCurve(x));
}

export function buildPropTemplate(kind, variant) {
  const base = [], glow = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const P = (geo, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) =>
    addPart(base, glow, geo, color, x, y, z, sx, sy, sz, rx, ry, rz, 0);
  const PG = (geo, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, inten = 1.2) =>
    addPart(base, glow, geo, color, x, y, z, sx, sy, sz, rx, ry, rz, inten);
  const C = PCOL;

  switch (kind) {
    // ---------------- 通用岩石 ----------------
    case 'rock':
      P(GEO.dod, C.rock, 0, 0.55, 0, 1.45, 1.1, 1.3, 0.1, rnd(0, 3), 0.05);
      P(GEO.dod, C.rockDark, 0.8, 0.35, 0.35, 0.85, 0.7, 0.8, 0.2, rnd(0, 3), 0.1);
      P(GEO.ico, C.rock, -0.75, 0.3, -0.4, 0.75, 0.65, 0.7, -0.1, rnd(0, 3), -0.1);
      P(GEO.dod, C.rockDark, -0.2, 0.18, 0.85, 0.5, 0.35, 0.45, 0.1, rnd(0, 3), 0.2);
      break;
    // ---------------- 沙漠 ----------------
    case 'sandstone':
      P(GEO.box, C.sand, 0, 0.42, 0, 2.0, 0.85, 1.5, 0, 0.25, 0.04);
      P(GEO.box, C.sandDark, 0.5, 1.1, 0.05, 1.3, 1.15, 1.05, 0.08, 0.6, -0.06);
      P(GEO.dod, C.sand, -0.6, 0.45, 0.35, 1.15, 0.75, 0.95, 0.2, 1.0, 0.1);
      P(GEO.cone, C.sandLight, -0.1, 1.45, -0.15, 1.0, 1.2, 1.0, 0.08, 0.3, 0.12);
      P(GEO.box, C.sandDark, 0.75, 0.28, 0.65, 0.55, 0.45, 0.5, 0, 0.9, 0.12);
      P(GEO.dod, C.sandLight, -1.0, 0.22, -0.35, 0.45, 0.35, 0.45, 0.3, 0.4, 0);
      break;
    case 'cactus':
      P(GEO.cyl, C.cactusDark, 0, 1.2, 0, 0.55, 2.4, 0.55);
      P(GEO.cyl, C.cactus, 0, 1.2, 0, 0.44, 2.42, 0.44);
      P(GEO.cyl, C.cactus, 0.45, 1.35, 0, 0.24, 0.8, 0.24, 0, 0, -Math.PI / 2);
      P(GEO.cyl, C.cactus, 0.82, 1.85, 0, 0.27, 1.3, 0.27);
      P(GEO.cyl, C.cactus, -0.36, 1.65, 0.05, 0.2, 0.65, 0.2, 0, 0, Math.PI / 2);
      P(GEO.cyl, C.cactus, -0.66, 2.15, 0.05, 0.22, 0.95, 0.22);
      P(GEO.sph, C.flower, 0, 2.45, 0, 0.26, 0.16, 0.26);
      P(GEO.disc, C.sandDark, 0, 0.03, 0, 1.2, 1.2, 1, -Math.PI / 2, 0, 0);
      break;
    case 'bones':
      P(GEO.box, C.bone, 0, 0.22, 0, 2.2, 0.16, 0.28, 0, 0.25, 0.06);
      for (let i = 0; i < 4; i++) {
        P(GEO.torus, C.bone, -0.65 + i * 0.45, 0.5, 0, 0.45, 0.52, 0.55, 0, Math.PI / 2, 0.08 * i);
      }
      P(GEO.ico, C.bone, 1.15, 0.4, 0, 0.68, 0.58, 0.6, 0.2, 0.3, 0);
      P(GEO.cone, C.boneDark, 1.28, 0.68, 0.28, 0.16, 0.55, 0.16, 0.35, 0, -0.85);
      P(GEO.cone, C.boneDark, 1.28, 0.68, -0.28, 0.16, 0.55, 0.16, -0.35, 0, -0.85);
      P(GEO.sph, C.dark, 1.42, 0.46, 0.2, 0.1, 0.12, 0.1);
      P(GEO.sph, C.dark, 1.42, 0.46, -0.2, 0.1, 0.12, 0.1);
      break;
    case 'dead_tree':
      P(GEO.cyl, C.wood, 0, 1.35, 0, 0.42, 2.7, 0.42, 0, 0, 0.05);
      P(GEO.cyl, C.woodDark, 0.42, 2.3, 0, 0.2, 1.5, 0.2, 0, 0, -0.75);
      P(GEO.cyl, C.woodDark, -0.36, 2.05, 0.08, 0.18, 1.3, 0.18, 0.25, 0, 0.85);
      P(GEO.cyl, C.wood, 0.05, 2.55, -0.25, 0.15, 1.1, 0.15, -0.55, 0, 0.15);
      P(GEO.cyl, C.woodDark, 0.95, 2.85, 0, 0.12, 0.9, 0.12, 0, 0, -1.15);
      P(GEO.cone, C.woodDark, 0.32, 0.2, 0.25, 0.35, 0.5, 0.35, 0.5, 0, 1.1);
      P(GEO.cone, C.woodDark, -0.35, 0.2, 0.2, 0.35, 0.5, 0.35, 0.5, 0, -1.1);
      P(GEO.cone, C.woodDark, 0, 0.2, -0.35, 0.35, 0.5, 0.35, -1.1, 0, 0);
      P(GEO.disc, C.sandDark, 0, 0.03, 0, 1.15, 1.15, 1, -Math.PI / 2, 0, 0);
      break;
    case 'wreck':
      P(GEO.disc, C.rockDark, 0.3, 0.02, 0.2, 1.25, 1.25, 1, -Math.PI / 2, 0, 0);
      P(GEO.box, C.steelDark, 0, 0.3, 0.55, 2.2, 0.36, 0.34, 0, 0.05, 0);
      P(GEO.box, C.steelDark, 0, 0.3, -0.55, 2.2, 0.36, 0.34, 0, -0.05, 0);
      P(GEO.box, C.rust, 0, 0.62, 0, 1.7, 0.5, 1.0, 0, 0.05, 0.04);
      P(GEO.ico, C.rustDark, 0.1, 1.02, 0, 0.8, 0.55, 0.75, 0, 0.3, 0);
      P(GEO.cyl, C.steel, 0.95, 1.05, 0.05, 0.16, 1.35, 0.16, 0, 0, -Math.PI / 2 + 0.25);
      for (const wx of [-0.7, 0, 0.7]) {
        P(GEO.cyl, C.steelDark, wx, 0.28, 0.74, 0.34, 0.12, 0.34, Math.PI / 2, 0, 0);
        P(GEO.cyl, C.steelDark, wx, 0.28, -0.74, 0.34, 0.12, 0.34, Math.PI / 2, 0, 0);
      }
      P(GEO.box, C.rustDark, -0.7, 0.85, -0.25, 0.5, 0.2, 0.7, 0.2, 0.3, 0.3);
      break;
    case 'crater':
      P(GEO.disc, C.rockDark, 0, 0.025, 0, 1.4, 1.4, 1, -Math.PI / 2, 0, 0);
      P(GEO.torus, C.rock, 0, 0.06, 0, 1.15, 1.15, 0.35, Math.PI / 2, 0, 0);
      for (let k = 0; k < 3; k++) {
        const a = rnd(0, TAU), r = rnd(1.0, 1.5);
        P(GEO.dod, k % 2 ? C.rock : C.rockDark, Math.cos(a) * r, 0.1, Math.sin(a) * r, rnd(0.25, 0.4), rnd(0.15, 0.28), rnd(0.25, 0.4), rnd(0.4, 0), rnd(3, 0), rnd(0.4, 0));
      }
      break;
    case 'ruin_pillar':
      P(GEO.box, C.stoneDark, 0, 0.16, 0, 1.15, 0.32, 1.15);
      P(GEO.cyl, C.stone, 0, 1.45, 0, 0.62, 2.4, 0.62);
      P(GEO.cyl, C.stoneLight, 0, 1.75, 0, 0.68, 0.14, 0.68);
      P(GEO.box, C.stone, 0, 2.75, 0, 0.95, 0.26, 0.95);
      P(GEO.box, C.stoneDark, 0.1, 3.02, 0.05, 0.7, 0.42, 0.7, 0.18, 0.4, 0.22);
      P(GEO.box, C.stoneDark, 0.7, 0.16, 0.5, 0.5, 0.3, 0.6, 0, 0.7, 0.12);
      P(GEO.box, C.stoneLight, -0.55, 0.22, -0.35, 0.45, 0.4, 0.5, 0.1, 0.3, 0.4);
      break;

    // ---------------- 熔岩 ----------------
    case 'lava':
      P(GEO.disc, C.rockDark, 0, 0.015, 0, 1.55, 1.55, 1, -Math.PI / 2, 0, 0);
      PG(GEO.disc, C.lava, 0, 0.03, 0, 1.28, 1.28, 1, -Math.PI / 2, 0, 0, 1.4);
      PG(GEO.disc, C.lavaHot, 0.06, 0.045, 0.05, 0.6, 0.6, 1, -Math.PI / 2, 0, 0, 1.75);
      PG(GEO.box, C.lava, 0.56, 0.04, 0.2, 1.1, 0.02, 0.12, 0, 0.7, 0, 1.3);
      PG(GEO.box, C.lava, -0.38, 0.04, -0.48, 0.95, 0.02, 0.1, 0, -0.4, 0, 1.3);
      P(GEO.ico, C.rockDark, 0.3, 0.08, 0.35, 0.35, 0.1, 0.3, 0, 0.5, 0);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + rnd(0.2, -0.2), r = rnd(1.25, 1.55);
        P(GEO.dod, k % 2 ? C.rock : C.basalt, Math.cos(a) * r, 0.18, Math.sin(a) * r, rnd(0.45, 0.8), rnd(0.28, 0.5), rnd(0.45, 0.8), rnd(0.4, -0.4), rnd(0, 3), rnd(0.4, -0.4));
      }
      break;
    case 'mini_volcano':
      // 小火山: 暗色火山锥 + 红黄岩浆口 + 溢出的熔岩流
      PG(GEO.disc, C.lava, 0, 0.028, 0, 1.25, 1.25, 1, -Math.PI / 2, 0, 0, 1.2);
      P(GEO.cone6, C.basalt, 0, 0.55, 0, 2.0, 1.1, 2.0);
      P(GEO.cone6, C.basaltLight, 0, 0.82, 0, 1.15, 0.62, 1.15, 0.04, 0.5, 0.03);
      P(GEO.cyl, C.rockDark, 0, 1.08, 0, 0.62, 0.14, 0.62);
      PG(GEO.disc, C.lavaHot, 0, 1.16, 0, 0.46, 0.46, 1, -Math.PI / 2, 0, 0, 1.85);
      PG(GEO.box, C.lava, 0.36, 0.56, 0.28, 0.14, 0.82, 0.08, 0.25, 0.45, 0.45, 1.35);
      PG(GEO.box, C.lava, -0.3, 0.36, -0.36, 0.12, 0.66, 0.07, -0.25, -0.4, -0.45, 1.25);
      P(GEO.dod, C.basaltLight, 0.78, 0.2, -0.3, 0.45, 0.3, 0.45, 0.2, 0.8, 0.1);
      P(GEO.dod, C.rock, -0.7, 0.18, 0.45, 0.4, 0.28, 0.4, 0.1, 0.4, 0.2);
      break;
    case 'basalt': {
      const cols = [[0, 0, 2.3, 0.75], [0.75, 0.2, 1.5, 0.55], [-0.65, 0.35, 1.8, 0.6], [0.25, -0.7, 1.05, 0.5], [-0.35, -0.55, 2.7, 0.5]];
      cols.forEach(([cx, cz, h, w], i) => {
        P(GEO.cyl6, i % 2 ? C.basalt : C.basaltLight, cx, h / 2, cz, w, h, w, rnd(0.1, -0.1), rnd(3, 0), rnd(0.1, -0.1));
        P(GEO.cyl6, C.basaltLight, cx, h + 0.03, cz, w * 0.9, 0.08, w * 0.9, rnd(0.1, -0.1), rnd(3, 0), rnd(0.1, -0.1));
      });
      P(GEO.dod, C.rock, 0.9, 0.2, -0.5, 0.6, 0.4, 0.6, 0.2, rnd(3, 0), 0.1);
      PG(GEO.box, C.lava, 0.1, 0.04, 0.1, 0.9, 0.02, 0.08, 0, 0.4, 0, 1.2);
      break;
    }
    case 'volcano_vent':
      PG(GEO.disc, C.lava, 0, 0.028, 0, 1.15, 1.15, 1, -Math.PI / 2, 0, 0, 1.25);
      P(GEO.cone6, C.basalt, 0, 0.62, 0, 2.1, 1.25, 2.1);
      P(GEO.cyl, C.rockDark, 0, 1.23, 0, 0.75, 0.16, 0.75);
      PG(GEO.disc, C.lavaHot, 0, 1.31, 0, 0.68, 0.68, 1, -Math.PI / 2, 0, 0, 1.8);
      PG(GEO.box, C.lava, 0.4, 0.66, 0.3, 0.16, 0.85, 0.09, 0.25, 0.5, 0.5, 1.35);
      P(GEO.dod, C.basaltLight, 0.9, 0.25, -0.4, 0.55, 0.4, 0.55, 0.2, 0.8, 0.1);
      P(GEO.dod, C.rock, -0.8, 0.2, 0.5, 0.5, 0.35, 0.5, 0.1, 0.4, 0.2);
      break;

    // ---------------- 晶簇 ----------------
    case 'crystal_cluster':
      P(GEO.dod, C.rockDark, 0, 0.35, 0, 1.15, 0.7, 1.0, 0, rnd(3, 0), 0);
      PG(GEO.oct, C.crystalBlue, 0, 1.25, 0, 0.6, 2.3, 0.6, 0.08, 0, 0.1, 1.35);
      PG(GEO.oct, C.crystalCyan, 0.55, 0.9, 0.15, 0.4, 1.6, 0.4, -0.3, 0.5, -0.35, 1.3);
      PG(GEO.oct, C.crystalCyan, -0.5, 0.85, -0.2, 0.38, 1.5, 0.38, 0.3, 1.0, 0.4, 1.3);
      PG(GEO.oct, C.crystalViolet, 0.15, 0.75, -0.55, 0.34, 1.25, 0.34, -0.45, 0.4, 0.2, 1.15);
      PG(GEO.oct, C.crystalViolet, -0.25, 0.65, 0.55, 0.3, 1.1, 0.3, 0.35, 1.2, -0.3, 1.15);
      PG(GEO.oct, C.crystalBlue, 0.8, 0.2, 0.5, 0.2, 0.45, 0.2, 0.2, 0.6, 0.4, 1.1);
      break;
    case 'crystal_spire':
      P(GEO.dod, C.rockDark, 0, 0.3, 0, 1.0, 0.6, 0.9, 0, rnd(3, 0), 0);
      PG(GEO.oct, C.crystalCyan, 0, 2.1, 0, 0.72, 3.6, 0.72, 0.04, 0, 0.06, 1.4);
      PG(GEO.oct, C.crystalBlue, 0.55, 1.45, 0.2, 0.5, 2.4, 0.5, -0.25, 0, -0.3, 1.3);
      PG(GEO.oct, C.crystalViolet, -0.5, 1.2, -0.25, 0.42, 1.9, 0.42, 0.25, 0, 0.32, 1.2);
      PG(GEO.oct, C.crystalBlue, 0.85, 0.35, -0.45, 0.26, 0.8, 0.26, 0.3, 0.8, 0.5, 1.15);
      break;
    case 'crystal_fissure':
      P(GEO.disc, C.rockDark, 0, 0.015, 0, 1.4, 1.4, 1, -Math.PI / 2, 0, 0);
      PG(GEO.disc, C.crystalCyan, 0, 0.03, 0, 0.9, 0.55, 1, -Math.PI / 2, 0, 0, 1.25);
      PG(GEO.box, C.crystalBlue, 0.4, 0.035, 0.1, 1.6, 0.02, 0.14, 0, 0.5, 0, 1.2);
      PG(GEO.box, C.crystalBlue, -0.35, 0.035, -0.2, 1.2, 0.02, 0.1, 0, -0.7, 0, 1.2);
      PG(GEO.oct, C.crystalCyan, 0.9, 0.3, 0.4, 0.22, 0.6, 0.22, 0.3, 0, 0.3, 1.3);
      PG(GEO.oct, C.crystalBlue, -0.9, 0.26, -0.3, 0.2, 0.5, 0.2, -0.3, 0, 0.2, 1.2);
      PG(GEO.oct, C.crystalViolet, 0.15, 0.22, -0.8, 0.16, 0.4, 0.16, 0.2, 0, -0.2, 1.15);
      break;

    // ---------------- 机械废墟 ----------------
    case 'building':
      P(GEO.box, C.stone, 0, 1.7, 0, 2.4, 3.4, 2.0);
      P(GEO.box, C.stoneDark, 0, 0.25, 0, 2.6, 0.5, 2.2);
      P(GEO.box, C.stoneDark, -0.3, 3.65, 0, 1.5, 0.6, 2.05, 0, 0, 0.04);
      P(GEO.box, C.stoneDark, 0.85, 3.4, 0.3, 0.6, 0.9, 1.0, 0.05, 0.2, -0.1);
      P(GEO.box, C.steelDark, 1.22, 1.0, 0, 0.08, 1.9, 0.9);
      PG(GEO.box, C.window, 1.22, 2.2, 0.55, 0.07, 0.5, 0.42, 0, 0, 0, 1.25);
      PG(GEO.box, C.window, 1.22, 2.2, -0.55, 0.07, 0.5, 0.42, 0, 0, 0, 1.1);
      PG(GEO.box, C.window, 1.22, 2.95, 0.55, 0.07, 0.42, 0.42, 0, 0, 0, 0.9);
      P(GEO.box, C.steelDark, 1.22, 2.95, -0.55, 0.07, 0.42, 0.42);
      PG(GEO.box, C.window, -1.22, 2.15, -0.45, 0.07, 0.5, 0.42, 0, 0, 0, 1.05);
      P(GEO.box, C.steelDark, -1.22, 2.15, 0.45, 0.07, 0.5, 0.42);
      PG(GEO.box, C.window, -1.22, 2.9, 0.45, 0.07, 0.4, 0.42, 0, 0, 0, 0.8);
      PG(GEO.box, C.window, 0.55, 2.2, 1.02, 0.42, 0.5, 0.07, 0, 0, 0, 1.2);
      P(GEO.box, C.steelDark, -0.55, 2.2, 1.02, 0.42, 0.5, 0.07);
      P(GEO.cyl, C.steel, -0.7, 4.1, 0.5, 0.06, 0.9, 0.06, 0.2, 0, 0.25);
      P(GEO.cyl, C.steel, -0.5, 4.0, -0.5, 0.06, 0.8, 0.06, -0.15, 0, -0.2);
      P(GEO.cyl, C.steel, 0.4, 4.15, -0.2, 0.06, 0.7, 0.06, 0.1, 0, 0.3);
      P(GEO.box, C.stoneDark, 1.2, 0.25, 0.8, 0.7, 0.45, 0.6, 0.2, 0.5, 0.3);
      P(GEO.box, C.stone, -1.1, 0.2, -0.75, 0.5, 0.35, 0.55, 0.1, 0.9, 0.2);
      break;
    case 'wall':
      P(GEO.box, C.stone, -0.9, 1.05, 0, 1.0, 2.1, 0.38, 0, 0, 0.03);
      P(GEO.box, C.stoneDark, 0.05, 0.78, 0, 0.95, 1.55, 0.38, 0, 0, -0.04);
      P(GEO.box, C.stone, 0.95, 0.52, 0, 0.95, 1.05, 0.38, 0, 0, 0.05);
      P(GEO.box, C.stoneDark, 0, 0.16, 0, 2.9, 0.32, 0.52);
      P(GEO.cyl, C.steel, -0.9, 2.28, 0, 0.05, 0.4, 0.05, 0, 0, 0.25);
      P(GEO.cyl, C.steel, 0.05, 1.75, 0, 0.05, 0.5, 0.05, 0.2, 0, -0.2);
      P(GEO.box, C.stoneDark, 1.2, 0.25, 0.7, 0.8, 0.4, 0.7, 0.2, 0.4, 0.3);
      P(GEO.box, C.stone, -1.3, 0.16, -0.6, 0.5, 0.3, 0.4, 0, 0.6, 0.2);
      break;
    case 'barrier':
      P(GEO.box, C.stoneDark, 0, 0.14, 0, 1.8, 0.28, 0.55);
      P(GEO.box, C.stone, 0, 0.55, 0, 1.65, 0.55, 0.3);
      P(GEO.box, C.hazard, 0, 0.86, 0, 1.7, 0.22, 0.34);
      for (const sx of [-0.65, -0.2, 0.25, 0.7]) {
        P(GEO.box, C.steelDark, sx, 0.87, 0.17, 0.14, 0.23, 0.02, 0, 0, 0.4);
      }
      PG(GEO.sph, C.lamp, -0.72, 1.08, 0, 0.16, 0.16, 0.16, 0, 0, 0, 1.8);
      PG(GEO.sph, 0xff4040, 0.72, 1.08, 0, 0.16, 0.16, 0.16, 0, 0, 0, 1.5);
      P(GEO.box, C.steelDark, -0.55, 0.02, 0.35, 0.3, 0.16, 0.4);
      P(GEO.box, C.steelDark, 0.55, 0.02, 0.35, 0.3, 0.16, 0.4);
      break;
    case 'lamp':
      P(GEO.cyl, C.steelDark, 0, 0.12, 0, 0.5, 0.24, 0.5);
      P(GEO.cyl, C.steel, 0, 2.25, 0, 0.16, 4.5, 0.16);
      P(GEO.cyl, C.steel, 0.48, 4.4, 0, 0.12, 1.05, 0.12, 0, 0, -Math.PI / 2);
      P(GEO.box, C.steelDark, 0.95, 4.28, 0, 0.5, 0.22, 0.38);
      PG(GEO.box, C.lamp, 0.95, 4.14, 0, 0.42, 0.08, 0.3, 0, 0, 0, 1.9);
      P(GEO.box, C.steelDark, 0, 0.35, 0, 0.28, 0.5, 0.28);
      break;
    case 'rubble':
      P(GEO.box, C.stoneDark, 0, 0.3, 0, 1.3, 0.6, 1.0, 0.15, 0.4, 0.2);
      P(GEO.box, C.stone, 0.6, 0.28, 0.2, 0.8, 0.55, 0.7, 0.2, 0.8, -0.15);
      P(GEO.box, C.stone, -0.55, 0.22, -0.25, 0.75, 0.45, 0.65, -0.2, 0.3, 0.25);
      P(GEO.dod, C.stoneDark, 0.1, 0.7, -0.1, 0.55, 0.4, 0.5, 0.3, 0.5, 0.2);
      P(GEO.cyl, C.rust, 0.4, 0.72, 0.25, 0.12, 1.0, 0.12, 0.4, 0.3, 0.7);
      P(GEO.cyl, C.steel, -0.4, 0.65, 0, 0.06, 0.95, 0.06, -0.3, 0.2, 0.9);
      P(GEO.box, C.steelDark, -0.75, 0.16, 0.55, 0.5, 0.3, 0.4, 0.1, 0.6, 0.2);
      break;

    // ---------------- 丛林 ----------------
    case 'tree':
      P(GEO.cyl, C.wood, 0, 2.0, 0, 0.58, 4.0, 0.58, 0.02, 0, 0.04);
      P(GEO.cyl, C.trunk, 0.35, 2.9, 0.1, 0.22, 1.6, 0.22, 0.2, 0, -0.55);
      P(GEO.cyl, C.trunk, -0.3, 2.6, -0.15, 0.2, 1.4, 0.2, -0.25, 0, 0.6);
      P(GEO.cone, C.trunkDark, 0.35, 0.28, 0.3, 0.35, 0.6, 0.35, 0.5, 0, 1.1);
      P(GEO.cone, C.trunkDark, -0.35, 0.28, 0.25, 0.35, 0.6, 0.35, 0.5, 0, -1.1);
      P(GEO.cone, C.trunkDark, 0, 0.28, -0.4, 0.35, 0.6, 0.35, -1.1, 0, 0);
      P(GEO.ico, C.leafDark, 0, 4.1, 0, 1.9, 1.35, 1.9, 0, 0.2, 0);
      P(GEO.ico, C.leaf, 0.85, 3.85, 0.35, 1.35, 1.05, 1.35, 0.2, 0.8, 0.1);
      P(GEO.ico, C.leaf, -0.75, 3.95, -0.4, 1.3, 1.05, 1.3, -0.1, 0.4, -0.2);
      P(GEO.ico, C.leafLight, 0.05, 4.75, -0.15, 1.35, 1.0, 1.35, 0.1, 0.5, 0.1);
      P(GEO.ico, C.leafLight, -0.35, 4.35, 0.75, 1.0, 0.85, 1.0, 0.3, 0.2, 0.2);
      P(GEO.cyl, C.leafDark, 0.95, 3.3, 0.5, 0.07, 1.3, 0.07, 0.15, 0, 0.12);
      P(GEO.cyl, C.leafDark, -0.85, 3.4, -0.3, 0.06, 1.1, 0.06, -0.1, 0, -0.08);
      break;
    case 'tree_big':
      P(GEO.cyl, C.wood, 0, 2.7, 0, 1.1, 5.4, 1.1, 0.02, 0, 0.03);
      P(GEO.cone, C.trunkDark, 0.75, 0.45, 0.3, 0.55, 1.2, 0.55, 0.45, 0, 1.0);
      P(GEO.cone, C.trunkDark, -0.75, 0.45, 0.25, 0.55, 1.2, 0.55, 0.45, 0, -1.0);
      P(GEO.cone, C.trunkDark, 0.1, 0.45, -0.8, 0.55, 1.2, 0.55, -1.0, 0, 0.1);
      P(GEO.cone, C.trunkDark, -0.1, 0.45, 0.85, 0.55, 1.2, 0.55, 1.0, 0, 0.1);
      P(GEO.ico, C.leafDark, 0, 5.7, 0, 2.7, 1.9, 2.7, 0, 0.2, 0);
      P(GEO.ico, C.leaf, 1.4, 5.1, 0.5, 1.9, 1.4, 1.9, 0.15, 0.7, 0.1);
      P(GEO.ico, C.leaf, -1.3, 5.2, -0.5, 1.9, 1.45, 1.9, -0.1, 0.4, -0.15);
      P(GEO.ico, C.leafLight, 0.3, 6.5, -0.3, 1.9, 1.35, 1.9, 0.1, 0.5, 0.1);
      P(GEO.ico, C.leaf, -0.4, 5.65, 1.2, 1.5, 1.15, 1.5, 0.25, 0.2, 0.2);
      P(GEO.cyl, C.leafDark, 1.55, 4.5, 0.6, 0.1, 2.0, 0.1, 0.12, 0, 0.15);
      P(GEO.cyl, C.leafDark, -1.45, 4.6, -0.4, 0.09, 1.8, 0.09, -0.1, 0, -0.1);
      PG(GEO.sph, C.podGlow, 1.0, 5.4, 0.9, 0.3, 0.3, 0.3, 0, 0, 0, 1.4);
      PG(GEO.sph, C.podGlow, -0.9, 5.1, 1.1, 0.26, 0.26, 0.26, 0, 0, 0, 1.3);
      PG(GEO.sph, C.podGlow, 0.2, 4.9, -1.3, 0.28, 0.28, 0.28, 0, 0, 0, 1.3);
      break;
    case 'mushroom':
      P(GEO.cyl, C.mushStem, 0, 0.85, 0, 0.5, 1.7, 0.5);
      P(GEO.cyl, C.mushStem, 0, 1.66, 0, 1.45, 0.18, 1.45);
      P(GEO.sph, C.mushCap, 0, 1.85, 0, 1.9, 1.1, 1.9);
      PG(GEO.sph, C.mushGlow, 0.55, 2.2, 0.25, 0.28, 0.14, 0.28, 0, 0, 0, 1.6);
      PG(GEO.sph, C.mushGlow, -0.45, 2.25, -0.2, 0.24, 0.12, 0.24, 0, 0, 0, 1.5);
      PG(GEO.sph, C.mushGlow, 0.1, 2.32, 0.6, 0.2, 0.1, 0.2, 0, 0, 0, 1.5);
      PG(GEO.sph, C.mushGlow, -0.25, 2.15, 0.55, 0.16, 0.09, 0.16, 0, 0, 0, 1.4);
      P(GEO.sph, C.mushStem, 0.75, 0.2, 0.35, 0.45, 0.4, 0.45);
      P(GEO.sph, C.mushCap, 0.75, 0.45, 0.35, 0.7, 0.42, 0.7);
      PG(GEO.sph, C.mushGlow, 0.75, 0.63, 0.35, 0.14, 0.06, 0.14, 0, 0, 0, 1.4);
      break;
    case 'bush':
      P(GEO.ico, C.leafDark, 0, 0.45, 0, 1.3, 0.9, 1.3, 0, 0.2, 0);
      P(GEO.ico, C.leaf, 0.55, 0.4, 0.15, 1.0, 0.75, 1.0, 0.1, 0.8, 0.1);
      P(GEO.ico, C.leaf, -0.5, 0.4, -0.2, 0.95, 0.7, 0.95, -0.1, 0.3, -0.1);
      P(GEO.ico, C.leafLight, 0.1, 0.72, -0.1, 0.85, 0.65, 0.85, 0.1, 0.5, 0.1);
      P(GEO.ico, C.leafLight, -0.25, 0.35, 0.55, 0.7, 0.55, 0.7, 0.2, 0.2, 0.2);
      PG(GEO.sph, C.podGlow, 0.4, 0.72, 0.35, 0.16, 0.16, 0.16, 0, 0, 0, 1.3);
      PG(GEO.sph, C.podGlow, -0.35, 0.62, -0.3, 0.14, 0.14, 0.14, 0, 0, 0, 1.2);
      break;
    case 'hive_pod':
      P(GEO.sph, C.purpleDark, 0, 0.65, 0, 2.0, 1.35, 1.8);
      P(GEO.sph, C.purple, 0.75, 0.8, 0.35, 1.0, 1.0, 1.0);
      P(GEO.sph, C.purple, -0.8, 0.72, -0.25, 0.9, 0.95, 0.9);
      P(GEO.torus, C.purple, 0, 0.7, 0, 1.0, 0.9, 1.6, Math.PI / 2, 0, 0);
      P(GEO.torus, C.purpleDark, 0, 1.05, 0, 0.72, 0.6, 1.4, Math.PI / 2, 0, 0.3);
      P(GEO.ico, C.mossDark, 0.6, 0.16, 0.7, 0.7, 0.4, 0.6, 0, 0.4, 0);
      P(GEO.ico, C.moss, -0.5, 0.14, -0.75, 0.65, 0.35, 0.55, 0.1, 0.6, 0);
      PG(GEO.sph, C.podGlow, 0, 1.38, 0.05, 0.6, 0.5, 0.6, 0, 0, 0, 1.35);
      PG(GEO.sph, C.podGlow, 0.9, 0.85, 0.55, 0.38, 0.36, 0.38, 0, 0, 0, 1.25);
      PG(GEO.sph, C.podGlow, -0.75, 0.65, 0.65, 0.3, 0.3, 0.3, 0, 0, 0, 1.2);
      PG(GEO.sph, C.podGlow, 0.25, 0.55, -0.75, 0.32, 0.3, 0.32, 0, 0, 0, 1.15);
      break;
    case 'rock_moss':
      P(GEO.dod, C.rock, 0, 0.55, 0, 1.55, 1.15, 1.4, 0.1, 0.4, 0.05);
      P(GEO.dod, C.rockDark, 0.8, 0.35, 0.35, 0.9, 0.75, 0.85, 0.2, 1.2, 0.1);
      P(GEO.dod, C.rock, -0.75, 0.32, -0.4, 0.85, 0.7, 0.8, -0.1, 0.7, -0.1);
      P(GEO.sph, C.moss, 0, 1.08, 0.05, 1.15, 0.34, 1.0, 0, 0.3, 0);
      P(GEO.sph, C.mossDark, 0.75, 0.68, 0.35, 0.65, 0.28, 0.6, 0, 0.5, 0);
      P(GEO.sph, C.mossLight, -0.45, 1.02, -0.25, 0.6, 0.2, 0.55, 0, 0.1, 0.15);
      P(GEO.ico, C.mossLight, 0.2, 1.15, 0.3, 0.35, 0.15, 0.35, 0, 0.4, 0);
      break;
    case 'puddle':
      PG(GEO.disc, 0x2a8a78, 0, 0.022, 0, 1.65, 1.45, 1, -Math.PI / 2, 0, 0, 0.55);
      PG(GEO.disc, 0x56d8a0, 0.15, 0.032, 0.1, 0.85, 0.7, 1, -Math.PI / 2, 0, 0, 0.8);
      P(GEO.disc, C.mossDark, -0.85, 0.035, -0.35, 0.55, 0.45, 1, -Math.PI / 2, 0, 0);
      P(GEO.disc, C.moss, 0.95, 0.035, 0.3, 0.4, 0.34, 1, -Math.PI / 2, 0, 0);
      PG(GEO.sph, 0x8affb0, -0.35, 0.06, 0.35, 0.16, 0.1, 0.16, 0, 0, 0, 1.2);
      PG(GEO.sph, 0x8affb0, 0.45, 0.06, -0.35, 0.12, 0.08, 0.12, 0, 0, 0, 1.2);
      P(GEO.dod, C.rock, 1.35, 0.12, -0.55, 0.4, 0.25, 0.35, 0, 0.3, 0.1);
      P(GEO.dod, C.rockDark, -1.3, 0.1, 0.5, 0.35, 0.22, 0.3, 0, 0.8, 0);
      break;
    default:
      P(GEO.box, C.rock, 0, 0.4, 0, 1.2, 0.8, 1.2, 0.1, 0.4, 0.1);
  }
  const grp = new THREE.Group();
  if (base.length) {
    const m = new THREE.Mesh(mergeParts(base, true), PROP_BASE_MAT);
    m.castShadow = true; m.receiveShadow = false;
    grp.add(m);
  }
  if (glow.length) {
    const m = new THREE.Mesh(mergeParts(glow, false), PROP_GLOW_MAT);
    m.castShadow = false; m.receiveShadow = false;
    grp.add(m);
  }
  return grp;
}

const PROP_BASE_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.16 });
const PROP_GLOW_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });

export function createWorld(canvas) {
  const _v = new THREE.Vector3();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // ---------------- 主题状态 (平滑过渡) ----------------
  const BIOME0 = BIOMES[0];
  let curBiome = BIOME0;
  const _curBase = new THREE.Color().setRGB(...BIOME0.ground);
  const _curAccent = new THREE.Color().setRGB(...BIOME0.accent);
  const _curFog = new THREE.Color(BIOME0.fog);
  const _curDust = new THREE.Color(BIOME0.dust);
  const _curEmberColor = new THREE.Color(BIOME0.emberColor);
  const _tgtBase = _curBase.clone();
  const _tgtAccent = _curAccent.clone();
  const _tgtFog = _curFog.clone();
  const _tgtDust = _curDust.clone();
  const _tgtEmberColor = _curEmberColor.clone();
  let _curDustSize = BIOME0.dustSize, _tgtDustSize = BIOME0.dustSize;
  let _curDustOpacity = BIOME0.dustOpacity, _tgtDustOpacity = BIOME0.dustOpacity;
  let _curEmberOpacity = BIOME0.ember, _tgtEmberOpacity = BIOME0.ember;
  let _curFogDensity = BIOME0.fogDensity, _tgtFogDensity = BIOME0.fogDensity;

  // 灯光当前/目标值
  const L0 = BIOME0.light;
  const _curL = {
    sky: new THREE.Color(L0.hemiSky), ground: new THREE.Color(L0.hemiGround),
    sun: new THREE.Color(L0.sun), rim: new THREE.Color(L0.rim), fill: new THREE.Color(L0.fill),
    hemiInt: L0.hemiInt, sunInt: L0.sunInt, rimInt: L0.rimInt, fillInt: L0.fillInt,
  };
  const _tgtL = {
    sky: _curL.sky.clone(), ground: _curL.ground.clone(),
    sun: _curL.sun.clone(), rim: _curL.rim.clone(), fill: _curL.fill.clone(),
    hemiInt: _curL.hemiInt, sunInt: _curL.sunInt, rimInt: _curL.rimInt, fillInt: _curL.fillInt,
  };

  const scene = new THREE.Scene();
  scene.background = _curFog;
  scene.fog = new THREE.FogExp2(BIOME0.fog, BIOME0.fogDensity);
  scene.fog.color = _curFog;

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 420);
  camera.position.set(0, 21, 15.5);

  // ---------------- 灯光 ----------------
  const hemi = new THREE.HemisphereLight(L0.hemiSky, L0.hemiGround, L0.hemiInt);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(L0.sun, L0.sunInt * 1.5);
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

  const rim = new THREE.DirectionalLight(L0.rim, L0.rimInt * 1.3);
  rim.position.set(-12, 14, -16);
  scene.add(rim);

  const fill = new THREE.PointLight(L0.fill, L0.fillInt * 42, 60, 2);
  fill.position.set(0, 6, 8);
  scene.add(fill);

  // ---------------- 主题地面 ----------------
  const groundMat = new THREE.ShaderMaterial({
    vertexShader: GROUND_VERT,
    fragmentShader: GROUND_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector3() },
      uFogColor: { value: _curFog },
      uFogDensity: { value: BIOME0.fogDensity },
      uBaseColor: { value: _curBase },
      uAccent: { value: _curAccent },
      uStyle: { value: BIOME0.style },
    },
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // ---------------- 场景道具 (主题模板) ----------------
  const propGroup = new THREE.Group();
  scene.add(propGroup);
  const propTemplates = {};
  for (const kind of PROP_KINDS) {
    propTemplates[kind] = [buildPropTemplate(kind, 0), buildPropTemplate(kind, 1)];
  }
  const props = [];
  const _lastPlayer = new THREE.Vector3();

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
  function setPropKind(p, kind) {
    if (p.kind === kind) return;
    if (p.inner) p.group.remove(p.inner);
    const variants = propTemplates[kind] || propTemplates.sandstone;
    p.inner = variants[(Math.random() * variants.length) | 0].clone(true);
    p.group.add(p.inner);
    p.kind = kind;
  }
  function respawnProp(p, around, initial, biome) {
    const bio = biome || curBiome;
    const place = () => {
      const a = Math.random() * TAU;
      const r = initial ? rand(66, 14) : rand(58, 30);
      return { x: around.x + Math.cos(a) * r, z: around.z + Math.sin(a) * r };
    };
    let pos = place();
    // 废墟地图: 实体道具避开蜿蜒公路路面及路肩 (道路上只留干净路面/破损裂缝, 不再"路中间长房子")
    if (bio.id === 'industrial') {
      for (let attempt = 0; attempt < 12; attempt++) {
        if (industrialRoadDist(pos.x, pos.z) > 8.0) break;
        pos = place();
      }
      if (industrialRoadDist(pos.x, pos.z) <= 8.0) {
        const c = industrialRoadCurve(pos.x);
        pos.z = c + (pos.z >= c ? 8.2 : -8.2);
      }
    }
    p.group.position.set(pos.x, 0, pos.z);
    p.group.rotation.y = Math.random() * TAU;
    const s = rand(1.5, 0.55);
    p.group.scale.setScalar(s);
    const kind = pickPropKind(bio);
    setPropKind(p, kind);
    p.radius = (PROP_COLLIDE[kind] || 0) * s;
    p.group.visible = true;
  }
  const PROP_N = 84;
  for (let i = 0; i < PROP_N; i++) {
    const container = new THREE.Group();
    propGroup.add(container);
    const p = { group: container, inner: null, kind: '', radius: 0 };
    respawnProp(p, _lastPlayer, true, curBiome);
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
  // 柔边圆点贴图: 粒子不再是方块像素点
  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = dotCanvas.height = 32;
  const dotCtx = dotCanvas.getContext && dotCanvas.getContext('2d');
  if (dotCtx) {
    const grad = dotCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    dotCtx.fillStyle = grad;
    dotCtx.fillRect(0, 0, 32, 32);
  }
  const softDot = new THREE.CanvasTexture(dotCanvas);
  const dustMat = new THREE.PointsMaterial({
    color: BIOME0.dust, size: BIOME0.dustSize, transparent: true, opacity: BIOME0.dustOpacity,
    map: softDot, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // ---------------- 主题余烬/孢子/萤火 (缓缓上飘) ----------------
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
    color: BIOME0.emberColor, size: 0.15, transparent: true, opacity: BIOME0.ember,
    map: softDot, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  scene.add(embers);

  // ---------------- 后处理链 (three 自带 + 自定义 FinalFX) ----------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Bloom 收敛: 只让自发光的晶簇/熔岩/弹丸轻微泛光, 爆炸/冲击环不再整片泛白
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.36, 0.42, 0.82
  );
  composer.addPass(bloomPass);
  const finalFXPass = new ShaderPass(FinalFXShader);
  composer.addPass(finalFXPass);
  composer.addPass(new OutputPass());

  // ---------------- 状态 ----------------
  const camState = {
    target: new THREE.Vector3(),
    shake: 0, shakeTime: 0, fovKick: 0, ready: false,
    view: 0,
    blend: 0,
  };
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

  function applyLights() {
    hemi.color.copy(_curL.sky);
    hemi.groundColor.copy(_curL.ground);
    hemi.intensity = _curL.hemiInt;
    sun.color.copy(_curL.sun);
    sun.intensity = _curL.sunInt * 1.5;
    rim.color.copy(_curL.rim);
    rim.intensity = _curL.rimInt * 1.3;
    fill.color.copy(_curL.fill);
    fill.intensity = _curL.fillInt * 42;
  }

  function setBiomeTargets(bio) {
    _tgtBase.setRGB(...bio.ground);
    _tgtAccent.setRGB(...bio.accent);
    _tgtFog.set(bio.fog);
    _tgtDust.set(bio.dust);
    _tgtEmberColor.set(bio.emberColor);
    _tgtDustSize = bio.dustSize;
    _tgtDustOpacity = bio.dustOpacity;
    _tgtEmberOpacity = bio.ember;
    _tgtFogDensity = bio.fogDensity;
    const L = bio.light;
    _tgtL.sky.set(L.hemiSky); _tgtL.ground.set(L.hemiGround);
    _tgtL.sun.set(L.sun); _tgtL.rim.set(L.rim); _tgtL.fill.set(L.fill);
    _tgtL.hemiInt = L.hemiInt; _tgtL.sunInt = L.sunInt; _tgtL.rimInt = L.rimInt; _tgtL.fillInt = L.fillInt;
    groundMat.uniforms.uStyle.value = bio.style;
  }

  /** 切换生态区舞台: instant 立即生效 (开局/读档), respawn 重排全部场景道具 */
  function setBiome(id, opts = {}) {
    const bio = biomeById(id);
    curBiome = bio;
    setBiomeTargets(bio);
    if (opts.instant) {
      _curBase.copy(_tgtBase); _curAccent.copy(_tgtAccent); _curFog.copy(_tgtFog);
      _curDust.copy(_tgtDust); _curEmberColor.copy(_tgtEmberColor);
      _curDustSize = _tgtDustSize; _curDustOpacity = _tgtDustOpacity;
      _curEmberOpacity = _tgtEmberOpacity; _curFogDensity = _tgtFogDensity;
      _curL.sky.copy(_tgtL.sky); _curL.ground.copy(_tgtL.ground); _curL.sun.copy(_tgtL.sun);
      _curL.rim.copy(_tgtL.rim); _curL.fill.copy(_tgtL.fill);
      _curL.hemiInt = _tgtL.hemiInt; _curL.sunInt = _tgtL.sunInt; _curL.rimInt = _tgtL.rimInt; _curL.fillInt = _tgtL.fillInt;
      applyLights();
      dustMat.color.copy(_curDust); dustMat.size = _curDustSize; dustMat.opacity = _curDustOpacity;
      emberMat.color.copy(_curEmberColor); emberMat.opacity = _curEmberOpacity;
      groundMat.uniforms.uFogDensity.value = _curFogDensity;
      scene.fog.density = _curFogDensity;
    }
    if (opts.respawn) {
      const around = opts.center || _lastPlayer;
      for (const p of props) respawnProp(p, around, true, curBiome);
    }
    return bio;
  }

  const world = {
    renderer, scene, camera, composer, sun, hemi, ground, dust, props,
    fogColor: _curFog,
    get currentBiome() { return curBiome; },
    setBiome,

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

      camState.blend = damp(camState.blend, camState.view, 5.5, dt);
      const b = clamp(camState.blend, 0, 1);
      const A = VIEWS[0], B = VIEWS[1];
      const posY = lerp(A.posY, B.posY, b);
      const posZ = lerp(A.posZ, B.posZ, b);
      const lookY = lerp(A.lookY, B.lookY, b);
      const lookZ = lerp(A.lookZ, B.lookZ, b);
      const baseFov = lerp(A.fov, B.fov, b);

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
      _lastPlayer.copy(playerPos);
      groundMat.uniforms.uTime.value = time;
      groundMat.uniforms.uPlayer.value.copy(playerPos);
      ground.position.x = playerPos.x;
      ground.position.z = playerPos.z;

      // 主题氛围平滑过渡 (颜色/雾气/灯光/粒子)
      const ck = 1 - Math.exp(-2.6 * Math.max(0.001, dt || 0.016));
      _curBase.lerp(_tgtBase, ck);
      _curAccent.lerp(_tgtAccent, ck);
      _curFog.lerp(_tgtFog, ck);
      _curDust.lerp(_tgtDust, ck);
      _curEmberColor.lerp(_tgtEmberColor, ck);
      _curDustSize += (_tgtDustSize - _curDustSize) * ck;
      _curDustOpacity += (_tgtDustOpacity - _curDustOpacity) * ck;
      _curEmberOpacity += (_tgtEmberOpacity - _curEmberOpacity) * ck;
      _curFogDensity += (_tgtFogDensity - _curFogDensity) * ck;
      _curL.sky.lerp(_tgtL.sky, ck); _curL.ground.lerp(_tgtL.ground, ck);
      _curL.sun.lerp(_tgtL.sun, ck); _curL.rim.lerp(_tgtL.rim, ck); _curL.fill.lerp(_tgtL.fill, ck);
      _curL.hemiInt += (_tgtL.hemiInt - _curL.hemiInt) * ck;
      _curL.sunInt += (_tgtL.sunInt - _curL.sunInt) * ck;
      _curL.rimInt += (_tgtL.rimInt - _curL.rimInt) * ck;
      _curL.fillInt += (_tgtL.fillInt - _curL.fillInt) * ck;
      applyLights();
      dustMat.color.copy(_curDust);
      dustMat.size = _curDustSize;
      dustMat.opacity = _curDustOpacity * (0.9 + 0.1 * Math.sin(time * 0.8));
      emberMat.color.copy(_curEmberColor);
      const emberT = _curEmberOpacity * (0.88 + 0.12 * Math.sin(time * 2.1));
      emberMat.opacity = Math.max(0.02, emberT);
      groundMat.uniforms.uFogDensity.value = _curFogDensity;
      scene.fog.density = _curFogDensity;

      // 道具维护: 离玩家太远的重生到前方 (同一主题)
      let recycled = 0;
      for (const p of props) {
        const dx = p.group.position.x - playerPos.x, dz = p.group.position.z - playerPos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 82 * 82 && recycled < 3) {
          respawnProp(p, playerPos, false, curBiome);
          recycled++;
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
