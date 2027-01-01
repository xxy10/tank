// ============================================================
// enemyDefs.js — 42 种敌人 + 16 个 BOSS 的纯数据定义 (无 three 依赖)
// ============================================================
// behavior: chaser | ranged | exploder | charger | flanker | splitter
//           summoner | stationary | mortar | bomber | blink | beam
// touch: 接触伤害; ranged: { range, cd, dmg, speed }; 其他按行为补充参数

// 精英阶级 (0 = 普通): 精英词条可叠加晋升, 阶级无上限; 体型/血量/伤害/经验逐阶提升
// 同屏精英数量有上限 (ELITE_ALIVE_CAP), 但单个精英可无限叠加阶级
export const ELITE_ALIVE_CAP = 12;
export const ELITE_TIERS_PREVIEW = 5;
const ELITE_NAMES = ['精英', '强精英', '领主'];
const ELITE_AURA_COLORS = [0x5ce1ff, 0xffd23a, 0xff3a6a, 0xb46bff, 0x7dff3a, 0xff8a1e];
const ELITE_T0 = { id: 0, name: '普通', scale: 1, hp: 1, dmg: 1, xp: 1, speed: 1, ring: 0, drop: 0 };
const _eliteTierCache = [ELITE_T0];

/** 取得第 n 阶精英的倍率与外观 (n 无上限, 0 为普通) */
export function eliteTierDef(tier) {
  const n = Math.max(0, Math.floor(tier || 0));
  if (n < _eliteTierCache.length) return _eliteTierCache[n];
  // 实际只会生成常见阶数; 极端大数直接公式计算
  if (n > 512) {
    const k = n - 1;
    return {
      id: n, name: `超阶精英 Lv.${n}`, scale: Math.min(2.2, 1.25 + 0.16 * k), hp: Math.min(10, 2.6 * Math.pow(1.55, k)),
      dmg: Math.min(3, 1.2 * Math.pow(1.13, k)), xp: 4 * Math.pow(1.9, k),
      speed: Math.max(0.5, 0.92 * Math.pow(0.98, k)),
      ring: ELITE_AURA_COLORS[(n - 1) % ELITE_AURA_COLORS.length], drop: 1,
    };
  }
  while (_eliteTierCache.length <= n) {
    const i = _eliteTierCache.length;
    const k = i - 1;
    _eliteTierCache.push({
      id: i,
      name: i <= ELITE_NAMES.length ? ELITE_NAMES[i - 1] : `超阶领主 Lv.${i}`,
      // 阶级仍然无上限 (血量/伤害/经验继续指数增长), 但视觉/碰撞体型封顶在 2.2 倍,
      // 避免高阶精英大到遮挡整个屏幕
      scale: Math.min(2.2, 1.25 + 0.16 * k),
      hp: Math.min(10, 2.6 * Math.pow(1.55, k)),
      dmg: Math.min(3, 1.2 * Math.pow(1.13, k)),
      xp: 4 * Math.pow(1.9, k),
      speed: Math.max(0.5, 0.92 * Math.pow(0.98, k)),
      ring: ELITE_AURA_COLORS[(i - 1) % ELITE_AURA_COLORS.length],
      drop: Math.min(1, 0.5 + 0.15 * k),
    });
  }
  return _eliteTierCache[n];
}

