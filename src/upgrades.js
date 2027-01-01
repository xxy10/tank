// ============================================================
// upgrades.js — 184 张强化卡 (135 基础 + 49 升华) / 属性重算 / 抽卡算法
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
  maxHp: 120, hp: 120,
  armor: 0, regen: 0,
  shieldMax: 0, shield: 0, shieldRegen: 0,
  speed: 6.2, accel: 26,
  turnRate: 7, turretSpeed: 6,
  damage: 1, fireRate: 1, cooldown: 1,
  area: 1, projSpeed: 1,
  crit: 0.05, critMult: 1.5,
  pierce: 0, multishot: 0,
  flatDmg: 0, projSize: 1, splitShards: 0,
  pickup: 1.8, xpGain: 1,
  dashMax: 2, dashCd: 5.5, atkRange: 1,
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
// 所有武器/属性成长均为克制的低倍率与加法叠加, 卡面数值与实际效果一致,
// 避免几十个百分比乘算叠加导致几分钟后挂机平推。
function W(name) {
  return {
    cannon: (lv) => lv >= 5 ? '主炮伤害 +64%，爆炸范围 +30%'
      : lv === 4 ? '主炮伤害 +48%，额外 +1 发弹药' : `主炮伤害 +${16 * (lv - 1)}%`,
    mg: (lv) => lv >= 5 ? '机枪伤害 +48%，射速 +40%'
      : lv === 4 ? '机枪伤害 +36%，射速 +30%，双联枪管（总伤 +24%）'
        : lv === 3 ? '机枪伤害 +24%，射速 +20%，穿透 +1' : '机枪伤害 +12%，射速 +10%',
    missile: (lv) => lv >= 5 ? '一次齐射 5 枚，导弹伤害 +56%'
      : `一次齐射 ${lv} 枚导弹，伤害 +${14 * (lv - 1)}%${lv === 4 ? '，转向更快' : ''}`,
    laser: (lv) => lv >= 5 ? '光束时长 +0.32s，伤害 +72%，宽度 +48%'
      : lv === 4 ? '光束时长 +0.24s，伤害 +54%，冷却 -20%'
        : lv === 3 ? '光束时长 +0.16s，伤害 +36%，宽度 +24%' : '光束时长 +0.08s，伤害 +18%',
    chain: (lv) => lv >= 5 ? '跳跃 6 个目标，伤害 +72%，附带麻痹'
      : `跳跃 ${1 + lv} 个目标，伤害 +${18 * (lv - 1)}%${lv >= 4 ? '，冷却 -20%' : ''}`,
    drone: (lv) => lv >= 5 ? '5 架无人机，伤害 +56%，射速 +20%'
      : lv === 4 ? '4 架无人机，伤害 +42%，穿透 +1'
        : lv === 3 ? '3 架无人机，伤害 +28%' : '2 架护卫无人机环绕自动开火',
    mine: (lv) => lv >= 5 ? '地雷伤害 +72%，一次布设 2 颗'
      : lv === 4 ? '地雷伤害 +54%，爆炸范围 +30%'
        : lv === 3 ? '地雷伤害 +36%，布雷速度 +20%' : '地雷伤害 +18%，场上容量 +1',
    flamer: (lv) => lv >= 5 ? '蓝焰：伤害 +72%，燃烧 +100%，射程 +48%'
      : lv === 4 ? '射程 +36%，伤害 +54%，燃烧 +75%'
        : lv === 3 ? '射程 +24%，伤害 +36%，燃烧 +50%' : '射程 +12%，伤害 +18%，燃烧 +25%',
    tesla: (lv) => lv >= 5 ? '范围 +60%，伤害 +72%，电击减速'
      : lv === 4 ? '范围 +45%，伤害 +54%，附带短暂麻痹'
        : lv === 3 ? '范围 +30%，伤害 +36%，频率 +20%' : '范围 +15%，伤害 +18%',
    mortar: (lv) => lv >= 5 ? '齐射 5 发，伤害 +72%，爆炸范围 +40%'
      : lv === 4 ? '齐射 4 发，伤害 +54%，爆炸范围 +30%'
        : lv === 3 ? '齐射 3 发，伤害 +36%，冷却 -15%' : '齐射 2 发，伤害 +18%',
    nova: (lv) => lv >= 5 ? '半径 +48%，伤害 +80%'
      : lv === 4 ? '半径 +36%，伤害 +60%，击退更强'
        : lv === 3 ? '半径 +24%，伤害 +40%，冷却 -20%' : '半径 +12%，伤害 +20%',
  }[name];
}

// ---------- B. 火力属性 32 张 (低数值加法叠加, 每张最多 3 层) ----------
const statCard = (id, name, icon, rarity, desc, apply) =>
  card({ id, kind: 'stat', name, icon, rarity, desc, apply });

