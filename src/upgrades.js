// ============================================================
// upgrades.js — 128 张强化卡 / 属性重算 / 抽卡算法
// ============================================================
import { weightedPick, randInt } from './util.js';

export const RARITY = {
  r1: { name: '普通', w: 100 },
  r2: { name: '稀有', w: 45 },
  r3: { name: '史诗', w: 16 },
  r4: { name: '传说', w: 4 },
  r5: { name: '升华', w: 80 },
};

// 基础属性表 (每次 recompute 从头应用)
export const BASE_STATS = {
  maxHp: 100, hp: 100,
  armor: 0, regen: 0,
  shieldMax: 0, shield: 0, shieldRegen: 0,
  speed: 6.2, accel: 26,
  turnRate: 7, turretSpeed: 6,
  damage: 1, fireRate: 1, cooldown: 1,
  area: 1, projSpeed: 1,
  crit: 0.05, critMult: 1.5,
  pierce: 0, multishot: 0,
  pickup: 1.8, xpGain: 1,
  luck: 0, rerolls: 1,
  lifesteal: 0, thorns: 0,
  revive: 0,
  // 武器等级
  wep: { cannon: 1, mg: 0, missile: 0, laser: 0, chain: 0, drone: 0, mine: 0, flamer: 0, tesla: 0, mortar: 0, nova: 0 },
  // 武器升华等级 (满级武器融合升华后继续升级, 0..5)
  wepAsc: { cannon: 0, mg: 0, missile: 0, laser: 0, chain: 0, drone: 0, mine: 0, flamer: 0, tesla: 0, mortar: 0, nova: 0 },
};

export const UPGRADE_DEFS = [];

function card(o) { UPGRADE_DEFS.push(o); return o; }

// ---------- A. 武器线 54 张 ----------
const WEAPONS = [
  ['cannon', '主炮', '💥'],
  ['mg', '机枪', '🔫'],
  ['missile', '导弹', '🚀'],
  ['laser', '激光', '🔆'],
  ['chain', '闪电链', '⚡'],
  ['drone', '无人机', '🤖'],
  ['mine', '地雷', '💣'],
  ['flamer', '喷火器', '🔥'],
  ['tesla', '特斯拉', '🌀'],
  ['mortar', '迫击炮', '🎯'],
  ['nova', '新星', '💫'],
];
const WLvNames = {
  cannon: ['加长炮管', '高爆弹头', '双联装填', '攻城炮'],
  mg: ['并联机枪', '高速枪管', '穿甲弹链', '双联机枪', '金属风暴'],
  missile: ['蜂群导弹', '增量挂架', '追踪芯片', '子母弹', '地狱火'],
  laser: ['聚焦激光', '透镜组', '棱镜分流', '过载电容', '湮灭光束'],
  chain: ['电弧发生器', '导电线圈', '高压电容', '静电场', '雷神之锤'],
  drone: ['护卫无人机', '增援无人机', '速射模块', '穿甲弹头', '蜂群协议'],
  mine: ['布雷器', '扩容弹匣', '高能装药', '感应引信', '集束雷区'],
  flamer: ['火焰喷射器', '加压燃料', '凝固汽油', '宽幅喷嘴', '等离子烈焰'],
  tesla: ['特斯拉线圈', '升压变压器', '谐振回路', '电磁脉冲', '风暴领域'],
  mortar: ['车载迫击炮', '增程炮弹', '速射装填', '集束轰炸', '陨石雨'],
  nova: ['冲击波发生器', '谐振增幅', '高频脉冲', '引力回响', '超新星'],
};
for (const [w, cn, icon] of WEAPONS) {
  WLvNames[w].forEach((name, i) => {
    const lv = i + 2;
    card({
      id: `w_${w}_${lv}`, kind: 'weapon', weapon: w, level: lv,
      name: `${cn} · ${name}`, icon, rarity: lv >= 4 ? 'r3' : 'r2',
      desc: W(w)(lv),
    });
  });
}
function W(name) {
  return {
    cannon: (lv) => lv >= 5 ? '主炮伤害 +80%，爆炸范围 +60%，双管齐发' : `主炮伤害 +${10 * (lv - 1)}%${lv >= 4 ? '，额外 +1 发弹药' : ''}`,
    mg: (lv) => lv >= 5 ? '射速 +100%，穿透 +2，双联枪管' : `射速 +${20 * (lv - 1)}%${lv >= 3 ? '，穿透 +1' : ''}`,
    missile: (lv) => lv >= 5 ? '一次齐射 6 枚，转向更快' : `一次齐射 ${lv} 枚导弹，伤害 +${25 * (lv - 1)}%`,
    laser: (lv) => lv >= 5 ? '光束持续 1.2s，宽度 +100%' : `光束时长 +${0.1 * (lv - 1)}s，宽度 +${20 * (lv - 1)}%`,
    chain: (lv) => lv >= 5 ? '跳跃 7 次，附带麻痹' : `可跳跃 ${lv + 1} 个目标，伤害 +${25 * (lv - 1)}%`,
    drone: (lv) => lv >= 5 ? `${lv} 架无人机环绕，速射模式` : `${lv} 架护卫无人机环绕自动开火`,
    mine: (lv) => lv >= 5 ? '场上 11 颗，一次布设 2 颗' : `场上 ${3 + lv} 颗地雷，伤害 +${25 * (lv - 1)}%`,
    flamer: (lv) => lv >= 5 ? '蓝焰：射程与燃烧大幅提升' : `射程 +${15 * (lv - 1)}%，燃烧伤害 +${50 * (lv - 1)}%`,
    tesla: (lv) => lv >= 5 ? '范围 +60%，电击附带减速' : `范围 +${20 * (lv - 1)}%，频率 +${30 * (lv - 1)}%`,
    mortar: (lv) => lv >= 5 ? '齐射 5 发，冷却减半' : `齐射 ${lv} 发，冷却 -${lv >= 3 ? 25 : 0}%`,
    nova: (lv) => lv >= 5 ? '双重新星，半径 +80%' : `半径 +${20 * (lv - 1)}%，冷却 -${lv >= 3 ? 25 : 0}%`,
  }[name];
}

