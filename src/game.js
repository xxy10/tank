// ============================================================
// game.js — 状态机 / 玩家 / 生成器 / Boss / 升级流程
// ============================================================
import * as THREE from 'three';
import { ENEMY_DEFS, BOSS_DEFS, ELITE_ALIVE_CAP, eliteTierDef, difficultyAt, waveLabel, SPAWN_BATCH_MAX } from './enemyDefs.js';
import { biomeById, randomNextBiome } from './biomes.js';
import { BASE_STATS, recomputeStats, drawThree, drawCard, xpNeed, UPGRADE_MAP, ASC_MAP, RARITY } from './upgrades.js';
import { sfx } from './audio.js';
import { saveRun, loadRunData, clearRun } from './save.js';
import { clamp, rand, dist2, TAU, fmtTime, fmtDec } from './util.js';

// ------------------------------------------------------------
// 玩家输出估算 (相对初始主炮 DPS 的倍率, 用于敌人血量动态成长)
// ------------------------------------------------------------
// 与 weapons.js 的 FLAT_K 保持同步: 每 1 点固定伤害按武器折算
const FLAT_K = {
  cannon: 2.0, mg: 0.35, missile: 1.0, laser: 0.4, chain: 1.2, drone: 0.35,
  mine: 2.0, flamer: 0.25, tesla: 0.5, mortar: 2.0, nova: 1.2,
};
const BASE_POWER = (22 / 0.85) * (1 + 0.05 * 0.5); // 初始主炮 Lv1 理论 DPS (含 5% 基础暴击期望)
const POWER_RAMP_DUR = 60; // 玩家输出系数爬升时长 (秒): 从当前系数沿缓出曲线爬到新目标
const POWER_FACTOR_MAX = 2.0; // 玩家输出成长系数上限: 估算倍率偏乐观, 前期玩家拿不到强力 buff, 系数刻意压得很低
const DASH_TIME = 0.18;   // 冲刺持续时间 (秒)
const DASH_SPEED = 30;    // 冲刺速度 (m/s): 约 5.4 米位移
const DASH_IFRAME = 0.34; // 冲刺无敌时长 (秒)
const CARD_MODE_KEY = 'steelstorm_card_mode'; // 选牌方式: 'auto' 每次升级自动弹出 / 'manual' 累计次数手动打开
const wepAscOf = (s, w) => (s.wepAsc && s.wepAsc[w]) || 0;
const flatOf = (s, w) => (s.flatDmg || 0) * (FLAT_K[w] || 1);
export function estimatePowerRatio(s) {
  const w = s.wep || {};
  const dmg = s.damage || 1;
  const fr = s.fireRate || 1;
  const cd = s.cooldown || 1;
  const critMul = 1 + (s.crit || 0) * ((s.critMult || 1.5) - 1); // 暴击期望
  const splitMul = 1 + Math.min(5, s.splitShards || 0) * 0.35 * 0.6; // 分裂破片折算
  let dps = 0;

  if (w.cannon > 0) {
    const L = w.cannon, A = wepAscOf(s, 'cannon');
    const shots = 1 + (s.multishot || 0) + (L >= 4 ? 1 : 0);
    const per = (22 * (1 + 0.16 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'cannon')) * critMul;
    dps += per * (1 + 0.6 * Math.max(0, shots - 1)) * splitMul * fr * cd / 0.85;
  }
  if (w.mg > 0) {
    const L = w.mg, A = wepAscOf(s, 'mg');
    const shots = 1 + (L >= 4 ? 1 : 0);
    const per = (4.0 * (1 + 0.12 * (L - 1)) * (1 + 0.08 * A) * dmg + flatOf(s, 'mg')) * (shots > 1 ? 0.62 : 1) * critMul;
    const multi = 1 + 0.25 * (s.pierce || 0) + (L >= 3 ? 0.2 : 0) + (A >= 2 ? 0.1 : 0);
    const rate = fr * cd / 0.12 / (1 + 0.10 * (L - 1)) / (1 + 0.08 * A);
    dps += per * shots * multi * rate;
  }
  if (w.missile > 0) {
    const L = w.missile, A = wepAscOf(s, 'missile');
    const n = Math.min(7, L + Math.floor(A / 2));
    const per = (18 * (1 + 0.14 * (L - 1)) * (1 + 0.08 * A) * dmg + flatOf(s, 'missile')) * critMul;
    dps += per * n * splitMul * (fr * cd / 1.8);
  }
  if (w.laser > 0) {
    const L = w.laser, A = wepAscOf(s, 'laser');
    const active = 0.55 + 0.08 * (L - 1) + 0.03 * A;
    const cdL = 2.0 / fr / cd * (L >= 4 ? 0.8 : 1) / (1 + 0.04 * A);
    const per = 5.0 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'laser');
    dps += per / 0.07 * (active / (active + cdL)) * 1.5;
  }
  if (w.chain > 0) {
    const L = w.chain, A = wepAscOf(s, 'chain');
    const per = 12 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'chain');
    dps += per * Math.min(7, 1 + L + A) / (1.4 / fr / cd * (L >= 4 ? 0.8 : 1));
  }
  if (w.drone > 0) {
    const L = w.drone, A = wepAscOf(s, 'drone');
    const n = Math.min(7, L + Math.floor(A / 2));
    const per = (4.5 * (1 + 0.14 * (L - 1)) * (1 + 0.08 * A) * dmg + flatOf(s, 'drone')) * critMul;
    const dcd = 0.55 / fr / (1 + 0.08 * A) * (L >= 5 ? 0.8 : 1);
    dps += per * n * splitMul / dcd;
  }
  if (w.mine > 0) {
    const L = w.mine, A = wepAscOf(s, 'mine');
    const per = 30 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'mine');
    const interval = 1.8 / fr / (L >= 3 ? 1.2 : 1) / (1 + 0.06 * A);
    dps += per * (L >= 5 ? 2 : 1) / interval * 0.5;
  }
  if (w.flamer > 0) {
    const L = w.flamer, A = wepAscOf(s, 'flamer');
    const per = 3.5 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'flamer');
    dps += per / 0.08 * fr * (0.55 + 0.12 * (L - 1)) * (1 + 0.06 * A);
  }
  if (w.tesla > 0) {
    const L = w.tesla, A = wepAscOf(s, 'tesla');
    const per = 6.5 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'tesla');
    dps += per / 0.34 * fr * (L >= 3 ? 1.2 : 1) * (1 + 0.08 * A) * 2.0 * (1 + 0.05 * A);
  }
  if (w.mortar > 0) {
    const L = w.mortar, A = wepAscOf(s, 'mortar');
    const per = 26 * (1 + 0.18 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'mortar');
    const shots = L + Math.floor(A / 2);
    dps += per * shots * 1.5 / (2.5 / fr / cd * (L >= 3 ? 0.85 : 1));
  }
  if (w.nova > 0) {
    const L = w.nova, A = wepAscOf(s, 'nova');
    const per = 14 * (1 + 0.20 * (L - 1)) * (1 + 0.10 * A) * dmg + flatOf(s, 'nova');
    dps += per * 1.8 / (3.2 / fr / cd * (L >= 3 ? 0.8 : 1) / (1 + 0.03 * A));
  }
  return dps / BASE_POWER;
}