statCard('dmg1', '高能装药 I', '🧨', 'r1', '全武器伤害 +4%（可叠加 3 层）', (s) => { s.damage += 0.04; });
statCard('dmg2', '高能装药 II', '🧨', 'r2', '全武器伤害 +5%（可叠加 3 层）', (s) => { s.damage += 0.05; });
statCard('dmg3', '高能装药 III', '🧨', 'r3', '全武器伤害 +6%（可叠加 3 层）', (s) => { s.damage += 0.06; });
statCard('rate1', '自动装弹机 I', '⚙️', 'r1', '射速 +4%（可叠加 3 层）', (s) => { s.fireRate += 0.04; });
statCard('rate2', '自动装弹机 II', '⚙️', 'r2', '射速 +5%（可叠加 3 层）', (s) => { s.fireRate += 0.05; });
statCard('rate3', '自动装弹机 III', '⚙️', 'r3', '射速 +6%（可叠加 3 层）', (s) => { s.fireRate += 0.06; });
statCard('cd1', '超频核心 I', '🔋', 'r2', '武器冷却 -2%（可叠加 3 层）', (s) => { s.cooldown -= 0.02; });
statCard('cd2', '超频核心 II', '🔋', 'r3', '武器冷却 -3%（可叠加 3 层）', (s) => { s.cooldown -= 0.03; });
statCard('cd3', '超频核心 III', '🔋', 'r4', '武器冷却 -4%（可叠加 3 层）', (s) => { s.cooldown -= 0.04; });
statCard('crit1', '精密瞄具 I', '🎯', 'r2', '暴击率 +2%（可叠加 3 层）', (s) => { s.crit += 0.02; });
statCard('crit2', '精密瞄具 II', '🎯', 'r3', '暴击率 +3%（可叠加 3 层）', (s) => { s.crit += 0.03; });
statCard('crit3', '精密瞄具 III', '🎯', 'r4', '暴击率 +4%（可叠加 3 层）', (s) => { s.crit += 0.04; });
statCard('critm1', '致命打击 I', '💢', 'r2', '暴击伤害 +10%（可叠加 3 层）', (s) => { s.critMult += 0.10; });
statCard('critm2', '致命打击 II', '💢', 'r3', '暴击伤害 +12%（可叠加 3 层）', (s) => { s.critMult += 0.12; });
statCard('critm3', '致命打击 III', '💢', 'r4', '暴击伤害 +15%（可叠加 3 层）', (s) => { s.critMult += 0.15; });
statCard('area1', '扩爆装药 I', '🎆', 'r1', '爆炸范围 +4%（可叠加 3 层）', (s) => { s.area += 0.04; });
statCard('area2', '扩爆装药 II', '🎆', 'r2', '爆炸范围 +5%（可叠加 3 层）', (s) => { s.area += 0.05; });
statCard('area3', '扩爆装药 III', '🎆', 'r3', '爆炸范围 +6%（可叠加 3 层）', (s) => { s.area += 0.06; });
statCard('pspd1', '涡轮增压 I', '💨', 'r1', '弹速 +5%（可叠加 3 层）', (s) => { s.projSpeed += 0.05; });
statCard('pspd2', '涡轮增压 II', '💨', 'r2', '弹速 +6%（可叠加 3 层）', (s) => { s.projSpeed += 0.06; });
statCard('pspd3', '涡轮增压 III', '💨', 'r3', '弹速 +7%（可叠加 3 层）', (s) => { s.projSpeed += 0.07; });
statCard('pierce1', '穿甲弹芯 I', '➡️', 'r2', '弹药穿透 +1（可叠加）', (s) => { s.pierce += 1; });
statCard('pierce2', '穿甲弹芯 II', '➡️', 'r3', '弹药穿透 +1（可叠加）', (s) => { s.pierce += 1; });
statCard('pierce3', '穿甲弹芯 III', '➡️', 'r4', '弹药穿透 +1（可叠加）', (s) => { s.pierce += 1; });
statCard('multi1', '多重装填 I', '🔲', 'r3', '主炮额外 +1 发弹药', (s) => { s.multishot += 1; });
statCard('multi2', '多重装填 II', '🔲', 'r4', '主炮额外 +1 发弹药（可叠加）', (s) => { s.multishot += 1; });
// 固定数值成长: 不随百分比膨胀, 每次命中额外附加固定伤害 (按武器攻速/强度折算)
statCard('flat1', '高密度弹芯 I', '🔩', 'r2', '全武器固定伤害 +0.5（按武器折算，可叠加 3 层）', (s) => { s.flatDmg += 0.5; });
statCard('flat2', '高密度弹芯 II', '🔩', 'r3', '全武器固定伤害 +0.8（按武器折算，可叠加 3 层）', (s) => { s.flatDmg += 0.8; });
statCard('flat3', '高密度弹芯 III', '🔩', 'r4', '全武器固定伤害 +1（按武器折算，可叠加 3 层）', (s) => { s.flatDmg += 1.0; });
// 体积成长: 弹丸体积/命中范围与爆炸范围同步小幅增加
statCard('size1', '重型弹体 I', '⚪', 'r1', '弹丸体积与命中范围 +5%（可叠加 3 层）', (s) => { s.projSize += 0.05; });
statCard('size2', '重型弹体 II', '⚪', 'r2', '弹丸体积与命中范围 +7%（可叠加 3 层）', (s) => { s.projSize += 0.07; });
statCard('size3', '重型弹体 III', '⚪', 'r3', '弹丸体积与命中范围 +9%（可叠加 3 层）', (s) => { s.projSize += 0.09; });

