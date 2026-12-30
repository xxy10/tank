// ============================================================
// upgrades.js — 128 张强化卡 / 属性重算 / 抽卡算法
// ============================================================
import { weightedPick, randInt } from './util.js';

export const RARITY = { r1: { name: '普通', w: 100 }, r2: { name: '稀有', w: 45 }, r3: { name: '史诗', w: 16 }, r4: { name: '传说', w: 4 } };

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

// ---------- E. 传说/特殊 13 张 ----------
card({
  id: 'burn', kind: 'special', name: '燃烧弹头', icon: '🔥', rarity: 'r3',
  desc: '所有伤害附带燃烧：6/秒，持续 3 秒',
  apply: (s) => { s.burnOnHit = 6; },
});
card({
  id: 'freeze', kind: 'special', name: '冷冻弹头', icon: '❄️', rarity: 'r3',
  desc: '所有伤害附带减速 25%，持续 1.2 秒',
  apply: (s) => { s.slowOnHit = 0.25; },
});
card({
  id: 'chain', kind: 'special', name: '电磁弹头', icon: '🌩️', rarity: 'r3',
  desc: '主炮命中时触发 2 次连锁闪电',
  apply: (s) => { s.chainOnHit = 2; },
});
card({
  id: 'execute', kind: 'special', name: '处决协议', icon: '🗡️', rarity: 'r4',
  desc: '生命低于 18% 的非 Boss 敌人直接处决',
  apply: (s) => { s.execute = true; },
});
card({
  id: 'killboom', kind: 'special', name: '连锁引爆', icon: '💥', rarity: 'r4',
  desc: '击杀产生半径 2.5 的爆炸',
  apply: (s) => { s.killExplode = true; },
});
card({
  id: 'vampdrive', kind: 'special', name: '吸血鬼引擎', icon: '🦇', rarity: 'r4',
  desc: '击杀回复 2 生命，速度 +5%',
  apply: (s) => { s.lifesteal += 2; s.speed *= 1.05; },
});
card({
  id: 'deathnova', kind: 'special', name: '死亡新星', icon: '☄️', rarity: 'r4',
  desc: '受伤时释放新星（冷却 6 秒）',
  apply: (s) => { s.deathNova = true; },
});
card({
  id: 'blackhole', kind: 'special', name: '黑洞发生器', icon: '🕳️', rarity: 'r4',
  desc: '每 12 秒在敌群中生成黑洞：牵引 + 持续伤害',
  apply: (s) => { s.blackhole = true; },
});
card({
  id: 'timewarp', kind: 'special', name: '时间缓流', icon: '⏳', rarity: 'r3',
  desc: '敌人移动与攻击速度 -12%',
  apply: (s) => { s.timeWarp = true; },
});
card({
  id: 'goldarmor', kind: 'special', name: '黄金装甲', icon: '🏅', rarity: 'r4',
  desc: '碎片价值 +40%，护甲 +10%',
  apply: (s) => { s.xpGain *= 1.4; s.armor = Math.min(0.75, s.armor + 0.10); },
});
card({
  id: 'reflect', kind: 'special', name: '弹幕反射', icon: '🔁', rarity: 'r4',
  desc: '主炮爆炸清除范围内敌弹，25% 敌弹被反弹',
  apply: (s) => { s.reflect = true; },
});
card({
  id: 'frenzy', kind: 'special', name: '狂暴协议', icon: '😤', rarity: 'r4',
  desc: '生命低于 40% 时射速 +50%',
  apply: (s) => { s.frenzy = true; },
});
card({
  id: 'shieldnova', kind: 'special', name: '超载护盾', icon: '🔮', rarity: 'r3',
  desc: '护盾破碎时释放冲击新星',
  apply: (s) => { s.shieldNova = true; },
});

// ---------------- 属性重算 ----------------
export function recomputeStats(owned) {
  const s = JSON.parse(JSON.stringify(BASE_STATS));
  for (const [id, count] of owned) {
    const def = UPGRADE_MAP.get(id);
    if (!def) continue;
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
  return s;
}

export const UPGRADE_MAP = new Map(UPGRADE_DEFS.map((u) => [u.id, u]));

// ---------------- 抽卡 ----------------
export function drawThree(owned, run, luckyGuaranteeWeapon, opts = {}) {
  const chest = !!opts.chest; // 宝箱模式: 必出稀有以上, 不受 90 秒传说门槛限制
  const avail = [];
  for (const def of UPGRADE_DEFS) {
    if (def.kind === 'weapon') {
      const cur = owned.get(`w_${def.weapon}_${def.level - 1}`);
      const has = def.level === 2 ? true : !!cur;
      if (!has) avail.push(def);
    } else {
      const count = owned.get(def.id) || 0;
      if (def.id === 'revive' && count > 0) continue;
      if (def.id === 'repair_kit' && count >= 3) continue;
      if (count >= 3 && def.rarity !== 'r1') continue;
      avail.push(def);
    }
  }
  // 幸运: 提升 r2/r3/r4 权重
  const luck = (run && run.stats) ? run.stats.luck : 0;
  const now = run ? run.run.time : 0;
  const weighted = avail.map((d) => {
    let w = RARITY[d.rarity].w;
    if (d.rarity === 'r2') w *= 1 + 0.25 * luck;
    if (d.rarity === 'r3') w *= 1 + 0.35 * luck;
    if (d.rarity === 'r4') w *= 1 + 0.5 * luck;
    if (d.rarity === 'r4' && now < 90) w = 0;
    if (chest) {
      if (d.rarity === 'r1') w = 0;
      else if (d.rarity === 'r2') w = 40;
      else if (d.rarity === 'r3') w = 55;
      else w = 28 * (1 + 0.4 * luck);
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

export function xpNeed(level) {
  // 前期升级极快 (1 级仅需 1 点经验, 2 级 3 点), 之后随等级平滑增长
  return Math.max(1, Math.floor(1.1 * (level - 1) * (level - 1) + 1.2 * level));
}
