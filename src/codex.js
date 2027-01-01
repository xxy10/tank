// ============================================================
// codex.js — 敌人图鉴: 真实模型渲染头像 + 技能详细说明
// ============================================================
import * as THREE from 'three';
import { buildEnemyMesh } from './enemyMeshes.js';
import { ENEMY_DEFS, BOSS_DEFS, eliteTierDef, ELITE_ALIVE_CAP } from './enemyDefs.js';
import { biomeNamesOf } from './biomes.js';

// ---------------- 图鉴条目 ----------------
export const CODEX_ENTRIES = [
  ...ENEMY_DEFS.map((d) => ({ def: d, boss: false })),
  ...BOSS_DEFS.map((d) => ({ def: { ...d, behavior: 'boss' }, boss: true })),
];
export const CODEX_MAP = new Map(CODEX_ENTRIES.map((e) => [e.def.id, e]));

// ---------------- 真实模型渲染头像 ----------------
const _cache = new Map();     // id -> dataURL
const _failed = new Set();
const _queue = [];
let _queueTimer = null;
let _onPortrait = null;
let _renderer = null, _scene = null, _camera = null;

function ensureRenderer(size) {
  if (_renderer) return true;
  try {
    _renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) {
    return false;
  }
  _renderer.setPixelRatio(1);
  _renderer.setSize(size, size, false);
  _renderer.outputColorSpace = THREE.SRGBColorSpace;
  _renderer.toneMapping = THREE.ACESFilmicToneMapping;
  _renderer.toneMappingExposure = 1.18;
  _renderer.setClearColor(0x000000, 0);
  _scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x2a2038, 1.35);
  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(4, 9, 6);
  const rim = new THREE.DirectionalLight(0xff9a5c, 1.5);
  rim.position.set(-6, 4, -5);
  const fill = new THREE.DirectionalLight(0x6fa8ff, 0.9);
  fill.position.set(-3, 3, 6);
  _scene.add(hemi, key, rim, fill);
  _camera = new THREE.PerspectiveCamera(32, 1, 0.05, 500);
  return true;
}

/** 用游戏内真实敌人模型渲染 160px 头像 (dataURL), 失败返回空串 */
export function renderPortrait(def, size = 160) {
  if (_cache.has(def.id)) return _cache.get(def.id);
  if (_failed.has(def.id)) return '';
  if (!ensureRenderer(size)) { _failed.add(def.id); return ''; }
  try {
    const mesh = buildEnemyMesh(def, false);
    _scene.add(mesh);
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const center = sphere.center.clone();
    const r = Math.max(0.45, sphere.radius);
    const fov = _camera.fov * Math.PI / 180;
    const dist = r / Math.sin(fov / 2) * 1.08;
    // 从模型前方偏右侧俯视 (模型正面朝 +Z, 头部/炮口在 +Z 方向)
    const dir = new THREE.Vector3(0.72, 0.56, 1.25).normalize();
    _camera.position.copy(center).addScaledVector(dir, dist);
    _camera.near = Math.max(0.05, dist - r * 2.5);
    _camera.far = dist + r * 4;
    _camera.lookAt(center);
    _camera.updateProjectionMatrix();
    _renderer.render(_scene, _camera);
    const url = _renderer.domElement.toDataURL('image/png');
    _scene.remove(mesh);
    if (url && url.length > 100) {
      _cache.set(def.id, url);
      return url;
    }
    _failed.add(def.id);
    return '';
  } catch (e) {
    try { if (_scene) _scene.clear(); } catch (e2) {}
    _failed.add(def.id);
    return '';
  }
}

/** 分批异步渲染头像 (避免卡顿); 每个完成回调 onEach(id, dataURL) */
export function requestPortraits(defs, onEach) {
  _onPortrait = onEach;
  let queued = false;
  for (const d of defs) {
    if (_cache.has(d.id)) { onEach(d.id, _cache.get(d.id)); continue; }
    if (_failed.has(d.id)) continue;
    if (_queue.some((q) => q.id === d.id)) continue;
    _queue.push(d);
    queued = true;
  }
  if (!queued || _queueTimer) return;
  const step = () => {
    _queueTimer = null;
    let n = 0;
    while (_queue.length && n < 2) {
      const d = _queue.shift();
      const url = renderPortrait(d);
      if (url && _onPortrait) _onPortrait(d.id, url);
      n++;
    }
    if (_queue.length) _queueTimer = setTimeout(step, 28);
  };
  _queueTimer = setTimeout(step, 20);
}