// ---------- C. 生存 18 张 ----------
statCard('hp1', '复合装甲 I', '🛡️', 'r1', '最大生命 +10（可叠加 3 层）', (s) => { s.maxHp += 10; });
statCard('hp2', '复合装甲 II', '🛡️', 'r2', '最大生命 +15（可叠加 3 层）', (s) => { s.maxHp += 15; });
statCard('hp3', '复合装甲 III', '🛡️', 'r3', '最大生命 +20（可叠加 3 层）', (s) => { s.maxHp += 20; });
statCard('armor1', '反应装甲 I', '🟥', 'r2', '受到伤害 -2%（可叠加 3 层）', (s) => { s.armor += 0.02; });
statCard('armor2', '反应装甲 II', '🟥', 'r3', '受到伤害 -2.5%（可叠加 3 层）', (s) => { s.armor += 0.025; });
statCard('armor3', '反应装甲 III', '🟥', 'r4', '受到伤害 -3%（可叠加 3 层）', (s) => { s.armor += 0.03; });
statCard('regen1', '纳米修复 I', '🩹', 'r2', '生命回复 +0.3/秒（可叠加 3 层）', (s) => { s.regen += 0.3; });
statCard('regen2', '纳米修复 II', '🩹', 'r3', '生命回复 +0.4/秒（可叠加 3 层）', (s) => { s.regen += 0.4; });
statCard('regen3', '纳米修复 III', '🩹', 'r4', '生命回复 +0.5/秒（可叠加 3 层）', (s) => { s.regen += 0.5; });
statCard('shield1', '能量护盾 I', '🔵', 'r2', '护盾上限 +8，回复 +0.5/秒（可叠加 3 层）', (s) => { s.shieldMax += 8; s.shieldRegen += 0.5; });
statCard('shield2', '能量护盾 II', '🔵', 'r3', '护盾上限 +12，回复 +0.8/秒（可叠加 3 层）', (s) => { s.shieldMax += 12; s.shieldRegen += 0.8; });
statCard('shield3', '能量护盾 III', '🔵', 'r4', '护盾上限 +18，回复 +1.2/秒（可叠加 3 层）', (s) => { s.shieldMax += 18; s.shieldRegen += 1.2; });
statCard('lifes1', '嗜血回路 I', '🩸', 'r3', '击杀回复 0.1 生命（可叠加 3 层）', (s) => { s.lifesteal += 0.1; });
statCard('lifes2', '嗜血回路 II', '🩸', 'r4', '击杀回复 0.15 生命，速度 +2%（可叠加 3 层）', (s) => { s.lifesteal += 0.15; s.speed *= 1.02; });
statCard('thorn1', '荆棘装甲 I', '🌵', 'r2', '接触伤害反弹 4%（可叠加 3 层）', (s) => { s.thorns += 0.04; });
statCard('thorn2', '荆棘装甲 II', '🌵', 'r3', '接触伤害反弹 5%（可叠加 3 层）', (s) => { s.thorns += 0.05; });
statCard('repair_kit', '紧急维修', '🔧', 'r2', '立即回复 50% 生命，最大生命 +15（最多 3 次）', (s) => { s.maxHp += 15; });
statCard('revive', '不死协议', '♾️', 'r4', '死亡时复活一次，恢复 50% 生命', (s) => { s.revive += 1; });