// ---------- B. 火力属性 26 张 ----------
const statCard = (id, name, icon, rarity, desc, apply) =>
  card({ id, kind: 'stat', name, icon, rarity, desc, apply });

statCard('dmg1', '高能装药 I', '🧨', 'r1', '全武器伤害 +12%', (s) => { s.damage *= 1.12; });
statCard('dmg2', '高能装药 II', '🧨', 'r2', '全武器伤害 +22%（可叠加 I）', (s) => { s.damage *= 1.10; });
statCard('dmg3', '高能装药 III', '🧨', 'r3', '全武器伤害 +35%（可叠加 I/II）', (s) => { s.damage *= 1.13; });
statCard('rate1', '自动装弹机 I', '⚙️', 'r1', '射速 +12%', (s) => { s.fireRate *= 1.12; });
statCard('rate2', '自动装弹机 II', '⚙️', 'r2', '射速 +22%（可叠加 I）', (s) => { s.fireRate *= 1.10; });
statCard('rate3', '自动装弹机 III', '⚙️', 'r3', '射速 +35%（可叠加 I/II）', (s) => { s.fireRate *= 1.13; });
statCard('cd1', '超频核心 I', '🔋', 'r2', '冷却缩减 +8%', (s) => { s.cooldown *= 0.92; });
statCard('cd2', '超频核心 II', '🔋', 'r3', '冷却缩减 +15%（可叠加 I）', (s) => { s.cooldown *= 0.93; });
statCard('cd3', '超频核心 III', '🔋', 'r4', '冷却缩减 +24%（可叠加 I/II）', (s) => { s.cooldown *= 0.94; });
statCard('crit1', '精密瞄具 I', '🎯', 'r2', '暴击率 +8%', (s) => { s.crit += 0.08; });
statCard('crit2', '精密瞄具 II', '🎯', 'r3', '暴击率 +15%（可叠加 I）', (s) => { s.crit += 0.07; });
statCard('crit3', '精密瞄具 III', '🎯', 'r4', '暴击率 +25%（可叠加 I/II）', (s) => { s.crit += 0.10; });
statCard('critm1', '致命打击 I', '💢', 'r2', '暴击伤害 +30%', (s) => { s.critMult += 0.30; });
statCard('critm2', '致命打击 II', '💢', 'r3', '暴击伤害 +60%（可叠加 I）', (s) => { s.critMult += 0.30; });
statCard('critm3', '致命打击 III', '💢', 'r4', '暴击伤害 +100%（可叠加 I/II）', (s) => { s.critMult += 0.40; });
statCard('area1', '扩爆装药 I', '🎆', 'r1', '爆炸范围 +15%', (s) => { s.area *= 1.15; });
statCard('area2', '扩爆装药 II', '🎆', 'r2', '爆炸范围 +28%（可叠加 I）', (s) => { s.area *= 1.13; });
statCard('area3', '扩爆装药 III', '🎆', 'r3', '爆炸范围 +45%（可叠加 I/II）', (s) => { s.area *= 1.17; });
statCard('pspd1', '涡轮增压 I', '💨', 'r1', '弹速 +20%', (s) => { s.projSpeed *= 1.2; });
statCard('pspd2', '涡轮增压 II', '💨', 'r2', '弹速 +40%（可叠加 I）', (s) => { s.projSpeed *= 1.2; });
statCard('pspd3', '涡轮增压 III', '💨', 'r3', '弹速 +70%（可叠加 I/II）', (s) => { s.projSpeed *= 1.3; });
statCard('pierce1', '穿甲弹芯 I', '➡️', 'r2', '弹药穿透 +1', (s) => { s.pierce += 1; });
statCard('pierce2', '穿甲弹芯 II', '➡️', 'r3', '弹药穿透 +2（可叠加 I）', (s) => { s.pierce += 1; });
statCard('pierce3', '穿甲弹芯 III', '➡️', 'r4', '弹药穿透 +3（可叠加 I/II）', (s) => { s.pierce += 1; });
statCard('multi1', '多重装填 I', '🔲', 'r3', '主炮额外 +1 发弹药', (s) => { s.multishot += 1; });
statCard('multi2', '多重装填 II', '🔲', 'r4', '主炮额外 +2 发弹药（可叠加 I）', (s) => { s.multishot += 1; });