export function getPortrait(id) { return _cache.get(id) || ''; }

// ---------------- 技能与描述数据 ----------------
const BEHAVIOR_INFO = {
  chaser: { role: '追击', type: '近战' },
  flanker: { role: '侧袭', type: '近战' },
  splitter: { role: '分裂', type: '近战' },
  exploder: { role: '自爆', type: '范围' },
  summoner: { role: '召唤', type: '辅助' },
  charger: { role: '冲锋', type: '突进' },
  blink: { role: '闪现', type: '突进' },
  stationary: { role: '炮台', type: '远程' },
  bomber: { role: '轰炸', type: '范围' },
  mine_layer: { role: '布雷', type: '陷阱' },
  mortar: { role: '炮击', type: '范围' },
  beam: { role: '激光', type: '远程' },
  ranged: { role: '射手', type: '远程' },
  boss: { role: 'BOSS', type: '首领' },
};

const BOSS_SKILL_DESC = {
  slam: (s) => `践踏冲击波：重砸地面释放大范围环形冲击波，靠近时造成高额伤害。`,
  missile: (s) => `导弹齐射：一次性发射 ${s.n || 8} 枚追踪导弹，注意横向移动或利用护盾抵挡。`,
  summon: (s) => `召唤援军：召唤 ${s.n || 4} 只援军（${(s.ids || []).map((id) => (CODEX_MAP.get(id) ? CODEX_MAP.get(id).def.name : id)).join(' / ')}）。`,
  charge: (s) => `冲锋：短暂蓄力后沿直线高速冲撞，撞击造成 ${s.dmg || 30} 伤害。`,
  fan: (s) => `扇形弹幕：向正前方扇形发射 ${s.n || 5} 发子弹，每发 ${s.dmg || 10} 伤害。`,
  radial: (s) => `环形弹幕：向四周 360° 发射 ${s.n || 16} 发子弹，每发 ${s.dmg || 10} 伤害。`,
  spiral: (s) => `螺旋弹幕：旋转发射 ${s.n || 24} 发子弹，形成 ${s.turns || 2} 圈螺旋，每发 ${s.dmg || 8} 伤害。`,
  rings: (s) => `多重环爆：释放多圈环形弹幕（共 ${s.n || 24} 发），每发 ${s.dmg || 8} 伤害。`,
  beams: (s) => `激光扫射：${s.n || 3} 道激光束摆动扫射（射程 ${s.range || 20} 米），每道 ${s.dmg || 25} 伤害。`,
  rocket_rain: (s) => `火箭雨：在玩家周围倾泻 ${s.n || 8} 枚火箭，落点有预警圈，爆炸范围 ${s.aoe || 2.5} 米、伤害 ${s.dmg || 16}。`,
};

/**
 * 生成敌人的图鉴描述 (角色定位 / 技能列表 / 属性)
 */
