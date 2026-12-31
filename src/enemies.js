// ============================================================
// enemies.js — 敌人系统: 生成 / AI / 状态效果 / 伤害
// ============================================================
import * as THREE from 'three';
import { ENEMY_DEFS, eliteTierDef, difficultyAt } from './enemyDefs.js';
import { buildEnemyMesh } from './enemyMeshes.js';
import { triggerEnemyAttack, updateEnemyAnimation, beginEnemyFrame } from './enemyModels.js';
import { rand, randInt, TAU, SpatialHash } from './util.js';

// 精英光环 (脚下颜色环, 数量=精英阶级): 与模型同组缩放, 共享几何/材质
const ELITE_RING_GEO = new THREE.TorusGeometry(1, 0.03, 6, 36);
const eliteAuraMats = new Map();
function eliteAuraMat(color) {
  let m = eliteAuraMats.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.26,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    eliteAuraMats.set(color, m);
  }
  return m;
}
function eliteTierOf(elite) {
  if (elite === true) return 1;
  if (!elite) return 0;
  const n = typeof elite === 'number' ? Math.floor(elite) : 1;
  return Math.max(0, n); // 阶级无上限
}

export function createEnemySystem(world, fx, hooks) {
  let hooksRef = hooks;
  const scene = world.scene;
  const list = [];
  let boss = null;

  // ---------------- 生成 ----------------
  function spawnFromDef(def, pos, elite, diff) {
    const tier = def.behavior === 'boss' ? 0 : eliteTierOf(elite);
    const et = eliteTierDef(tier);
    const mesh = buildEnemyMesh(def, false);
    if (tier > 0) {
      // 体积逐阶放大: 统一缩放整个模型组 (碰撞半径同步放大), 并在脚下叠加阶级光环 (最多显示 4 圈)
      mesh.scale.setScalar(et.scale);
      const ringN = Math.min(tier, 4);
      for (let k = 0; k < ringN; k++) {
        const ring = new THREE.Mesh(ELITE_RING_GEO, eliteAuraMat(et.ring));
        ring.rotation.x = -Math.PI / 2;
        const rr = def.radius * (1.28 + k * 0.2);
        ring.scale.set(rr, rr, rr);
        ring.position.y = 0.05 + k * 0.025;
        ring.userData.eliteRing = true;
        mesh.add(ring);
      }
    }
    const e = {
      def,
      elite: tier > 0,
      eliteTier: tier,
      eliteName: tier > 0 ? et.name : '',
      hp: def.hp * diff.hpS * et.hp,
      maxHp: 0,
      pos: new THREE.Vector3(pos.x, 0, pos.z),
      radius: def.radius * et.scale,
      speed: def.speed * et.speed * diff.spdS,
      touch: def.touch * et.dmg * diff.dmgS,
      xp: def.xp * et.xp,
      mesh,
      meshScale: et.scale,
      state: 'spawn',
      stateT: 0.35,
      touchCd: 0,
      slowT: 0, slowF: 0, burnT: 0, burnDps: 0, stunT: 0,
      knockX: 0, knockZ: 0,
      // 投射类敌人出场后先等待一个完整攻击间隔 (不再一露面就齐射)
      cd: (() => {
        const b = def.behavior;
        if (b === 'ranged' || b === 'stationary' || b === 'mortar') {
          return (def.ranged ? def.ranged.cd : 2.5) * rand(1.2, 0.8) + rand(1.0, 0.3);
        }
        if (b === 'beam') return def.beamCd * rand(1.2, 0.9) + rand(0.6, 0.1);
        return rand(0.5, 0);
      })(),
      bob: rand(TAU),
      shieldHp: def.shield ?? 0,
      shieldRegen: def.shieldRegen ?? 0,
      chargeT: 0, windT: 0,
      vx: 0, vz: 0, // 实际移动速度 (供武器预判提前量)
      dead: false,
    };
    e.maxHp = e.hp;
    e.mesh.position.copy(e.pos);
    scene.add(e.mesh);
    list.push(e);
    fx.spawnPortal(e.pos.x, e.pos.z, def.type === 'mech' ? 0xff5a3a : 0xb46bff);
    return e;
  }

  function spawnEnemy(defId, pos, elite, diff) {
    const def = ENEMY_DEFS.find((d) => d.id === defId);
    if (!def) return null;
    return spawnFromDef(def, pos, elite, diff);
  }

  /** 集群掠过事件: 沿固定方向直线穿过战场, 不追击不攻击, 穿出视野后自动消失 */
  function spawnSweeper(defId, pos, dx, dz, speed, life, diff) {
    const e = spawnEnemy(defId, pos, false, diff);
    if (!e) return null;
    // 掠过集群: 血量大幅降低 (约为普通同类 45%)
    e.hp *= 0.45;
    e.maxHp = e.hp;
    e.sweep = { dx, dz, speed, life, t: 0 };
    e.speed = speed;
    e.cd = 999;
    return e;
  }

  function spawnBoss(def, pos) {
    const e = spawnFromDef({ ...def, behavior: 'boss' }, pos, false, { hpS: 1, spdS: 1, dmgS: 1 });
    e.isBoss = true;
    boss = e;
    return e;
  }

  function ringPos(playerPos, minR, maxR) {
    const a = rand(TAU);
    const r = rand(maxR, minR);
    return new THREE.Vector3(playerPos.x + Math.cos(a) * r, 0, playerPos.z + Math.sin(a) * r);
  }

  // ---------------- 伤害 ----------------
  function damage(e, amount, opts) {
    opts = opts || {};
    if (e.dead) return false;
    let dmg = amount;
    if (e.def.armor) dmg *= 1 - e.def.armor;
    let absorbed = 0;
    if (e.shieldHp > 0) {
      absorbed = Math.min(e.shieldHp, dmg);
      e.shieldHp -= absorbed;
      dmg -= absorbed;
    }
    const st = hooksRef && hooksRef.getStats ? hooksRef.getStats() : null;
    // 词条: 所有伤害附带燃烧 / 减速
    if (st && !opts.noStatus) {
      if (st.burnOnHit) { e.burnT = 3; e.burnDps = Math.max(e.burnDps || 0, st.burnOnHit); }
      if (st.slowOnHit) { e.slowT = 1.2; e.slowF = Math.max(e.slowF || 0, st.slowOnHit); }
    }
    const before = e.hp;
    e.hp -= dmg;
    const dealt = Math.min(before, Math.max(0, dmg)) + absorbed;
    if (hooksRef && hooksRef.onDamage && dealt > 0) hooksRef.onDamage(dealt);
    if (e.mesh && opts.spark !== false) {
      // 受击反馈: 只累积一个会衰减的脉冲值, 在动画层做一次性缩放 (不再直接乘外层 mesh.scale,
      // 否则激光/弹幕每帧命中会把体型反复乘 1.07 叠到数倍, 甚至比屏幕还大)
      e.mesh.userData.hitPulse = Math.min(1.6, (e.mesh.userData.hitPulse || 0) + 0.5);
      fx.hitSpark(e.pos.x, e.pos.y + e.radius * 0.8, e.pos.z, opts.sparkColor || 0xffd080, opts.dirX || 0, opts.dirZ || 0);
      fx.dmgText(e.pos.x, e.pos.y + e.radius * 1.4, e.pos.z, Math.round(dmg + absorbed), opts.crit ? 'crit' : '');
    }
    if (opts.slow) { e.slowT = 1.2; e.slowF = Math.max(e.slowF || 0, opts.slow); }
    if (opts.burn) { e.burnT = 3; e.burnDps = Math.max(e.burnDps || 0, opts.burn); }
    if (opts.stun) e.stunT = Math.max(e.stunT, opts.stun);
    if (opts.knock && !e.isBoss) { e.knockX += opts.knockX || 0; e.knockZ += opts.knockZ || 0; }
    // 处决协议: 生命低于阈值的非 Boss 直接处决
    if (e.hp > 0 && st && st.execute && !e.isBoss && e.hp < e.maxHp * (st.executePct || 0.08)) {
      e.hp = 0;
      fx.ring(e.pos.x, e.pos.z, { r0: 0.3, r1: 1.8, dur: 0.3, color: 0xff4a4a, opacity: 0.9 });
    }
    if (e.hp <= 0) { kill(e, opts); return true; }
    return false;
  }

  function kill(e, opts) {
    opts = opts || {};
    if (e.dead) return;
    e.dead = true;
    const pos = e.pos;
    if (e.mesh && e.mesh.userData && e.mesh.userData.rig) {
      try { e.mesh.userData.rig.mixer.stopAllAction(); } catch (err) {}
    }
    scene.remove(e.mesh);
    const idx = list.indexOf(e);
    if (idx >= 0) list.splice(idx, 1);
    if (boss === e) boss = null;
    fx.explode(pos.x, pos.z, {
      radius: e.radius * 1.6,
      color: e.def.type === 'mech' ? 0xff7a2a : 0x7dff3a,
    });
    if (e.isBoss && fx.bigExplosion) fx.bigExplosion(pos.x, pos.z);
    if (!opts.noSplit && e.def.splits && !e.isBoss) {
      for (let i = 0; i < e.def.splitN; i++) {
        const a = rand(TAU);
        const child = spawnEnemy(e.def.splits, new THREE.Vector3(pos.x + Math.cos(a) * e.radius, 0, pos.z + Math.sin(a) * e.radius), false, { hpS: 1, spdS: 1, dmgS: 1 });
        if (child) {
          child.hp = child.maxHp * 0.6;
          child.state = 'spawn';
          child.stateT = 0.2;
        }
      }
    }
    hooksRef.onKill(e);
  }

  // ---------------- 查询 ----------------
  // 空间哈希 (每帧在 update 末尾重建): 半径查询从 O(n) 全表扫描降为邻近格子
  // 网格内只放半径 <= 1.5 的敌人, 查询时按该上限外扩, 保证边缘不会漏检
  const hash = new SpatialHash(4);
  const HASH_MAX_RADIUS = 1.5;
  const bigList = []; // 大体积敌人 (Boss/巨像) 单独线性保留, 避免跨格漏检
  let hashValid = false;
  function rebuildHash() {
    hash.clear();
    bigList.length = 0;
    for (const e of list) {
      if (e.dead || e.state === 'spawn') continue;
      if (e.radius > HASH_MAX_RADIUS || e.isBoss) bigList.push(e);
      else hash.insert(e);
    }
    hashValid = true;
  }
  function query(x, z, r) {
    if (!hashValid) rebuildHash();
    const out = hash.query(x, z, r + HASH_MAX_RADIUS);
    for (const e of bigList) {
      if (!e.dead && e.state !== 'spawn') out.push(e);
    }
    return out;
  }

  // top-n 最近 (插入排序维护, 不做整表排序/额外对象分配)
  const nearE = [], nearD = [];
  function nearest(n, pos, filter) {
    let cnt = 0;
    for (const e of list) {
      if (e.dead || e.state === 'spawn') continue;
      if (filter && !filter(e)) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
      const d2 = dx * dx + dz * dz;
      if (cnt < n) {
        let i = cnt;
        while (i > 0 && nearD[i - 1] > d2) { nearD[i] = nearD[i - 1]; nearE[i] = nearE[i - 1]; i--; }
        nearD[i] = d2; nearE[i] = e; cnt++;
      } else if (d2 < nearD[n - 1]) {
        let i = n - 1;
        while (i > 0 && nearD[i - 1] > d2) { nearD[i] = nearD[i - 1]; nearE[i] = nearE[i - 1]; i--; }
        nearD[i] = d2; nearE[i] = e;
      }
    }
    const out = [];
    for (let i = 0; i < cnt; i++) out.push(nearE[i]);
    return out;
  }

  function aliveCount() { return list.length; }

  // ---------------- 远程开火 ----------------
  function fireRanged(e, nx, nz) {
    const R = e.def.ranged;
    triggerEnemyAttack(e.mesh, R.burst > 2 ? 'heavy' : 'ranged');
    const burst = R.burst || 1;
    const delay = R.burstDelay || 0.12;
    for (let k = 0; k < burst; k++) {
      const spread = R.spread ? rand(R.spread, -R.spread) : (burst > 1 ? (k - (burst - 1) / 2) * 0.06 : rand(0.03, -0.03));
      const a = Math.atan2(nz, nx) + spread;
      const speed = R.speed || 10;
      const ex = e.pos.x, ey = e.pos.y + e.radius * 0.8, ez = e.pos.z;
      const color = e.def.type === 'mech' ? 0xff5a3a : 0x9dff4a;
      setTimeout(() => {
        if (!e.dead) hooksRef.fireBullet(ex, ey, ez, Math.cos(a) * speed, Math.sin(a) * speed, R.dmg, color);
      }, k * delay * 1000);
    }
  }

  // ---------------- Boss AI ----------------
  const bossTimers = new Map();
  function bossAI(e, dt, playerPos, nx, nz) {
    const cycle = e.def.cycle;
    let t = bossTimers.get(e);
    if (!t) {
      t = { idx: randInt(0, cycle.length - 1), t: 2.0 };
      bossTimers.set(e, t);
    }
    t.t -= dt;
    // BOSS 冲撞计时 (与普通冲锋怪一致: 到时结束并恢复接触伤害)
    if (e.chargeT > 0) {
      e.chargeT -= dt;
      if (e.chargeT <= 0) {
        e.touch = e._chargeRestore != null ? e._chargeRestore : e.def.touch;
        delete e._chargeRestore;
      }
    }
    if (e.chargeT <= 0) {
      e.pos.x += nx * e.speed * dt * 0.6;
      e.pos.z += nz * e.speed * dt * 0.6;
    }
    if (t.t > 0) return;

    const step = cycle[t.idx];
    t.idx = (t.idx + 1) % cycle.length;
    t.t = step.cd * rand(1.15, 0.85);
    const ex = e.pos.x, ez = e.pos.z;
    const colA = e.def.colorA;
    // 按招式类型播放对应攻击动画
    const atkKind = step.kind === 'summon' ? 'summon'
      : step.kind === 'slam' ? 'slam'
      : step.kind === 'beams' ? 'beam'
      : step.kind === 'charge' ? 'charge'
      : 'ranged';
    triggerEnemyAttack(e.mesh, atkKind);

    if (step.kind === 'slam') {
      hooksRef.shockwave(ex, ez, { radius: 6.5, dmg: 16 });
      fx.ring(ex, ez, { r0: 1, r1: 6.5, dur: 0.5, color: colA, opacity: 0.68 });
      fx.explode(ex, ez, { radius: 4, color: colA, shake: 0.4 });
    } else if (step.kind === 'missile') {
      for (let k = 0; k < step.n; k++) {
        const a = rand(TAU);
        hooksRef.missileFromBoss(ex, ez, Math.cos(a), Math.sin(a), 8);
      }
    } else if (step.kind === 'summon') {
      for (let k = 0; k < step.n; k++) {
        const id = step.ids[k % step.ids.length];
        const a = rand(TAU), r = rand(3, 1.5);
        spawnEnemy(id, new THREE.Vector3(ex + Math.cos(a) * r, 0, ez + Math.sin(a) * r), false, { hpS: 1, spdS: 1, dmgS: 1 });
      }
    } else if (step.kind === 'charge') {
      e.chargeDirX = nx; e.chargeDirZ = nz; e.chargeT = 1.0;
      e.touch = step.dmg;
      e._chargeRestore = e.def.touch;
    } else if (step.kind === 'fan') {
      const base = Math.atan2(nz, nx);
      for (let k = 0; k < step.n; k++) {
        const a = base + (k / (step.n - 1) - 0.5) * step.spread;
        hooksRef.fireBullet(ex, e.pos.y + 2, ez, Math.cos(a) * step.speed, Math.sin(a) * step.speed, step.dmg, colA);
      }
    } else if (step.kind === 'radial') {
      for (let k = 0; k < step.n; k++) {
        const a = (k / step.n) * TAU;
        hooksRef.fireBullet(ex, e.pos.y + 2, ez, Math.cos(a) * step.speed, Math.sin(a) * step.speed, step.dmg, colA);
      }
    } else if (step.kind === 'spiral') {
      const shots = 10;
      for (let k = 0; k < shots; k++) {
        const delay = k * 60;
        setTimeout(() => {
          if (e.dead) return;
          const a = t.idx * 0.6 + k * (TAU / shots) + e.bob;
          hooksRef.fireBullet(e.pos.x, e.pos.y + 2, e.pos.z, Math.cos(a) * step.speed, Math.sin(a) * step.speed, step.dmg, 0xffd23a);
        }, delay);
      }
    } else if (step.kind === 'rings') {
      for (let k = 0; k < 6; k++) {
        const delay = k * 130;
        setTimeout(() => {
          if (e.dead) return;
          const per = step.n / 6;
          for (let j = 0; j < per; j++) {
            const a = (j / per) * TAU + k * 0.26;
            hooksRef.fireBullet(e.pos.x, e.pos.y + 2.4, e.pos.z, Math.cos(a) * step.speed, Math.sin(a) * step.speed, step.dmg, 0xffd23a);
          }
        }, delay);
      }
    } else if (step.kind === 'beams') {
      for (let k = 0; k < step.n; k++) {
        const a0 = (k / step.n) * TAU;
        hooksRef.bossBeam(e, a0, step.sweep, step.dmg, step.range);
      }
    } else if (step.kind === 'rocket_rain') {
      for (let k = 0; k < step.n; k++) {
        const tx = playerPos.x + rand(5, -5), tz = playerPos.z + rand(5, -5);
        const bx = e.pos.x, bz = e.pos.z;
        setTimeout(() => {
          if (!e.dead) hooksRef.mortarShot(bx, bz, tx, tz, step.dmg, step.aoe);
        }, k * 150);
      }
    }

    // 冲撞结束恢复
    if (e.chargeT > 0 && e.chargeT < 0.05) {
      e.touch = e._chargeRestore != null ? e._chargeRestore : e.def.touch;
      delete e._chargeRestore;
    }
  }

  // ---------------- 玩家坦克碰撞体 (XZ 平面 OBB) ----------------
  // 坦克模型车体: 长 3.5m (局部 +X 为车头) × 宽 1.9m, 碰撞箱略收一点避免视觉缝隙
  const TANK_HALF_L = 1.72;
  const TANK_HALF_W = 0.95;

  /** 只读: 敌人表面到坦克车体的间隙 (0=贴住, >0=有间隙, <0=穿透) */
  function tankGapAt(x, z, r, playerPos, yaw) {
    const dx = x - playerPos.x, dz = z - playerPos.z;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = dx * c - dz * s;   // 车体局部: 前(+)/后(-)
    const lz = dx * s + dz * c;   // 车体局部: 侧向
    const px = Math.max(-TANK_HALF_L, Math.min(TANK_HALF_L, lx));
    const pz = Math.max(-TANK_HALF_W, Math.min(TANK_HALF_W, lz));
    const ox = lx - px, oz = lz - pz;
    const d = Math.hypot(ox, oz);
    if (d > 1e-6) return d - r;
    // 圆心已在车体内: 返回负的剩余穿透深度
    return -(Math.min(TANK_HALF_L - Math.abs(lx), TANK_HALF_W - Math.abs(lz)) + r);
  }

  /** 把敌人从坦克车体碰撞箱推出 (沿最近面法线, 自然贴边滑动), 返回推出后的间隙 */
  function resolveTankCollision(e, playerPos, yaw) {
    const r = e.radius;
    const dx = e.pos.x - playerPos.x, dz = e.pos.z - playerPos.z;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const px = Math.max(-TANK_HALF_L, Math.min(TANK_HALF_L, lx));
    const pz = Math.max(-TANK_HALF_W, Math.min(TANK_HALF_W, lz));
    const ox = lx - px, oz = lz - pz;
    const d = Math.hypot(ox, oz);
    let nlx = lx, nlz = lz;
    let gap;
    if (d > 1e-6) {
      gap = d - r;
      if (gap < 0) {
        const k = r / d;
        nlx = px + ox * k;
        nlz = pz + oz * k;
        gap = 0;
      }
    } else {
      // 圆心已在车体内部: 沿最近的一面推出
      const dl = lx + TANK_HALF_L, dr = TANK_HALF_L - lx;
      const db = lz + TANK_HALF_W, df = TANK_HALF_W - lz;
      const m = Math.min(dl, dr, db, df);
      if (m === dl) nlx = -TANK_HALF_L - r;
      else if (m === dr) nlx = TANK_HALF_L + r;
      else if (m === db) nlz = -TANK_HALF_W - r;
      else nlz = TANK_HALF_W + r;
      gap = 0;
    }
    if (nlx !== lx || nlz !== lz) {
      e.pos.x = playerPos.x + nlx * c + nlz * s;
      e.pos.z = playerPos.z - nlx * s + nlz * c;
    }
    return gap;
  }

  // ---------------- 主更新 ----------------
  function update(dt, playerPos, playerRadius, playerYaw) {
    const yaw = playerYaw || 0;
    const mixerDt = beginEnemyFrame(dt); // 骨骼片段 30Hz 步进 (程序化动作仍逐帧)
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.dead) continue;

      // 状态计时
      e.slowT = Math.max(0, e.slowT - dt);
      e.burnT = Math.max(0, e.burnT - dt);
      e.stunT = Math.max(0, e.stunT - dt);
      e.touchCd = Math.max(0, e.touchCd - dt);
      if (e.burnT > 0) {
          damage(e, e.burnDps * dt * (e.isBoss ? 0.15 : 1), { spark: false, noStatus: true });
          if (e.dead) continue;
      }
      if (Math.random() < dt * 10 && e.burnT > 0) {
        fx.trail(e.pos.x, e.pos.y + rand(1.2, 0.3), e.pos.z, 0xffaa3a, 0.22, 0.4);
      }
      if (e.mesh) {
        // 外层体型只由精英阶级决定 (受击脉冲在 animRoot 内部处理), 每帧钉死防止任何漂移
        e.mesh.scale.setScalar(e.meshScale || 1);
      }

      // 出生保护
      if (e.state === 'spawn') {
        e.stateT -= dt;
        e.bob += dt * 5;
        if (e.mesh) {
          e.mesh.position.copy(e.pos);
          const lift = e.def.flying ? 0.5 : 0;
          e.mesh.position.y = e.pos.y + Math.sin(e.bob) * 0.06 + lift * (1 - Math.max(0, e.stateT / 0.35));
          e.mesh.rotation.y += dt * 2;
          updateEnemyAnimation(e.mesh, dt, false, 0, e.def.flying, mixerDt);
        }
        if (e.stateT <= 0) {
          e.state = 'active';
          // 出生旋转结束后把朝向拉回面向玩家 (避免转向跳变)
          e.mesh.rotation.y = Math.atan2(playerPos.x - e.pos.x, playerPos.z - e.pos.z);
        }
        continue;
      }

      // 麻痹
      if (e.stunT > 0) {
        e.bob += dt * 3;
        e.vx = 0; e.vz = 0;
        resolveTankCollision(e, playerPos, yaw); // 被麻痹时也要被车体推开
        if (e.mesh) {
          e.mesh.position.set(e.pos.x, e.pos.y + Math.sin(e.bob) * 0.05, e.pos.z);
          updateEnemyAnimation(e.mesh, dt, false, 0, e.def.flying, mixerDt);
        }
        continue;
      }

      const dpdx = playerPos.x - e.pos.x;
      const dpdz = playerPos.z - e.pos.z;
      const dpd = Math.sqrt(dpdx * dpdx + dpdz * dpdz) || 0.001;
      const nx = dpdx / dpd;
      const nz = dpdz / dpd;
      const spd = e.speed * (e.slowT > 0 ? 1 - e.slowF : 1);

      let mvx = 0, mvz = 0;
      const beh = e.def.behavior;

      if (e.sweep) {
        // 集群掠过: 保持直线队形, 不转向不攻击
        e.sweep.t += dt;
        mvx = e.sweep.dx; mvz = e.sweep.dz;
      } else if (beh === 'chaser') {
        mvx = nx; mvz = nz;
      } else if (beh === 'charger') {
        if (e.chargeT > 0) {
          e.chargeT -= dt;
          mvx = e.chargeDirX; mvz = e.chargeDirZ;
          if (e.chargeT <= 0) { e.windT = 0; }
        } else if (e.windT > 0) {
          e.windT -= dt;
          if (e.windT <= 0) {
            e.chargeT = e.def.chargeTime;
            e.chargeDirX = nx; e.chargeDirZ = nz;
            triggerEnemyAttack(e.mesh, 'charge');
          }
        } else if (dpd < 8 && e.cd <= 0) {
          e.windT = e.def.windup;
          e.cd = 7 + rand(2.5, 0);
          triggerEnemyAttack(e.mesh, 'windup');
        } else {
          mvx = nx; mvz = nz;
        }
      } else if (beh === 'flanker') {
        const side = Math.sin(e.bob * 0.7);
        mvx = nx + (-nz) * side * 0.9;
        mvz = nz + nx * side * 0.9;
        if (dpd < 3.6 && e.cd <= 0 && e.state !== 'dive') { e.state = 'dive'; e.stateT = 0.4; triggerEnemyAttack(e.mesh, 'charge'); }
        if (e.state === 'dive') {
          e.stateT -= dt;
          // 俯冲突进倍率 1.25 (低于玩家移速), 不会突然贴脸
          mvx = nx * 1.25; mvz = nz * 1.25;
          if (e.stateT <= 0) { e.state = 'active'; e.cd = 3.5; }
        }
      } else if (beh === 'ranged') {
        const range = e.def.ranged.range;
        if (dpd > range * 1.15) { mvx = nx; mvz = nz; }
        else if (dpd < range * 0.55) { mvx = -nx; mvz = -nz; }
        else { mvx = -nz * Math.sin(e.bob * 0.5); mvz = nx * Math.sin(e.bob * 0.5); }
        e.cd -= dt;
        if (dpd < range && e.cd <= 0) {
          e.cd = e.def.ranged.cd;
          fireRanged(e, nx, nz);
        }
      } else if (beh === 'stationary') {
        e.cd -= dt * (dpd < e.def.ranged.range ? 1 : 0.25);
        if (dpd < e.def.ranged.range && e.cd <= 0) {
          e.cd = e.def.ranged.cd;
          if (e.def.ranged.radial) {
            triggerEnemyAttack(e.mesh, 'heavy');
            const radial = e.def.ranged.radial;
            const dmg = e.def.ranged.dmg, speed = e.def.ranged.speed;
            for (let k = 0; k < radial; k++) {
              const a = (k / radial) * TAU + rand(0.05, -0.05);
              hooksRef.fireBullet(e.pos.x, e.pos.y + e.radius, e.pos.z, Math.cos(a) * speed, Math.sin(a) * speed, dmg, 0xff8a3a);
            }
          } else {
            fireRanged(e, nx, nz);
          }
        }
      } else if (beh === 'exploder') {
        mvx = nx; mvz = nz;
        // 按到车体表面的间隙触发 (含碰撞箱), 而不是到圆心的距离
        const triggerGap = e.def.fuse ? 1.2 : 0.6;
        if (tankGapAt(e.pos.x, e.pos.z, e.radius, playerPos, yaw) < triggerGap) {
          hooksRef.shockwave(e.pos.x, e.pos.z, { radius: e.def.explodes.radius, dmg: e.def.explodes.dmg });
          fx.explode(e.pos.x, e.pos.z, { radius: e.def.explodes.radius, color: 0xff5a1e, shake: 0.25 });
          kill(e, { noSplit: true });
          continue;
        }
      } else if (beh === 'splitter' || beh === 'summoner') {
        mvx = nx; mvz = nz;
        if (beh === 'summoner') {
          e.sumCd = (e.sumCd != null ? e.sumCd : rand(2, 0)) - dt;
          if (e.sumCd <= 0 && list.length < 240) {
            e.sumCd = e.def.summon.cd;
            let minions = 0;
            for (const o of list) if (o.def.id === e.def.summon.id) minions++;
            if (minions < e.def.summon.cap) {
              triggerEnemyAttack(e.mesh, 'summon');
              for (let k = 0; k < e.def.summon.n; k++) {
                const a = rand(TAU), r = rand(2.5, 0.8);
                spawnEnemy(e.def.summon.id, new THREE.Vector3(e.pos.x + Math.cos(a) * r, 0, e.pos.z + Math.sin(a) * r), false, { hpS: 1, spdS: 1, dmgS: 1 });
              }
            }
          }
        }
      } else if (beh === 'mortar') {
        e.cd -= dt;
        if (dpd < e.def.ranged.range && e.cd <= 0 && dpd > 3) {
          e.cd = e.def.ranged.cd;
          triggerEnemyAttack(e.mesh, 'heavy');
          const n = e.def.ranged.shots;
          for (let k = 0; k < n; k++) {
            const lead = rand(1.4, -1.4);
            const tx = playerPos.x + lead * 0.4, tz = playerPos.z + lead * 0.4;
            hooksRef.mortarShot(e.pos.x, e.pos.z, tx, tz, e.def.ranged.dmg, e.def.ranged.aoe);
          }
        }
        if (dpd > e.def.ranged.range * 0.8) { mvx = nx; mvz = nz; }
      } else if (beh === 'bomber') {
        const targetA = Math.atan2(nz, nx) + Math.PI / 2;
        const ca = Math.cos(targetA), sa = Math.sin(targetA);
        mvx = nx * 0.3 + ca * 0.9;
        mvz = nz * 0.3 + sa * 0.9;
        e.dropCd = (e.dropCd != null ? e.dropCd : rand(1, 0)) - dt;
        if (e.dropCd <= 0) {
          e.dropCd = e.def.dropCd;
          triggerEnemyAttack(e.mesh, 'ranged');
          hooksRef.mortarShot(e.pos.x, e.pos.z, playerPos.x, playerPos.z, e.def.bombDmg, e.def.bombRadius);
        }
      } else if (beh === 'mine_layer') {
        mvx = nx; mvz = nz;
        e.mineCd = (e.mineCd != null ? e.mineCd : rand(1, 0)) - dt;
        if (e.mineCd <= 0) {
          e.mineCd = e.def.mineCd;
          triggerEnemyAttack(e.mesh, 'summon');
          hooksRef.dropMine(e.pos.x, e.pos.z);
        }
      } else if (beh === 'beam') {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = e.def.beamCd;
          e.windT = e.def.beamWindup;
          triggerEnemyAttack(e.mesh, 'windup');
        }
        if (e.windT > 0) {
          e.windT -= dt;
          if (e.windT <= 0) {
            triggerEnemyAttack(e.mesh, 'beam');
            hooksRef.laserBeam(e.pos, { dmg: e.def.beamDmg, range: e.def.beamRange, color: 0xff2244 });
          }
        }
        if (dpd > 12) { mvx = nx; mvz = nz; }
      } else if (beh === 'blink') {
        e.blinkCd = (e.blinkCd != null ? e.blinkCd : rand(1, 0)) - dt;
        mvx = nx; mvz = nz;
        if (e.blinkCd <= 0 && dpd > 7) {
          e.blinkCd = e.def.blinkCd;
          triggerEnemyAttack(e.mesh, 'charge');
          const a = rand(TAU), r = rand(e.def.blinkDist, 2);
          const col = e.def.type === 'mech' ? 0x5ce1ff : 0xb46bff;
          fx.ring(e.pos.x, e.pos.z, { r0: e.radius, r1: 2.2, color: col, opacity: 0.8 });
          // 闪现绕到玩家周围: 落点与玩家保持至少 BLINK_MIN_DIST 米, 绝不贴脸瞬移造成接触伤害
          const BLINK_MIN_DIST = 5.5;
          let tx = e.pos.x + Math.cos(a) * r, tz = e.pos.z + Math.sin(a) * r;
          const ddx = tx - playerPos.x, ddz = tz - playerPos.z;
          const dPl = Math.hypot(ddx, ddz) || 0.001;
          if (dPl < BLINK_MIN_DIST) {
            tx = playerPos.x + (ddx / dPl) * BLINK_MIN_DIST;
            tz = playerPos.z + (ddz / dPl) * BLINK_MIN_DIST;
          }
          e.pos.x = tx;
          e.pos.z = tz;
          fx.burst(e.pos.x, 0.6, e.pos.z, { count: 10, color: col, size: 0.3, life: 0.4 });
        }
      } else if (beh === 'boss') {
        bossAI(e, dt, playerPos, nx, nz);
      }

      if (e.cd > 0 && beh !== 'ranged' && beh !== 'stationary' && beh !== 'mortar' && beh !== 'beam' && beh !== 'boss') {
        e.cd -= dt;
      }

      // 移动
      const prevX = e.pos.x, prevZ = e.pos.z;
      const pm = e.def.flying ? 0.55 : 1;
      if (e.sweep) {
        // 直线掠场 (不受飞行减速影响)
        e.pos.x += e.sweep.dx * e.sweep.speed * dt;
        e.pos.z += e.sweep.dz * e.sweep.speed * dt;
        // 穿出视野 / 超时后静默离场, 不在画面里滞留
        if (e.sweep.t > e.sweep.life || (e.sweep.t > 0.8 && Math.hypot(e.pos.x - playerPos.x, e.pos.z - playerPos.z) > 56)) {
          if (e.mesh && e.mesh.userData && e.mesh.userData.rig) {
            try { e.mesh.userData.rig.mixer.stopAllAction(); } catch (err) {}
          }
          scene.remove(e.mesh);
          e.dead = true;
          list.splice(i, 1);
          continue;
        }
      } else if (e.chargeT <= 0 && e.windT <= 0) {
        const il = Math.hypot(mvx, mvz);
        if (il > 0.01) { mvx /= il; mvz /= il; }
        e.pos.x += mvx * spd * dt * pm;
        e.pos.z += mvz * spd * dt * pm;
      } else if (e.chargeT > 0) {
        // BOSS 数据没有 chargeSpeed 字段, 回退到自身移速的 4.5 倍
        const cspd = e.def.chargeSpeed || (e.def.behavior === 'boss' ? e.speed * 3.0 : 5);
        e.pos.x += e.chargeDirX * cspd * dt;
        e.pos.z += e.chargeDirZ * cspd * dt;
      }
      if (e.knockX !== 0 || e.knockZ !== 0) {
        e.pos.x += e.knockX * dt;
        e.pos.z += e.knockZ * dt;
        const decay = Math.exp(-6 * dt);
        e.knockX *= decay;
        e.knockZ *= decay;
      }

      // 坦克碰撞箱: 敌人不能穿进车体, 沿车体表面滑动;
      // 掠场集群保持直线穿过 (不推挤不卡住), 但仍按间隙判定接触伤害
      const tankGap = e.sweep ? tankGapAt(e.pos.x, e.pos.z, e.radius, playerPos, yaw) : resolveTankCollision(e, playerPos, yaw);
      // 记录实际速度 (供武器预判提前量)
      if (dt > 1e-4) { e.vx = (e.pos.x - prevX) / dt; e.vz = (e.pos.z - prevZ) / dt; }

      // 动画与朝向
      e.bob += dt * (2 + spd * 0.25);
      if (e.mesh) {
        const lift = e.def.flying ? 0.5 : 0;
        const wob = e.def.flying ? 0.12 : 0.04;
        e.mesh.position.set(e.pos.x, e.pos.y + lift + Math.sin(e.bob * 1.7) * wob, e.pos.z);
        // GLB 模型统一以 +Z 为正面: 近战/冲锋朝移动方向, 远程/炮台/BOSS 面向玩家
        let targetYaw;
        const facePlayer = beh === 'ranged' || beh === 'stationary' || beh === 'mortar'
          || beh === 'beam' || beh === 'summoner' || (beh === 'boss' && !(e.chargeT > 0));
        if (e.chargeT > 0 && e.chargeDirX !== undefined) targetYaw = Math.atan2(e.chargeDirX, e.chargeDirZ);
        else if (facePlayer) targetYaw = Math.atan2(nx, nz);
        else if (mvx !== 0 || mvz !== 0) targetYaw = Math.atan2(mvx, mvz);
        else targetYaw = Math.atan2(nx, nz);
        // 平滑转身 (短角插值), 避免朝向瞬间跳变
        let dyaw = targetYaw - e.mesh.rotation.y;
        while (dyaw > Math.PI) dyaw -= TAU;
        while (dyaw < -Math.PI) dyaw += TAU;
        const turnK = e.chargeT > 0 ? 16 : (beh === 'ranged' || beh === 'stationary' || beh === 'mortar' || beh === 'beam' ? 10 : 9);
        e.mesh.rotation.y += dyaw * Math.min(1, dt * turnK);
        if (e.def.behavior === 'boss') {
          for (const c of e.mesh.children) {
            if (c.userData.ring) c.rotation.z += dt * 0.9;
          }
        }
        // 移动/攻击动画: 按实际位移速度驱动步态与攻击动作
        const movedSpd = dt > 1e-4 ? Math.hypot(e.vx, e.vz) : 0;
        const movingNow = movedSpd > 0.35;
        const speedNorm = movedSpd / Math.max(0.8, e.def.speed || 1);
        updateEnemyAnimation(e.mesh, dt, movingNow, speedNorm, e.def.flying, mixerDt);
      }

      // 接触伤害 (按到车体碰撞箱的间隙判定)
      if (e.touch > 0 && e.touchCd <= 0 && tankGap < 0.35) {
        e.touchCd = 0.7;
        triggerEnemyAttack(e.mesh, 'melee');
        hooksRef.onTouch(e);
      }
    }

    separation(dt);
    rebuildHash();
  }

  // ---------------- 分离 ----------------
  let hashTick = 0;
  function separation(dt) {
    hashTick += dt;
    if (hashTick < 0.1) return;
    hashTick = 0;
    const cell = 3;
    const map = new Map();
    for (const e of list) {
      if (e.dead || e.state === 'spawn') continue;
      const key = Math.floor(e.pos.x / cell) + '|' + Math.floor(e.pos.z / cell);
      let arr = map.get(key);
      if (!arr) { arr = []; map.set(key, arr); }
      arr.push(e);
    }
    for (const arr of map.values()) {
      for (const e of arr) {
        for (const o of arr) {
          if (o === e) continue;
          const minD = (e.radius + o.radius) * 0.85;
          const dx = e.pos.x - o.pos.x;
          const dz = e.pos.z - o.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < minD * minD && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = (minD - d) * 0.5;
            const px = (dx / d) * push;
            const pz = (dz / d) * push;
            // 掠场集群保持直线队形, 只把普通敌人推开
            if (e.sweep && o.sweep) continue;
            if (e.sweep) { o.pos.x -= px * 2; o.pos.z -= pz * 2; continue; }
            if (o.sweep) { e.pos.x += px * 2; e.pos.z += pz * 2; continue; }
            e.pos.x += px; e.pos.z += pz;
            o.pos.x -= px; o.pos.z -= pz;
          }
        }
      }
    }
  }

  return {
    list,
    get boss() { return boss; }, // 实时引用 (不能用快照)
    spawn: spawnEnemy,
    spawnSweeper,
    setHooks: (h) => { hooksRef = h; },
    spawnBoss,
    ringPos,
    damage,
    kill,
    update,
    nearest,
    query,
    aliveCount,
    eliteCount() {
      let n = 0;
      for (const e of list) if (!e.dead && e.eliteTier > 0) n++;
      return n;
    },
    bossActive: () => boss,
    clearAll() {
      for (const e of list.slice()) {
        scene.remove(e.mesh);
        e.dead = true;
      }
      list.length = 0;
      boss = null;
      hash.clear();
      bigList.length = 0;
      hashValid = false;
    },
    setBossHealth(e, hp) { e.hp = hp; e.maxHp = hp; },
  };
}