export function createGame(world, fx, tank, enemies, projectiles, weapons, pickups, ui) {
  const G = {
    world, fx, tank, enemies, projectiles, weapons, pickups, ui,
    state: 'boot',
    stats: { ...BASE_STATS, wep: { ...BASE_STATS.wep } },
    upgrades: new Map(),
    player: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, hp: 100, shield: 0, shieldDelayT: 0, iframe: 0, dashCharges: 2, dashCd: 0, dashT: 0, dashVX: 0, dashVZ: 0 },
    input: { up: false, down: false, left: false, right: false },
    run: {
      time: 0, level: 1, xp: 0, xpNeed: 1, kills: 0, dmgDealt: 0,
      pendingLevels: 0, spawnTimer: 0.6, bossIndex: 0, bossTimer: 120,
      rerolls: 1, diff: difficultyAt(0), waveLabel: 'I', best: 0,
      biomeId: 'wasteland', biomeName: '沙海荒漠', sweepTimer: 35,
    },
    spawnCards: [],
    bonusPick: false,   // 当前选牌是否为宝箱等额外三选一 (不消耗 pendingLevels)
    timeScale: 1,
  };
  G._revived = false; G._dnCd = 0; G._bhCd = 0; G._frenzy = 1;
  G._powerRatio = 1;   // 玩家输出倍率 (相对初始主炮, 升级后立即反映)
  G._powerFactor = 1;  // 实际生效的血量输出系数 (沿缓动曲线爬升)
  G._powerFrom = 1;    // 当前这段爬升曲线的起点 (输出变化时 = 当时的当前系数)
  G._powerTo = 1;      // 当前这段爬升曲线的目标值
  G._powerElapsed = 0; // 当前爬升曲线已用时间 (秒)

  try {
    G.run.best = parseFloat(localStorage.getItem('steelstorm_best') || 0) || 0;
  } catch (e) { G.run.best = 0; }
  G.cardMode = 'auto';
  try { G.cardMode = localStorage.getItem(CARD_MODE_KEY) === 'manual' ? 'manual' : 'auto'; } catch (e) {}

  /** 切换选牌方式并持久化; 切回自动时若有攒着的升级立即弹出 */
  function setCardMode(mode) {
    const m = mode === 'manual' ? 'manual' : 'auto';
    G.cardMode = m;
    try { localStorage.setItem(CARD_MODE_KEY, m); } catch (e) {}
    if (G.ui && G.ui.setCardMode) G.ui.setCardMode(m);
    if (m === 'auto' && G.state === 'playing' && G.run.pendingLevels > 0) openLevelUp();
    return m;
  }

  /** 手动打开攒着的升级选牌 (HUD 待选按钮 / B 键 / 手柄 X) */
  function openBuffPicker() {
    if (G.state !== 'playing' || G.run.pendingLevels <= 0) return false;
    openLevelUp();
    return true;
  }

  function recompute() {
    const prevRerolls = G.stats.rerolls || 1;
    const prevDashMax = G.stats.dashMax || 2;
    G.stats = recomputeStats(G.upgrades);
    // 冲刺次数上限提升时立刻补上新增的充能
    if (G.stats.dashMax > prevDashMax) {
      G.player.dashCharges = Math.min(G.stats.dashMax, (G.player.dashCharges || 0) + (G.stats.dashMax - prevDashMax));
    }
    // 顺手把当前 hp/shield 钳到上限 (maxHp 提升时补满差额由 heal 处理)
    if (G.player.hp > G.stats.maxHp) G.player.hp = G.stats.maxHp;
    G.player.shield = Math.min(G.player.shield, G.stats.shieldMax);
    // 局内获得的"额外重抽"卡立刻生效
    if (G.state === 'playing' || G.state === 'levelup') {
      G.run.rerolls = Math.max(0, G.run.rerolls + (G.stats.rerolls - prevRerolls));
    }
    const newRatio = estimatePowerRatio(G.stats);
    // 玩家输出发生变化: 以当前已生效系数为起点, 立即重新计算目标并重定爬升曲线
    if (Math.abs(newRatio - G._powerRatio) > 0.01) {
      G._powerRatio = newRatio;
      const newTarget = powerTarget();
      if (Math.abs(newTarget - G._powerTo) > 0.001) resetPowerRamp();
    }
  }

  /** 玩家输出系数目标值: 1 + 0.10*(sqrt(输出倍率) - 1), 上限 2.0
   *  开局 1 倍不额外加血; 输出倍率 4x → 1.10x, 10x → 1.22x, 25x → 1.40x, 60x → 1.67x;
   *  前期玩家拿不到什么强力 buff, 输出倍率转血量系数压到极小, 避免血量墙. */
  function powerTarget() {
    const ratio = Math.max(1, G._powerRatio || 1);
    return Math.min(POWER_FACTOR_MAX, 1 + 0.10 * (Math.sqrt(ratio) - 1));
  }

  /** 以当前已生效系数为起点, 重新设定爬升目标 (开局 / 输出变化时调用) */
  function resetPowerRamp() {
    G._powerFrom = clamp(G._powerFactor || 1, 1, POWER_FACTOR_MAX);
    G._powerTo = powerTarget();
    G._powerElapsed = 0;
  }

  /** 推进爬升曲线: 缓出曲线 (1-(1-k)^2), 起步稍快、越接近目标越慢 */
  function advancePowerRamp(dt) {
    if (G._powerElapsed >= POWER_RAMP_DUR) return;
    G._powerElapsed = Math.min(POWER_RAMP_DUR, G._powerElapsed + dt);
    const k = G._powerElapsed / POWER_RAMP_DUR;
    const ease = 1 - (1 - k) * (1 - k);
    G._powerFactor = G._powerFrom + (G._powerTo - G._powerFrom) * ease;
  }

  /**
   * 动态难度: 敌人血量 = 时间曲线 × 开局折扣 × 玩家输出成长系数
   * - 开局 0.6 倍, 45 秒内平滑恢复到 1 倍 (前期敌人血量很少)
   * - 玩家输出系数不立即生效: 从当前系数沿缓出曲线缓慢爬到目标值 (POWER_RAMP_DUR 秒)
   * - 爬升途中玩家输出若再次变化: 以当前系数为新起点重新计算目标, 继续平滑爬升
   */
  function dynamicDiff() {
    const t = G.run.time;
    // 刷怪数量/频率随时间和玩家等级共同提升 (血量只随时间与输出系数变化)
    const d = difficultyAt(t, G.run.level || 1, G.run.bossIndex || 0);
    const early = 0.6 + 0.4 * clamp(t / 45, 0, 1);
    const power = clamp(G._powerFactor || 1, 1, POWER_FACTOR_MAX);
    return { ...d, hpS: d.hpS * early * power };
  }

  // ---------------- 状态切换 ----------------
  function setState(s) {
    G.state = s;
    if (s === 'menu') { ui.showOnly('menu'); ui.showMenu(G.run.best); }
    else if (s === 'levelup') ui.showOnly('levelup');
    else if (s === 'paused') { ui.showPause([...G.upgrades]); saveRun(G); }
    else if (s === 'over') { clearRun(); ui.showGameover({ run: G.run, upgrades: [...G.upgrades] }); }
    else if (s === 'playing') { saveRun(G); ui.showOnly('hud-only'); }
  }

  function startRun() {
    clearRun();
    G.upgrades.clear();
    G.player.hp = 100; G.player.shield = 0;
    G.player.pos.set(0, 0, 0);
    G.player.vel.set(0, 0, 0);
    G.player.yaw = 0;
    G.player.shieldDelayT = 0; G.player.iframe = 0;
    G.run.time = 0; G.run.level = 1; G.run.xp = 0;
    G.run.xpNeed = 1; G.run.kills = 0; G.run.dmgDealt = 0;
    G.run.pendingLevels = 0; G.run.spawnTimer = 0.8; G.run.eliteCd = 12;
    G.run.bossIndex = 0; G.run.bossTimer = 120;
    G.run.rerolls = 1; G.run.diff = difficultyAt(0);
    G.run.waveLabel = waveLabel(0);
    const startBio = biomeById('wasteland');
    G.run.biomeId = startBio.id; G.run.biomeName = startBio.name;
    G.run.sweepTimer = 35;
    G.run.vacuumTimer = 30;
    G.bonusPick = false;
    G.spawnCards = [];
    G._revived = false; G._dnCd = 0; G._bhCd = 0; G._frenzy = 1;
    G._stageClear = false;
    G._powerRatio = 1; G._powerFactor = 1;
    G._powerFrom = 1; G._powerTo = 1; G._powerElapsed = POWER_RAMP_DUR;
    G.timeScale = 1;
    blackholes.length = 0;
    enemies.clearAll();
    projectiles.clear();
    pickups.clear();
    weapons.clear();
    recompute();
    G.player.hp = G.stats.maxHp; G.player.shield = 0;
    G.player.dashCharges = G.stats.dashMax; G.player.dashCd = 0; G.player.dashT = 0;
    G.run.rerolls = G.stats.rerolls;
    G.run.diff = dynamicDiff();
    tank.root.visible = true;
    tank.root.position.set(0, 0, 0);
    tank.root.rotation.y = 0;
    world.setLowHp(0);
    // 独立关卡舞台: 开局固定为沙海荒漠, 整张场景与主题道具立即切换
    if (world.setBiome) world.setBiome(startBio.id, { instant: true, respawn: true, center: G.player.pos });
    setState('playing');
    sfx.select();
  }

  /** 从快照恢复局内进度 (中途退出后继续) */
  function resumeRun() {
    const data = loadRunData();
    if (!data) return false;
    // 以 startRun 的清场为基底, 再覆盖持久化字段
    startRun();
    const R = G.run, p = G.player;
    R.time = data.time || 0;
    R.level = data.level || 1;
    R.xp = data.xp || 0;
    R.xpNeed = data.xpNeed || xpNeed(R.level);
    R.kills = data.kills || 0;
    R.dmgDealt = data.dmgDealt || 0;
    R.pendingLevels = data.pendingLevels || 0;
    R.bossIndex = data.bossIndex || 0;
    R.bossTimer = data.bossTimer || R.time + 120;
    R.rerolls = data.rerolls || 1;
    R.diff = dynamicDiff();
    R.waveLabel = waveLabel(R.time);
    const bio = biomeById(data.biomeId || 'wasteland');
    R.biomeId = bio.id; R.biomeName = bio.name;
    R.sweepTimer = data.sweepTimer != null ? data.sweepTimer : 32;
    R.vacuumTimer = data.vacuumTimer != null ? data.vacuumTimer : 30;
    G._revived = !!data.revived;
    G._powerRatio = data.powerRatio || 1;
    G._powerFactor = data.powerFactor || 1;
    G._powerFrom = data.powerFrom || G._powerFactor;
    G._powerTo = data.powerTo || G._powerFactor;
    G._powerElapsed = data.powerElapsed != null ? data.powerElapsed : POWER_RAMP_DUR;
    p.hp = data.hp || 100;
    p.shield = data.shield || 0;
    p.yaw = data.yaw || 0;
    if (Array.isArray(data.pos)) p.pos.set(data.pos[0], 0, data.pos[1]);
    G.upgrades.clear();
    for (const [id, n] of data.upgrades) G.upgrades.set(id, n);
    recompute();
    p.dashCharges = G.stats.dashMax; p.dashCd = 0; p.dashT = 0;
    // 恢复后 hp 可能超过 maxHp 之外的异常值, 钳一下
    p.hp = clamp(p.hp, 1, G.stats.maxHp);
    p.shield = Math.min(p.shield, G.stats.shieldMax);
    R.rerolls = Math.max(R.rerolls, 0);
    tank.root.position.copy(p.pos);
    tank.root.rotation.y = p.yaw;
    if (world.setBiome) world.setBiome(bio.id, { instant: true, respawn: true, center: p.pos });
    setState('playing');
    ui.toastBig('已恢复上次进度', `存活 ${fmtTime(R.time)} · Lv.${R.level}`);
    sfx.select();
    return true;
  }

  // ---------------- 玩家受伤 ----------------
  function damagePlayer(amount, opts = {}) {
    const s = G.stats, p = G.player;
    if (G.state !== 'playing') return;
    if (p.iframe > 0 && !opts.force) return;
    // 前期保护: 开局前 90 秒受伤减免 45% 并线性恢复全额, 避免被杂兵碰几下就残血
    const earlyGuard = 1 - Math.max(0, 1 - G.run.time / 90) * 0.45;
    let dmg = amount * earlyGuard * (1 - s.armor);
    if (dmg <= 0) return;
    p.iframe = 0.35;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, dmg);
      p.shield -= absorbed;
      dmg -= absorbed;
      G.fx.ring(p.pos.x, p.pos.z, { r0: 1.2, r1: 2.4, dur: 0.25, color: 0x5ce1ff, opacity: 0.8 });
      sfx.shield();
      if (p.shield <= 0 && s.shieldNova) fireNovaPlayer(s.shieldNovaR || 1.2, 10 * s.damage, 0x8ef2ff);
    }
    if (s.deathNova && (G._dnCd || 0) <= 0) {
      fireNovaPlayer(6.5, 18 * s.damage, 0xffd166);
      G._dnCd = s.deathNovaCd || 6;
    }
    if (dmg > 0) {
      p.hp -= dmg;
      G.fx.dmgText(p.pos.x, 2.2, p.pos.z, Math.round(dmg), 'hurt');
      world.redFlash(clamp(dmg / 40, 0.25, 0.9));
      world.shake(clamp(dmg / 60, 0.15, 0.6));
      tank.hit();
      sfx.hurt();
      if (p.hp <= 0) {
        if (s.revive > 0 && !G._revived) {
          G._revived = true;
          p.hp = s.maxHp * 0.5;
          ui.toastBig('不死协议激活', 'REVIVE PROTOCOL');
          sfx.levelup();
        } else {
          die();
        }
      }
    }
    p.shieldDelayT = 3;
  }

  function fireNovaPlayer(radius, dmg, color) {
    G.projectiles.explodeDamage(G.player.pos.x, G.player.pos.z, radius, dmg, {});
    G.fx.ring(G.player.pos.x, G.player.pos.z, { r0: 1, r1: radius, dur: 0.45, color, opacity: 0.68 });
    G.fx.explode(G.player.pos.x, G.player.pos.z, { radius: radius * 0.7, color });
    sfx.explosion(1.2);
  }

  function die() {
    setState('dying');
    G.timeScale = 0.25;
    G.fx.explode(G.player.pos.x, G.player.pos.z, { radius: 6, color: 0xff8a1e });
    G.fx.explode(G.player.pos.x + 1.5, G.player.pos.z - 1.2, { radius: 3.5, color: 0xffd166 });
    tank.root.visible = false;
    sfx.die();
    setTimeout(() => {
      G.timeScale = 1;
      const best = Math.max(G.run.best, G.run.time);
      try { localStorage.setItem('steelstorm_best', String(best)); } catch (e) {}
      G.run.best = best;
      setState('over');
    }, 1500);
  }

  // ---------------- 击杀奖励 ----------------
  function onKill(e) {
    const R = G.run, s = G.stats;
    R.kills++;
    if (s.lifesteal) {
      G.player.hp = Math.min(s.maxHp, G.player.hp + s.lifesteal);
      G.fx.dmgText(G.player.pos.x, 2.4, G.player.pos.z, '+' + fmtDec(s.lifesteal, 2), 'heal');
    }
    if (s.killExplode) {
      const kr = s.killExplodeR || 2.5;
      G.projectiles.explodeDamage(e.pos.x, e.pos.z, kr, 8 * s.damage, {});
      G.fx.ring(e.pos.x, e.pos.z, { r0: 0.4, r1: kr, dur: 0.3, color: 0xff8a1e, opacity: 0.8 });
    }
    // 击杀经验随时间递增 (每 7 分钟 ×2), 保证后期升级速度跟得上敌人血量成长
    G.pickups.dropFromXP(e.pos.x, e.pos.z, Math.max(1, Math.round(e.xp * (1 + G.run.time / 420))));
    if (e.eliteTier > 0) {
      // 精英必掉一张增益卡: 阶级越高, 史诗/传说/升华等稀有卡概率越大
      G.pickups.spawnSpecial(e.pos.x, e.pos.z, 'card', { boost: e.eliteTier, source: 'elite' });
    }
    // 医疗包掉落: 普通怪小概率掉落 (残血时概率翻倍), 精英 25%, BOSS 必掉
    {
      const hpRatio = G.player.hp / Math.max(1, s.maxHp);
      let healChance = hpRatio < 0.5 ? 0.02 : 0.008;
      if (e.eliteTier > 0) healChance = 0.25;
      if (e.isBoss) healChance = 1;
      if (Math.random() < healChance) G.pickups.spawnSpecial(e.pos.x, e.pos.z, 'heal');
    }
    if (e.isBoss) {
      const bossCycle = Math.floor(R.bossIndex / BOSS_DEFS.length);
      G.pickups.spawnSpecial(e.pos.x, e.pos.z, 'bigchest');
      G.pickups.spawnSpecial(e.pos.x + 1.5, e.pos.z, 'nuke');
      // BOSS 必掉高稀有度增益卡: BOSS 序号越高 / 循环轮次越高, boost 越大 (越容易出史诗/传说/升华)
      const cardBoost = Math.min(16, 2.6 + (R.bossIndex + 1) * 0.42 + bossCycle * 2.5);
      G.pickups.spawnSpecial(e.pos.x - 1.7, e.pos.z, 'card', { boost: cardBoost, source: 'boss' });
      G.player.hp = Math.min(s.maxHp, G.player.hp + s.maxHp * 0.3);
      G.fx.dmgText(G.player.pos.x, 2.6, G.player.pos.z, '+30%', 'heal');
      // 下一只 Boss 在 120 秒后 (按当前时间推进, 不是绝对时间)
      R.bossTimer = R.time + 120;
      R.bossIndex++;
      // 独立关卡: 每击败一位 BOSS, 随机切换到另一个生态区舞台 (地形/灯光/道具/主题敌群整体更换)
      const nextBio = randomNextBiome(R.biomeId);
      R.biomeId = nextBio.id; R.biomeName = nextBio.name;
      if (world.setBiome) world.setBiome(nextBio.id, { respawn: true, center: G.player.pos });
      world.flash(0.3);
      world.shake(0.45);
      G._stageClear = true; // 下一帧清场: 清除旧生态区残余敌人/弹幕/黑洞
      if (sfx.bigExplosion) sfx.bigExplosion();
      ui.toastBig(`BOSS 已被击毁 · 进入${nextBio.name}`, `${e.def.name} DOWN · ${nextBio.sub}`);
    }
  }

  function addXp(v) {
    const R = G.run;
    R.xp += v;
    while (R.xp >= R.xpNeed) {
      R.xp -= R.xpNeed;
      R.level++;
      R.xpNeed = xpNeed(R.level);
      R.pendingLevels++;
      onLevelUp();
    }
  }

  // ---------------- 升级 ----------------
  // 选完强化后不再在坦克周围播放升级光环/闪光特效 (只保留音效与选牌界面)
  function onLevelUp() {
    sfx.levelup();
  }

  /** 满级升华: 将该系基础卡融合回收, 转化为可继续升级的升华卡 Lv.1 */
  function ascendFamily(family) {
    const ascDef = ASC_MAP.get('asc_' + family);
    if (!ascDef) return null;
    for (const bid of ascDef.baseIds) G.upgrades.delete(bid);
    G.upgrades.set(ascDef.id, 1);
    sfx.bigExplosion ? sfx.bigExplosion() : sfx.levelup();
    ui.toastBig(`升华：${ascDef.name}`, `ASCENDED · Lv.1/${ascDef.maxLv}`);
    return ascDef;
  }

  /** 应用一张强化卡 (升级/宝箱共用) */
  function applyCard(def) {
    if (!def) return;
    if (def.kind === 'ascend') {
      // 升华卡升级 (满级后不再增加)
      const cur = G.upgrades.get(def.id) || 0;
      if (cur >= def.maxLv) return;
      G.upgrades.set(def.id, cur + 1);
      recompute();
      return;
    }
    G.upgrades.set(def.id, (G.upgrades.get(def.id) || 0) + 1);
    // 某个 buff 满级 → 自动与同系其他 buff 融合升华
    if (def.kind !== 'ascend' && def.ascendable && def.family) {
      const count = G.upgrades.get(def.id) || 0;
      const atMax = def.kind === 'weapon' ? def.level >= 5 : count >= (def.maxLv || 3);
      if (atMax) {
        if (!G.upgrades.has('asc_' + def.family)) ascendFamily(def.family);
        else G.upgrades.delete(def.id);
      }
    }
    recompute();
    if (def.id === 'repair_kit') {
      G.player.hp = Math.min(G.stats.maxHp, G.player.hp + G.stats.maxHp * 0.5);
    }
  }

  function openLevelUp() {
    const R = G.run;
    const cardDefs = drawThree(G.upgrades, { stats: G.stats, run: { time: R.time } }, R.level <= 4 && R.kills < 30);
    // 兜底: 极端情况下没有任何可选卡时直接跳过本次强化, 不把玩家卡在选牌界面
    if (!cardDefs || !cardDefs.length) {
      R.pendingLevels = Math.max(0, R.pendingLevels - 1);
      G.state = 'playing'; G.timeScale = 1; ui.showOnly('hud-only');
      return;
    }
    G.spawnCards = cardDefs;
    G.bonusPick = false;
    G.state = 'levelup';
    G.timeScale = 0.25;
    ui.showLevelUp(cardDefs, R.rerolls, R.pendingLevels, (idx) => pickCard(idx), () => reroll());
  }

  /** 传说宝箱: 必出稀有以上三选一 */
  function openChestPick(defs, title, kicker) {
    const R = G.run;
    if (!defs || !defs.length) return;
    G.spawnCards = defs;
    G.bonusPick = true;
    G.state = 'levelup';
    G.timeScale = 0.25;
    ui.showLevelUp(defs, R.rerolls, 0, (idx) => pickCard(idx), () => reroll(), { title, kicker });
  }

  function pickCard(idx) {
    const def = G.spawnCards[idx];
    if (!def) return;
    const wasBonus = G.bonusPick;
    G.bonusPick = false;
    applyCard(def);
    const R = G.run;
    if (!wasBonus) R.pendingLevels = Math.max(0, R.pendingLevels - 1);
    ui.hideLevelUp();
    sfx.select();
    if (R.pendingLevels > 0) {
      if (G.cardMode === 'auto') {
        openLevelUp();
      } else {
        // 手动累计模式: 选完一张先回到战斗, 剩余次数继续保留待选
        G.state = 'playing'; G.timeScale = 1; ui.showOnly('hud-only');
        if (!wasBonus) ui.toastBig('还有待选强化', `按 B 或点击右侧按钮继续 · 剩余 ${R.pendingLevels}`, 1400);
      }
    } else {
      G.state = 'playing'; G.timeScale = 1; ui.showOnly('hud-only');
    }
  }

  function reroll() {
    const R = G.run;
    if (R.rerolls <= 0) return;
    R.rerolls--;
    const ctx = { stats: G.stats, run: { time: R.time } };
    if (G.bonusPick) {
      const defs = drawThree(G.upgrades, ctx, false, { chest: true });
      G.spawnCards = defs;
      ui.showLevelUp(defs, R.rerolls, 0, (idx) => pickCard(idx), () => reroll(), { title: '传说宝箱', kicker: 'LEGENDARY CHEST' });
    } else {
      const defs = drawThree(G.upgrades, ctx, false);
      G.spawnCards = defs;
      ui.showLevelUp(defs, R.rerolls, R.pendingLevels, (idx) => pickCard(idx), () => reroll());
    }
    sfx.click();
  }

  // ---------------- 特殊掉落 ----------------
  function onSpecial(kind, x, z, meta) {
    const s = G.stats;
    if (kind === 'heal') {
      G.player.hp = Math.min(s.maxHp, G.player.hp + s.maxHp * 0.25);
      G.fx.dmgText(x, 1.6, z, '+25%', 'heal');
      sfx.pickup();
    } else if (kind === 'vacuum') {
      // 全图吸取: 经验碎片加速飞向玩家收取 (有飞行光尾动画); 增益卡牌自动获取; 血包(heal)不受影响
      const xpCount = G.pickups.vacuumAll();
      let cards = 0;
      for (const p of G.pickups.specials) {
        if (!p.active || p.kind !== 'card') continue;
        p.active = false; p.mesh.visible = false;
        cards++;
        onSpecial('card', p.x, p.z, p.meta);
      }
      G.fx.ring(G.player.pos.x, G.player.pos.z, { r0: 0.6, r1: 36, dur: 0.7, color: 0xb46bff, opacity: 0.7 });
      world.flash(0.25);
      sfx.pickup(1.5);
      ui.toastBig('全图吸取', `经验 ×${xpCount}${cards ? ` · 卡牌 ×${cards}` : ''}`);
    } else if (kind === 'magnet') {
      for (const p of G.pickups.pickups) {
        if (!p.active) continue;
        const dx = G.player.pos.x - p.x, dz = G.player.pos.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        p.vx = (dx / d) * 18; p.vz = (dz / d) * 18;
      }
      ui.toastBig('磁场脉冲', 'MAGNETIC PULSE');
    } else if (kind === 'nuke') {
      // 清屏: 伤害所有敌人 30% maxHp
      for (const e of G.enemies.list.slice()) {
        if (e.dead) continue;
        G.enemies.damage(e, e.maxHp * 0.3, {});
      }
      for (const b of G.projectiles.ebullets) { b.active = false; b.mesh.visible = false; }
      G.fx.ring(G.player.pos.x, G.player.pos.z, { r0: 1, r1: 40, dur: 0.7, color: 0xffd166, opacity: 0.55 });
      world.flash(0.35);
      sfx.explosion(1.5);
      ui.toastBig('核弹清洗', 'NUKE SWEEP');
    } else if (kind === 'card') {
      // 精英/BOSS 掉落的增益卡: 直接获得一张随机强化卡 (阶级/轮次越高越容易出稀有卡)
      const boost = (meta && meta.boost) || 1;
      const def = drawCard(G.upgrades, { stats: G.stats, run: { time: G.run.time } }, { boost });
      if (def) {
        applyCard(def);
        const rar = (RARITY[def.rarity] && RARITY[def.rarity].name) || '';
        ui.toastBig('获得增益卡', (rar ? rar + ' · ' : '') + def.name);
        G.fx.ring(G.player.pos.x, G.player.pos.z, { r0: 0.6, r1: 2.6, dur: 0.45, color: def.rarity === 'r4' ? 0xff8a1e : (def.rarity === 'r3' ? 0x5ce1ff : 0xffd166), opacity: 0.7 });
      }
      sfx.select();
    } else if (kind === 'chest') {
      const ids = drawThree(G.upgrades, { stats: G.stats, run: { time: G.run.time } }, false, { chest: true });
      const def = ids[0];
      if (def) {
        applyCard(def);
        ui.toastBig('宝箱: ' + def.name, def.desc.slice(0, 18));
      }
      sfx.select();
    } else if (kind === 'bigchest') {
      // Boss 宝箱: 必出稀有以上, 三选一
      const cards = drawThree(G.upgrades, { stats: G.stats, run: { time: G.run.time } }, false, { chest: true });
      if (cards.length) {
        sfx.levelup();
        openChestPick(cards, '传说宝箱 · 三选一', 'LEGENDARY CHEST');
      }
    }
  }

  // ---------------- 生成器 ----------------
  // 精英词条可叠加晋升: 先判定是否出精英, 再按叠加概率连续 +1 阶 (几何分布, 阶级无上限)
  // 词缀概率与叠加率放缓: 避免出现 2.2^k 血量墙 (高阶精英变成打不动的肉盾)
  function rollEliteTier(t, def) {
    if (!def || def.behavior === 'boss' || def.swarm || def.id === 'swarm_wasp' || def.id === 'hornet') return 0;
    // 精英必掉一张增益卡: 出现频率必须克制, 否则清怪越快→精英卡越多→输出越高→清怪更快, 形成滚雪球挂机平推.
    // 概率随时间小幅提高 (2 分钟约 1 只/30 秒, 10 分钟后靠冷却限制在约 1 只/6~8 秒), 叠加率也同步放缓.
    const chance = Math.min(0.02, 0.003 + t * 0.000015);
    if (Math.random() >= chance) return 0;
    const stack = Math.min(0.3, 0.10 + t * 0.00003);
    const u = Math.max(1e-9, Math.random());
    return 1 + Math.floor(Math.log(u) / Math.log(stack));
  }

  /** 集群掠过事件: 一队快速敌人从随机方向直线穿过屏幕, 不追击不停留, 穿场后静默离场 */
  function spawnSweepEvent() {
    const R = G.run;
    const bio = biomeById(R.biomeId);
    const a = rand(TAU);
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz, pz = dx; // 垂直方向: 队列横向展开
    const offset = rand(7, -7); // 掠过路线与玩家的横向偏移 (0~7m, 大概率擦身而过)
    const startDist = 38;
    const cx = G.player.pos.x - dx * startDist + px * offset;
    const cz = G.player.pos.z - dz * startDist + pz * offset;
    const prefer = ['hornet', 'swarm_wasp', 'crawler', 'drone'];
    const isUnlocked = (id) => {
      const d = ENEMY_DEFS.find((x) => x.id === id);
      return !d || d.unlock <= R.time;
    };
    let pool = prefer.filter((id) => bio.enemySet && bio.enemySet.has(id) && isUnlocked(id));
    if (pool.length < 2) pool = prefer.filter(isUnlocked);
    if (pool.length < 2) pool = ['crawler', 'drone'];
    const n = 7 + Math.min(7, Math.floor(R.time / 140));
    const speed = rand(11, 9.5);
    const life = (startDist + 60) / speed;
    const diff = R.diff;
    for (let i = 0; i < n; i++) {
      const id = pool[i % pool.length];
      const row = Math.floor(i / 3);
      const lat = ((i % 3) - 1) * 1.5 + (row % 2 ? 0.65 : 0);
      const sx = cx - dx * row * 2.0 + px * lat;
      const sz = cz - dz * row * 2.0 + pz * lat;
      enemies.spawnSweeper(id, new THREE.Vector3(sx, 0, sz), dx, dz, speed * rand(1.06, 0.94), life + row * 0.1, diff);
    }
    if (ui.toastBig && !enemies.bossActive()) ui.toastBig('敌群正在掠过', 'SWARM SWEEP · 直线穿场');
  }

  function spawner(dt) {
    const R = G.run;
    R.diff = dynamicDiff();
    R.waveLabel = waveLabel(R.time);
    // 偶尔出现集群掠过事件 (约 26~42 秒一次, 后期略频繁)
    R.sweepTimer -= dt;
    if (R.sweepTimer <= 0) {
      R.sweepTimer = Math.max(16, rand(42, 26) - Math.min(10, R.time / 120));
      spawnSweepEvent();
    }
    // 精英刷新冷却: 无论玩家清怪多快, 精英(以及它必掉的增益卡)的产出都有上限
    R.eliteCd = Math.max(0, (R.eliteCd || 0) - dt);
    // 地图医疗包: 每 24~34 秒在身边 12~20 米处刷新一个血包 (残血时更快), 不依赖吸血 buff 也能续航
    R.vacuumTimer = (R.vacuumTimer == null ? 24 : R.vacuumTimer) - dt;
    if (R.vacuumTimer <= 0) {
      R.vacuumTimer = rand(55, 40);
      const vp = enemies.ringPos(G.player.pos, 12, 22);
      G.pickups.spawnSpecial(vp.x, vp.z, 'vacuum');
    }
    R.healTimer = (R.healTimer == null ? 16 : R.healTimer) - dt;
    if (R.healTimer <= 0) {
      const hpR = G.player.hp / Math.max(1, G.stats.maxHp);
      R.healTimer = hpR < 0.5 ? rand(20, 14) : rand(34, 24);
      const hp = enemies.ringPos(G.player.pos, 12, 20);
      G.pickups.spawnSpecial(hp.x, hp.z, 'heal');
    }
    R.spawnTimer -= dt;
    if (R.spawnTimer <= 0) {
      R.spawnTimer = R.diff.interval;
      const n = Math.min(SPAWN_BATCH_MAX, R.diff.batch + (Math.random() < 0.3 ? 1 : 0));
      const R2 = R.diff;
      const bio = biomeById(R.biomeId);
      let eliteLive = enemies.eliteCount ? enemies.eliteCount() : 0;
      for (let i = 0; i < n; i++) {
        if (enemies.aliveCount() >= R2.cap) break;
        const def = pickSpawnDef(bio);
        if (!def) continue;
        const pos = enemies.ringPos(G.player.pos, 17, 26);
        // 同屏精英数量有上限 (阶级无上限): 达到上限或冷却未好时本批不再新增精英
        let eliteTier = 0;
        if (eliteLive < ELITE_ALIVE_CAP && (R.eliteCd || 0) <= 0) {
          eliteTier = rollEliteTier(R.time, def);
          if (eliteTier > 0) {
            eliteLive++;
            R.eliteCd = Math.max(8, 15 - R.time / 180);
          }
        }
        enemies.spawn(def.id, pos, eliteTier, R2);
      }
    }
    // Boss: 16 位 BOSS 依次登场, 全部登场后从第 1 位开始循环, 每循环一轮血量 ×1.6
    if (R.time >= R.bossTimer && !enemies.bossActive()) {
      const def = BOSS_DEFS[R.bossIndex % BOSS_DEFS.length];
      const cycle = Math.floor(R.bossIndex / BOSS_DEFS.length);
      const hpScale = cycle > 0 ? Math.min(3.0, Math.pow(1.6, cycle)) : 1;
      const pos = enemies.ringPos(G.player.pos, 20, 24);
      const boss = enemies.spawnBoss(def, pos);
      if (boss) {
        // BOSS 血量按「基础时间曲线 × sqrt(玩家输出系数)」成长: 避免后期 hpS×power 双重指数把 BOSS 变成超长血墙
        const powerNow = clamp(G._powerFactor || 1, 1, POWER_FACTOR_MAX);
        boss.maxHp = def.hp * (R.diff.hpS / Math.sqrt(powerNow)) * 0.9 * hpScale;
        boss.hp = boss.maxHp;
        enemies.setBossHealth(boss, boss.maxHp);
        ui.toastBig(def.name, def.sub + ' 来袭');
        sfx.boss();
        world.shake(0.6);
      }
      R.bossTimer += 120;
    }
  }

  // 生成权重缓存: 解锁数量 + 当前生态区 + 时间段不变时复用 (避免每次刷怪都 filter/map 分配)
  const spawnCache = { count: -1, biome: '', bucket: -1, defs: [], weights: [], total: 0 };
  function pickSpawnDef(biome) {
    const t = G.run.time;
    const biomeId = biome ? biome.id : '';
    let unlocked = 0;
    for (const d of ENEMY_DEFS) if (d.unlock <= t) unlocked++;
    const bucket = Math.floor(t / 15); // 远程敌人前 3 分钟逐步提高出现权重
    if (unlocked !== spawnCache.count || biomeId !== spawnCache.biome || bucket !== spawnCache.bucket) {
      spawnCache.count = unlocked;
      spawnCache.biome = biomeId;
      spawnCache.bucket = bucket;
      const fill = (set) => {
        spawnCache.defs.length = 0;
        spawnCache.weights.length = 0;
        spawnCache.total = 0;
        for (const d of ENEMY_DEFS) {
          if (d.unlock > t) continue;
          if (set && !set.has(d.id)) continue;
          let w = 1 / (1 + d.unlock / 120); // 越晚解锁权重略降
          const isShooter = d.behavior === 'ranged' || d.behavior === 'stationary'
            || d.behavior === 'mortar' || d.behavior === 'beam' || d.behavior === 'bomber';
          // 投射类敌人前期出现更少 (随时间逐步恢复权重), 避免开局被弹幕淹没
          if (isShooter) w *= (0.45 + 0.55 * Math.min(1, t / 200)) * 0.85;
          if (d.behavior === 'charger') w *= 1.1;
          spawnCache.defs.push(d);
          spawnCache.weights.push(w);
          spawnCache.total += w;
        }
      };
      // 只生成该地形主题的敌人; 若早期该主题尚无已解锁敌人, 暂时回退到全局已解锁池
      if (biome && biome.enemySet) fill(biome.enemySet);
      if (!spawnCache.defs.length) fill(null);
    }
    if (!spawnCache.defs.length) return ENEMY_DEFS[0];
    let r = Math.random() * spawnCache.total;
    for (let i = 0; i < spawnCache.defs.length; i++) {
      r -= spawnCache.weights[i];
      if (r <= 0) return spawnCache.defs[i];
    }
    return spawnCache.defs[spawnCache.defs.length - 1];
  }

  /** 冲刺闪避: 消耗一层充能向移动方向突进, 期间无敌 */
  function requestDash() {
    if (G.state !== 'playing') return false;
    const p = G.player, s = G.stats;
    if (p.dashT > 0 || p.dashCharges <= 0) return false;
    const inp = G.input;
    let dx = 0, dz = 0;
    if (Math.hypot(inp.axisX || 0, inp.axisY || 0) > 0.15) { dx = inp.axisX; dz = inp.axisY; }
    else { dx = Math.cos(p.yaw); dz = -Math.sin(p.yaw); }
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    p.dashCharges -= 1;
    if (p.dashCd <= 0) p.dashCd = s.dashCd;
    p.dashT = DASH_TIME;
    p.dashVX = dx; p.dashVZ = dz;
    p.yaw = Math.atan2(-dz, dx);
    p.iframe = Math.max(p.iframe, DASH_IFRAME);
    G.fx.ring(p.pos.x, p.pos.z, { r0: 0.5, r1: 2.4, dur: 0.28, color: 0x5ce1ff, opacity: 0.72 });
    G.fx.burst(p.pos.x, 0.6, p.pos.z, { count: 12, color: 0x5ce1ff, size: 0.28, life: 0.32, speedMin: 2, speedMax: 7 });
    sfx.dash();
    return true;
  }

  // ---------------- 玩家移动 ----------------
  function updatePlayer(dt) {
    const s = G.stats, p = G.player;
    const inp = G.input;
    let wx = 0, wz = 0;
    if (inp.up) wz -= 1;
    if (inp.down) wz += 1;
    if (inp.left) wx -= 1;
    if (inp.right) wx += 1;
    // 触屏摇杆的模拟量轴 (优先级高于方向键, 力度 0..1 带方向)
    if (inp.axisX || inp.axisY) { wx = inp.axisX; wz = inp.axisY; }
    const il = Math.hypot(wx, wz);
    if (il > 1) { wx /= il; wz /= il; }   // 模拟量小力度时保持原值 (可慢速移动)
    // 冲刺充能回复: 未满时按冷却逐层恢复
    if (p.dashCharges < s.dashMax) {
      p.dashCd -= dt;
      if (p.dashCd <= 0) {
        p.dashCharges = Math.min(s.dashMax, p.dashCharges + 1);
        p.dashCd = p.dashCharges < s.dashMax ? s.dashCd : 0;
      }
    } else if (p.dashCd < 0) p.dashCd = 0;

    // 冲刺闪避: 冲刺期间强制沿冲刺方向高速位移, 不吃输入加速度
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.vel.x = p.dashVX * DASH_SPEED;
      p.vel.z = p.dashVZ * DASH_SPEED;
      if (p.dashT <= 0) {
        p.vel.x = p.dashVX * s.speed * 0.85;
        p.vel.z = p.dashVZ * s.speed * 0.85;
      }
    } else {
      const tvx = wx * s.speed, tvz = wz * s.speed;
      const k = 1 - Math.exp(-(s.accel / Math.max(1, s.speed)) * dt);
      p.vel.x += (tvx - p.vel.x) * k;
      p.vel.z += (tvz - p.vel.z) * k;
    }
    p.pos.x += p.vel.x * dt;
    p.pos.z += p.vel.z * dt;

    // 场景道具碰撞: 圆形推出 + 沿切线滑动 (岩石/水晶/熔岩池/玄武岩/废墟/残骸)
    const TANK_R = 1.05;
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (const pr of G.world.props) {
        const cr = pr.radius || 0;
        if (cr <= 0) continue;
        const dx = p.pos.x - pr.group.position.x;
        const dz = p.pos.z - pr.group.position.z;
        const rr = cr + TANK_R;
        if (dx * dx + dz * dz >= rr * rr) continue;
        let d = Math.hypot(dx, dz);
        let nx, nz;
        if (d < 1e-4) {
          // 恰好在道具中心 (退化情况): 沿速度反方向推出, 静止时任选方向
          const vl = Math.hypot(p.vel.x, p.vel.z);
          if (vl > 1e-4) { nx = -p.vel.x / vl; nz = -p.vel.z / vl; }
          else { nx = 1; nz = 0; }
        } else {
          nx = dx / d; nz = dz / d;
        }
        p.pos.x = pr.group.position.x + nx * rr;
        p.pos.z = pr.group.position.z + nz * rr;
        // 消除撞向道具的速度分量, 保留切向分量 → 贴边滑行不卡死
        const vn = p.vel.x * nx + p.vel.z * nz;
        if (vn < 0) { p.vel.x -= nx * vn; p.vel.z -= nz * vn; }
        moved = true;
      }
      if (!moved) break;
    }
    // 朝向 (坦克模型局部 +X 为车头: rotation.y = atan2(-dz, dx) 使 +X 指向移动方向)
    const speed = Math.hypot(p.vel.x, p.vel.z);
    if (speed > 0.6) {
      const targetYaw = Math.atan2(-p.vel.z, p.vel.x);
      let diff = targetYaw - p.yaw;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      const maxTurn = s.turnRate * dt;
      p.yaw += Math.max(-maxTurn, Math.min(maxTurn, diff * 8 * dt));
    }
    // 模型
    p.iframe = Math.max(0, p.iframe - dt);
    p.shieldDelayT -= dt;
    if (p.shieldDelayT <= 0 && s.shieldMax > 0 && p.shield < s.shieldMax) {
      p.shield = Math.min(s.shieldMax, p.shield + s.shieldRegen * dt);
    }
    if (s.regen > 0 && p.hp < s.maxHp && G.state === 'playing') {
      p.hp = Math.min(s.maxHp, p.hp + s.regen * dt);
    }
    tank.root.position.copy(p.pos);
    tank.root.rotation.y = p.yaw;

    // 狂暴 (可叠加提高低血量射速加成)
    const frenzy = s.frenzy && p.hp < s.maxHp * 0.4 ? 1 + (s.frenzyBonus ?? 0.12) : 1;
    G._frenzy = frenzy;

    // 炮塔自动瞄准 (取最近敌人)
    if (tank.turret) {
      // 自动索敌: 炮塔与所有武器统一锁定最近的敌人 (含 Boss)
      const aimR = Math.min(40, 16 * (s.atkRange || 1));
      const aim = enemies.nearest(1, p.pos, (e) => {
        const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
        return dx * dx + dz * dz < aimR * aimR;
      })[0];
      let turretYaw = 0;
      if (aim) {
        const dx = aim.pos.x - p.pos.x, dz = aim.pos.z - p.pos.z;
        // 炮管沿炮塔局部 +X 前伸: 世界朝向 atan2(-dz, dx), 减去车体朝向得到炮塔局部 rotation.y
        turretYaw = Math.atan2(-dz, dx) - p.yaw;
      }
      tank.update(dt, {
        speed,
        turn: clamp((p.vel.x * Math.sin(p.yaw) + p.vel.z * Math.cos(p.yaw)) / Math.max(0.1, speed), -1, 1),
        turretYaw,
        turretSpeed: s.turretSpeed * (G._frenzy || 1),
        gunPitch: aim ? clamp(dist2(p.pos.x, p.pos.z, aim.pos.x, aim.pos.z) / 900, 0, 0.1) : 0,
      });
    }
    // 高速尾尘
    if (speed > 5 && Math.random() < dt * 22) {
      G.fx.smokePuff(p.pos.x - Math.cos(p.yaw) * 1.6, 0.3, p.pos.z + Math.sin(p.yaw) * 1.6, { count: 1, size: 0.7, color: 0x2a2f3e });
    }
  }

  // ---------------- 主更新 ----------------
  function update(dtRaw) {
    const dt = dtRaw * G.timeScale;
    const R = G.run;
    // 选牌界面保持慢动作; 其他状态缓慢恢复常速
    if (G.state !== 'levelup') G.timeScale += (1 - G.timeScale) * Math.min(1, dtRaw * 2.5);
    // 时间缓流: 敌人移动/攻击速度降低 (可叠加)
    const enemyScale = G.stats.timeWarp ? (G.stats.timeWarpF || 0.88) : 1;
    // 玩家输出系数沿曲线缓慢爬升 (输出变化时 recompute 已以当前系数为新起点重定曲线)
    if (G.state === 'playing' || G.state === 'levelup') advancePowerRamp(dtRaw);

    if (G.state === 'playing') {
      R.time += dtRaw; // 时间用真实时间算难度
      // 定期自动存档 (暂停/切后台会再存一次, 中途退出最多丢 5 秒进度)
      G._saveT = (G._saveT || 0) + dtRaw;
      if (G._saveT > 5) { G._saveT = 0; saveRun(G); }
      // BOSS 击毁后的换场清场 (清掉旧生态区残留敌人/弹幕/黑洞; 道具与地面已随 setBiome 切换)
      if (G._stageClear) {
        G._stageClear = false;
        enemies.clearAll();
        projectiles.clear();
        blackholes.length = 0;
      }
      updatePlayer(dt);
      G.weapons.update(G, dt);
      G.enemies.update(dt * enemyScale, G.player.pos, 1.2, G.player.yaw);
      G.projectiles.update(dt, G.player.pos, G.stats);
      G.pickups.update(dt, G.player.pos, G.stats.pickup, (v) => addXp(v * G.stats.xpGain), onSpecial, G.player.yaw);
      if (G.state === 'playing') spawner(dtRaw);

      // 低血量警示
      G.world.setLowHp(G.player.hp / G.stats.maxHp < 0.25 ? 1 : 0);

      // 死亡新星冷却
      if (G.stats.deathNova) G._dnCd = Math.max(0, (G._dnCd || 0) - dt);
      // 黑洞
      if (G.stats.blackhole) {
        G._bhCd = (G._bhCd || 0) - dt;
        if (G._bhCd <= 0) {
          G._bhCd = G.stats.blackholeCd || 12;
          spawnBlackhole();
        }
        updateBlackholes(dt);
      }

      // 升级检查: 自动模式立即弹出; 手动模式累计次数, 由 HUD 按钮 / B 键 / 手柄 X 触发
      if (G.cardMode === 'auto' && R.pendingLevels > 0 && G.state === 'playing') openLevelUp();

      G.ui.updateHUD(G, G.stats);
    } else if (G.state === 'levelup') {
      // 慢动作下继续渲染世界
      G.enemies.update(dt * 0.3 * enemyScale, G.player.pos, 1.2, G.player.yaw);
      G.ui.updateHUD(G, G.stats);
    } else if (G.state === 'dying') {
      G.enemies.update(dt * 0.3 * enemyScale, G.player.pos, 1.2, G.player.yaw);
    }

    G.world.updateCamera(G.player.pos, dtRaw, { leadX: G.player.vel.x * 0.12, leadZ: G.player.vel.z * 0.12 });
  }

  // ---------------- 黑洞 ----------------
  const blackholes = [];
  function spawnBlackhole() {
    // 在敌群中心生成
    const list = enemies.list.filter((e) => !e.dead && e.state !== 'spawn');
    if (!list.length) return;
    let cx = 0, cz = 0;
    for (const e of list) { cx += e.pos.x; cz += e.pos.z; }
    cx /= list.length; cz /= list.length;
    const bh = { x: cx, z: cz, t: 0, dur: 5, r: 8 };
    blackholes.push(bh);
    G.fx.ring(cx, cz, { r0: 0.5, r1: 9, dur: 0.6, color: 0x9d5cff, opacity: 0.6 });
    G.fx.burst(cx, 1, cz, { count: 16, color: 0xb46bff, size: 0.35, life: 0.7, gravity: -1 });
    sfx.zap();
  }
  function updateBlackholes(dt) {
    for (let i = blackholes.length - 1; i >= 0; i--) {
      const bh = blackholes[i];
      bh.t += dt;
      const pull = 1 - bh.t / bh.dur;
      if (bh.t >= bh.dur) {
        G.fx.ring(bh.x, bh.z, { r0: 0.5, r1: 10, dur: 0.5, color: 0xff4adf, opacity: 0.6 });
        blackholes.splice(i, 1);
        continue;
      }
      for (const e of enemies.list) {
        if (e.dead || e.state === 'spawn' || e.isBoss) continue;
        const dx = bh.x - e.pos.x, dz = bh.z - e.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d < bh.r) {
          const f = 14 * pull * (1 - d / bh.r);
          e.pos.x += (dx / d) * f * dt;
          e.pos.z += (dz / d) * f * dt;
          if (Math.random() < dt * 4) G.fx.trail(e.pos.x, e.pos.y + e.radius, e.pos.z, 0xb46bff, 0.24, 0.35);
          if (d < 1.2) {
            enemies.damage(e, 20 * dt * 3, { spark: false });
          }
        }
      }
      if (Math.random() < dt * 10) {
        const a = Math.random() * TAU, r = Math.random() * bh.r;
        G.fx.trail(bh.x + Math.cos(a) * r, 0.8, bh.z + Math.sin(a) * r, 0x9d5cff, 0.3, 0.4);
      }
    }
  }

  // ---------------- 桥接 hooks ----------------
  projectiles.setHooks({
    onPlayerHit: (o) => damagePlayer(o.dmg * (1 + G.run.diff.dmgS * 0.15), { x: o.x, z: o.z }),
    onKill: () => {},
  });
  // ---------------- 公开 ----------------
  return {
    G,
    onKill,
    start: startRun,
    resume: resumeRun,
    update,
    setState,
    setCardMode,
    openBuffPicker,
    damagePlayer,
    requestDash,
    debugDash: () => ({ charges: G.player.dashCharges, cd: G.player.dashCd, max: G.stats.dashMax, cdMax: G.stats.dashCd }),
    debugSpawn(id, n, eliteTier) {
      const diff = dynamicDiff();
      for (let i = 0; i < (n || 1); i++) {
        const pos = enemies.ringPos(G.player.pos, 10, 14);
        enemies.spawn(id, pos, eliteTier || 0, diff);
      }
    },
    debugAddXp(v) { addXp(v || 100); },
    debugGive(id) {
      const def = UPGRADE_MAP.get(id);
      if (def) applyCard(def);
    },
    debugTime(t) { G.run.time = t; G.run.diff = dynamicDiff(); },
    debugBiome(id) {
      const bio = biomeById(id);
      G.run.biomeId = bio.id; G.run.biomeName = bio.name;
      if (world.setBiome) world.setBiome(bio.id, { respawn: true, center: G.player.pos });
      G._stageClear = true;
      ui.toastBig(bio.name, bio.sub + ' · 主题敌群');
      return bio.id;
    },
    debugSweep() { spawnSweepEvent(); },
    debugPower: () => ({ ratio: G._powerRatio, from: G._powerFrom, target: G._powerTo, factor: G._powerFactor, elapsed: G._powerElapsed, hpS: dynamicDiff().hpS }),
    debugGod() { G.player.hp = G.stats.maxHp; G.player.iframe = 999; },
    debugKillAll() {
      for (const e of enemies.list.slice()) if (!e.dead) enemies.damage(e, 1e9, {});
    },
    setInput(key, down) { G.input[key] = down; },
    /** 触屏摇杆模拟量轴 (x: 右正 / y: 下正, -1..1) */
    setAxis(x, y) { G.input.axisX = x || 0; G.input.axisY = y || 0; },
  };
}