export function enemyCodexInfo(def, isBoss) {
  const beh = def.behavior || 'chaser';
  const info = BEHAVIOR_INFO[beh] || BEHAVIOR_INFO.chaser;
  const skills = [];

  switch (beh) {
    case 'chaser':
      if (def.swarm) skills.push({ name: '蜂群突进', desc: `以 ${def.swarm} 只为一组集群出现，高速追击并靠撞击造成接触伤害。` });
      else if (def.flying) skills.push({ name: '飞行追击', desc: '悬浮飞行单位，速度极快地直线逼近并撞击坦克。' });
      else skills.push({ name: '追击撞击', desc: '持续追踪玩家坦克，靠近后以身体撞击造成接触伤害。' });
      break;
    case 'flanker':
      skills.push({ name: '弧形包抄', desc: '不走直线，从侧翼弧线绕向坦克侧后方，寻找走位空档撞击。' });
      break;
    case 'splitter':
      skills.push({ name: '死亡分裂', desc: `死亡时分裂出 ${def.splitN || 2} 只 ${(CODEX_MAP.get(def.splits) || { def: { name: '小虫' } }).def.name}，继续追击。` });
      break;
    case 'exploder':
      if (def.fuse) skills.push({ name: '快速自爆', desc: `高速贴近坦克后点燃引信（约 ${def.fuse} 秒），随后自爆；爆炸半径 ${def.explodes.radius} 米，造成 ${def.explodes.dmg} 伤害。远离或在其引信期间击毁它。` });
      else skills.push({ name: '接触自爆', desc: `贴近车体后引爆，爆炸半径 ${def.explodes.radius} 米，造成 ${def.explodes.dmg} 伤害。击毁时也会殉爆。` });
      break;
    case 'summoner':
      skills.push({ name: '孵化', desc: `每 ${def.summon.cd} 秒在身边孵化 ${def.summon.n} 只 ${(CODEX_MAP.get(def.summon.id) || { def: { name: '幼虫' } }).def.name}（场上最多 ${def.summon.cap} 只）。` });
      skills.push({ name: '庞大体型', desc: '移动缓慢但生命值很高，是持续的兵源；优先击杀可减少敌潮压力。' });
      break;
    case 'charger': {
      let s = `短暂蓄力 ${def.windup} 秒（有动作预警）后沿直线高速冲锋，冲锋撞击造成 ${def.chargeDmg} 伤害，冲锋持续 ${def.chargeTime} 秒。`;
      if (def.mini) s += ' 作为巨型精英，血量与体型都远超普通敌人。';
      skills.push({ name: '直线冲锋', desc: s + ' 横向走位即可躲开。' });
      break;
    }
    case 'blink':
      skills.push({ name: '闪现', desc: `每 ${def.blinkCd} 秒瞬移 ${def.blinkDist} 米，直接跳到玩家附近并继续追击。` });
      if (def.flying) skills.push({ name: '相位飞行', desc: '飞行单位，无视地面单位的拥挤与阻挡。' });
      break;
    case 'stationary': {
      const R = def.ranged || {};
      if (R.radial) skills.push({ name: '放射弹幕', desc: `原地不动，进入射程（${R.range} 米）后每 ${R.cd} 秒向四周环形发射 ${R.radial} 发骨刺，每发 ${R.dmg} 伤害，弹速 ${R.speed}。` });
      else {
        let s = `原地不动，在 ${R.range} 米内开火：每 ${R.cd} 秒`;
        s += (R.burst > 1 ? ` ${R.burst} 连发` : ' 1 发') + `，单发 ${R.dmg} 伤害，弹速 ${R.speed}`;
        if (R.burstDelay) s += `（连发间隔 ${R.burstDelay}s）`;
        skills.push({ name: '固定炮击', desc: s + '。' });
      }
      skills.push({ name: '固定阵地', desc: '无法移动，可安全地绕到其侧后或射程外输出。' });
      break;
    }
    case 'bomber':
      skills.push({ name: '投弹轰炸', desc: `飞过玩家上方时每 ${def.dropCd} 秒投下一枚炸弹，落点出现红色预警圈，短暂延迟后爆炸（半径 ${def.bombRadius} 米，伤害 ${def.bombDmg}）。` });
      break;
    case 'mine_layer':
      skills.push({ name: '布设地雷', desc: `每 ${def.mineCd} 秒在脚下投放一枚地雷；地雷短暂武装后，玩家靠近约 1.8 米即触发爆炸，造成持续威胁，可远程击毁布雷机。` });
      break;
    case 'mortar': {
      const R = def.ranged || {};
      skills.push({ name: '迫击炮击', desc: `在 ${R.range} 米射程内，每 ${R.cd} 秒向玩家所在位置发射 ${R.shots || 1} 枚迫击炮弹；落点有红色预警圈，延迟后爆炸（范围 ${R.aoe} 米，伤害 ${R.dmg}）。持续移动即可躲避。` });
      break;
    }
    case 'beam': {
      skills.push({ name: '蓄力激光', desc: `原地蓄力 ${def.beamWindup} 秒后发射持续激光束（射程 ${def.beamRange} 米，伤害 ${def.beamDmg}）；蓄力时会出现瞄准光束预警，离开射线路径即可躲避。` });
      break;
    }
    case 'ranged': {
      const R = def.ranged || {};
      let s = `在 ${R.range} 米内与玩家保持距离并开火：每 ${R.cd} 秒`;
      if (R.burst > 1) s += ` ${R.burst} 连发` + (R.burstDelay ? `（间隔 ${R.burstDelay}s）` : '');
      else s += ' 1 发';
      s += `，单发伤害 ${R.dmg}，弹速 ${R.speed}`;
      if (R.spread) s += `，会进行扇形散射（散射角 ±${R.spread} rad）`;
      if (R.aoe) s += `，炮弹命中后爆炸（范围 ${R.aoe} 米，范围伤害 ${R.aoeDmg}）`;
      skills.push({ name: '远程射击', desc: s + '。' });
      if (def.flying) skills.push({ name: '飞行', desc: '空中单位，可在飞行中射击。' });
      if (def.siege) skills.push({ name: '重装火力', desc: '重装射击平台，弹速快、单发伤害高，优先横向躲避。' });
      break;
    }
    case 'boss': {
      const cyc = def.cycle || [];
      for (const step of cyc) {
        const fn = BOSS_SKILL_DESC[step.kind];
        if (fn) skills.push({ name: `${step.kind}`, desc: fn(step) });
        else skills.push({ name: step.kind, desc: `Boss 技能（冷却 ${step.cd}s）。` });
      }
      skills.push({ name: '首领光环', desc: '免疫击退与处决效果，拥有独立血条显示在画面顶部；登场期间会持续循环释放上述技能。' });
      break;
    }
    default:
      skills.push({ name: '基础行动', desc: '追踪并撞击玩家坦克。' });
  }

  // 通用附加特性
  if (def.armor) skills.push({ name: '重甲', desc: `减免 ${Math.round(def.armor * 100)}% 受到的所有伤害。` });
  if (def.shield) skills.push({ name: '能量护盾', desc: `额外拥有 ${def.shield} 点护盾；脱战后每秒恢复 ${def.shieldRegen} 点护盾，需先击破护盾才能伤害本体。` });
  if (def.flying && beh !== 'ranged' && beh !== 'blink') skills.push({ name: '飞行单位', desc: '低空飞行，移动路径不受地面单位拥挤影响。' });

  const typeLabel = isBoss ? 'BOSS' : (def.type === 'mech' ? '机械' : '怪物');
  const unlockTxt = isBoss
    ? `第 ${Math.max(1, Math.round((def.unlock || 120) / 120))} 位 BOSS · ${Math.floor((def.unlock || 120) / 60)}:${String((def.unlock || 120) % 60).padStart(2, '0')} 登场`
    : (def.unlock > 0 ? `${Math.floor(def.unlock / 60)}:${String(def.unlock % 60).padStart(2, '0')} 后解锁` : '开局即出现');
  const biomeTxt = isBoss ? '全地形轮换降临' : `出没地形：${biomeNamesOf(def.id).join(' / ') || '全地形'}`;
  const e1 = eliteTierDef(1), e2 = eliteTierDef(2), e3 = eliteTierDef(3);
  const eliteTxt = isBoss ? null
    : `精英怪会按概率出现且词条可叠加晋升：精英（体型 ×${e1.scale.toFixed(2)}、血量 ×${e1.hp}）→ 强精英（×${e2.scale.toFixed(2)}、×${Math.round(e2.hp)}）→ 领主（×${e3.scale.toFixed(2)}、×${Math.round(e3.hp)}）→ 超阶领主……体型/血量/伤害倍率封顶（血量最高 ×10、伤害最高 ×3），经验仍随阶级提高；同屏精英数量上限 ${ELITE_ALIVE_CAP} 只；精英被击败后必掉一张增益卡，阶级越高越容易开出史诗/传说/升华等稀有卡。`;

  return {
    role: info.role,
    typeLabel,
    unlockTxt,
    biomeTxt,
    eliteTxt,
    skills,
    stats: {
      hp: def.hp,
      speed: def.speed,
      touch: def.touch,
      xp: def.xp,
      radius: def.radius,
    },
  };
}