// ---------- D. 机动/经济 17 张 ----------
statCard('spd1', '涡轮引擎 I', '🏎️', 'r1', '移动速度 +3%（可叠加 3 层）', (s) => { s.speed *= 1.03; });
statCard('spd2', '涡轮引擎 II', '🏎️', 'r2', '移动速度 +4%（可叠加 3 层）', (s) => { s.speed *= 1.04; });
statCard('spd3', '涡轮引擎 III', '🏎️', 'r3', '移动速度 +5%（可叠加 3 层）', (s) => { s.speed *= 1.05; });
statCard('accel1', '履带强化 I', '🔩', 'r2', '加速 +8%，转向 +6%（可叠加 3 层）', (s) => { s.accel *= 1.08; s.turnRate *= 1.06; });
statCard('accel2', '履带强化 II', '🔩', 'r3', '加速 +8%，转向 +6%（可叠加 3 层）', (s) => { s.accel *= 1.08; s.turnRate *= 1.06; });
statCard('pickup1', '磁力吸取 I', '🧲', 'r1', '拾取范围 +10%（可叠加 3 层）', (s) => { s.pickup *= 1.10; });
statCard('pickup2', '磁力吸取 II', '🧲', 'r2', '拾取范围 +12%（可叠加 3 层）', (s) => { s.pickup *= 1.12; });
statCard('pickup3', '磁力吸取 III', '🧲', 'r3', '拾取范围 +15%（可叠加 3 层）', (s) => { s.pickup *= 1.15; });
statCard('xp1', '学习芯片 I', '🧠', 'r2', '经验获取 +5%（可叠加 3 层）', (s) => { s.xpGain *= 1.05; });
statCard('xp2', '学习芯片 II', '🧠', 'r3', '经验获取 +6%（可叠加 3 层）', (s) => { s.xpGain *= 1.06; });
statCard('xp3', '学习芯片 III', '🧠', 'r4', '经验获取 +8%（可叠加 3 层）', (s) => { s.xpGain *= 1.08; });
statCard('luck1', '幸运硬币 I', '🍀', 'r2', '稀有卡出现概率 +1（可叠加 3 层）', (s) => { s.luck += 1; });
statCard('luck2', '幸运硬币 II', '🍀', 'r3', '稀有卡出现概率 +1（可叠加 3 层）', (s) => { s.luck += 1; });
statCard('luck3', '幸运硬币 III', '🍀', 'r4', '稀有卡出现概率 +1（可叠加 3 层）', (s) => { s.luck += 1; });
statCard('reroll1', '数据重抽 I', '🎲', 'r2', '每局额外重抽 +1（可叠加）', (s) => { s.rerolls += 1; });
statCard('reroll2', '数据重抽 II', '🎲', 'r3', '每局额外重抽 +1（可叠加）', (s) => { s.rerolls += 1; });
statCard('refine', '碎片精炼', '💎', 'r3', '碎片价值 +8%（可叠加 3 层）', (s) => { s.xpGain *= 1.08; });

// ---------- D2. 闪避/索敌 8 张 ----------
statCard('dashc1', '矢量推进 I', '⚡', 'r2', '冲刺次数 +1（最多叠加 2 层）', (s) => { s.dashMax += 1; });
statCard('dashc2', '矢量推进 II', '⚡', 'r3', '冲刺次数 +1，冲刺冷却 -10%', (s) => { s.dashMax += 1; s.dashCd *= 0.9; });
statCard('dashcd1', '冷却回路 I', '🧊', 'r1', '冲刺冷却 -10%（可叠加 3 层）', (s) => { s.dashCd *= 0.9; });
statCard('dashcd2', '冷却回路 II', '🧊', 'r2', '冲刺冷却 -12%（可叠加 3 层）', (s) => { s.dashCd *= 0.88; });
statCard('dashcd3', '冷却回路 III', '🧊', 'r3', '冲刺冷却 -14%（可叠加 3 层）', (s) => { s.dashCd *= 0.86; });
statCard('range1', '雷达增幅 I', '📡', 'r1', '索敌攻击范围 +15%（可叠加 3 层）', (s) => { s.atkRange += 0.15; });
statCard('range2', '雷达增幅 II', '📡', 'r2', '索敌攻击范围 +18%（可叠加 3 层）', (s) => { s.atkRange += 0.18; });
statCard('range3', '雷达增幅 III', '📡', 'r3', '索敌攻击范围 +20%（可叠加 3 层）', (s) => { s.atkRange += 0.20; });

