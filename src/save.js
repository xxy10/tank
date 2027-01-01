// ============================================================
// save.js — 局内进度快照 (localStorage)
// 玩法状态 (时间/等级/强化/血量/位置等) 序列化保存,
// 中途退出后可从主菜单"继续作战"恢复; 死亡或放弃时清除。
// ============================================================

export const RUN_KEY = 'steelstorm_run';

/** 把当前局内状态写入 localStorage (仅在有意义的状态下保存) */
export function saveRun(G) {
  if (G.state !== 'playing' && G.state !== 'paused' && G.state !== 'levelup') return;
  if (G.player.hp <= 0) return;
  const R = G.run, p = G.player;
  const data = {
    v: 1,
    time: R.time, level: R.level, xp: R.xp, xpNeed: R.xpNeed,
    kills: R.kills, dmgDealt: R.dmgDealt, pendingLevels: R.pendingLevels,
    bossIndex: R.bossIndex, bossTimer: R.bossTimer, rerolls: R.rerolls,
    hp: p.hp, shield: p.shield, yaw: p.yaw,
    pos: [Math.round(p.pos.x * 10) / 10, Math.round(p.pos.z * 10) / 10],
    revived: !!G._revived,
    biomeId: G.run.biomeId, sweepTimer: G.run.sweepTimer, vacuumTimer: G.run.vacuumTimer,
    powerRatio: G._powerRatio, powerFactor: G._powerFactor,
    powerFrom: G._powerFrom, powerTo: G._powerTo, powerElapsed: G._powerElapsed,
    upgrades: [...G.upgrades.entries()],
    savedAt: Date.now(),
  };
  try { localStorage.setItem(RUN_KEY, JSON.stringify(data)); } catch (e) {}
}

/** 读取存档 (解析失败/不存在返回 null) */
export function loadRunData() {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.v !== 1 || !Array.isArray(data.upgrades)) return null;
    return data;
  } catch (e) { return null; }
}

/** 清除存档 (死亡 / 放弃 / 开始新局) */
export function clearRun() {
  try { localStorage.removeItem(RUN_KEY); } catch (e) {}
}