// ---------- C. 生存 18 张 ----------
statCard('hp1', '复合装甲 I', '🛡️', 'r1', '最大生命 +20', (s) => { s.maxHp += 20; });
statCard('hp2', '复合装甲 II', '🛡️', 'r2', '最大生命 +40（可叠加 I）', (s) => { s.maxHp += 20; });
statCard('hp3', '复合装甲 III', '🛡️', 'r3', '最大生命 +70（可叠加 I/II）', (s) => { s.maxHp += 30; });
statCard('armor1', '反应装甲 I', '🟥', 'r2', '受到伤害 -6%', (s) => { s.armor = Math.min(0.75, s.armor + 0.06); });
statCard('armor2', '反应装甲 II', '🟥', 'r3', '受到伤害 -12%（可叠加 I）', (s) => { s.armor = Math.min(0.75, s.armor + 0.06); });
statCard('armor3', '反应装甲 III', '🟥', 'r4', '受到伤害 -20%（可叠加 I/II）', (s) => { s.armor = Math.min(0.75, s.armor + 0.08); });
statCard('regen1', '纳米修复 I', '🩹', 'r2', '生命回复 +1/s', (s) => { s.regen += 1; });
statCard('regen2', '纳米修复 II', '🩹', 'r3', '生命回复 +2.5/s（可叠加 I）', (s) => { s.regen += 1.5; });
statCard('regen3', '纳米修复 III', '🩹', 'r4', '生命回复 +4.5/s（可叠加 I/II）', (s) => { s.regen += 2; });
statCard('shield1', '能量护盾 I', '🔵', 'r2', '护盾上限 +25，回复 +3/s', (s) => { s.shieldMax += 25; s.shieldRegen += 3; });
statCard('shield2', '能量护盾 II', '🔵', 'r3', '护盾上限 +50，回复 +5/s（可叠加 I）', (s) => { s.shieldMax += 25; s.shieldRegen += 2; });
statCard('shield3', '能量护盾 III', '🔵', 'r4', '护盾上限 +90，回复 +8/s（可叠加 I/II）', (s) => { s.shieldMax += 40; s.shieldRegen += 3; });
statCard('lifes1', '嗜血回路 I', '🩸', 'r3', '击杀回复 1.5 生命', (s) => { s.lifesteal += 1.5; });
statCard('lifes2', '嗜血回路 II', '🩸', 'r4', '击杀回复 3 生命，速度 +5%（可叠加 I）', (s) => { s.lifesteal += 1.5; s.speed *= 1.05; });
statCard('thorn1', '荆棘装甲 I', '🌵', 'r2', '接触伤害反弹 15%', (s) => { s.thorns += 0.15; });
statCard('thorn2', '荆棘装甲 II', '🌵', 'r3', '接触伤害反弹 35%（可叠加 I）', (s) => { s.thorns += 0.2; });
statCard('repair_kit', '紧急维修', '🔧', 'r2', '立即回复 50% 生命，最大生命 +15（最多 3 次）', (s) => { s.maxHp += 15; });
statCard('revive', '不死协议', '♾️', 'r4', '死亡时复活一次，恢复 50% 生命', (s) => { s.revive += 1; });

// ---------- D. 机动/经济 17 张 ----------
statCard('spd1', '涡轮引擎 I', '🏎️', 'r1', '移动速度 +8%', (s) => { s.speed *= 1.08; });
statCard('spd2', '涡轮引擎 II', '🏎️', 'r2', '移动速度 +15%（可叠加 I）', (s) => { s.speed *= 1.07; });
statCard('spd3', '涡轮引擎 III', '🏎️', 'r3', '移动速度 +24%（可叠加 I/II）', (s) => { s.speed *= 1.09; });
statCard('accel1', '履带强化 I', '🔩', 'r2', '加速 +25%，转向 +20%', (s) => { s.accel *= 1.25; s.turnRate *= 1.2; });
statCard('accel2', '履带强化 II', '🔩', 'r3', '加速 +50%，转向 +40%（可叠加 I）', (s) => { s.accel *= 1.25; s.turnRate *= 1.2; });
statCard('pickup1', '磁力吸取 I', '🧲', 'r1', '拾取范围 +50%，吸附更远的碎片', (s) => { s.pickup *= 1.5; });
statCard('pickup2', '磁力吸取 II', '🧲', 'r2', '拾取范围 +60%（可叠加 I）', (s) => { s.pickup *= 1.6; });
statCard('pickup3', '磁力吸取 III', '🧲', 'r3', '拾取范围 +80%（可叠加 I/II）', (s) => { s.pickup *= 1.8; });
statCard('xp1', '学习芯片 I', '🧠', 'r2', '经验获取 +15%', (s) => { s.xpGain *= 1.15; });
statCard('xp2', '学习芯片 II', '🧠', 'r3', '经验获取 +30%（可叠加 I）', (s) => { s.xpGain *= 1.15; });
statCard('xp3', '学习芯片 III', '🧠', 'r4', '经验获取 +50%（可叠加 I/II）', (s) => { s.xpGain *= 1.2; });
statCard('luck1', '幸运硬币 I', '🍀', 'r2', '稀有掉落几率 +1', (s) => { s.luck += 1; });
statCard('luck2', '幸运硬币 II', '🍀', 'r3', '稀有掉落几率 +2（可叠加 I）', (s) => { s.luck += 1; });
statCard('luck3', '幸运硬币 III', '🍀', 'r4', '稀有掉落几率 +3（可叠加 I/II）', (s) => { s.luck += 1; });
statCard('reroll1', '数据重抽 I', '🎲', 'r2', '每局额外重抽 +1', (s) => { s.rerolls += 1; });
statCard('reroll2', '数据重抽 II', '🎲', 'r3', '每局额外重抽 +2（可叠加 I）', (s) => { s.rerolls += 1; });
statCard('refine', '碎片精炼', '💎', 'r3', '碎片价值 +25%', (s) => { s.xpGain *= 1.25; });