// ---------- E. 传说/特殊 14 张 (可叠加 3 层, 满级自动升华) ----------
card({
  id: 'burn', kind: 'special', name: '燃烧弹头', icon: '🔥', rarity: 'r3',
  desc: '所有伤害附带燃烧：3/秒，持续 3 秒（可叠加）',
  apply: (s) => { s.burnOnHit = (s.burnOnHit || 0) + 3; },
});
card({
  id: 'freeze', kind: 'special', name: '冷冻弹头', icon: '❄️', rarity: 'r3',
  desc: '所有伤害附带减速 8%，持续 1.2 秒（可叠加）',
  apply: (s) => { s.slowOnHit = Math.min(0.3, (s.slowOnHit || 0) + 0.08); },
});
card({
  id: 'chain', kind: 'special', name: '电磁弹头', icon: '🌩️', rarity: 'r3',
  desc: '主炮命中时触发 1 次连锁闪电（可叠加）',
  apply: (s) => { s.chainOnHit = (s.chainOnHit || 0) + 1; },
});
card({
  id: 'execute', kind: 'special', name: '处决协议', icon: '🗡️', rarity: 'r4',
  desc: '生命低于 8% 的非 Boss 敌人直接处决（可叠加提高阈值）',
  apply: (s) => { s.execute = true; s.executePct = Math.min(0.16, (s.executePct || 0.04) + 0.04); },
});
card({
  id: 'killboom', kind: 'special', name: '连锁引爆', icon: '💥', rarity: 'r4',
  desc: '击杀产生半径 1.3 的爆炸（可叠加扩大）',
  apply: (s) => { s.killExplode = true; s.killExplodeR = Math.min(3.6, (s.killExplodeR || 0.9) + 0.4); },
});
card({
  id: 'vampdrive', kind: 'special', name: '吸血鬼引擎', icon: '🦇', rarity: 'r4',
  desc: '击杀回复 0.6 生命，速度 +2%（可叠加）',
  apply: (s) => { s.lifesteal += 0.6; s.speed *= 1.02; },
});
card({
  id: 'deathnova', kind: 'special', name: '死亡新星', icon: '☄️', rarity: 'r4',
  desc: '受伤时释放新星（冷却 14 秒，可叠加缩短）',
  apply: (s) => { s.deathNova = true; s.deathNovaCd = Math.max(8, (s.deathNovaCd || 16) - 2); },
});
card({
  id: 'blackhole', kind: 'special', name: '黑洞发生器', icon: '🕳️', rarity: 'r4',
  desc: '每 20 秒在敌群中生成黑洞：牵引 + 持续伤害（可叠加缩短）',
  apply: (s) => { s.blackhole = true; s.blackholeCd = Math.max(10, (s.blackholeCd || 24) - 4); },
});
card({
  id: 'timewarp', kind: 'special', name: '时间缓流', icon: '⏳', rarity: 'r3',
  desc: '敌人移动与攻击速度 -6%（可叠加）',
  apply: (s) => { s.timeWarp = true; s.timeWarpF = Math.max(0.7, (s.timeWarpF || 1) - 0.06); },
});
card({
  id: 'goldarmor', kind: 'special', name: '黄金装甲', icon: '🏅', rarity: 'r4',
  desc: '碎片价值 +10%，护甲 +2%（可叠加）',
  apply: (s) => { s.xpGain *= 1.10; s.armor += 0.02; },
});
card({
  id: 'reflect', kind: 'special', name: '弹幕反射', icon: '🔁', rarity: 'r4',
  desc: '主炮爆炸清除范围内敌弹，12% 敌弹被反弹（可叠加提高）',
  apply: (s) => { s.reflect = true; s.reflectChance = Math.min(0.4, (s.reflectChance || 0) + 0.12); },
});
card({
  id: 'frenzy', kind: 'special', name: '狂暴协议', icon: '😤', rarity: 'r4',
  desc: '生命低于 40% 时射速 +12%（可叠加提高）',
  apply: (s) => { s.frenzy = true; s.frenzyBonus = (s.frenzyBonus || 0) + 0.12; },
});
card({
  id: 'shieldnova', kind: 'special', name: '超载护盾', icon: '🔮', rarity: 'r3',
  desc: '护盾破碎时释放冲击新星（可叠加扩大）',
  apply: (s) => { s.shieldNova = true; s.shieldNovaR = Math.min(2.8, (s.shieldNovaR || 0.5) + 0.3); },
});
// 分裂: 主炮/导弹/无人机弹丸命中后分裂出破片 (只对弹道类武器生效)
card({
  id: 'split', kind: 'special', name: '分裂弹头', icon: '✳️', rarity: 'r3',
  desc: '主炮/导弹/无人机弹丸命中后分裂出 1 枚破片（35% 伤害，可叠加）',
  apply: (s) => { s.splitShards += 1; },
});

// ---------- F. 循环补给卡 (常规卡池全部抽满后用来补足三选一, 可无限叠加, 不会升华) ----------
const supplyCard = (id, name, icon, desc, apply) =>
  card({ id, kind: 'stat', name, icon, rarity: 'r2', desc, apply, repeatable: true, maxLv: 9999, ascendable: false });
supplyCard('sup_dmg', '过载校准', '🧨', '全武器伤害 +3%（可无限叠加）', (s) => { s.damage += 0.03; });
supplyCard('sup_cd', '散热优化', '🔋', '武器冷却 -2%（可无限叠加）', (s) => { s.cooldown -= 0.02; });
supplyCard('sup_hp', '战地补给', '🛡️', '最大生命 +15（可无限叠加）', (s) => { s.maxHp += 15; });
export const SUPPLY_DEFS = UPGRADE_DEFS.filter((d) => d.repeatable);