export const ENEMY_DEFS = [
  // ---------------- 怪物 ----------------
  { id: 'crawler',      name: '爬行虫',     type: 'monster', unlock: 0,   hp: 6,    speed: 3.8, radius: 0.45, touch: 6,  xp: 1,  behavior: 'chaser' },
  { id: 'mutant',       name: '变异体',     type: 'monster', unlock: 0,   hp: 24,   speed: 3.8, radius: 0.70, touch: 10, xp: 2,  behavior: 'chaser' },
  { id: 'spitter',      name: '喷吐者',     type: 'monster', unlock: 35,  hp: 20,   speed: 2.9, radius: 0.60, touch: 0,  xp: 3,  behavior: 'ranged', ranged: { range: 7, cd: 3.6, dmg: 7,  speed: 8.5 } },
  { id: 'splitter',     name: '分裂虫',     type: 'monster', unlock: 50,  hp: 30,   speed: 3.6, radius: 0.70, touch: 9,  xp: 3,  behavior: 'splitter', splits: 'crawler', splitN: 2 },
  { id: 'bloater',      name: '肿胀体',     type: 'monster', unlock: 60,  hp: 70,   speed: 2.1, radius: 1.00, touch: 12, xp: 5,  behavior: 'exploder', explodes: { radius: 2.6, dmg: 14 } },
  { id: 'stalker',      name: '潜行者',     type: 'monster', unlock: 90,  hp: 22,   speed: 3.8, radius: 0.50, touch: 9,  xp: 3,  behavior: 'flanker' },
  { id: 'toxic_moth',   name: '毒蛾',       type: 'monster', unlock: 165, hp: 16,   speed: 4.2, radius: 0.50, touch: 7,  xp: 3,  behavior: 'ranged', flying: true, ranged: { range: 7, cd: 4.6, dmg: 5, speed: 7, burst: 2, burstDelay: 0.18 } },
  { id: 'brood',        name: '孵化母虫',   type: 'monster', unlock: 130, hp: 140,  speed: 1.5, radius: 1.20, touch: 8,  xp: 9,  behavior: 'summoner', summon: { id: 'crawler', n: 3, cd: 7, cap: 8 } },
  { id: 'bone_spiker',  name: '骨刺兽',     type: 'monster', unlock: 245, hp: 70,   speed: 0,    radius: 0.80, touch: 0,  xp: 6,  behavior: 'stationary', ranged: { range: 8.5, cd: 4.8, dmg: 5, speed: 10, radial: 6 } },
  { id: 'alpha_hound',  name: '猎犬',       type: 'monster', unlock: 160, hp: 60,   speed: 4.1, radius: 0.60, touch: 14, xp: 4,  behavior: 'charger', chargeSpeed: 6.0, windup: 1.0, chargeTime: 1.0, chargeDmg: 22 },
  { id: 'wraith',       name: '幽影虫',     type: 'monster', unlock: 210, hp: 42,   speed: 3.8, radius: 0.60, touch: 12, xp: 5,  behavior: 'blink', blinkCd: 3.2, blinkDist: 5.5 },
  { id: 'armored_crab', name: '装甲蟹',     type: 'monster', unlock: 190, hp: 90,   speed: 2.3, radius: 1.00, touch: 16, xp: 7,  behavior: 'chaser', armor: 0.4 },
  { id: 'hive_grub',    name: '巢穴幼虫',   type: 'monster', unlock: 240, hp: 120,  speed: 2.8, radius: 1.10, touch: 14, xp: 9,  behavior: 'splitter', splits: 'crawler', splitN: 3 },
  { id: 'colossus',     name: '巨像虫',     type: 'monster', unlock: 300, hp: 300,  speed: 1.8, radius: 1.80, touch: 30, xp: 25, behavior: 'charger', chargeSpeed: 5.2, windup: 1.2, chargeTime: 1.4, chargeDmg: 40, mini: true },
  { id: 'acid_spitter', name: '酸蚀喷吐者', type: 'monster', unlock: 55,  hp: 24,   speed: 2.6, radius: 0.65, touch: 0,  xp: 4,  behavior: 'ranged', ranged: { range: 6.5, cd: 3.8, dmg: 6, speed: 8, aoe: 1.6, aoeDmg: 4 } },
  { id: 'lava_worm',    name: '熔岩虫',     type: 'monster', unlock: 55,  hp: 40,   speed: 3.0, radius: 0.80, touch: 0,  xp: 5,  behavior: 'exploder', explodes: { radius: 3.2, dmg: 20 } },
  { id: 'slag_brute',   name: '熔渣巨兽',   type: 'monster', unlock: 75,  hp: 130,  speed: 1.8, radius: 1.15, touch: 18, xp: 8,  behavior: 'charger', chargeSpeed: 5.2, windup: 1.1, chargeTime: 1.3, chargeDmg: 30, armor: 0.25 },
  { id: 'hornet',       name: '毒蜂',       type: 'monster', unlock: 110, hp: 6,    speed: 7.2, radius: 0.32, touch: 5,  xp: 1,  behavior: 'chaser', flying: true, swarm: 5 },
  { id: 'arc_dragonfly',name: '电弧蜻蜓',   type: 'monster', unlock: 110, hp: 26,   speed: 4.8, radius: 0.50, touch: 8,  xp: 4,  behavior: 'blink', flying: true, blinkCd: 2.8, blinkDist: 5 },
  { id: 'hiveguard',    name: '巢穴守卫',   type: 'monster', unlock: 140, hp: 135,  speed: 1.6, radius: 1.10, touch: 10, xp: 8,  behavior: 'summoner', summon: { id: 'hornet', n: 3, cd: 7, cap: 8 } },
  { id: 'shard_golem',  name: '晶簇魔像',   type: 'monster', unlock: 170, hp: 110,  speed: 2.0, radius: 1.00, touch: 15, xp: 7,  behavior: 'chaser', armor: 0.45 },
  { id: 'shrapnel_crab',name: '弹片蟹',     type: 'monster', unlock: 230, hp: 80,   speed: 2.6, radius: 0.90, touch: 0,  xp: 6,  behavior: 'splitter', splits: 'crawler', splitN: 4 },
  { id: 'tarantula',    name: '辐射狼蛛',   type: 'monster', unlock: 275, hp: 90,   speed: 3.4, radius: 0.95, touch: 13, xp: 6,  behavior: 'flanker', armor: 0.2 },

  // ---------------- 机械 ----------------
  { id: 'drone',       name: '侦察无人机', type: 'mech', unlock: 0,   hp: 8,    speed: 5.8, radius: 0.40, touch: 5,  xp: 1,  behavior: 'chaser', flying: true },
  { id: 'bot',         name: '步战机兵',   type: 'mech', unlock: 85,  hp: 24,   speed: 3.2, radius: 0.60, touch: 0,  xp: 3,  behavior: 'ranged', ranged: { range: 6.5, cd: 3.4, dmg: 5, speed: 12, burst: 2, burstDelay: 0.18, spread: 0.1 } },
  { id: 'rammer',      name: '自爆机',     type: 'mech', unlock: 45,  hp: 14,   speed: 4.3, radius: 0.50, touch: 0,  xp: 2,  behavior: 'exploder', explodes: { radius: 3.0, dmg: 22 }, fuse: 0.5 },
  { id: 'swarm_wasp',   name: '蜂群机',     type: 'mech', unlock: 60,  hp: 5,    speed: 6.8, radius: 0.30, touch: 4,  xp: 1,  behavior: 'chaser', flying: true, swarm: 4 },
  { id: 'aa_mech',      name: '高射机甲',   type: 'mech', unlock: 235, hp: 45,   speed: 2.3, radius: 0.80, touch: 0,  xp: 4,  behavior: 'ranged', ranged: { range: 8, cd: 4.2, dmg: 5, speed: 14, burst: 3, burstDelay: 0.14, spread: 0.28 } },
  { id: 'shield_bot',   name: '护盾机兵',   type: 'mech', unlock: 155, hp: 55,  speed: 2.2, radius: 0.70, touch: 0,  xp: 5,  behavior: 'ranged', ranged: { range: 6.5, cd: 3.4, dmg: 6, speed: 11 }, shield: 50, shieldRegen: 10 },
  { id: 'turret_walker',name: '自走炮',     type: 'mech', unlock: 185, hp: 85,  speed: 1.5, radius: 0.90, touch: 0,  xp: 6,  behavior: 'ranged', ranged: { range: 9.5, cd: 4.8, dmg: 14, speed: 8, aoe: 2.0, aoeDmg: 10 } },
  { id: 'sentinel',     name: '哨戒炮',     type: 'mech', unlock: 215, hp: 85,  speed: 0,    radius: 0.80, touch: 0,  xp: 5,  behavior: 'stationary', ranged: { range: 9, cd: 3.8, dmg: 5, speed: 13, burst: 2, burstDelay: 0.2 } },
  { id: 'hover_tank',   name: '悬浮坦克',   type: 'mech', unlock: 230, hp: 70,  speed: 1.8, radius: 1.00, touch: 0,  xp: 8,  behavior: 'ranged', ranged: { range: 8, cd: 4.2, dmg: 13, speed: 15 }, siege: true },
  { id: 'phase_drone',  name: '相位无人机', type: 'mech', unlock: 160, hp: 28,  speed: 4.2, radius: 0.50, touch: 8,  xp: 4,  behavior: 'blink', flying: true, blinkCd: 2.6, blinkDist: 6 },
  { id: 'bomber',       name: '轰炸机',     type: 'mech', unlock: 225, hp: 75,  speed: 3.8, radius: 0.80, touch: 0,  xp: 6,  behavior: 'bomber', dropCd: 4.8, bombDmg: 12, bombRadius: 2.0 },
  { id: 'mine_layer',   name: '布雷机',     type: 'mech', unlock: 265, hp: 55,  speed: 3.4, radius: 0.60, touch: 8,  xp: 5,  behavior: 'mine_layer', mineCd: 5.6 },
  { id: 'mortar_mech',  name: '迫击机甲',   type: 'mech', unlock: 305, hp: 110, speed: 1.4, radius: 0.90, touch: 0,  xp: 8,  behavior: 'mortar', ranged: { range: 12, cd: 5.6, dmg: 16, speed: 12, aoe: 2.4, shots: 2 } },
  { id: 'laser_mech',   name: '激光机甲',   type: 'mech', unlock: 325, hp: 110, speed: 0,    radius: 1.10, touch: 0,  xp: 10, behavior: 'beam', beamCd: 5.5, beamWindup: 1.35, beamDmg: 24, beamRange: 10 },
  { id: 'pyro_mech',    name: '烬火机甲',   type: 'mech', unlock: 335, hp: 110, speed: 2.4, radius: 0.70, touch: 0,  xp: 6,  behavior: 'ranged', ranged: { range: 4.5, cd: 1.6, dmg: 4, speed: 9, burst: 2, burstDelay: 0.2 } },
  { id: 'heavy_mech',   name: '重装机甲',   type: 'mech', unlock: 280, hp: 450, speed: 1.7, radius: 1.50, touch: 28, xp: 18, behavior: 'charger', chargeSpeed: 4.0, windup: 1.3, chargeTime: 1.6, chargeDmg: 34, armor: 0.3 },
  { id: 'pyro_drone',   name: '喷火无人机', type: 'mech', unlock: 245, hp: 18,  speed: 4.6, radius: 0.45, touch: 0,  xp: 3,  behavior: 'ranged', flying: true, ranged: { range: 4.5, cd: 1.6, dmg: 4, speed: 9, burst: 2, burstDelay: 0.2 } },
  { id: 'rail_sentinel',name: '磁轨哨戒',   type: 'mech', unlock: 275, hp: 75,  speed: 0,    radius: 0.85, touch: 0,  xp: 6,  behavior: 'stationary', ranged: { range: 10, cd: 4.0, dmg: 12, speed: 18 } },
  { id: 'emp_hound',    name: '电磁猎犬',   type: 'mech', unlock: 255, hp: 70,  speed: 4.1, radius: 0.55, touch: 12, xp: 5,  behavior: 'charger', chargeSpeed: 6.0, windup: 0.95, chargeTime: 0.95, chargeDmg: 20 },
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
    hp: 4000, speed: 1.4, radius: 3.0, touch: 28, xp: 300,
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
    hp: 5300, speed: 1.2, radius: 3.2, touch: 30, xp: 300,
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
    hp: 6600, speed: 0.9, radius: 3.5, touch: 34, xp: 300,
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
    hp: 7900, speed: 1.1, radius: 3.4, touch: 34, xp: 300,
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
    hp: 9200, speed: 1.0, radius: 3.2, touch: 32, xp: 300,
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
    hp: 10500, speed: 0.9, radius: 3.8, touch: 36, xp: 300,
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
    hp: 11800, speed: 1.3, radius: 3.0, touch: 32, xp: 300,
    colorA: 0xffd23a, colorB: 0x6a4a00,
    cycle: [
      { kind: 'summon', cd: 4.5, ids: ['hornet', 'swarm_wasp'], n: 14 },
      { kind: 'spiral', cd: 6.0, n: 40, dmg: 8, speed: 8, turns: 4 },
      { kind: 'charge', cd: 5.5, dmg: 40, speed: 9 },
      { kind: 'fan', cd: 5.0, n: 11, dmg: 12, speed: 11, spread: 1.4 },
    ],
  },
  {
    id: 'prismcolossus', name: '晶核巨像', sub: 'PRISM COLOSSUS', type: 'monster', unlock: 1080,
    hp: 13100, speed: 1.0, radius: 3.5, touch: 34, xp: 300, guns: 5,
    colorA: 0x5ce1ff, colorB: 0x123a5a,
    cycle: [
      { kind: 'rings', cd: 7.0, n: 32, dmg: 10, speed: 9 },
      { kind: 'slam', cd: 4.5 },
      { kind: 'beams', cd: 6.0, n: 4, dmg: 30, range: 26, sweep: 2.2 },
      { kind: 'summon', cd: 8.0, ids: ['shard_golem', 'armored_crab'], n: 4 },
    ],
  },
  {
    id: 'forgeking', name: '熔炉之王', sub: 'FORGE KING', type: 'mech', unlock: 1200,
    hp: 14400, speed: 0.9, radius: 3.7, touch: 34, xp: 300, guns: 4,
    colorA: 0xff7a2a, colorB: 0x4a1408,
    cycle: [
      { kind: 'rocket_rain', cd: 8.0, n: 14, dmg: 22, aoe: 3.0 },
      { kind: 'fan', cd: 5.0, n: 9, dmg: 13, speed: 12, spread: 1.2 },
      { kind: 'slam', cd: 4.2 },
      { kind: 'summon', cd: 8.0, ids: ['pyro_mech', 'slag_brute'], n: 4 },
    ],
  },
  {
    id: 'hivemind', name: '虫巢意志', sub: 'HIVE MIND', type: 'monster', unlock: 1320,
    hp: 15700, speed: 1.1, radius: 3.5, touch: 34, xp: 300, guns: 2,
    colorA: 0xa8ff3a, colorB: 0x1e4a12,
    cycle: [
      { kind: 'summon', cd: 5.0, ids: ['hiveguard', 'tarantula'], n: 5 },
      { kind: 'spiral', cd: 6.0, n: 36, dmg: 9, speed: 9, turns: 3 },
      { kind: 'rings', cd: 7.0, n: 30, dmg: 10, speed: 10 },
      { kind: 'charge', cd: 6.0, dmg: 42, speed: 8 },
    ],
  },
  {
    id: 'railfortress', name: '磁轨要塞', sub: 'RAIL FORTRESS', type: 'mech', unlock: 1440,
    hp: 17000, speed: 0.8, radius: 3.8, touch: 36, xp: 300, guns: 6,
    colorA: 0x8fd8ff, colorB: 0x162a44,
    cycle: [
      { kind: 'beams', cd: 6.0, n: 6, dmg: 32, range: 30, sweep: 2.8 },
      { kind: 'missile', cd: 6.0, n: 16 },
      { kind: 'radial', cd: 7.0, n: 26, dmg: 13, speed: 11 },
      { kind: 'summon', cd: 9.0, ids: ['rail_sentinel', 'emp_hound'], n: 3 },
    ],
  },
  {
    id: 'duneterror', name: '沙海巨蠕', sub: 'DUNE TERROR', type: 'monster', unlock: 1560,
    hp: 18300, speed: 1.0, radius: 3.6, touch: 36, xp: 300, guns: 3,
    colorA: 0xffc45a, colorB: 0x4a300a,
    cycle: [
      { kind: 'slam', cd: 4.0 },
      { kind: 'fan', cd: 5.0, n: 11, dmg: 13, speed: 12, spread: 1.4 },
      { kind: 'spiral', cd: 6.0, n: 40, dmg: 9, speed: 9, turns: 4 },
      { kind: 'summon', cd: 8.0, ids: ['tarantula', 'shrapnel_crab'], n: 5 },
    ],
  },
  {
    id: 'abomination', name: '终焉畸变体', sub: 'ABOMINATION', type: 'monster', unlock: 1680,
    hp: 19600, speed: 1.0, radius: 4.0, touch: 38, xp: 300, guns: 3,
    colorA: 0xff3a6a, colorB: 0x3a0a1a,
    cycle: [
      { kind: 'charge', cd: 6.0, dmg: 46, speed: 8 },
      { kind: 'rings', cd: 7.0, n: 36, dmg: 11, speed: 10 },
      { kind: 'summon', cd: 8.0, ids: ['hive_grub', 'bloater'], n: 5 },
      { kind: 'radial', cd: 8.0, n: 30, dmg: 14, speed: 11 },
    ],
  },
  {
    id: 'omega_engine', name: '终焉引擎', sub: 'OMEGA ENGINE', type: 'mech', unlock: 1800,
    hp: 20900, speed: 0.85, radius: 4.0, touch: 38, xp: 300, guns: 6,
    colorA: 0xe8f4ff, colorB: 0x101820,
    cycle: [
      { kind: 'beams', cd: 6.0, n: 7, dmg: 34, range: 32, sweep: 3.0 },
      { kind: 'spiral', cd: 6.5, n: 44, dmg: 10, speed: 9, turns: 4 },
      { kind: 'fan', cd: 5.0, n: 13, dmg: 14, speed: 13, spread: 1.6 },
      { kind: 'rocket_rain', cd: 8.0, n: 16, dmg: 24, aoe: 3.2 },
    ],
  },
  {
    id: 'steel_sovereign', name: '钢铁主宰', sub: 'STEEL SOVEREIGN', type: 'mech', unlock: 1920,
    hp: 22200, speed: 0.95, radius: 4.2, touch: 40, xp: 300, guns: 5,
    colorA: 0xffd75e, colorB: 0x1a1e2a,
    cycle: [
      { kind: 'slam', cd: 4.0 },
      { kind: 'beams', cd: 6.0, n: 6, dmg: 34, range: 30, sweep: 2.6 },
      { kind: 'rings', cd: 7.0, n: 36, dmg: 11, speed: 10 },
      { kind: 'charge', cd: 6.0, dmg: 48, speed: 9 },
      { kind: 'summon', cd: 8.0, ids: ['heavy_mech', 'shield_bot'], n: 3 },
    ],
  },
];

