// ============================================================
// biomes.js — 独立关卡地形生态区 (5 大主题场景) 与各区主题敌人池
// ============================================================
// 每局从「沙海荒漠」开始; 每击败一位 BOSS, 随机切换到另一个生态区,
// 整张战场(地面着色器/雾气/灯光/场景道具/粒子)同步切换为该生态区的主题风格,
// 刷怪器只从当前生态区的主题敌人池中抽取。生态区不再是同一张地图拼接。

// 敌人主题池: 42 种普通敌人全部至少属于一个生态区, 各生态区互不完全重叠
const WASTELAND_ENEMIES = [
  'crawler', 'mutant', 'spitter', 'acid_spitter', 'splitter', 'bloater',
  'bone_spiker', 'alpha_hound', 'colossus', 'drone', 'rammer', 'shrapnel_crab',
];
const LAVA_ENEMIES = [
  'spitter', 'acid_spitter', 'bloater', 'lava_worm', 'slag_brute',
  'pyro_drone', 'pyro_mech', 'emp_hound', 'shrapnel_crab',
];
const CRYSTAL_ENEMIES = [
  'drone', 'arc_dragonfly', 'wraith', 'phase_drone', 'shield_bot', 'sentinel',
  'shard_golem', 'armored_crab', 'rail_sentinel', 'shrapnel_crab', 'tarantula',
];
const INDUSTRIAL_ENEMIES = [
  'drone', 'bot', 'rammer', 'aa_mech', 'turret_walker', 'hover_tank',
  'bomber', 'mine_layer', 'mortar_mech', 'laser_mech', 'heavy_mech', 'emp_hound',
];
const HIVE_ENEMIES = [
  'crawler', 'mutant', 'splitter', 'stalker', 'swarm_wasp', 'hornet',
  'toxic_moth', 'brood', 'hiveguard', 'hive_grub', 'tarantula',
];

