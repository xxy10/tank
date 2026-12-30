// ============================================================
// world.js — 渲染器 / 场景 / 灯光 / 地面 / postprocessing 特效链
// ============================================================
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect,
         ChromaticAberrationEffect, VignetteEffect, NoiseEffect,
         BlendFunction, ToneMappingEffect, Effect } from 'postprocessing';
import { clamp, damp, rand } from './util.js';

// -------------------- 地面着色器 --------------------
const GROUND_VERT = /* glsl */`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const GROUND_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld;
uniform float uTime;
uniform vec3 uPlayer;
uniform vec3 uFogColor;
uniform float uFogDensity;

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
void main() {
  vec2 p = vWorld.xz;
  vec3 base = vec3(0.030, 0.040, 0.072);
  float cellN = hash21(floor(p / 16.0));
  base += vec3(0.012, 0.018, 0.035) * (cellN - 0.5) * 2.0;
  float n = noise2(p * 0.16) * 0.6 + noise2(p * 0.55) * 0.4;
  base += vec3(0.02, 0.024, 0.03) * n;

  float minor = gridLine(p, 2.0, 1.2);
  float major = gridLine(p, 10.0, 1.6);
  vec3 gridCol = vec3(0.10, 0.42, 0.62);
  base += gridCol * minor * 0.10;
  base += gridCol * major * 0.28;

  vec2 g10 = abs(fract(p / 10.0 - 0.5) - 0.5);
  float node = smoothstep(0.06, 0.0, max(g10.x, g10.y));
  base += vec3(0.35, 0.75, 1.0) * node * 0.22;

  float d = length(p - uPlayer.xz);
  float ring = smoothstep(0.08, 0.0, abs(fract(d / 8.0) - 0.5) * 8.0);
  float ringFade = smoothstep(22.0, 4.0, d);
  base += vec3(0.12, 0.5, 0.75) * ring * ringFade * 0.10;
  float glow = smoothstep(9.0, 0.0, d);
  base += vec3(0.08, 0.20, 0.30) * glow * 0.35;

  float fogF = 1.0 - exp(-pow(length(cameraPosition - vWorld) * uFogDensity, 2.0));
  vec3 col = mix(base, uFogColor, fogF);
  gl_FragColor = vec4(col, 1.0);
}`;