// ---------- E. 传说/特殊 13 张 (可叠加 3 层, 满级自动升华) ----------
card({
  id: 'burn', kind: 'special', name: '燃烧弹头', icon: '🔥', rarity: 'r3',
  desc: '所有伤害附带燃烧：6/秒，持续 3 秒（可叠加）',
  apply: (s) => { s.burnOnHit = (s.burnOnHit || 0) + 6; },
});
card({
  id: 'freeze', kind: 'special', name: '冷冻弹头', icon: '❄️', rarity: 'r3',
  desc: '所有伤害附带减速 25%，持续 1.2 秒（可叠加）',
  apply: (s) => { s.slowOnHit = Math.min(0.6, (s.slowOnHit || 0) + 0.25); },
});
card({
  id: 'chain', kind: 'special', name: '电磁弹头', icon: '🌩️', rarity: 'r3',
  desc: '主炮命中时触发 2 次连锁闪电（可叠加）',
  apply: (s) => { s.chainOnHit = (s.chainOnHit || 0) + 2; },
});
card({
  id: 'execute', kind: 'special', name: '处决协议', icon: '🗡️', rarity: 'r4',
  desc: '生命低于 18% 的非 Boss 敌人直接处决（可叠加提高阈值）',
  apply: (s) => { s.execute = true; s.executePct = Math.min(0.32, (s.executePct || 0.08) + 0.10); },
});
card({
  id: 'killboom', kind: 'special', name: '连锁引爆', icon: '💥', rarity: 'r4',
  desc: '击杀产生半径 2.5 的爆炸（可叠加扩大）',
  apply: (s) => { s.killExplode = true; s.killExplodeR = (s.killExplodeR || 1.9) + 0.6; },
});
card({
  id: 'vampdrive', kind: 'special', name: '吸血鬼引擎', icon: '🦇', rarity: 'r4',
  desc: '击杀回复 2 生命，速度 +5%（可叠加）',
  apply: (s) => { s.lifesteal += 2; s.speed *= 1.05; },
});
card({
  id: 'deathnova', kind: 'special', name: '死亡新星', icon: '☄️', rarity: 'r4',
  desc: '受伤时释放新星（冷却 6 秒，可叠加缩短）',
  apply: (s) => { s.deathNova = true; s.deathNovaCd = Math.max(3, (s.deathNovaCd || 9) - 3); },
});
card({
  id: 'blackhole', kind: 'special', name: '黑洞发生器', icon: '🕳️', rarity: 'r4',
  desc: '每 12 秒在敌群中生成黑洞：牵引 + 持续伤害（可叠加缩短）',
  apply: (s) => { s.blackhole = true; s.blackholeCd = Math.max(6, (s.blackholeCd || 16) - 4); },
});
card({
  id: 'timewarp', kind: 'special', name: '时间缓流', icon: '⏳', rarity: 'r3',
  desc: '敌人移动与攻击速度 -12%（可叠加）',
  apply: (s) => { s.timeWarp = true; s.timeWarpF = Math.max(0.6, (s.timeWarpF || 1) - 0.12); },
});
card({
  id: 'goldarmor', kind: 'special', name: '黄金装甲', icon: '🏅', rarity: 'r4',
  desc: '碎片价值 +40%，护甲 +10%（可叠加）',
  apply: (s) => { s.xpGain *= 1.4; s.armor = Math.min(0.75, s.armor + 0.10); },
});
card({
  id: 'reflect', kind: 'special', name: '弹幕反射', icon: '🔁', rarity: 'r4',
  desc: '主炮爆炸清除范围内敌弹，25% 敌弹被反弹（可叠加提高反弹率）',
  apply: (s) => { s.reflect = true; s.reflectChance = Math.min(0.6, (s.reflectChance || 0.1) + 0.15); },
});
card({
  id: 'frenzy', kind: 'special', name: '狂暴协议', icon: '😤', rarity: 'r4',
  desc: '生命低于 40% 时射速 +50%（可叠加提高）',
  apply: (s) => { s.frenzy = true; s.frenzyBonus = (s.frenzyBonus || 0.25) + 0.25; },
});
card({
  id: 'shieldnova', kind: 'special', name: '超载护盾', icon: '🔮', rarity: 'r3',
  desc: '护盾破碎时释放冲击新星（可叠加扩大）',
  apply: (s) => { s.shieldNova = true; s.shieldNovaR = (s.shieldNovaR || 0.6) + 0.6; },
});