export const BIOMES = [
  {
    // 沙漠: 沙丘波纹 + 砂岩/仙人掌/兽骨/枯树, 暖色黄昏光
    id: 'wasteland', name: '沙海荒漠', sub: 'DUNE WASTELAND', weight: 20, style: 0,
    ground: [0.19, 0.125, 0.062], accent: [1.0, 0.72, 0.3],
    fog: 0x2a170c, fogDensity: 0.013, dust: 0xe8c88a, dustSize: 0.11, dustOpacity: 0.34,
    ember: 0.1, emberColor: 0xffb060,
    light: { hemiSky: 0xffd9a0, hemiGround: 0x5a3018, hemiInt: 0.95, sun: 0xffc27a, sunInt: 1.5, rim: 0xff8a4a, rimInt: 0.45, fill: 0xffa050, fillInt: 0.6 },
    props: [['sandstone', 4], ['cactus', 3], ['bones', 2], ['dead_tree', 2], ['wreck', 1], ['crater', 2], ['ruin_pillar', 1]],
    enemies: WASTELAND_ENEMIES,
  },
  {
    // 熔岩: 裂隙熔岩 + 玄武岩柱/火山喷口, 橙红炽热光与火星
    id: 'lava', name: '熔岩裂谷', sub: 'MAGMA RIFT', weight: 18, style: 1,
    ground: [0.045, 0.024, 0.02], accent: [1.0, 0.28, 0.04],
    fog: 0x1a0705, fogDensity: 0.017, dust: 0xff8a4a, dustSize: 0.13, dustOpacity: 0.45,
    ember: 0.8, emberColor: 0xff6a1e,
    light: { hemiSky: 0xff8a5a, hemiGround: 0x3a0e08, hemiInt: 0.85, sun: 0xff9450, sunInt: 1.35, rim: 0xff3a1a, rimInt: 0.65, fill: 0xff5a1e, fillInt: 1.0 },
    props: [['mini_volcano', 4], ['lava', 3], ['basalt', 3], ['volcano_vent', 1.2], ['rock', 2], ['crater', 1], ['wreck', 1]],
    enemies: LAVA_ENEMIES,
  },
  {
    // 晶簇: 菱形晶格地面 + 发光晶簇/晶柱/裂隙, 冷蓝辉光与浮尘
    id: 'crystal', name: '晶簇矿原', sub: 'CRYSTAL FIELD', weight: 18, style: 2,
    ground: [0.025, 0.05, 0.095], accent: [0.35, 0.82, 1.0],
    fog: 0x061226, fogDensity: 0.012, dust: 0x9fe8ff, dustSize: 0.1, dustOpacity: 0.35,
    ember: 0.12, emberColor: 0x7ee8ff,
    light: { hemiSky: 0x9fdcff, hemiGround: 0x142a4a, hemiInt: 0.95, sun: 0xbfe8ff, sunInt: 1.3, rim: 0x5c9dff, rimInt: 0.55, fill: 0x39d8ff, fillInt: 0.8 },
    props: [['crystal_cluster', 4], ['crystal_spire', 2], ['crystal_fissure', 2], ['rock', 3], ['ruin_pillar', 1], ['crater', 1]],
    enemies: CRYSTAL_ENEMIES,
  },
  {
    // 机械废墟: 混凝土地砖/残破路面 + 断楼/断墙/路障/路灯/瓦砾, 工业黄昏光
    id: 'industrial', name: '机械废墟', sub: 'IRON RUINS', weight: 20, style: 3,
    ground: [0.075, 0.07, 0.062], accent: [1.0, 0.66, 0.3],
    fog: 0x191512, fogDensity: 0.015, dust: 0xd0b890, dustSize: 0.11, dustOpacity: 0.32,
    ember: 0.28, emberColor: 0xff9a4a,
    light: { hemiSky: 0xd8c0a0, hemiGround: 0x2a221c, hemiInt: 0.85, sun: 0xffd0a0, sunInt: 1.25, rim: 0xff7a3a, rimInt: 0.5, fill: 0xffa040, fillInt: 0.75 },
    props: [['building', 2.5], ['wall', 3], ['barrier', 3], ['lamp', 2.5], ['rubble', 3], ['wreck', 2], ['crater', 1.5]],
    enemies: INDUSTRIAL_ENEMIES,
  },
  {
    // 丛林: 苔藓/根系/水洼地面 + 巨树/蘑菇/虫巢囊/灌木, 湿润绿色光与孢子萤火
    id: 'hive', name: '虫巢丛林', sub: 'HIVE JUNGLE', weight: 18, style: 4,
    ground: [0.03, 0.07, 0.04], accent: [0.42, 1.0, 0.45],
    fog: 0x071a0c, fogDensity: 0.016, dust: 0x9fe8a0, dustSize: 0.1, dustOpacity: 0.35,
    ember: 0.22, emberColor: 0xb8ff6a,
    light: { hemiSky: 0x9fe8b0, hemiGround: 0x102a14, hemiInt: 0.9, sun: 0xc8ffb0, sunInt: 1.2, rim: 0x4aff7a, rimInt: 0.55, fill: 0x6aff8a, fillInt: 0.7 },
    props: [['tree', 4], ['tree_big', 1.5], ['mushroom', 3], ['bush', 3], ['hive_pod', 2], ['rock_moss', 2], ['puddle', 2.5]],
    enemies: HIVE_ENEMIES,
  },
];

for (const b of BIOMES) b.enemySet = new Set(b.enemies);

const BIOME_MAP = new Map(BIOMES.map((b) => [b.id, b]));
export function biomeById(id) { return BIOME_MAP.get(id) || BIOMES[0]; }

/** 随机抽取下一个生态区 (不与当前重复); rng 可注入用于测试 */
export function randomNextBiome(currentId, rng = Math.random) {
  const pool = BIOMES.filter((b) => b.id !== currentId);
  let total = 0;
  for (const b of pool) total += b.weight || 1;
  let r = rng() * total;
  for (const b of pool) {
    r -= (b.weight || 1);
    if (r <= 0) return b;
  }
  return pool[pool.length - 1] || BIOMES[0];
}

/** 某敌人会出现在哪些生态区 (供图鉴显示) */
export function biomeNamesOf(enemyId) {
  const names = [];
  for (const b of BIOMES) if (b.enemySet.has(enemyId)) names.push(b.name);
  return names;
}