// ---------------- 难度曲线 ----------------
// 刷怪上限 (随时间与玩家等级增长, 到顶后不再增加)
export const SPAWN_CAP_MAX = 220;      // 同屏敌人数量上限 (后期怪量大幅提升)
export const SPAWN_BATCH_MAX = 10;     // 单批生成数量上限
export const SPAWN_INTERVAL_MIN = 0.25; // 生成间隔下限 (秒)

export function difficultyAt(t, level = 1, stage = 0) {
  // 血量/伤害随时间的成长整体放缓, 且每一关都有硬上限 (不是无脑一直涨):
  // 第 1 关(首个生态区): 血量 ≤1.45×, 伤害 ≤1.15×; 之后每击败一个 BOSS 上限小幅提高一档,
  // 总上限封顶在血量 2.4× / 伤害 1.6×.
  const rawHp = 1 + 0.0012 * t + Math.pow(t / 360, 1.6) * 0.35;
  const rawDmg = 1 + t / 200;
  const st = Math.max(0, stage | 0);
  const hpCap = Math.min(2.4, 1.45 + 0.15 * st);
  const dmgCap = Math.min(1.6, 1.15 + 0.07 * st);
  const hpS = Math.min(rawHp, hpCap);
  const dmgS = Math.min(rawDmg, dmgCap);
  const spdS = Math.min(1.1, 1 + t / 3600);
  // 刷怪节奏与同屏数量: 随时间和玩家等级逐渐提升, 各自有上限
  const lv = Math.max(0, (level || 1) - 1);
  const interval = Math.max(SPAWN_INTERVAL_MIN, 1.15 * Math.pow(0.9, t / 60) / (1 + Math.min(0.8, lv * 0.01)));
  // 前期 (前 60 秒) 保持 1 只/批的温和节奏, 之后每批数量与同屏上限快速攀升, 后期怪潮密集
  const batch = Math.min(SPAWN_BATCH_MAX, 1 + Math.floor(Math.max(0, t - 60) / 75) + Math.floor(lv / 12));
  const cap = Math.min(SPAWN_CAP_MAX, 22 + Math.max(0, t - 45) / 2.4 + lv * 1.2);
  return { hpS, dmgS, spdS, interval, batch, cap, wave: Math.floor(t / 60) + 1 };
}

export const WAVE_NAMES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export function waveLabel(t) {
  const w = difficultyAt(t).wave;
  return WAVE_NAMES[Math.min(w - 1, WAVE_NAMES.length - 1)] + (w > WAVE_NAMES.length ? '+' : '');
}
