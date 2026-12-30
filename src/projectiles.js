// ============================================================
// projectiles.js — 弹丸系统: 玩家弹 / 敌弹 / 爆炸伤害 / 预警圈
// ============================================================
import * as THREE from 'three';
import { SpatialHash, dist2, TAU, rand } from './util.js';
import { sfx } from './audio.js';

const sphereGeo = new THREE.SphereGeometry(0.5, 8, 6);

export function createProjectiles(world, fx, enemies) {
  const scene = world.scene;

  // ---------- 玩家弹丸池 ----------
  const bullets = [];
  const MAX_BULLETS = 320;
  const bulletGeo = new THREE.SphereGeometry(0.16, 6, 5);
  for (let i = 0; i < MAX_BULLETS; i++) {
    const m = new THREE.Mesh(bulletGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    m.visible = false;
    scene.add(m);
    bullets.push({
      mesh: m, active: false,
      x: 0, y: 0.9, z: 0, vx: 0, vz: 0,
      life: 0, dmg: 0, radius: 0, crit: false,
      pierce: 0, color: 0xffffff, size: 0.16,
      hitSet: null, kind: 'bullet', // bullet | missile | mine | rocket
      target: null, turnRate: 0, accel: 0,
    });
  }
  let bCursor = 0;

  function spawnBullet(opts) {
    const b = bullets[bCursor]; bCursor = (bCursor + 1) % MAX_BULLETS;
    b.active = true;
    b.x = opts.x; b.y = opts.y ?? 0.9; b.z = opts.z;
    b.vx = opts.vx; b.vz = opts.vz;
    b.dmg = opts.dmg; b.radius = opts.radius ?? 0.22;
    b.crit = opts.crit ?? false;
    b.pierce = opts.pierce ?? 0;
    b.color = opts.color ?? 0xffd080;
    b.size = opts.size ?? 0.16;
    b.life = opts.life ?? 2.2;
    b.kind = opts.kind ?? 'bullet';
    b.target = opts.target ?? null;
    b.turnRate = opts.turnRate ?? 0;
    b.accel = opts.accel ?? 0;
    b.hitSet = b.kind === 'beam' ? new Set() : null;
    b.mesh.visible = true;
    b.mesh.position.set(b.x, b.y, b.z);
    b.mesh.material.color.set(b.color);
    b.mesh.scale.setScalar(b.size / 0.16);
    return b;
  }

  // ---------- 敌弹池 ----------
  const ebullets = [];
  const MAX_EB = 400;
  const ebGeo = new THREE.SphereGeometry(0.22, 6, 5);
  for (let i = 0; i < MAX_EB; i++) {
    const m = new THREE.Mesh(ebGeo, new THREE.MeshBasicMaterial({ color: 0xff6040 }));
    m.visible = false;
    scene.add(m);
    ebullets.push({
      mesh: m, active: false,
      x: 0, y: 0.9, z: 0, vx: 0, vz: 0,
      life: 0, dmg: 0, color: 0xff6040,
      warned: false,
    });
  }
  let ebCursor = 0;

  function spawnEBullet(x, y, z, vx, vz, dmg, color) {
    const b = ebullets[ebCursor]; ebCursor = (ebCursor + 1) % MAX_EB;
    b.active = true;
    b.x = x; b.y = y; b.z = z;
    b.vx = vx; b.vz = vz;
    b.dmg = dmg; b.color = color;
    b.life = 4;
    b.mesh.visible = true;
    b.mesh.position.set(x, y, z);
    b.mesh.material.color.set(color);
    return b;
  }

  // ---------- 预警圈 (迫击炮落点) ----------
  const warnings = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    scene.add(m);
    warnings.push({ mesh: m, active: false, x: 0, z: 0, t: 0, dur: 1.1, dmg: 0, aoe: 2.4 });
  }
  let wCursor = 0;
  function warnLanding(x, z, dmg, aoe, delay = 1.1) {
    const w = warnings[wCursor]; wCursor = (wCursor + 1) % warnings.length;
    w.active = true; w.t = 0; w.dur = delay;
    w.x = x; w.z = z; w.dmg = dmg; w.aoe = aoe;
    w.mesh.visible = true;
    w.mesh.position.set(x, 0.05, z);
    w.mesh.material.opacity = 0.75;
  }

  // ---------- 地雷 ----------
  const mines = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xff8a3a }));
    m.visible = false;
    scene.add(m);
    mines.push({ mesh: m, active: false, x: 0, z: 0, dmg: 45, radius: 3.2, arming: 0.5 });
  }
  let mineCursor = 0;
  function dropMine(x, z, dmg, radius) {
    const m = mines[mineCursor]; mineCursor = (mineCursor + 1) % mines.length;
    m.active = true;
    m.x = x; m.z = z; m.dmg = dmg ?? 45; m.radius = radius ?? 3.2;
    m.arming = 0.5;
    m.mesh.visible = true;
    m.mesh.position.set(x, 0.28, z);
  }

  // ---------- 爆炸伤害 (给玩家武器调用) ----------
  function explodeDamage(x, z, radius, dmg, opts = {}) {
    const near = api.query(x, z, radius + 1);
    for (const e of near) {
      if (e.dead || e.state === 'spawn') continue;
      const dx = e.pos.x - x, dz = e.pos.z - z;
      const d2 = dx * dx + dz * dz;
      const rr = radius + e.radius;
      if (d2 > rr * rr) continue;
      const d = Math.sqrt(d2) || 0.001;
      const falloff = 1 - 0.5 * (d / rr); // 中心 100% → 边缘 50%
      const o = {
        dirX: -dx / d, dirZ: -dz / d,
        knock: opts.knock ?? 0,
        knockX: opts.knock ? (-dx / d) * 8 : 0,
        knockZ: opts.knock ? (-dz / d) * 8 : 0,
      };
      enemies.damage(e, dmg * falloff, o);
      if (opts.spark !== false) {
        fx.hitSpark(e.pos.x, e.pos.y + e.radius, e.pos.z, opts.sparkColor, o.dirX, o.dirZ);
      }
    }
  }

  // ---------- 每帧更新 ----------
  function update(dt, playerPos, stats) {
    const pr = 1.1;

    // 玩家弹丸
    for (const b of bullets) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) { b.active = false; b.mesh.visible = false; continue; }

      if (b.kind === 'missile' && b.target && !b.target.dead) {
        // 追踪: heading 朝向速度向量
        const dx = b.target.pos.x - b.x, dz = b.target.pos.z - b.z;
        const desired = Math.atan2(dz, dx);
        let cur = Math.atan2(b.vz, b.vx);
        let diff = desired - cur;
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        const maxTurn = b.turnRate * dt;
        diff = Math.max(-maxTurn, Math.min(maxTurn, diff));
        const speed = Math.hypot(b.vx, b.vz) + b.accel * dt;
        const na = cur + diff;
        b.vx = Math.cos(na) * speed;
        b.vz = Math.sin(na) * speed;
        if (Math.random() < dt * 30) fx.trail(b.x, b.y, b.z, 0xff9a3a, 0.2, 0.35);
      } else if (b.kind === 'missile') {
        b.target = null;
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);

      // 出界
      const dxp = b.x - playerPos.x, dzp = b.z - playerPos.z;
      if (dxp * dxp + dzp * dzp > 55 * 55) { b.active = false; b.mesh.visible = false; continue; }

      // 命中检测
      const near = api.query(b.x, b.z, b.radius + 1.2);
      for (const e of near) {
        if (e.dead || e.state === 'spawn') continue;
        if (b.hitSet && b.hitSet.has(e)) continue;
        const rr = b.radius + e.radius;
        if (dist2(b.x, b.z, e.pos.x, e.pos.z) > rr * rr) continue;
        if (b.hitSet) b.hitSet.add(e);
        const impact = b.kind === 'rocket' || b.kind === 'missile' || b.radius > 0.4;
        if (impact) {
          const rad = b.radius > 0.4 ? b.radius * 5 : 2.2;
          explodeDamage(b.x, b.z, rad, b.dmg, {
            knock: b.kind === 'rocket',
            sparkColor: b.color,
          });
          fx.explode(b.x, b.z, { radius: rad * 0.6, color: b.color });
          if (b.kind === 'rocket' || b.kind === 'missile') {
            b.active = false; b.mesh.visible = false; break;
          }
        } else {
          const o = { dirX: b.vx, dirZ: b.vz };
          enemies.damage(e, b.dmg, o);
          fx.hitSpark(b.x, b.y, b.z, b.color, b.vx, b.vz);
          if (b.pierce > 0) b.pierce--;
          else { b.active = false; b.mesh.visible = false; break; }
        }
      }
    }

    // 敌弹
    for (const b of ebullets) {
      if (!b.active) continue;
      b.life -= dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);
      const dx = b.x - playerPos.x, dz = b.z - playerPos.z;
      const hitR = 1.2;
      if (b.life <= 0 || dx * dx + dz * dz > 55 * 55) {
        b.active = false; b.mesh.visible = false; continue;
      }
      if (dx * dx + dz * dz < hitR * hitR) {
        b.active = false; b.mesh.visible = false;
        hooksRef.onPlayerHit({ dmg: b.dmg, x: b.x, z: b.z, color: b.color });
        continue;
      }
    }

    // 预警圈 -> 落弹
    for (const w of warnings) {
      if (!w.active) continue;
      w.t += dt;
      const k = w.t / w.dur;
      if (k >= 1) {
        w.active = false; w.mesh.visible = false;
        explodeDamage(w.x, w.z, w.aoe, w.dmg, { knock: false });
        fx.explode(w.x, w.z, { radius: w.aoe, color: 0xff5a2a });
        sfx.explosion(1.1);
        continue;
      }
      w.mesh.material.opacity = 0.75 * (0.5 + 0.5 * Math.sin(w.t * 18));
      const s = 1 + k * (w.aoe - 1);
      w.mesh.scale.set(s, 1, s);
    }

    // 地雷 (敌方)
    for (const m of mines) {
      if (!m.active) continue;
      m.arming -= dt;
      m.mesh.rotation.y += dt * 2;
      const dx = m.x - playerPos.x, dz = m.z - playerPos.z;
      if (m.arming <= 0 && dx * dx + dz * dz < 1.6 * 1.6) {
        m.active = false; m.mesh.visible = false;
        explodeDamage(m.x, m.z, m.radius, m.dmg, {});
        hooksRef.onPlayerHit({ dmg: m.dmg * 0.5, x: m.x, z: m.z, color: 0xffaa3a, explosive: true });
        fx.explode(m.x, m.z, { radius: m.radius, color: 0xff8a3a });
        sfx.explosion(0.9);
      }
    }
  }

  // ---------- 公开接口 ----------
  let hooksRef = null;
  const api = {
    bullets, ebullets,
    setHooks(h) { hooksRef = h; },
    spawnBullet,
    spawnEBullet,
    warnLanding,
    dropEnemyMine(x, z) { dropMine(x, z, 22, 2.6); },
    dropPlayerMine(x, z, dmg, radius) { dropMine(x, z, dmg, radius); },
    explodeDamage,
    update,
    clear() {
      for (const b of bullets) { b.active = false; b.mesh.visible = false; }
      for (const b of ebullets) { b.active = false; b.mesh.visible = false; }
      for (const w of warnings) { w.active = false; w.mesh.visible = false; }
      for (const m of mines) { m.active = false; m.mesh.visible = false; }
    },
  };

  // 敌人空间哈希在 enemies 模块内维护, 这里暴露一个查询桥接
  let queryFn = null;
  api.setQuery = (fn) => { queryFn = fn; };
  api.query = (x, z, r) => (queryFn ? queryFn(x, z, r) : []);

  return api;
}
