// ============================================================
// enemyDefs.js — 30 种敌人 + 4 个 BOSS 的纯数据定义 (无 three 依赖)
// ============================================================
// behavior: chaser | ranged | exploder | charger | flanker | splitter
//           summoner | stationary | mortar | bomber | blink | beam
// touch: 接触伤害; ranged: { range, cd, dmg, speed }; 其他按行为补充参数

export const ENEMY_DEFS = [
  // ---------------- 怪物 ----------------
  { id: 'crawler',      name: '爬行虫',     type: 'monster', unlock: 0,   hp: 8,    speed: 5.4, radius: 0.45, touch: 6,  xp: 1,  behavior: 'chaser' },
  { id: 'mutant',       name: '变异体',     type: 'monster', unlock: 0,   hp: 24,   speed: 3.8, radius: 0.70, touch: 10, xp: 2,  behavior: 'chaser' },
  { id: 'spitter',      name: '喷吐者',     type: 'monster', unlock: 25,  hp: 26,   speed: 2.9, radius: 0.60, touch: 0,  xp: 3,  behavior: 'ranged', ranged: { range: 12, cd: 2.2, dmg: 8,  speed: 9 } },
  { id: 'splitter',     name: '分裂虫',     type: 'monster', unlock: 50,  hp: 40,   speed: 3.6, radius: 0.70, touch: 9,  xp: 3,  behavior: 'splitter', splits: 'crawler', splitN: 2 },
  { id: 'bloater',      name: '肿胀体',     type: 'monster', unlock: 60,  hp: 70,   speed: 2.1, radius: 1.00, touch: 12, xp: 5,  behavior: 'exploder', explodes: { radius: 2.6, dmg: 14 } },
  { id: 'stalker',      name: '潜行者',     type: 'monster', unlock: 90,  hp: 30,   speed: 5.0, radius: 0.50, touch: 9,  xp: 3,  behavior: 'flanker' },
  { id: 'toxic_moth',   name: '毒蛾',       type: 'monster', unlock: 120, hp: 22,   speed: 4.2, radius: 0.50, touch: 7,  xp: 3,  behavior: 'ranged', flying: true, ranged: { range: 10, cd: 3.0, dmg: 5, speed: 7, burst: 3, burstDelay: 0.12 } },
  { id: 'brood',        name: '孵化母虫',   type: 'monster', unlock: 130, hp: 160,  speed: 1.5, radius: 1.20, touch: 8,  xp: 9,  behavior: 'summoner', summon: { id: 'crawler', n: 3, cd: 5, cap: 8 } },
  { id: 'bone_spiker',  name: '骨刺兽',     type: 'monster', unlock: 150, hp: 90,   speed: 0,    radius: 0.80, touch: 0,  xp: 6,  behavior: 'stationary', ranged: { range: 14, cd: 2.4, dmg: 6, speed: 11, radial: 8 } },
  { id: 'alpha_hound',  name: '猎犬',       type: 'monster', unlock: 160, hp: 60,   speed: 5.6, radius: 0.60, touch: 14, xp: 4,  behavior: 'charger', chargeSpeed: 11, windup: 0.7, chargeTime: 1.6, chargeDmg: 22 },
  { id: 'wraith',       name: '幽影虫',     type: 'monster', unlock: 210, hp: 60,   speed: 4.6, radius: 0.60, touch: 12, xp: 5,  behavior: 'blink', blinkCd: 3.2, blinkDist: 5.5 },
  { id: 'armored_crab', name: '装甲蟹',     type: 'monster', unlock: 190, hp: 90,   speed: 2.3, radius: 1.00, touch: 16, xp: 7,  behavior: 'chaser', armor: 0.4 },
  { id: 'hive_grub',    name: '巢穴幼虫',   type: 'monster', unlock: 240, hp: 120,  speed: 2.8, radius: 1.10, touch: 14, xp: 9,  behavior: 'splitter', splits: 'crawler', splitN: 3 },
  { id: 'colossus',     name: '巨像虫',     type: 'monster', unlock: 300, hp: 300,  speed: 1.8, radius: 1.80, touch: 30, xp: 25, behavior: 'charger', chargeSpeed: 8, windup: 1.0, chargeTime: 2.0, chargeDmg: 40, mini: true },
  { id: 'acid_spitter', name: '酸蚀喷吐者', type: 'monster', unlock: 35,  hp: 34,   speed: 2.6, radius: 0.65, touch: 0,  xp: 4,  behavior: 'ranged', ranged: { range: 11, cd: 2.4, dmg: 7, speed: 8, aoe: 1.6, aoeDmg: 5 } },
  { id: 'lava_worm',    name: '熔岩虫',     type: 'monster', unlock: 55,  hp: 55,   speed: 3.0, radius: 0.80, touch: 0,  xp: 5,  behavior: 'exploder', explodes: { radius: 3.2, dmg: 20 } },
  { id: 'slag_brute',   name: '熔渣巨兽',   type: 'monster', unlock: 75,  hp: 130,  speed: 1.9, radius: 1.15, touch: 18, xp: 8,  behavior: 'charger', chargeSpeed: 7, windup: 0.9, chargeTime: 1.8, chargeDmg: 30, armor: 0.25 },
  { id: 'hornet',       name: '毒蜂',       type: 'monster', unlock: 110, hp: 8,    speed: 7.2, radius: 0.32, touch: 5,  xp: 1,  behavior: 'chaser', flying: true, swarm: 5 },
  { id: 'arc_dragonfly',name: '电弧蜻蜓',   type: 'monster', unlock: 110, hp: 38,   speed: 4.8, radius: 0.50, touch: 8,  xp: 4,  behavior: 'blink', flying: true, blinkCd: 2.8, blinkDist: 5 },
  { id: 'hiveguard',    name: '巢穴守卫',   type: 'monster', unlock: 140, hp: 150,  speed: 1.6, radius: 1.10, touch: 10, xp: 8,  behavior: 'summoner', summon: { id: 'hornet', n: 3, cd: 5, cap: 8 } },
  { id: 'shard_golem',  name: '晶簇魔像',   type: 'monster', unlock: 170, hp: 110,  speed: 2.0, radius: 1.00, touch: 15, xp: 7,  behavior: 'chaser', armor: 0.45 },
  { id: 'shrapnel_crab',name: '弹片蟹',     type: 'monster', unlock: 230, hp: 80,   speed: 2.6, radius: 0.90, touch: 0,  xp: 6,  behavior: 'splitter', splits: 'crawler', splitN: 4 },
  { id: 'tarantula',    name: '辐射狼蛛',   type: 'monster', unlock: 275, hp: 90,   speed: 3.4, radius: 0.95, touch: 13, xp: 6,  behavior: 'flanker', armor: 0.2 },

  // ---------------- 机械 ----------------
  { id: 'drone',       name: '侦察无人机', type: 'mech', unlock: 0,   hp: 10,   speed: 5.8, radius: 0.40, touch: 5,  xp: 1,  behavior: 'chaser', flying: true },
  { id: 'bot',         name: '步战机兵',   type: 'mech', unlock: 20,  hp: 30,   speed: 3.2, radius: 0.60, touch: 0,  xp: 3,  behavior: 'ranged', ranged: { range: 11, cd: 1.6, dmg: 5, speed: 13, burst: 3, burstDelay: 0.1 } },
  { id: 'rammer',      name: '自爆机',     type: 'mech', unlock: 45,  hp: 18,   speed: 6.4, radius: 0.50, touch: 0,  xp: 2,  behavior: 'exploder', explodes: { radius: 3.0, dmg: 22 }, fuse: 0.5 },
  { id: 'swarm_wasp',   name: '蜂群机',     type: 'mech', unlock: 60,  hp: 6,    speed: 6.8, radius: 0.30, touch: 4,  xp: 1,  behavior: 'chaser', flying: true, swarm: 4 },
  { id: 'aa_mech',      name: '高射机甲',   type: 'mech', unlock: 95,  hp: 60,   speed: 2.3, radius: 0.80, touch: 0,  xp: 4,  behavior: 'ranged', ranged: { range: 13, cd: 2.0, dmg: 6, speed: 15, burst: 5, spread: 0.35 } },
  { id: 'shield_bot',   name: '护盾机兵',   type: 'mech', unlock: 100, hp: 70,  speed: 2.2, radius: 0.70, touch: 0,  xp: 5,  behavior: 'ranged', ranged: { range: 10, cd: 1.8, dmg: 6, speed: 12, burst: 2 }, shield: 60, shieldRegen: 12 },
  { id: 'turret_walker',name: '自走炮',     type: 'mech', unlock: 110, hp: 110, speed: 1.5, radius: 0.90, touch: 0,  xp: 6,  behavior: 'ranged', ranged: { range: 16, cd: 3.0, dmg: 16, speed: 8, aoe: 2.0, aoeDmg: 12 } },
  { id: 'sentinel',     name: '哨戒炮',     type: 'mech', unlock: 130, hp: 120, speed: 0,    radius: 0.80, touch: 0,  xp: 5,  behavior: 'stationary', ranged: { range: 15, cd: 1.6, dmg: 6, speed: 14, burst: 3, burstDelay: 0.15 } },
  { id: 'hover_tank',   name: '悬浮坦克',   type: 'mech', unlock: 150, hp: 90,  speed: 1.8, radius: 1.00, touch: 0,  xp: 8,  behavior: 'ranged', ranged: { range: 13, cd: 2.6, dmg: 14, speed: 16, burst: 2 }, siege: true },
  { id: 'phase_drone',  name: '相位无人机', type: 'mech', unlock: 160, hp: 40,  speed: 4.2, radius: 0.50, touch: 8,  xp: 4,  behavior: 'blink', flying: true, blinkCd: 2.6, blinkDist: 6 },
  { id: 'bomber',       name: '轰炸机',     type: 'mech', unlock: 180, hp: 90,  speed: 3.8, radius: 0.80, touch: 0,  xp: 6,  behavior: 'bomber', dropCd: 2.4, bombDmg: 12, bombRadius: 2.2 },
  { id: 'mine_layer',   name: '布雷机',     type: 'mech', unlock: 200, hp: 70,  speed: 3.4, radius: 0.60, touch: 8,  xp: 5,  behavior: 'mine_layer', mineCd: 3.2 },
  { id: 'mortar_mech',  name: '迫击机甲',   type: 'mech', unlock: 220, hp: 140, speed: 1.4, radius: 0.90, touch: 0,  xp: 8,  behavior: 'mortar', ranged: { range: 22, cd: 3.4, dmg: 18, speed: 12, aoe: 2.4, shots: 3 } },
  { id: 'laser_mech',   name: '激光机甲',   type: 'mech', unlock: 240, hp: 130, speed: 0,    radius: 1.10, touch: 0,  xp: 10, behavior: 'beam', beamCd: 3.4, beamWindup: 1.2, beamDmg: 26, beamRange: 18 },
  { id: 'pyro_mech',    name: '烬火机甲',   type: 'mech', unlock: 260, hp: 130, speed: 2.4, radius: 0.70, touch: 0,  xp: 6,  behavior: 'ranged', ranged: { range: 6.5, cd: 0.5, dmg: 4, speed: 10, burst: 2 } },
  { id: 'heavy_mech',   name: '重装机甲',   type: 'mech', unlock: 280, hp: 450, speed: 1.7, radius: 1.50, touch: 28, xp: 18, behavior: 'charger', chargeSpeed: 5, windup: 1.2, chargeTime: 2.2, chargeDmg: 34, armor: 0.3 },
  { id: 'pyro_drone',   name: '喷火无人机', type: 'mech', unlock: 95,  hp: 26,  speed: 4.6, radius: 0.45, touch: 0,  xp: 3,  behavior: 'ranged', flying: true, ranged: { range: 6.5, cd: 0.6, dmg: 4, speed: 10, burst: 2 } },
  { id: 'rail_sentinel',name: '磁轨哨戒',   type: 'mech', unlock: 205, hp: 100, speed: 0,    radius: 0.85, touch: 0,  xp: 6,  behavior: 'stationary', ranged: { range: 17, cd: 2.2, dmg: 14, speed: 20 } },
  { id: 'emp_hound',    name: '电磁猎犬',   type: 'mech', unlock: 255, hp: 70,  speed: 5.8, radius: 0.55, touch: 12, xp: 5,  behavior: 'charger', chargeSpeed: 12, windup: 0.6, chargeTime: 1.4, chargeDmg: 20 },
];