// -------------------- 受击/低血量 自定义全屏特效 --------------------
const DamageFlashShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uLowHp: { value: 0 },
    uFlash: { value: 0 },
    uRed: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uLowHp, uFlash, uRed;
    varying vec2 vUv;
    void mainImage(in vec2 inUV, out vec4 outColor) {
      vec4 col = texture2D(tDiffuse, inUV);
      vec2 c = inUV - 0.5;
      float r2 = dot(c, c);
      float edge = smoothstep(0.05, 0.55, r2 * 1.9);
      col.rgb += vec3(0.85, 0.05, 0.03) * uRed * edge * 1.6;
      col.rgb += vec3(0.55, 0.05, 0.03) * uLowHp * edge * (0.5 + 0.5 * sin(uTime * 5.5));
      col.rgb += vec3(1.0, 0.94, 0.8) * uFlash * 0.45;
      outColor = col;
    }`,
};

class DamageFlashEffect extends Effect {
  constructor() {
    super('DamageFlash', DamageFlashShader.fragmentShader, {
      uniforms: new Map(Object.entries(DamageFlashShader.uniforms)),
      vertexShader: DamageFlashShader.vertexShader,
      blendFunction: BlendFunction.NORMAL,
    });
  }
}

export function createWorld(canvas) {
  const _v = new THREE.Vector3();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const FOG_COLOR = new THREE.Color(0x070a16);
  scene.background = FOG_COLOR.clone();
  scene.fog = new THREE.FogExp2(FOG_COLOR.getHex(), 0.0105);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 420);
  camera.position.set(0, 21, 15.5);

  // ---------------- 灯光 ----------------
  const hemi = new THREE.HemisphereLight(0x7f9cff, 0x1a1226, 0.5);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe9d0, 2.0);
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

  const rim = new THREE.DirectionalLight(0x6f8cff, 0.85);
  rim.position.set(-12, 14, -16);
  scene.add(rim);

  const fill = new THREE.PointLight(0xff8a1e, 26, 55, 2);
  fill.position.set(0, 6, 8);
  scene.add(fill);

  // ---------------- 地面 ----------------
  const groundMat = new THREE.ShaderMaterial({
    vertexShader: GROUND_VERT,
    fragmentShader: GROUND_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector3() },
      uFogColor: { value: FOG_COLOR.clone() },
      uFogDensity: { value: 0.0105 },
    },
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // ---------------- 场景道具 ----------------
  const propGroup = new THREE.Group();
  scene.add(propGroup);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x141b2e, roughness: 0.92, metalness: 0.1 });
  const rockGeos = [
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.ConeGeometry(0.9, 1.8, 5),
  ];
  const crystalMats = [
    new THREE.MeshStandardMaterial({ color: 0x1a6cff, emissive: 0x1e6cff, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0xff7a1e, emissive: 0xff6a10, emissiveIntensity: 1.5, roughness: 0.25, metalness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0x43e0b0, emissive: 0x1fd0a0, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.3 }),
  ];
  const crystalGeo = new THREE.OctahedronGeometry(0.42, 0);
  const props = [];
  function respawnProp(p, around, initial) {
    const a = Math.random() * Math.PI * 2;
    const r = initial ? rand(66, 14) : rand(58, 30);
    p.group.position.set(around.x + Math.cos(a) * r, 0, around.z + Math.sin(a) * r);
    p.group.rotation.y = Math.random() * 6.28;
    const s = rand(1.7, 0.5);
    p.group.scale.setScalar(s);
    p.group.visible = true;
  }
  for (let i = 0; i < 54; i++) {
    const g = new THREE.Group();
    const rock = new THREE.Mesh(rockGeos[i % 3], rockMat);
    rock.position.y = 0.25;
    rock.rotation.set(rand(0.4, 0), rand(3, 0), rand(0.4, 0));
    rock.scale.set(rand(1.2, 0.6), rand(0.9, 0.4), rand(1.2, 0.6));
    g.add(rock);
    if (i % 3 === 0) {
      const cm = crystalMats[i % crystalMats.length];
      const n = 2 + (i % 3);
      for (let k = 0; k < n; k++) {
        const c = new THREE.Mesh(crystalGeo, cm);
        c.position.set(rand(0.7, -0.7), rand(1.5, 0.6), rand(0.7, -0.7));
        c.scale.set(rand(1.1, 0.5), rand(2.4, 1.2), rand(1.1, 0.5));
        c.rotation.set(rand(0.5, -0.5), rand(3, 0), rand(0.5, -0.5));
        g.add(c);
      }
    }
    const p = { group: g };
    propGroup.add(g);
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

  // ---------------- 后处理: postprocessing ----------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomEffect = new BloomEffect({
    intensity: 0.9,
    luminanceThreshold: 0.55,
    luminanceSmoothing: 0.25,
    mipmapBlur: true,
    radius: 0.72,
  });
  const chromaticEffect = new ChromaticAberrationEffect({
    blendFunction: BlendFunction.SCREEN,
    radial: true,
    strength: 0.0016,
    hue: 0,
  });
  const vignetteEffect = new VignetteEffect({ darkness: 0.42, offset: new THREE.Vector2() });
  const noiseEffect = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, opacity: 0.05 });
  const damageEffect = new DamageFlashEffect();
  composer.addPass(new EffectPass(camera,
    bloomEffect, chromaticEffect, vignetteEffect, noiseEffect, damageEffect));
  composer.addPass(new ToneMappingEffect());

  // ---------------- 状态 ----------------
  const camState = {
    target: new THREE.Vector3(),
    shake: 0, shakeTime: 0, fovKick: 0, ready: false,
  };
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
    fogColor: FOG_COLOR,

    shake(amount) { camState.shake = Math.min(1.6, camState.shake + amount); },
    flash(amount) { fx.flash = Math.min(1, fx.flash + amount); },
    redFlash(amount) { fx.red = Math.min(1, fx.red + amount); },
    setLowHp(v) { fx.lowHp = v; },
    setCA(v) { chromaticEffect.strength = 0.0016 + v * 0.008; },

    updateCamera(target, dt, opts = {}) {
      if (!camState.ready) { camState.target.copy(target); camState.ready = true; }
      const k = 1 - Math.exp(-6.5 * dt);
      camState.target.x += (target.x - camState.target.x) * k;
      camState.target.z += (target.z - camState.target.z) * k;
      const tx = camState.target.x + (opts.leadX || 0);
      const tz = camState.target.z + (opts.leadZ || 0);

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
      const fov = 50 + camState.fovKick;
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

      camera.position.set(tx + sx, 21 + sy, tz + 15.5 + sz);
      camera.lookAt(tx + sx * 0.5, 0.9, tz - 2.2 + sz * 0.5);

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
      fill.position.set(playerPos.x, 5.5, playerPos.z + 7);

      for (const p of props) {
        const dx = p.group.position.x - playerPos.x, dz = p.group.position.z - playerPos.z;
        if (dx * dx + dz * dz > 82 * 82) respawnProp(p, playerPos, false);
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

      fx.flash = Math.max(0, fx.flash - dt * 3.2);
      fx.red = Math.max(0, fx.red - dt * 2.4);
      damageEffect.uniforms.get('uTime').value = time;
      damageEffect.uniforms.get('uFlash').value = fx.flash;
      damageEffect.uniforms.get('uRed').value = fx.red;
      damageEffect.uniforms.get('uLowHp').value = fx.lowHp;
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