// ---------------- 卡牌分组 / 满级 / 升华 ----------------
// 不属于升华体系的卡牌 (一次性功能卡)
const ASC_EXCLUDE = new Set(['repair_kit', 'revive']);
for (const def of UPGRADE_DEFS) {
  if (def.kind === 'weapon') {
    def.family = 'w_' + def.weapon;
    def.maxLv = 1;
    def.ascendable = def.level === 5; // 武器升到 5 级卡时触发整系升华
  } else if (def.kind === 'stat') {
    def.family = def.id.replace(/[0-9]+$/, ''); // dmg1/dmg2/dmg3 → 同一系 dmg
    def.maxLv = def.id === 'revive' ? 1 : 3;
    def.ascendable = !ASC_EXCLUDE.has(def.id);
  } else {
    def.family = def.id;
    def.maxLv = 3;
    def.ascendable = true;
  }
}

// 升华卡定义: family -> [名称, 图标, 描述, 每级额外效果, maxLv?, baseKind?]
// 升华后基础卡被融合回收, 升华卡自身可继续升到 maxLv 级; 基准效果 = 该系全部基础卡满级
const ASC_META = {
  // ----- 属性系 -----
  dmg: ['高能装药', '🧨', '升华：全武器伤害每级 +14%', (s) => { s.damage *= 1.14; }],
  rate: ['自动装弹机', '⚙️', '升华：全武器射速每级 +8%', (s) => { s.fireRate *= 1.08; }],
  cd: ['超频核心', '🔋', '升华：武器冷却每级 -6%', (s) => { s.cooldown *= 0.94; }],
  crit: ['精密瞄具', '🎯', '升华：暴击率每级 +5%', (s) => { s.crit += 0.05; }],
  critm: ['致命打击', '💢', '升华：暴击伤害每级 +30%', (s) => { s.critMult += 0.30; }],
  area: ['扩爆装药', '🎆', '升华：爆炸范围每级 +10%，弹体更大、带拖尾', (s) => { s.area *= 1.10; }],
  pspd: ['涡轮增压', '💨', '升华：弹速每级 +8%', (s) => { s.projSpeed *= 1.08; }],
  pierce: ['穿甲弹芯', '➡️', '升华：弹药穿透每级 +1', (s) => { s.pierce += 1; }],
  multi: ['多重装填', '🔲', '升华：主炮每级额外 +1 发弹药', (s) => { s.multishot += 1; }, 3],
  hp: ['复合装甲', '🛡️', '升华：最大生命每级 +50', (s) => { s.maxHp += 50; }],
  armor: ['反应装甲', '🟥', '升华：受到伤害每级 -3%', (s) => { s.armor = Math.min(0.8, s.armor + 0.03); }],
  regen: ['纳米修复', '🩹', '升华：生命回复每级 +2.5/s', (s) => { s.regen += 2.5; }],
  shield: ['能量护盾', '🔵', '升华：护盾上限 +35、回复 +4/s 每级', (s) => { s.shieldMax += 35; s.shieldRegen += 4; }],
  lifes: ['嗜血回路', '🩸', '升华：击杀回复每级 +2.5 生命', (s) => { s.lifesteal += 2.5; }],
  thorn: ['荆棘装甲', '🌵', '升华：接触反伤每级 +12%', (s) => { s.thorns += 0.12; }],
  spd: ['涡轮引擎', '🏎️', '升华：移动速度每级 +5%', (s) => { s.speed *= 1.05; }],
  accel: ['履带强化', '🔩', '升华：加速 +15%、转向 +12% 每级', (s) => { s.accel *= 1.15; s.turnRate *= 1.12; }],
  pickup: ['磁力吸取', '🧲', '升华：拾取范围每级 +18%', (s) => { s.pickup *= 1.18; }],
  xp: ['学习芯片', '🧠', '升华：经验获取每级 +15%', (s) => { s.xpGain *= 1.15; }],
  refine: ['碎片精炼', '💎', '升华：碎片价值每级 +20%', (s) => { s.xpGain *= 1.20; }],
  luck: ['幸运硬币', '🍀', '升华：幸运每级 +1，高阶卡概率提升', (s) => { s.luck += 1; }],
  reroll: ['数据重抽', '🎲', '升华：每局重抽次数每级 +1', (s) => { s.rerolls += 1; }, 3],
  // ----- 武器系 (基准为武器 Lv5, 升华后武器等级继续提供额外强化) -----
  w_cannon: ['主炮', '💥', '升华：主炮伤害每级 +22%、爆炸范围 +10%，弹体更大更炽热', (s) => { s.wepAsc.cannon += 1; }, 5, 'weapon'],
  w_mg: ['机枪', '🔫', '升华：机枪伤害每级 +15%、射速 +15%，2 级起穿透 +1', (s) => { s.wepAsc.mg += 1; }, 5, 'weapon'],
  w_missile: ['导弹', '🚀', '升华：导弹伤害每级 +20%，每 2 级 +1 枚，转向更快', (s) => { s.wepAsc.missile += 1; }, 5, 'weapon'],
  w_laser: ['激光', '🔆', '升华：激光伤害每级 +15%、宽度 +12%、持续 +0.04s', (s) => { s.wepAsc.laser += 1; }, 5, 'weapon'],
  w_chain: ['闪电链', '⚡', '升华：跳跃目标每级 +1、伤害 +18%', (s) => { s.wepAsc.chain += 1; }, 5, 'weapon'],
  w_drone: ['无人机', '🤖', '升华：无人机伤害 +18%、射速 +12% 每级，每 2 级 +1 架', (s) => { s.wepAsc.drone += 1; }, 5, 'weapon'],
  w_mine: ['地雷', '💣', '升华：地雷伤害 +20%、范围 +8%、布雷加速 10% 每级', (s) => { s.wepAsc.mine += 1; }, 5, 'weapon'],
  w_flamer: ['喷火器', '🔥', '升华：喷火伤害 +18%、射程 +8% 每级', (s) => { s.wepAsc.flamer += 1; }, 5, 'weapon'],
  w_tesla: ['特斯拉', '🌀', '升华：特斯拉伤害 +18%、范围 +8%、频率 +12% 每级', (s) => { s.wepAsc.tesla += 1; }, 5, 'weapon'],
  w_mortar: ['迫击炮', '🎯', '升华：迫击炮伤害 +20%，每 2 级 +1 发，范围 +8%', (s) => { s.wepAsc.mortar += 1; }, 5, 'weapon'],
  w_nova: ['新星', '💫', '升华：新星伤害 +18%、半径 +8%、冷却 -5% 每级', (s) => { s.wepAsc.nova += 1; }, 5, 'weapon'],
  // ----- 特殊模块 -----
  burn: ['燃烧弹头', '🔥', '升华：燃烧每级 +12/秒，炮弹化为烈焰', (s) => { s.burnOnHit += 12; }],
  freeze: ['冷冻弹头', '❄️', '升华：减速每级 +8%，炮弹化为寒冰', (s) => { s.slowOnHit = Math.min(0.85, (s.slowOnHit || 0) + 0.08); }],
  chain: ['电磁弹头', '🌩️', '升华：连锁闪电跳跃每级 +3，炮弹缠绕电弧', (s) => { s.chainOnHit += 3; }],
  execute: ['处决协议', '🗡️', '升华：处决阈值每级 +4%', (s) => { s.executePct = Math.min(0.4, s.executePct + 0.04); }],
  killboom: ['连锁引爆', '💥', '升华：击杀爆炸半径每级 +1.2', (s) => { s.killExplodeR += 1.2; }],
  vampdrive: ['吸血鬼引擎', '🦇', '升华：击杀回复 +3 生命、速度 +4% 每级', (s) => { s.lifesteal += 3; s.speed *= 1.04; }],
  deathnova: ['死亡新星', '☄️', '升华：死亡新星冷却每级 -1 秒', (s) => { s.deathNovaCd = Math.max(1.5, s.deathNovaCd - 1); }],
  blackhole: ['黑洞发生器', '🕳️', '升华：黑洞冷却每级 -1.5 秒', (s) => { s.blackholeCd = Math.max(3, s.blackholeCd - 1.5); }],
  timewarp: ['时间缓流', '⏳', '升华：时间减速每级再 -5%', (s) => { s.timeWarpF = Math.max(0.4, s.timeWarpF - 0.05); }],
  goldarmor: ['黄金装甲', '🏅', '升华：碎片价值 +25%、护甲 +3% 每级', (s) => { s.xpGain *= 1.25; s.armor = Math.min(0.8, s.armor + 0.03); }],
  reflect: ['弹幕反射', '🔁', '升华：反弹率每级 +8%', (s) => { s.reflectChance = Math.min(0.8, s.reflectChance + 0.08); }],
  frenzy: ['狂暴协议', '😤', '升华：低血量射速加成每级再 +35%', (s) => { s.frenzyBonus += 0.35; }],
  shieldnova: ['超载护盾', '🔮', '升华：护盾破碎新星范围每级 +0.8', (s) => { s.shieldNovaR += 0.8; }],
};