export const BOSS_DEFS = [
  {
    id: 'ironjaw', name: '铁颚', sub: 'IRONJAW', type: 'mech', unlock: 120,
    hp: 2500, speed: 1.6, radius: 2.6, touch: 24, xp: 300,
    colorA: 0xff4030, colorB: 0x801a12,
    cycle: [ // 循环顺序
      { kind: 'slam', cd: 4.5 },            // 践踏冲击波
      { kind: 'missile', cd: 6.0, n: 12 },  // 导弹齐射
      { kind: 'summon', cd: 7.5, ids: ['drone', 'rammer'], n: 4 },
      { kind: 'charge', cd: 5.5, dmg: 40, speed: 9 },
    ],
  },
  {
    id: 'rotmaw', name: '腐喉', sub: 'ROTMAW', type: 'monster', unlock: 240,
    hp: 6000, speed: 1.4, radius: 3.0, touch: 28, xp: 300,
    colorA: 0x7dff3a, colorB: 0x1e5a14,
    cycle: [
      { kind: 'fan', cd: 5.0, n: 7, spread: 1.1, dmg: 12, speed: 10 },
      { kind: 'summon', cd: 6.0, ids: ['crawler', 'spitter'], n: 6 },
      { kind: 'charge', cd: 6.5, dmg: 36, speed: 8 },
      { kind: 'radial', cd: 8.0, n: 24, dmg: 10, speed: 9 },
    ],
  },
  {
    id: 'hivequeen', name: '蜂巢之主', sub: 'HIVE QUEEN', type: 'monster', unlock: 360,
    hp: 14000, speed: 1.2, radius: 3.2, touch: 30, xp: 300,
    colorA: 0xffd23a, colorB: 0x8a5a00,
    cycle: [
      { kind: 'spiral', cd: 5.5, n: 30, dmg: 8, speed: 8, turns: 3 },
      { kind: 'summon', cd: 5.0, ids: ['swarm_wasp'], n: 12 },
      { kind: 'rings', cd: 7.0, n: 24, dmg: 9, speed: 10 },
      { kind: 'charge', cd: 6.0, dmg: 34, speed: 7 },
    ],
  },
  {
    id: 'titancannon', name: '泰坦炮', sub: 'TITAN CANNON', type: 'mech', unlock: 480,
    hp: 30000, speed: 0.9, radius: 3.5, touch: 34, xp: 300,
    colorA: 0xd23aff, colorB: 0x3a0a5a,
    cycle: [
      { kind: 'beams', cd: 6.0, n: 4, dmg: 30, range: 26, sweep: 2.2 },
      { kind: 'rocket_rain', cd: 8.0, n: 10, dmg: 18, aoe: 2.6 },
      { kind: 'radial', cd: 7.0, n: 20, dmg: 12, speed: 11 },
      { kind: 'summon', cd: 9.0, ids: ['sentinel'], n: 4 },
    ],
  },
  {
    id: 'magmalord', name: '熔核霸主', sub: 'MAGMA LORD', type: 'monster', unlock: 600,
    hp: 52000, speed: 1.1, radius: 3.4, touch: 34, xp: 300,
    colorA: 0xff5a1a, colorB: 0x5a1408,
    cycle: [
      { kind: 'slam', cd: 4.0 },
      { kind: 'radial', cd: 7.0, n: 26, dmg: 12, speed: 10 },
      { kind: 'rocket_rain', cd: 8.0, n: 12, dmg: 20, aoe: 3.0 },
      { kind: 'summon', cd: 8.0, ids: ['lava_worm', 'slag_brute'], n: 4 },
    ],
  },
  {
    id: 'voltstorm', name: '雷暴引擎', sub: 'VOLTSTORM', type: 'mech', unlock: 720,
    hp: 75000, speed: 1.0, radius: 3.2, touch: 32, xp: 300,
    colorA: 0x5ce1ff, colorB: 0x0a2a4a,
    cycle: [
      { kind: 'beams', cd: 6.0, n: 5, dmg: 28, range: 28, sweep: 2.6 },
      { kind: 'spiral', cd: 6.5, n: 36, dmg: 9, speed: 9, turns: 3 },
      { kind: 'fan', cd: 5.0, n: 9, dmg: 12, speed: 12, spread: 1.2 },
      { kind: 'summon', cd: 9.0, ids: ['arc_dragonfly', 'rail_sentinel'], n: 4 },
    ],
  },
  {
    id: 'voidmaw', name: '噬星巨口', sub: 'VOIDMAW', type: 'monster', unlock: 840,
    hp: 110000, speed: 0.9, radius: 3.8, touch: 36, xp: 300,
    colorA: 0x9d5cff, colorB: 0x2a0a4a,
    cycle: [
      { kind: 'rings', cd: 7.0, n: 30, dmg: 10, speed: 9 },
      { kind: 'charge', cd: 6.0, dmg: 44, speed: 8 },
      { kind: 'summon', cd: 8.0, ids: ['tarantula', 'shard_golem'], n: 5 },
      { kind: 'radial', cd: 8.0, n: 24, dmg: 14, speed: 11 },
    ],
  },
  {
    id: 'swarmfather', name: '蜂群之父', sub: 'SWARM FATHER', type: 'monster', unlock: 960,
    hp: 160000, speed: 1.3, radius: 3.0, touch: 32, xp: 300,
    colorA: 0xffd23a, colorB: 0x6a4a00,
    cycle: [
      { kind: 'summon', cd: 4.5, ids: ['hornet', 'swarm_wasp'], n: 14 },
      { kind: 'spiral', cd: 6.0, n: 40, dmg: 8, speed: 8, turns: 4 },
      { kind: 'charge', cd: 5.5, dmg: 40, speed: 9 },
      { kind: 'fan', cd: 5.0, n: 11, dmg: 12, speed: 11, spread: 1.4 },
    ],
  },
];

