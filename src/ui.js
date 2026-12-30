// ============================================================
// ui.js — HUD / 升级选牌 / 横幅 / 面板
// ============================================================
import { fmt, fmtTime } from './util.js';
import { RARITY, UPGRADE_MAP } from './upgrades.js';

const $ = (id) => document.getElementById(id);

export function createUI() {
  const el = {
    hud: $('hud'),
    lvlBadge: $('lvl-badge'),
    xpFill: $('xp-fill'),
    xpText: $('xp-text'),
    hpFill: $('hp-fill'),
    shieldFill: $('shield-fill'),
    hpText: $('hp-text'),
    weaponsRow: $('weapons-row'),
    timer: $('timer'),
    waveLabel: $('wave-label'),
    bossBar: $('boss-bar'),
    bossName: $('boss-name'),
    bossFill: $('boss-fill'),
    kills: $('kills'),
    danger: $('danger'),
    buffList: $('buffs-list'),
    buffCount: $('buff-count'),
    toast: $('toast'),
    menu: $('menu'),
    levelup: $('levelup'),
    cards: $('cards'),
    levelupTitle: $('levelup-title'),
    rerollBtn: $('btn-reroll'),
    rerollCount: $('reroll-count'),
    pause: $('pause'),
    pauseBuffs: $('pause-buffs'),
    gameover: $('gameover'),
    goStats: $('go-stats'),
    goBuffs: $('go-buffs'),
    loading: $('loading'),
    menuRecord: $('menu-record'),
  };

  const WEAPON_META = {
    cannon: { icon: '💥', name: '主炮' }, mg: { icon: '🔫', name: '机枪' }, missile: { icon: '🚀', name: '导弹' },
    laser: { icon: '🔆', name: '激光' }, chain: { icon: '⚡', name: '闪电链' }, drone: { icon: '🤖', name: '无人机' },
    mine: { icon: '💣', name: '地雷' }, flamer: { icon: '🔥', name: '喷火器' }, tesla: { icon: '🌀', name: '特斯拉' },
    mortar: { icon: '🎯', name: '迫击炮' }, nova: { icon: '💫', name: '新星' },
  };

  let hudCache = {};
  function setText(node, text) {
    if (hudCache[node.id] !== text) { hudCache[node.id] = text; node.textContent = text; }
  }

  const ui = {
    el,

    showOnly(name) {
      for (const k of ['menu', 'levelup', 'pause', 'gameover']) {
        el[k].classList.toggle('hidden', k !== name && name !== 'hud-only');
      }
      if (name === 'hud-only') {
        for (const k of ['menu', 'levelup', 'pause', 'gameover']) el[k].classList.add('hidden');
      }
      el.hud.classList.toggle('hidden', name === 'menu');
    },

    toastBig(text, sub, dur = 1600) {
      el.toast.classList.remove('hidden');
      el.toast.innerHTML = `<div class="toast-big">${text}</div>` + (sub ? `<div class="toast-small">${sub}</div>` : '');
      clearTimeout(ui._toastT);
      ui._toastT = setTimeout(() => el.toast.classList.add('hidden'), dur);
    },

    updateHUD(run, stats) {
      const R = run.run;
      setText(el.timer, fmtTime(R.time));
      setText(el.waveLabel, `威胁等级 ${R.waveLabel}`);
      setText(el.kills, fmt(R.kills));
      const danger = R.diff.dmgS;
      setText(el.danger, '×' + danger.toFixed(1));

      setText(el.lvlBadge.querySelector('b'), String(R.level));

      const xpFrac = R.xp / R.xpNeed;
      el.xpFill.style.width = (Math.min(1, xpFrac) * 100).toFixed(1) + '%';
      setText(el.xpText, `${Math.floor(R.xp)} / ${R.xpNeed}`);

      const hpFrac = stats.hp / stats.maxHp;
      el.hpFill.style.width = (Math.max(0, hpFrac) * 100).toFixed(1) + '%';
      setText(el.hpText, `${Math.ceil(stats.hp)} / ${stats.maxHp}`);
      const shFrac = stats.shieldMax > 0 ? stats.shield / stats.shieldMax : 0;
      el.shieldFill.style.width = (Math.max(0, Math.min(1, shFrac)) * 100).toFixed(1) + '%';
      el.hud.classList.toggle('low-hp', stats.hp / stats.maxHp < 0.25);

      // Boss 血条
      const boss = run.enemies.boss;
      if (boss) {
        el.bossBar.classList.remove('hidden');
        setText(el.bossName, `${boss.def.name} · ${boss.def.sub}`);
        el.bossFill.style.width = (Math.max(0, boss.hp / boss.maxHp) * 100).toFixed(1) + '%';
      } else {
        el.bossBar.classList.add('hidden');
      }

      // 武器芯片
      const sig = [];
      for (const w in stats.wep) {
        if (stats.wep[w] > 0) sig.push(w + ':' + stats.wep[w]);
      }
      const sigKey = sig.join('|');
      if (ui._wSig !== sigKey) {
        ui._wSig = sigKey;
        el.weaponsRow.innerHTML = sig.map((s) => {
          const [w, lv] = s.split(':');
          const meta = WEAPON_META[w];
          return `<div class="wchip ${lv > 1 ? 'unlocked' : ''}"><span class="ico">${meta.icon}</span>${meta.name}<span class="lvl">+${lv}</span></div>`;
        }).join('');
      }

      // Buff 栏
      const owned = [...run.upgrades.keys()];
      if (ui._bSig !== owned.join('|')) {
        ui._bSig = owned.join('|');
        el.buffList.innerHTML = owned.map((id) => {
          const def = UPGRADE_MAP.get(id);
          if (!def) return '';
          const n = run.upgrades.get(id);
          return `<div class="buff-ico ${def.rarity}" title="${def.name} ×${n}">${def.icon}<span class="n">${n}</span></div>`;
        }).join('');
        setText(el.buffCount, String(owned.reduce((a, id) => a + run.upgrades.get(id), 0)));
      }
    },

    /** 升级选牌 */
    showLevelUp(cards, rerolls, pending, onPick, onReroll) {
      el.levelup.classList.remove('hidden');
      levelupSub(lastGamepad);
      setText(el.levelupTitle, pending > 1 ? `升级！(还有 ${pending - 1} 级)` : '升级！');
      el.cards.innerHTML = '';
      cards.forEach((card, i) => {
        const def = card;
        const div = document.createElement('div');
        div.className = `card ${def.rarity}`;
        const ownedN = run0_upgrades_get(def);
        div.innerHTML = `
          <div class="key">${i + 1}</div>
          <div class="rar">${RARITY[def.rarity].name}</div>
          <div class="icon">${def.icon}</div>
          <div class="name">${def.name}</div>
          <div class="desc">${def.desc}</div>
          <div class="stacks">${ownedN > 0 ? `已有 <b>${ownedN}</b> 层` : (def.kind === 'weapon' ? '武器解锁' : '可叠加')}</div>
          <div class="tagline">${def.kind === 'weapon' ? '武器强化' : def.kind === 'stat' ? '属性强化' : '传说模块'}</div>`;
        div.addEventListener('click', () => onPick(i));
        el.cards.appendChild(div);
      });
      el.rerollBtn.classList.toggle('hidden', rerolls <= 0);
      setText(el.rerollCount, '×' + rerolls);
      el.rerollBtn.onclick = () => onReroll();
    },

    hideLevelUp() { el.levelup.classList.add('hidden'); },

    hidePause() { el.pause.classList.add('hidden'); },

    showPause(upgrades) {
      el.pause.classList.remove('hidden');
      el.pauseBuffs.innerHTML = upgrades.map(([id, n]) => {
        const def = UPGRADE_MAP.get(id);
        if (!def) return '';
        return `<div class="pb ${def.rarity}"><span class="pi">${def.icon}</span><span class="pn">${def.name}</span><span class="pc">×${n}</span></div>`;
      }).join('') || '<div style="color:#8fa0c0;font-size:12px">暂无强化</div>';
    },

    showGameover(stats) {
      el.gameover.classList.remove('hidden');
      const R = stats.run;
      el.goStats.innerHTML = [
        ['存活时间', fmtTime(R.time)],
        ['击杀', fmt(R.kills)],
        ['等级', R.level],
        ['造成伤害', fmt(R.dmgDealt)],
        ['最高纪录', fmtTime(R.best)],
      ].map(([k, v]) => `<div class="go-stat"><b>${v}</b><span>${k}</span></div>`).join('');
      el.goBuffs.innerHTML = stats.upgrades.map(([id, n]) => {
        const def = UPGRADE_MAP.get(id);
        if (!def) return '';
        return `<div class="pb ${def.rarity}"><span class="pi">${def.icon}</span><span class="pn">${def.name}</span><span class="pc">×${n}</span></div>`;
      }).join('') || '<div style="color:#8fa0c0;font-size:12px">暂无强化</div>';
    },

    hideGameover() { el.gameover.classList.add('hidden'); },
    showMenu() { el.menu.classList.remove('hidden'); },
    hideMenu() { el.menu.classList.add('hidden'); },
    hideLoading() { el.loading.classList.add('hidden'); },

    /** 按键提示随设备切换 (键盘/手柄) */
    updateControlHints(connected) {
      const tip = document.getElementById('tip-bar');
      if (tip) tip.textContent = connected
        ? '左摇杆 移动 · 主炮自动索敌开火 · ✕ 暂停 · ☰ 静音'
        : 'WASD / 方向键 移动 · 主炮自动索敌开火 · P 暂停 · M 静音';
      const mc = document.querySelector('.menu-controls');
      if (mc) mc.innerHTML = connected
        ? '<div><kbd>左摇杆</kbd> 移动坦克</div><div><kbd>A</kbd><kbd>B</kbd><kbd>X</kbd> 升级选牌 &nbsp;·&nbsp; <kbd>✕</kbd> 暂停 &nbsp;·&nbsp; <kbd>☰</kbd> 静音</div>'
        : '<div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键 &nbsp;移动坦克</div><div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> &nbsp;选择升级强化</div><div><kbd>P</kbd> 暂停 &nbsp;·&nbsp; <kbd>R</kbd> 重新开始 &nbsp;·&nbsp; <kbd>M</kbd> 静音</div>';
    },

    /** 升级面板副标题适配设备 */
    levelupSub(connected) {
      const sub = document.getElementById('levelup-sub');
      if (sub) sub.textContent = connected
        ? '三选一 · 点击卡片或按 手柄 A / B / X'
        : '三选一 · 点击卡片或按 1 / 2 / 3';
    },
  };

  // 内部: 取已有层数 (闭包引用 game 的 upgrades map)
  let lastGamepad = false;
  const levelupSub = (gp) => { if (gp !== undefined) lastGamepad = gp; ui_sub(gp); };
  function ui_sub(gp) { if (gp === undefined) gp = lastGamepad;
    const sub = document.getElementById('levelup-sub');
    if (sub) sub.textContent = gp
      ? '三选一 · 点击卡片或按 手柄 A / B / X'
      : '三选一 · 点击卡片或按 1 / 2 / 3';
  }
  let _upgradesGetter = null;
  function run0_upgrades_get(def) { return _upgradesGetter ? _upgradesGetter(def.id) || 0 : 0; }
  ui.setUpgradesGetter = (fn) => { _upgradesGetter = fn; };

  return ui;
}
