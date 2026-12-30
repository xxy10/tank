// ============================================================
// biomes.js — 地形生态区 (一张连续大世界: 中心废土 + 四象限) 与各区主题敌人池
// ============================================================
// 五大生态区拼成同一张无尽地图: 出生点周围是废土荒原圆盘, 外围按 x/z 象限
// 划分为四块互不相交的巨型生态区 (边界带正弦扰动, 呈自然的波浪曲线)。
// 地面着色器逐像素按同一规则取色, 因此站在边界上能同时看到两块地形拼在一起。
// 刷怪时按玩家所在生态区的 enemySet 过滤, 不同地形出现不同主题的敌群。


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

// ---- 连续大世界布局 (JS 判定; world.js 的地面着色器内嵌同一份规则) ----
// 中心圆盘 = 废土荒原; 四象限按扰动后的 (x,z) 符号划分:
//   x>=0,z>=0 → 熔岩裂谷 | x<0,z>=0 → 虫巢沼泽
//   x>=0,z<0  → 晶簇矿原 | x<0,z<0  → 机械废墟
const WAVE_AMP = 9;      // 象限边界的波浪扰动幅度 (米)
const CENTER_R = 116;    // 中心废土圆盘半径 (米)

/** 查询世界坐标 (x,z) 对应的生态区 (整张地图连续无缝) */
export function biomeAt(x, z) {
  const r = Math.hypot(x, z);
  const centerEdge = CENTER_R + Math.sin(Math.atan2(z, x) * 3.0) * 10;
  if (r < centerEdge) return BIOMES[0];
  // 象限边界沿正弦波扰动, 呈自然曲线而非直线
  const qx = x + Math.sin(z * 0.021) * WAVE_AMP;
  const qz = z + Math.sin(x * 0.019) * WAVE_AMP;
  if (qz >= 0) return qx >= 0 ? biomeById('lava') : biomeById('hive');
  return qx >= 0 ? biomeById('crystal') : biomeById('industrial');
}

/** 某敌人会出现在哪些生态区 (供图鉴显示) */
export function biomeNamesOf(enemyId) {
  const names = [];
  for (const b of BIOMES) if (b.enemySet.has(enemyId)) names.push(b.name);
  return names;
}