// ---------------- 卡牌分组 / 满级 / 升华 ----------------
// 不属于升华体系的卡牌 (一次性功能卡)
const ASC_EXCLUDE = new Set(['repair_kit', 'revive']);
for (const def of UPGRADE_DEFS) {
  if (def.repeatable) { def.family = null; def.maxLv = 9999; def.ascendable = false; continue; }
  if (def.kind === 'weapon') {
    def.family = 'w_' + def.weapon;
    def.maxLv = 1;
    def.ascendable = def.level === 5; // 武器升到 5 级卡时触发整系升华
  } else if (def.kind === 'stat') {
    def.family = def.id.replace(/[0-9]+$/, ''); // dmg1/dmg2/dmg3 → 同一系 dmg
    const baseCap = (def.id === 'revive' || def.id === 'multi1' || def.id === 'multi2' || def.id === 'dashc2') ? 1
      : (def.id === 'dashc1' || /^pierce/.test(def.id)) ? 2 : 3;
    def.ascBaseLv = baseCap; // 升华基准所需层数 (兼容旧存档的升华卡)
    if (def.id === 'revive' || def.id === 'repair_kit') {
      // 一次性功能卡保持原上限
      def.maxLv = baseCap;
      def.ascendable = false;
    } else {
      // 基础属性 buff (血量/吸血/护盾/伤害/射速/暴击/装甲/回血/移速等) 无上限, 可无限叠加
      def.maxLv = 999999;
      def.ascendable = false;
      def.unlimited = true;
    }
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
  dmg: ['高能装药', '🧨', '升华：全武器伤害每级 +4%', (s) => { s.damage += 0.04; }],
  rate: ['自动装弹机', '⚙️', '升华：全武器射速每级 +3%', (s) => { s.fireRate += 0.03; }],
  cd: ['超频核心', '🔋', '升华：武器冷却每级 -2%', (s) => { s.cooldown -= 0.02; }],
  crit: ['精密瞄具', '🎯', '升华：暴击率每级 +1.5%', (s) => { s.crit += 0.015; }],
  critm: ['致命打击', '💢', '升华：暴击伤害每级 +8%', (s) => { s.critMult += 0.08; }],
  area: ['扩爆装药', '🎆', '升华：爆炸范围每级 +3%，弹体更大、带拖尾', (s) => { s.area += 0.03; }],
  pspd: ['涡轮增压', '💨', '升华：弹速每级 +3%', (s) => { s.projSpeed += 0.03; }],
  pierce: ['穿甲弹芯', '➡️', '升华：弹药穿透每级 +1', (s) => { s.pierce += 1; }, 3],
  multi: ['多重装填', '🔲', '升华：主炮每级额外 +1 发弹药', (s) => { s.multishot += 1; }, 2],
  flat: ['高密度弹芯', '🔩', '升华：固定伤害每级 +0.4（按武器折算）', (s) => { s.flatDmg += 0.4; }],
  size: ['重型弹体', '⚪', '升华：弹丸体积与命中范围每级 +3%', (s) => { s.projSize += 0.03; }],
  hp: ['复合装甲', '🛡️', '升华：最大生命每级 +30', (s) => { s.maxHp += 30; }],
  armor: ['反应装甲', '🟥', '升华：受到伤害每级 -1.5%', (s) => { s.armor += 0.015; }],
  regen: ['纳米修复', '🩹', '升华：生命回复每级 +0.4/秒', (s) => { s.regen += 0.4; }],
  shield: ['能量护盾', '🔵', '升华：护盾上限 +15、回复 +0.8/秒 每级', (s) => { s.shieldMax += 15; s.shieldRegen += 0.8; }],
  lifes: ['嗜血回路', '🩸', '升华：击杀回复每级 +0.1 生命', (s) => { s.lifesteal += 0.1; }],
  thorn: ['荆棘装甲', '🌵', '升华：接触反伤每级 +3%', (s) => { s.thorns += 0.03; }],
  spd: ['涡轮引擎', '🏎️', '升华：移动速度每级 +2%', (s) => { s.speed *= 1.02; }],
  accel: ['履带强化', '🔩', '升华：加速 +5%、转向 +4% 每级', (s) => { s.accel *= 1.05; s.turnRate *= 1.04; }],
  pickup: ['磁力吸取', '🧲', '升华：拾取范围每级 +5%', (s) => { s.pickup *= 1.05; }],
  xp: ['学习芯片', '🧠', '升华：经验获取每级 +4%', (s) => { s.xpGain *= 1.04; }],
  refine: ['碎片精炼', '💎', '升华：碎片价值每级 +6%', (s) => { s.xpGain *= 1.06; }],
  dashc: ['矢量推进', '⚡', '升华：冲刺次数每级 +1、冲刺冷却 -6%', (s) => { s.dashMax += 1; s.dashCd *= 0.94; }, 2],
  dashcd: ['冷却回路', '🧊', '升华：冲刺冷却每级 -4%', (s) => { s.dashCd *= 0.96; }],
  range: ['雷达增幅', '📡', '升华：索敌攻击范围每级 +6%', (s) => { s.atkRange += 0.06; }],
  luck: ['幸运硬币', '🍀', '升华：幸运每级 +1，高阶卡概率提升', (s) => { s.luck += 1; }],
  reroll: ['数据重抽', '🎲', '升华：每局重抽次数每级 +1', (s) => { s.rerolls += 1; }, 3],
  // ----- 武器系 (基准为武器 Lv5, 升华后武器等级继续提供额外强化) -----
  w_cannon: ['主炮', '💥', '升华：主炮伤害每级 +10%、爆炸范围 +8%', (s) => { s.wepAsc.cannon += 1; }, 5, 'weapon'],
  w_mg: ['机枪', '🔫', '升华：机枪伤害每级 +8%、射速 +8%，2 级起穿透 +1', (s) => { s.wepAsc.mg += 1; }, 5, 'weapon'],
  w_missile: ['导弹', '🚀', '升华：导弹伤害每级 +8%，每 2 级 +1 枚', (s) => { s.wepAsc.missile += 1; }, 5, 'weapon'],
  w_laser: ['激光', '🔆', '升华：激光伤害每级 +10%、宽度 +5%、冷却 -4%、持续 +0.03s', (s) => { s.wepAsc.laser += 1; }, 5, 'weapon'],
  w_chain: ['闪电链', '⚡', '升华：跳跃目标每级 +1（上限 7）、伤害 +10%', (s) => { s.wepAsc.chain += 1; }, 5, 'weapon'],
  w_drone: ['无人机', '🤖', '升华：无人机伤害 +8%、射速 +8% 每级，每 2 级 +1 架', (s) => { s.wepAsc.drone += 1; }, 5, 'weapon'],
  w_mine: ['地雷', '💣', '升华：地雷伤害 +10%、范围 +5%、布雷速度 +6% 每级', (s) => { s.wepAsc.mine += 1; }, 5, 'weapon'],
  w_flamer: ['喷火器', '🔥', '升华：喷火伤害 +10%、射程 +6%、燃烧 +8% 每级', (s) => { s.wepAsc.flamer += 1; }, 5, 'weapon'],
  w_tesla: ['特斯拉', '🌀', '升华：特斯拉伤害 +10%、范围 +5%、频率 +8% 每级', (s) => { s.wepAsc.tesla += 1; }, 5, 'weapon'],
  w_mortar: ['迫击炮', '🎯', '升华：迫击炮伤害 +10%，每 2 级 +1 发，范围 +5%', (s) => { s.wepAsc.mortar += 1; }, 5, 'weapon'],
  w_nova: ['新星', '💫', '升华：新星伤害 +10%、半径 +5%、冷却 -3% 每级', (s) => { s.wepAsc.nova += 1; }, 5, 'weapon'],
  // ----- 特殊模块 -----
  burn: ['燃烧弹头', '🔥', '升华：燃烧每级 +5/秒，炮弹化为烈焰', (s) => { s.burnOnHit += 5; }],
  freeze: ['冷冻弹头', '❄️', '升华：减速每级 +3%，炮弹化为寒冰', (s) => { s.slowOnHit = Math.min(0.45, (s.slowOnHit || 0) + 0.03); }],
  chain: ['电磁弹头', '🌩️', '升华：连锁闪电跳跃每级 +1，炮弹缠绕电弧', (s) => { s.chainOnHit += 1; }],
  execute: ['处决协议', '🗡️', '升华：处决阈值每级 +2%', (s) => { s.executePct = Math.min(0.28, s.executePct + 0.02); }],
  killboom: ['连锁引爆', '💥', '升华：击杀爆炸半径每级 +0.5', (s) => { s.killExplodeR = Math.min(5.5, s.killExplodeR + 0.5); }],
  vampdrive: ['吸血鬼引擎', '🦇', '升华：击杀回复 +0.5 生命、速度 +1% 每级', (s) => { s.lifesteal += 0.5; s.speed *= 1.01; }],
  deathnova: ['死亡新星', '☄️', '升华：死亡新星冷却每级 -1 秒', (s) => { s.deathNovaCd = Math.max(3, s.deathNovaCd - 1); }],
  blackhole: ['黑洞发生器', '🕳️', '升华：黑洞冷却每级 -1.5 秒', (s) => { s.blackholeCd = Math.max(4, s.blackholeCd - 1.5); }],
  timewarp: ['时间缓流', '⏳', '升华：时间减速每级再 -3%', (s) => { s.timeWarpF = Math.max(0.55, s.timeWarpF - 0.03); }],
  goldarmor: ['黄金装甲', '🏅', '升华：碎片价值 +8%、护甲 +2% 每级', (s) => { s.xpGain *= 1.08; s.armor += 0.02; }],
  reflect: ['弹幕反射', '🔁', '升华：反弹率每级 +4%', (s) => { s.reflectChance = Math.min(0.6, s.reflectChance + 0.04); }],
  frenzy: ['狂暴协议', '😤', '升华：低血量射速加成每级再 +12%', (s) => { s.frenzyBonus += 0.12; }],
  shieldnova: ['超载护盾', '🔮', '升华：护盾破碎新星范围每级 +0.4', (s) => { s.shieldNovaR = Math.min(4, s.shieldNovaR + 0.4); }],
  split: ['分裂弹头', '✳️', '升华：分裂破片每级 +1（上限 5）', (s) => { s.splitShards += 1; }, 2],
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
          // 武器牌最高有效等级为 5 (6 级牌仅为历史占位, 防止升华基准把武器抬到 6 级)
          s.wep[bdef.weapon] = Math.max(s.wep[bdef.weapon], Math.min(5, bdef.level));
        } else {
          const lv = bdef.ascBaseLv || bdef.maxLv || 1;
          for (let i = 0; i < lv; i++) bdef.apply(s);
        }
      }
      for (let i = 0; i < count; i++) def.applyAsc(s, i + 1);
      continue;
    }
    for (let i = 0; i < count; i++) {
      if (def.kind === 'weapon') {
        s.wep[def.weapon] = Math.max(s.wep[def.weapon], Math.min(5, def.level));
      } else {
        def.apply(s);
      }
    }
  }
  // 钳制: 给所有可叠加属性设置硬上限, 防止乘算/堆叠失控
  s.maxHp = Math.round(s.maxHp);
  // 基础属性 buff 已改为无限叠加: 上限放宽到很高, 只保留防数值爆炸的硬保险
  s.damage = Math.max(1, s.damage);
  s.fireRate = Math.max(1, s.fireRate);
  s.cooldown = Math.max(0.15, s.cooldown);
  s.area = Math.min(6, Math.max(0.7, s.area));
  s.projSpeed = Math.min(4, Math.max(0.8, s.projSpeed));
  s.projSize = Math.min(4, Math.max(0.8, s.projSize));
  s.armor = Math.min(0.85, s.armor);
  s.crit = Math.min(1, s.crit);
  s.critMult = Math.min(20, s.critMult);
  s.pickup = Math.min(40, s.pickup);
  s.speed = Math.min(20, s.speed);
  s.xpGain = Math.min(10, s.xpGain);
  s.revive = Math.min(1, s.revive);
  s.dashMax = Math.min(6, Math.max(2, Math.round(s.dashMax || 2)));
  s.dashCd = Math.max(1.5, s.dashCd || 5.5);
  s.atkRange = Math.min(2.2, Math.max(1, s.atkRange || 1));
  s.flatDmg = Math.max(0, s.flatDmg);
  s.splitShards = Math.max(0, Math.min(5, Math.round(s.splitShards || 0)));
  for (const w in s.wepAsc) s.wepAsc[w] = Math.min(5, s.wepAsc[w] || 0);
  // 抹掉二进制浮点累计误差 (如 0.1+0.2 = 0.30000000000000004), 避免 UI/存档出现长小数尾巴
  for (const k in s) {
    if (typeof s[k] === 'number' && Number.isFinite(s[k])) s[k] = Math.round(s[k] * 1e4) / 1e4;
  }
  return s;
}