export const ASCEND_DEFS = [];
export const ASC_MAP = new Map();
for (const [family, meta] of Object.entries(ASC_META)) {
  const [name, icon, desc, applyAsc, maxLv = 5, baseKind] = meta;
  const baseIds = [];
  for (const d of UPGRADE_DEFS) if (d.kind !== 'ascend' && d.family === family) baseIds.push(d.id);
  if (!baseIds.length) continue;
  const def = {
    id: 'asc_' + family, kind: 'ascend', family, baseIds, baseKind: baseKind || 'stat',
    name: `${name} · 升华`, shortName: name, icon, rarity: 'r5',
    maxLv, desc: `${desc}（可升至 Lv.${maxLv}）`, applyAsc,
  };
  ASCEND_DEFS.push(def);
  UPGRADE_DEFS.push(def);
  ASC_MAP.set(def.id, def);
}

// ---------------- 属性重算 ----------------
export function recomputeStats(owned) {
  const s = JSON.parse(JSON.stringify(BASE_STATS));
  for (const [id, count] of owned) {
    const def = UPGRADE_MAP.get(id);
    if (!def) continue;
    if (def.kind === 'ascend') {
      // 升华卡: 基准 = 该系全部基础卡满级效果, 再按升华等级叠加额外强化
      for (const bid of def.baseIds) {
        const bdef = UPGRADE_MAP.get(bid);
        if (!bdef) continue;
        if (bdef.kind === 'weapon') {
          s.wep[bdef.weapon] = Math.max(s.wep[bdef.weapon], bdef.level);
        } else {
          const lv = bdef.maxLv || 1;
          for (let i = 0; i < lv; i++) bdef.apply(s);
        }
      }
      for (let i = 0; i < count; i++) def.applyAsc(s, i + 1);
      continue;
    }
    for (let i = 0; i < count; i++) {
      if (def.kind === 'weapon') {
        s.wep[def.weapon] = Math.max(s.wep[def.weapon], def.level);
      } else {
        def.apply(s);
      }
    }
  }
  // 钳制
  s.maxHp = Math.round(s.maxHp);
  s.armor = Math.min(0.75, s.armor);
  s.crit = Math.min(1, s.crit);
  s.pickup = Math.min(25, s.pickup);
  s.cooldown = Math.max(0.4, s.cooldown);
  s.speed = Math.min(12, s.speed);
  s.revive = Math.min(1, s.revive);
  for (const w in s.wepAsc) s.wepAsc[w] = Math.min(5, s.wepAsc[w] || 0);
  return s;
}

