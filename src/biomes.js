// ============================================================
// biomes.js — 地形生态区 (无尽战场按格子划分) 与各区主题敌人池
// ============================================================
// 每个生态区有独立的地表主色/强调色/雾气/氛围粒子与场景道具配比,
// 刷怪时按玩家所在生态区的 enemySet 过滤, 不同地形出现不同主题的敌群。

export const BIOME_CELL = 96; // 生态区格子边长 (米), 原点格子固定为废土荒原

// 敌人主题池: 42 种普通敌人全部至少属于一个生态区, 各生态区互不完全重叠
const WASTELAND_ENEMIES = [
  'crawler', 'mutant', 'drone', 'bot', 'spitter', 'acid_spitter', 'rammer',
  'splitter', 'bloater', 'bone_spiker', 'alpha_hound', 'colossus',
];
const LAVA_ENEMIES = [
  'spitter', 'acid_spitter', 'bloater', 'lava_worm', 'slag_brute',
  'pyro_drone', 'shrapnel_crab', 'pyro_mech',
];
const CRYSTAL_ENEMIES = [
  'drone', 'arc_dragonfly', 'shield_bot', 'sentinel', 'phase_drone',
  'shard_golem', 'armored_crab', 'rail_sentinel', 'wraith', 'shrapnel_crab',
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
    id: 'wasteland', name: '废土荒原', sub: 'STEEL WASTELAND', weight: 20,
    ground: [0.042, 0.056, 0.098], accent: [0.13, 0.52, 0.75],
    fog: 0x0b1226, dust: 0x8fc8ff, ember: 0.16,
    props: [['rock', 4], ['crater', 3], ['wreck', 2], ['ruin', 1], ['crystal', 1]],
    enemies: WASTELAND_ENEMIES,
  },
  {
    id: 'lava', name: '熔岩裂谷', sub: 'MAGMA RIFT', weight: 18,
    ground: [0.088, 0.032, 0.024], accent: [0.95, 0.32, 0.08],
    fog: 0x1a0a08, dust: 0xff9a5a, ember: 0.55,
    props: [['lava', 5], ['basalt', 3], ['rock', 2], ['crater', 1], ['wreck', 1]],
    enemies: LAVA_ENEMIES,
  },
  {
    id: 'crystal', name: '晶簇矿原', sub: 'CRYSTAL FIELD', weight: 18,
    ground: [0.028, 0.054, 0.096], accent: [0.22, 0.72, 0.96],
    fog: 0x071228, dust: 0x9fe8ff, ember: 0.08,
    props: [['crystal', 5], ['rock', 3], ['basalt', 2], ['ruin', 1], ['crater', 1]],
    enemies: CRYSTAL_ENEMIES,
  },
  {
    id: 'industrial', name: '机械废墟', sub: 'IRON SCRAPYARD', weight: 20,
    ground: [0.060, 0.055, 0.050], accent: [0.85, 0.52, 0.22],
    fog: 0x14110d, dust: 0xb8b0a0, ember: 0.14,
    props: [['ruin', 4], ['wreck', 4], ['crater', 2], ['rock', 2], ['basalt', 1]],
    enemies: INDUSTRIAL_ENEMIES,
  },
  {
    id: 'hive', name: '虫巢沼泽', sub: 'HIVE SWARM', weight: 18,
    ground: [0.034, 0.062, 0.040], accent: [0.30, 0.78, 0.36],
    fog: 0x0a140c, dust: 0x9fe0a0, ember: 0.10,
    props: [['crystal', 3], ['rock', 3], ['ruin', 2], ['crater', 2], ['basalt', 2], ['wreck', 1]],
    enemies: HIVE_ENEMIES,
  },
];

for (const b of BIOMES) b.enemySet = new Set(b.enemies);

const BIOME_MAP = new Map(BIOMES.map((b) => [b.id, b]));
export function biomeById(id) { return BIOME_MAP.get(id) || BIOMES[0]; }

function cellHash(cx, cz) {
  let h = (Math.imul(cx | 0, 374761393) ^ Math.imul(cz | 0, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** 返回坐标所在生态区格子 [cx, cz] (原点位于 0,0 格中心区域) */
export function biomeCellAt(x, z) {
  return [
    Math.floor((x + BIOME_CELL * 0.5) / BIOME_CELL),
    Math.floor((z + BIOME_CELL * 0.5) / BIOME_CELL),
  ];
}

/** 查询世界坐标 (x,z) 对应的生态区 */
export function biomeAt(x, z) {
  const [cx, cz] = biomeCellAt(x, z);
  if (cx === 0 && cz === 0) return BIOMES[0];
  const h = cellHash(cx, cz);
  // 原点周围一圈固定为其他 4 种生态区之一, 保证离开出生地很快遇到不同地形
  if (Math.max(Math.abs(cx), Math.abs(cz)) === 1) {
    return BIOMES[1 + (h % (BIOMES.length - 1))];
  }
  let total = 0;
  for (const b of BIOMES) total += b.weight;
  let r = (h / 4294967296) * total;
  for (const b of BIOMES) {
    r -= b.weight;
    if (r <= 0) return b;
  }
  return BIOMES[0];
}

/** 某敌人会出现在哪些生态区 (供图鉴显示) */
export function biomeNamesOf(enemyId) {
  const names = [];
  for (const b of BIOMES) if (b.enemySet.has(enemyId)) names.push(b.name);
  return names;
}
