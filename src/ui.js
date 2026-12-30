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
    levelupKicker: $('levelup-kicker'),
    levelupTitle: $('levelup-title'),
    levelupSub: $('levelup-sub'),
    rerollBtn: $('btn-reroll'),
    rerollCount: $('reroll-count'),
    pause: $('pause'),
    pauseBuffs: $('pause-buffs'),
    gameover: $('gameover'),
    goStats: $('go-stats'),
    goBuffs: $('go-buffs'),
    loading: $('loading'),
    menuRecord: $('menu-record'),
    viewBtn: $('btn-view'),
  };

  const WEAPON_META = {
    cannon: { icon: '💥', name: '主炮' }, mg: { icon: '🔫', name: '机枪' }, missile: { icon: '🚀', name: '导弹' },
    laser: { icon: '🔆', name: '激光' }, chain: { icon: '⚡', name: '闪电链' }, drone: { icon: '🤖', name: '无人机' },
    mine: { icon: '💣', name: '地雷' }, flamer: { icon: '🔥', name: '喷火器' }, tesla: { icon: '🌀', name: '特斯拉' },
    mortar: { icon: '🎯', name: '迫击炮' }, nova: { icon: '💫', name: '新星' },
  };

  const hudCache = {};
  function setText(node, text) {
    if (!node) return;
    if (hudCache[node.id] !== text) { hudCache[node.id] = text; node.textContent = text; }
  }

  // 设备状态 & 强化层数查询 (由 main / game 注入)
  let gpConnected = false;
  let ownedGetter = null;

  function levelupSubText() {
    return gpConnected
      ? '三选一 · 点击卡片或按 手柄 A / B / X · Y 重抽'
      : '三选一 · 点击卡片或按 1 / 2 / 3 · Q 重抽';
  }

  function buffChips(upgrades) {
    return upgrades.map(([id, n]) => {
      const def = UPGRADE_MAP.get(id);
      if (!def) return '';
      return `<div class="pb ${def.rarity}"><span class="pi">${def.icon}</span><span class="pn">${def.name}</span><span class="pc">×${n}</span></div>`;
    }).join('') || '<div style="color:#8fa0c0;font-size:12px">暂无强化</div>';
  }

  function cardTagline(def) {
    if (def.kind === 'weapon') return '武器强化';
    if (def.kind === 'stat') return '属性强化';
    return '特殊模块';
  }

  const ui = {
    el,

    showOnly(name) {
      for (const k of ['menu', 'levelup', 'pause', 'gameover']) {
        el[k].classList.toggle('hidden', k !== name);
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
      const P = run.player;
      setText(el.timer, fmtTime(R.time));
      setText(el.waveLabel, `威胁等级 ${R.waveLabel}`);
      setText(el.kills, fmt(R.kills));
      const danger = R.diff.dmgS;
      setText(el.danger, '×' + danger.toFixed(1));

      setText(el.lvlBadge.querySelector('b'), String(R.level));

      const xpFrac = R.xp / R.xpNeed;
      el.xpFill.style.width = (Math.min(1, xpFrac) * 100).toFixed(1) + '%';
      setText(el.xpText, `${Math.floor(R.xp)} / ${R.xpNeed}`);

      // 生命/护盾读取玩家实时数值
      const hp = P.hp, maxHp = stats.maxHp;
      const hpFrac = hp / maxHp;
      el.hpFill.style.width = (Math.max(0, Math.min(1, hpFrac)) * 100).toFixed(1) + '%';
      setText(el.hpText, `${Math.ceil(Math.max(0, hp))} / ${maxHp}`);
      const shFrac = stats.shieldMax > 0 ? P.shield / stats.shieldMax : 0;
      el.shieldFill.style.width = (Math.max(0, Math.min(1, shFrac)) * 100).toFixed(1) + '%';
      el.hud.classList.toggle('low-hp', hpFrac < 0.25);

      // Boss 血条 (bossActive 为实时引用)
      const boss = run.enemies.bossActive ? run.enemies.bossActive() : null;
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
          const meta = WEAPON_META[w] || { icon: '❔', name: w };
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
        let total = 0;
        for (const id of owned) total += run.upgrades.get(id) || 0;
        setText(el.buffCount, String(total));
      }
    },

    /** 升级选牌 (opts: { title, kicker, sub } 用于宝箱等特殊三选一) */
    showLevelUp(cards, rerolls, pending, onPick, onReroll, opts = {}) {
      el.levelup.classList.remove('hidden');
      if (el.levelupKicker) el.levelupKicker.textContent = opts.kicker || 'LEVEL UP';
      setText(el.levelupTitle, opts.title || (pending > 1 ? `升级！(还有 ${pending - 1} 级)` : '升级！选择一项强化'));
      if (el.levelupSub) el.levelupSub.textContent = opts.sub || levelupSubText();
      el.cards.innerHTML = '';
      cards.forEach((def, i) => {
        const div = document.createElement('div');
        div.className = `card ${def.rarity}`;
        const ownedN = ownedGetter ? ownedGetter(def.id) || 0 : 0;
        const stackTxt = ownedN > 0
          ? `已有 <b>${ownedN}</b> 层`
          : (def.kind === 'weapon' ? '武器解锁' : '可叠加');
        div.innerHTML = `
          <div class="key">${i + 1}</div>
          <div class="rar">${RARITY[def.rarity].name}</div>
          <div class="icon">${def.icon}</div>
          <div class="name">${def.name}</div>
          <div class="desc">${def.desc}</div>
          <div class="stacks">${stackTxt}</div>
          <div class="tagline">${cardTagline(def)}</div>`;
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
      el.pauseBuffs.innerHTML = buffChips(upgrades);
    },

    showGameover(stats) {
      el.gameover.classList.remove('hidden');
      const R = stats.run;
      const isRecord = R.time > 0 && R.time >= R.best - 0.01;
      el.goStats.innerHTML = [
        ['存活时间', fmtTime(R.time)],
        ['击杀', fmt(R.kills)],
        ['等级', R.level],
        ['造成伤害', fmt(R.dmgDealt)],
        [isRecord ? '最高纪录 · 新纪录!' : '最高纪录', fmtTime(R.best)],
      ].map(([k, v]) => `<div class="go-stat"><b>${v}</b><span>${k}</span></div>`).join('');
      el.goBuffs.innerHTML = buffChips(stats.upgrades);
    },

    hideGameover() { el.gameover.classList.add('hidden'); },

    showMenu(best) {
      el.menu.classList.remove('hidden');
      if (el.menuRecord) {
        if (typeof best === 'number' && best > 0) {
          el.menuRecord.innerHTML = `最高存活纪录 <b>${fmtTime(best)}</b>`;
        } else if (el.menuRecord.dataset.filled !== '1') {
          el.menuRecord.innerHTML = '还没有作战纪录 — 成为第一个幸存者';
        }
        el.menuRecord.dataset.filled = '1';
      }
    },
    hideMenu() { el.menu.classList.add('hidden'); },
    hideLoading() { el.loading.classList.add('hidden'); },

    /** 按键提示随设备切换 (键盘/手柄) */
    updateControlHints(connected) {
      // 设备状态未变化时不重复重写 DOM
      if (ui._gpConn === !!connected) return;
      ui._gpConn = !!connected;
      gpConnected = !!connected;
      const tip = document.getElementById('tip-bar');
      if (tip) tip.textContent = connected
        ? '左摇杆 移动 · 主炮自动索敌开火 · Y 切换视角 · ✕ 暂停 · ☰ 静音'
        : 'WASD / 方向键 移动 · 主炮自动索敌开火 · V 切换视角 · P 暂停 · M 静音';
      const mc = document.querySelector('.menu-controls');
      if (mc) mc.innerHTML = connected
        ? '<div><kbd>左摇杆</kbd> 移动坦克 &nbsp;·&nbsp; <kbd>Y</kbd> 切换视角</div><div><kbd>A</kbd><kbd>B</kbd><kbd>X</kbd> 升级选牌 &nbsp;·&nbsp; <kbd>✕</kbd> 暂停 &nbsp;·&nbsp; <kbd>☰</kbd> 静音</div>'
        : '<div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键 &nbsp;移动坦克 &nbsp;·&nbsp; <kbd>V</kbd> 切换视角</div><div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> &nbsp;选择升级强化 &nbsp;·&nbsp; <kbd>Q</kbd> 重抽</div><div><kbd>P</kbd> 暂停 &nbsp;·&nbsp; <kbd>R</kbd> 重新开始 &nbsp;·&nbsp; <kbd>M</kbd> 静音</div>';
      if (el.levelup && !el.levelup.classList.contains('hidden')) ui.levelupSub(connected);
    },

    /** 升级面板副标题适配设备 */
    levelupSub(connected) {
      if (connected !== undefined) gpConnected = !!connected;
      if (el.levelupSub) el.levelupSub.textContent = levelupSubText();
    },

    /** HUD 视角按钮状态 */
    setViewMode(index) {
      if (!el.viewBtn) return;
      const top = index === 1;
      el.viewBtn.classList.toggle('active', top);
      el.viewBtn.textContent = top ? '▣' : '◈';
      el.viewBtn.title = top ? '当前: 俯视角 — 点击切换 (V / 手柄 Y)' : '当前: 战术视角 — 点击切换 (V / 手柄 Y)';
    },

    /** 注入当前强化层数查询 (升级卡显示"已有 N 层") */
    setUpgradesGetter(fn) { ownedGetter = fn; },
  };

  return ui;
}