export const UPGRADE_MAP = new Map(UPGRADE_DEFS.map((u) => [u.id, u]));

// ---------------- 抽卡 ----------------
/** 武器卡可获取条件: 不再要求前置等级 — 任何武器种类 / 任意等级卡都可直接获取;
 *  仅排除已拥有的同级卡, 以及不高于当前武器等级的旧卡 (避免重复无收益)。 */
function weaponCardAvailable(def, owned) {
  if (def.level > 5) return false; // 6 级牌仅为历史占位, 不可获取
  if (owned.has(def.id)) return false;
  let curLv = 0;
  for (let lv = 5; lv >= 2; lv--) {
    if (owned.has(`w_${def.weapon}_${lv}`)) { curLv = lv; break; }
  }
  return def.level > curLv;
}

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
    if (def.kind === 'ascend' || def.repeatable) continue;
    if (def.family && ascended.has(def.family) && !def.unlimited) continue;
    if (def.kind === 'weapon') {
      if (weaponCardAvailable(def, owned)) avail.push(def);
    } else {
      const count = owned.get(def.id) || 0;
      if (count >= (def.maxLv || 3)) continue; // 满级 (或已升华) 的卡不再出现
      avail.push(def);
    }
  }
  // 常规卡池被抽空时用循环补给卡补足三选一, 保证永远不会无牌可选卡死
  if (avail.length < 3) {
    for (const def of SUPPLY_DEFS) if (!avail.includes(def)) avail.push(def);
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
    if (def.kind === 'ascend' || def.repeatable) continue;
    if (def.family && ascended.has(def.family) && !def.unlimited) continue;
    if (def.kind === 'weapon') {
      if (weaponCardAvailable(def, owned)) avail.push(def);
    } else {
      const count = owned.get(def.id) || 0;
      if (count >= (def.maxLv || 3)) continue;
      avail.push(def);
    }
  }
  if (avail.length === 0) for (const def of SUPPLY_DEFS) avail.push(def);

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
  // 升级所需经验增长明显放缓: 二次项 0.25 / 线性 0.8
  // (10 级 28、20 级 106、30 级 234; 旧版为 54 / 218 / 492)
  return Math.max(1, Math.floor(0.25 * (level - 1) * (level - 1) + 0.8 * level));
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