export const UPGRADE_MAP = new Map(UPGRADE_DEFS.map((u) => [u.id, u]));

// ---------------- 抽卡 ----------------
export function drawThree(owned, run, luckyGuaranteeWeapon, opts = {}) {
  const chest = !!opts.chest; // 宝箱模式: 必出稀有以上, 不受 90 秒传说门槛限制
  const luck = (run && run.stats) ? run.stats.luck : 0;
  const now = run ? (run.run ? run.run.time : 0) : 0;
  const t = Math.max(0, now);

  // 已升华的系: 基础卡不再出现, 只出现升华卡继续升级
  const ascended = new Set();
  for (const [id] of owned) {
    const def = UPGRADE_MAP.get(id);
    if (def && def.kind === 'ascend') ascended.add(def.family);
  }
  const avail = [];
  // 已拥有的升华卡 (未满级时直接作为可选卡牌, 继续升级)
  for (const def of ASCEND_DEFS) {
    const count = owned.get(def.id) || 0;
    if (count > 0 && count < def.maxLv) avail.push(def);
  }
  for (const def of UPGRADE_DEFS) {
    if (def.kind === 'ascend') continue;
    if (def.family && ascended.has(def.family)) continue;
    if (def.kind === 'weapon') {
      const cur = owned.get(`w_${def.weapon}_${def.level - 1}`);
      const has = def.level === 2 ? true : !!cur;
      if (!has) avail.push(def);
    } else {
      const count = owned.get(def.id) || 0;
      if (count >= (def.maxLv || 3)) continue; // 满级 (或已升华) 的卡不再出现
      avail.push(def);
    }
  }

  // 稀有度权重: 时间越往后, 史诗/传说/升华等高强度卡出现概率越高
  const late = Math.min(1, t / 540); // 9 分钟拉满
  const lateW = {
    r1: 100 - 68 * late,
    r2: 45 + 15 * late,
    r3: 16 + 42 * late,
    r4: 4 + 34 * late,
    r5: 70 + 45 * late,
  };
  const luckMul = {
    r1: 1,
    r2: 1 + 0.25 * luck,
    r3: 1 + 0.35 * luck,
    r4: 1 + 0.5 * luck,
    r5: 1 + 0.35 * luck,
  };
  const weighted = avail.map((d) => {
    const r = d.rarity;
    let w = lateW[r] * luckMul[r];
    if (r === 'r4' && t < 90) w = 0; // 传说卡 90 秒后解锁
    if (chest) {
      if (r === 'r1') w = 0;
      else if (r === 'r2') w = 40 + 10 * late;
      else if (r === 'r3') w = 55 + 35 * late;
      else if (r === 'r4') w = (28 + 42 * late) * (1 + 0.4 * luck);
      else w = 65 + 55 * late;
    }
    return { d, w };
  }).filter((x) => x.w > 0);

  const picked = [];
  const pool = weighted.slice();
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const item = weightedPick(pool, (x) => x.w);
    if (!item) break;
    pool.splice(pool.indexOf(item), 1);
    picked.push(item.d);
  }
  // 保底: 前几级必出武器解锁
  if (luckyGuaranteeWeapon && !picked.some((d) => d.kind === 'weapon')) {
    const wepPool = pool.filter((x) => x.d.kind === 'weapon');
    if (wepPool.length) {
      const item = weightedPick(wepPool, (x) => x.w);
      if (item) {
        pool.splice(pool.indexOf(item), 1);
        picked[picked.length - 1] = item.d;
      }
    }
  }
  // 不够 3 张时从可用池补足 (仅牌池接近枯竭时才会触发)
  while (picked.length < 3) {
    const next = avail.find((d) => !picked.includes(d));
    if (!next) break;
    picked.push(next);
  }
  return picked;
}

