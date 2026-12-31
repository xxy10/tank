// ============================================================
// projectiles.js — 弹丸系统: 玩家弹 / 敌弹 / 爆炸伤害 / 预警圈 / 地雷
// ============================================================
import * as THREE from 'three';
import { pointSegDist2, TAU, rand } from './util.js';
import { sfx } from './audio.js';

export function createProjectiles(world, fx, enemies) {
  const scene = world.scene;
  let curStats = null; // 每帧由 game 传入, 供暴击/连锁/反射等词条使用

  // 共享材质缓存 (按颜色复用, 避免几百个同色独立材质)
  const matCache = new Map();
  function getMat(color) {
    let m = matCache.get(color);
    if (!m) { m = new THREE.MeshBasicMaterial({ color }); matCache.set(color, m); }
    return m;
  }

  // ---------- 玩家弹丸池 ----------
  const bullets = [];
  const MAX_BULLETS = 320;
  const bulletGeo = new THREE.SphereGeometry(0.16, 6, 5);
  for (let i = 0; i < MAX_BULLETS; i++) {
    const m = new THREE.Mesh(bulletGeo, getMat(0xffffff));
    m.visible = false;
    scene.add(m);
    bullets.push({
      mesh: m, active: false,
      x: 0, y: 0.9, z: 0, vx: 0, vz: 0,
      life: 0, dmg: 0, radius: 0, crit: false,
      pierce: 0, color: 0xffffff, size: 0.16,
      hitSet: null, kind: 'bullet', // bullet | missile | mine | rocket
      target: null, turnRate: 0, accel: 0,
      aoe: 0, trailColor: 0xffffff, trailLv: 0, // 强化外观: 爆炸范围 / 拖尾颜色与等级
      split: 0, splitChild: false, // 分裂弹头: 命中后分裂出的破片数量 / 是否为破片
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
    b.aoe = opts.aoe ?? 0;
    b.trailColor = opts.trailColor ?? b.color;
    b.trailLv = opts.trailLv ?? 0;
    b.split = opts.split ?? 0;
    b.splitChild = !!opts.splitChild;
    // 穿透弹需要记录已命中目标, 避免同一目标重复结算
    if (b.pierce > 0) {
      if (!b.hitSet) b.hitSet = new Set();
      else b.hitSet.clear();
    } else {
      b.hitSet = null;
    }
    b.mesh.visible = true;
    b.mesh.material = getMat(b.color);
    b.mesh.position.set(b.x, b.y, b.z);
    b.mesh.scale.setScalar(b.size / 0.16);
    return b;
  }

  // ---------- 敌弹池 ----------
  const ebullets = [];
  const MAX_EB = 400;
  const ebGeo = new THREE.SphereGeometry(0.22, 6, 5);
  for (let i = 0; i < MAX_EB; i++) {
    const m = new THREE.Mesh(ebGeo, getMat(0xff6040));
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
    b.mesh.material = getMat(color);
    b.mesh.position.set(x, y, z);
    return b;
  }

  // ---------- 预警圈 (迫击炮/轰炸落点) ----------
  // 几何直接旋转到 XZ 地面平面, 之后 scale.set(s, 1, s) 才能在水平面内等比放大成圆形;
  // 若对 mesh 用 rotation.x = -PI/2 再 scale(s, 1, s), 局部 Y(缩放 1) 对应世界 Z, 会变成椭圆。
  const warnGeo = new THREE.RingGeometry(0.9, 1, 40);
  warnGeo.rotateX(-Math.PI / 2);
  const warnings = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(warnGeo, new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    m.visible = false;
    scene.add(m);
    warnings.push({ mesh: m, active: false, x: 0, z: 0, t: 0, dur: 1.1, dmg: 0, aoe: 2.4, owner: 'enemy' });
  }
  let wCursor = 0;
  function warnLanding(x, z, dmg, aoe, delay = 1.1, opts = {}) {
    const w = warnings[wCursor]; wCursor = (wCursor + 1) % warnings.length;
    w.active = true; w.t = 0; w.dur = delay;
    w.x = x; w.z = z; w.dmg = dmg; w.aoe = aoe;
    w.owner = opts.owner || 'enemy';
    w.mesh.visible = true;
    w.mesh.position.set(x, 0.05, z);
    w.mesh.material.color.set(opts.color ?? (w.owner === 'player' ? 0xffd166 : 0xff3a3a));
    w.mesh.material.opacity = 0.75;
  }

  // ---------- 地雷 (玩家与敌人共用池, 靠 owner 区分) ----------
  const mines = [];
  const MAX_MINES = 24;
  const mineGeo = new THREE.OctahedronGeometry(0.28, 0);
  for (let i = 0; i < MAX_MINES; i++) {
    const m = new THREE.Mesh(mineGeo, new THREE.MeshBasicMaterial({ color: 0xff8a3a }));
    m.visible = false;
    scene.add(m);
    mines.push({ mesh: m, active: false, x: 0, z: 0, dmg: 45, radius: 3.2, arming: 0.5, owner: 'player' });
  }
  let mineCursor = 0;
  function dropMine(x, z, dmg, radius, owner = 'player') {
    const m = mines[mineCursor]; mineCursor = (mineCursor + 1) % MAX_MINES;
    m.active = true;
    m.x = x; m.z = z; m.dmg = dmg ?? 45; m.radius = radius ?? 3.2;
    m.arming = 0.5;
    m.owner = owner;
    m.mesh.visible = true;
    m.mesh.material.color.set(owner === 'enemy' ? 0xff3a3a : 0xff8a3a);
    m.mesh.position.set(x, 0.28, z);
  }

  // ---------- 爆炸伤害 (给玩家武器调用) ----------
  function explodeDamage(x, z, radius, dmg, opts = {}) {
    const near = api.query(x, z, radius + 1);
    const critMul = opts.crit && curStats ? curStats.critMult : 1.5;
    const baseDmg = dmg * (opts.crit ? critMul : 1);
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
      if (opts.crit) o.crit = true;
      enemies.damage(e, baseDmg * falloff, o);
      if (opts.spark !== false) {
        fx.hitSpark(e.pos.x, e.pos.y + e.radius, e.pos.z, opts.sparkColor, o.dirX, o.dirZ);
      }
    }
  }

  /** 主炮命中触发连锁闪电 (电磁弹头) */
  function chainOnHit(x, y, z, dmg, jumps) {
    const cand = api.query(x, z, 10);
    const arr = [];
    for (const e of cand) {
      if (e.dead || e.state === 'spawn') continue;
      const dx = e.pos.x - x, dz = e.pos.z - z;
      arr.push({ e, d2: dx * dx + dz * dz });
    }
    arr.sort((a, b) => a.d2 - b.d2);
    const n = Math.min(jumps, arr.length);
    let fx0 = x, fy0 = y, fz0 = z;
    for (let i = 0; i < n; i++) {
      const e = arr[i].e;
      const ty = e.pos.y + e.radius * 0.8;
      fx.lightning(fx0, fy0, fz0, e.pos.x, ty, e.pos.z, 0x9fd8ff, 0.15);
      enemies.damage(e, dmg, { dirX: 0, dirZ: 0 });
      fx.hitSpark(e.pos.x, ty, e.pos.z, 0x9fd8ff, 0, 0);
      fx0 = e.pos.x; fy0 = ty; fz0 = e.pos.z;
    }
    if (n > 0) sfx.zap();
  }

  /** 弹幕反射: 主炮爆炸清除范围内敌弹, 按概率反弹为玩家子弹 */
  function reflectBullets(x, z, radius, chance = 0.25) {
    const r2 = radius * radius;
    for (const b of ebullets) {
      if (!b.active) continue;
      const dx = b.x - x, dz = b.z - z;
      if (dx * dx + dz * dz > r2) continue;
      b.active = false; b.mesh.visible = false;
      fx.hitSpark(b.x, b.y, b.z, 0x9fe8ff, 0, 0);
      if (Math.random() < chance) {
        spawnBullet({
          x: b.x, y: b.y, z: b.z,
          vx: -b.vx * 1.15, vz: -b.vz * 1.15,
          dmg: b.dmg * 2, radius: 0.26, color: 0x9fe8ff, size: 0.2,
          pierce: 1, life: 1.6,
        });
      }
    }
  }

  /** 分裂弹头: 在命中点按原飞行方向左右扇形放出破片 (35% 伤害, 破片不再分裂) */
  function emitSplit(x, y, z, vx, vz, dmg, radius, size, color, split, trailLv, trailColor, crit) {
    const n = Math.min(5, split | 0);
    if (n <= 0) return;
    const sp = Math.hypot(vx, vz) || 1;
    const dir = Math.atan2(vz, vx);
    const baseSpeed = Math.max(10, sp * 0.85);
    for (let i = 0; i < n; i++) {
      const side = (i % 2 === 0) ? 1 : -1;
      const a = dir + side * (0.55 + Math.floor(i / 2) * 0.32);
      spawnBullet({
        x, y, z,
        vx: Math.cos(a) * baseSpeed, vz: Math.sin(a) * baseSpeed,
        dmg: dmg * 0.35,
        radius: Math.max(0.08, radius * 0.6),
        size: Math.max(0.08, size * 0.7),
        color,
        life: 0.55,
        trailLv: Math.max(0, trailLv - 1),
        trailColor,
        crit,
        split: 0, splitChild: true,
      });
    }
  }

  // ---------- 每帧更新 ----------
  function update(dt, playerPos, stats) {
    curStats = stats || null;

    // 玩家弹丸
    for (const b of bullets) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        // 火箭/导弹引信自爆: 未直接命中也造成范围伤害, 不白白飞空
        if (b.kind === 'rocket' || b.kind === 'missile') {
          const rad = b.aoe || (b.radius > 0.4 ? b.radius * 5 : 2.2);
          explodeDamage(b.x, b.z, rad * 0.85, b.dmg, { sparkColor: b.color, crit: b.crit });
          fx.explode(b.x, b.z, { radius: rad * 0.5, color: b.color });
        }
        const sx = b.x, sy = b.y, sz = b.z, svx = b.vx, svz = b.vz;
        const sd = b.dmg, sr = b.radius, ssz = b.size, sc = b.color, ssplit = b.split;
        const stl = b.trailLv, stc = b.trailColor, scrit = b.crit, schild = b.splitChild;
        b.active = false; b.mesh.visible = false;
        if (ssplit > 0 && !schild) emitSplit(sx, sy, sz, svx, svz, sd, sr, ssz, sc, ssplit, stl, stc, scrit);
        continue;
      }

      if (b.kind === 'missile' && b.target && !b.target.dead) {
        // 追踪: heading 朝向速度向量
        const dx = b.target.pos.x - b.x, dz = b.target.pos.z - b.z;
        const desired = Math.atan2(dz, dx);
        const cur = Math.atan2(b.vz, b.vx);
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

      // 线段扫掠起点 (低帧率/高速弹也不会穿过敌人)
      const px = b.x, pz = b.z;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);

      // 强化外观: 随 buff 附加的拖尾粒子 (等级越高越密越大; 小弹丸需 2 级起)
      if (b.trailLv > 0 && (b.radius >= 0.2 || b.trailLv >= 2)) {
        if (Math.random() < dt * (14 + 12 * b.trailLv)) {
          fx.trail(b.x, b.y, b.z, b.trailColor, 0.14 + 0.07 * b.trailLv, 0.22 + 0.05 * b.trailLv);
        }
      }

      // 出界
      const dxp = b.x - playerPos.x, dzp = b.z - playerPos.z;
      if (dxp * dxp + dzp * dzp > 55 * 55) { b.active = false; b.mesh.visible = false; continue; }

      // 命中检测 (线段扫掠: 判断敌人中心到 上一帧->本帧 线段的最短距离)
      const segHalf = Math.hypot(b.x - px, b.z - pz) * 0.5;
      const near = api.query((px + b.x) * 0.5, (pz + b.z) * 0.5, segHalf + b.radius);
      for (const e of near) {
        if (e.dead || e.state === 'spawn') continue;
        if (b.hitSet && b.hitSet.has(e)) continue;
        // 主炮弹带 0.45m 近炸余量, 擦边也能引爆
        const rr = b.radius + e.radius + (b.kind === 'rocket' ? 0.45 : 0);
        if (pointSegDist2(e.pos.x, e.pos.z, px, pz, b.x, b.z).d2 > rr * rr) continue;
        if (b.hitSet) b.hitSet.add(e);
        const impact = b.kind === 'rocket' || b.kind === 'missile' || b.radius > 0.4;
        if (impact) {
          const rad = b.aoe || (b.radius > 0.4 ? b.radius * 5 : 2.2);
          explodeDamage(b.x, b.z, rad, b.dmg, {
            knock: b.kind === 'rocket',
            sparkColor: b.color,
            crit: b.crit,
          });
          fx.explode(b.x, b.z, { radius: rad * 0.6, color: b.color });
          if (b.kind === 'rocket' || b.kind === 'missile') {
            // 电磁弹头 / 弹幕反射 (仅主炮弹)
            if (b.kind === 'rocket' && curStats) {
              if (curStats.chainOnHit) chainOnHit(b.x, 1.0, b.z, b.dmg * 0.5, curStats.chainOnHit);
              if (curStats.reflect) reflectBullets(b.x, b.z, rad, curStats.reflectChance || 0.25);
            }
            const sx = b.x, sy = b.y, sz = b.z, svx = b.vx, svz = b.vz;
            const sd = b.dmg, sr = b.radius, ssz = b.size, sc = b.color, ssplit = b.split;
            const stl = b.trailLv, stc = b.trailColor, scrit = b.crit, schild = b.splitChild;
            b.active = false; b.mesh.visible = false;
            if (ssplit > 0 && !schild) emitSplit(sx, sy, sz, svx, svz, sd, sr, ssz, sc, ssplit, stl, stc, scrit);
            break;
          }
        } else {
          const vl = Math.hypot(b.vx, b.vz) || 1;
          const critMul = b.crit ? (curStats ? curStats.critMult : 1.5) : 1;
          const o = { dirX: b.vx / vl, dirZ: b.vz / vl, crit: b.crit };
          enemies.damage(e, b.dmg * critMul, o);
          fx.hitSpark(b.x, b.y, b.z, b.color, b.vx / vl, b.vz / vl);
          if (b.pierce > 0) b.pierce--;
          else {
            const sx = b.x, sy = b.y, sz = b.z, svx = b.vx, svz = b.vz;
            const sd = b.dmg, sr = b.radius, ssz = b.size, sc = b.color, ssplit = b.split;
            const stl = b.trailLv, stc = b.trailColor, scrit = b.crit, schild = b.splitChild;
            b.active = false; b.mesh.visible = false;
            if (ssplit > 0 && !schild) emitSplit(sx, sy, sz, svx, svz, sd, sr, ssz, sc, ssplit, stl, stc, scrit);
            break;
          }
        }
      }
    }

    // 敌弹
    for (const b of ebullets) {
      if (!b.active) continue;
      b.life -= dt;
      const px = b.x, pz = b.z;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);
      const dx = b.x - playerPos.x, dz = b.z - playerPos.z;
      const hitR = 1.2;
      if (b.life <= 0 || dx * dx + dz * dz > 55 * 55) {
        b.active = false; b.mesh.visible = false; continue;
      }
      // 线段扫掠命中玩家
      if (pointSegDist2(playerPos.x, playerPos.z, px, pz, b.x, b.z).d2 < hitR * hitR) {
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
        if (w.owner === 'player') {
          // 玩家迫击炮: 伤害敌人
          explodeDamage(w.x, w.z, w.aoe, w.dmg, { knock: false, sparkColor: 0xffd166 });
        } else {
          // 敌方炮击: 范围伤害玩家
          const dx = playerPos.x - w.x, dz = playerPos.z - w.z;
          const rr = w.aoe + 0.7;
          if (dx * dx + dz * dz < rr * rr) {
            hooksRef.onPlayerHit({ dmg: w.dmg, x: w.x, z: w.z, color: 0xff5a2a, explosive: true });
          }
        }
        fx.explode(w.x, w.z, { radius: w.aoe, color: w.owner === 'player' ? 0xffb060 : 0xff5a2a });
        sfx.explosion(1.1);
        continue;
      }
      w.mesh.material.opacity = 0.75 * (0.5 + 0.5 * Math.sin(w.t * 18));
      const s = 1 + k * (w.aoe - 1);
      w.mesh.scale.set(s, 1, s);
    }

    // 地雷
    for (const m of mines) {
      if (!m.active) continue;
      m.arming -= dt;
      m.mesh.rotation.y += dt * 2;
      if (m.owner === 'enemy') {
        const dx = m.x - playerPos.x, dz = m.z - playerPos.z;
        if (m.arming <= 0 && dx * dx + dz * dz < 1.8 * 1.8) {
          m.active = false; m.mesh.visible = false;
          hooksRef.onPlayerHit({ dmg: m.dmg * 0.5, x: m.x, z: m.z, color: 0xffaa3a, explosive: true });
          fx.explode(m.x, m.z, { radius: m.radius, color: 0xff8a3a });
          sfx.explosion(0.9);
        }
      } else {
        // 玩家地雷: 敌人靠近时引爆
        if (m.arming > 0) continue;
        const near = api.query(m.x, m.z, 2.6);
        let boom = false;
        for (const e of near) {
          if (e.dead || e.state === 'spawn') continue;
          const dx = e.pos.x - m.x, dz = e.pos.z - m.z;
          const rr = 1.4 + e.radius;
          if (dx * dx + dz * dz < rr * rr) { boom = true; break; }
        }
        if (boom) {
          m.active = false; m.mesh.visible = false;
          explodeDamage(m.x, m.z, m.radius, m.dmg, { knock: true, sparkColor: 0xffb060 });
          fx.explode(m.x, m.z, { radius: m.radius, color: 0xff8a3a });
          sfx.explosion(1);
        }
      }
    }
  }

  // ---------- 公开接口 ----------
  let hooksRef = null;
  const api = {
    bullets, ebullets, mines,
    setHooks(h) { hooksRef = h; },
    spawnBullet,
    spawnEBullet,
    warnLanding,
    dropEnemyMine(x, z) { dropMine(x, z, 22, 2.6, 'enemy'); },
    dropPlayerMine(x, z, dmg, radius) { dropMine(x, z, dmg, radius, 'player'); },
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