// ---------------- 难度曲线 ----------------
// 刷怪上限 (随时间与玩家等级增长, 到顶后不再增加)
export const SPAWN_CAP_MAX = 280;      // 同屏敌人数量上限
export const SPAWN_BATCH_MAX = 10;     // 单批生成数量上限
export const SPAWN_INTERVAL_MIN = 0.14; // 生成间隔下限 (秒)

export function difficultyAt(t, level = 1) {
  const hpS = 1 + 0.010 * t + Math.pow(t / 120, 1.8) * 0.4;
  const dmgS = 1 + t / 100;
  const spdS = Math.min(1.35, 1 + t / 1200);
  // 刷怪节奏与同屏数量: 随时间和玩家等级逐渐提升, 各自有上限
  const lv = Math.max(0, (level || 1) - 1);
  const interval = Math.max(SPAWN_INTERVAL_MIN, 0.85 * Math.pow(0.78, t / 60) / (1 + Math.min(1.5, lv * 0.02)));
  const batch = Math.min(SPAWN_BATCH_MAX, 1 + Math.floor(t / 60) + Math.floor(lv / 8));
  const cap = Math.min(SPAWN_CAP_MAX, 40 + t / 2 + lv * 2);
  return { hpS, dmgS, spdS, interval, batch, cap, wave: Math.floor(t / 60) + 1 };
}

export const WAVE_NAMES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export function waveLabel(t) {
  const w = difficultyAt(t).wave;
  return WAVE_NAMES[Math.min(w - 1, WAVE_NAMES.length - 1)] + (w > WAVE_NAMES.length ? '+' : '');
}