/**
 * 单张掉落增益卡 (精英/BOSS 掉落): boost 越高, 史诗/传说/升华等稀有卡权重越大。
 * boost 1 ≈ 精英 1 阶, 越高阶精英 / 越后期 BOSS 的 boost 越大。
 */
export function drawCard(owned, run, opts = {}) {
  const luck = (run && run.stats) ? run.stats.luck : 0;
  const now = run ? (run.run ? run.run.time : 0) : 0;
  const t = Math.max(0, now);
  const boost = Math.max(0, opts.boost || 0);

  const ascended = new Set();
  for (const [id] of owned) {
    const def = UPGRADE_MAP.get(id);
    if (def && def.kind === 'ascend') ascended.add(def.family);
  }
  const avail = [];
  for (const def of ASCEND_DEFS) {
    const count = owned.get(def.id) || 0;
    if (count > 0 && count < def.maxLv) avail.push(def);
  }
  for (const def of UPGRADE_DEFS) {
    if (def.kind === 'ascend') continue;
    if (def.family && ascended.has(def.family)) continue;
    if (def.kind === 'weapon') {
      const cur = owned.get(`w_${def.weapon}_${def.level - 1}`);
      const has = def.level === 2 ? true : !!cur;
      if (!has) avail.push(def);
    } else {
      const count = owned.get(def.id) || 0;
      if (count >= (def.maxLv || 3)) continue;
      avail.push(def);
    }
  }

  const late = Math.min(1, t / 540);
  const baseW = {
    r1: 100 - 68 * late,
    r2: 45 + 15 * late,
    r3: 16 + 42 * late,
    r4: 4 + 34 * late,
    r5: 70 + 45 * late,
  };
  const luckMul = {
    r1: 1,
    r2: 1 + 0.25 * luck,
    r3: 1 + 0.35 * luck,
    r4: 1 + 0.5 * luck,
    r5: 1 + 0.35 * luck,
  };
  // 阶级/难度加成: 普通 (r1) 权重快速衰减, 史诗/传说/升华权重随 boost 显著提高
  const boostMul = {
    r1: 1 / (1 + 0.65 * boost),
    r2: 1 / (1 + 0.22 * boost),
    r3: 1 + 0.45 * boost,
    r4: 1 + 0.72 * boost,
    r5: 1 + 0.35 * boost,
  };
  const weighted = avail.map((d) => {
    const r = d.rarity;
    let w = baseW[r] * luckMul[r] * boostMul[r];
    if (r === 'r4' && t < 90 && boost < 1) w = 0;
    return { d, w };
  }).filter((x) => x.w > 0);
  if (!weighted.length) return avail[0] || null;
  const item = weightedPick(weighted, (x) => x.w);
  return item ? item.d : avail[0];
}

export function xpNeed(level) {
  // 前期升级极快 (1 级仅需 1 点经验, 2 级 3 点), 之后随等级平滑增长
  // 二次项系数 0.85 (原 1.1): 中后期升级需求降低约 20%, 让玩家强化数量跟得上敌潮成长
  return Math.max(1, Math.floor(0.85 * (level - 1) * (level - 1) + 1.2 * level));
}

/** 查询某张卡所属的升华路线: { family, baseDefs, ascDef } */
export function getAscendRoute(id) {
  const def = UPGRADE_MAP.get(id);
  if (!def) return null;
  if (def.kind === 'ascend') {
    const baseDefs = def.baseIds.map((bid) => UPGRADE_MAP.get(bid)).filter(Boolean);
    return { family: def.family, baseDefs, ascDef: def };
  }
  const ascDef = def.family ? ASC_MAP.get('asc_' + def.family) : null;
  if (!ascDef) return { family: def.family, baseDefs: [def], ascDef: null };
  const baseDefs = ascDef.baseIds.map((bid) => UPGRADE_MAP.get(bid)).filter(Boolean);
  return { family: def.family, baseDefs, ascDef };
}
