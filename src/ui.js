// ============================================================
// ui.js — HUD / 升级选牌 / 横幅 / 面板
// ============================================================
import { fmt, fmtTime, fmtDec } from './util.js';
import { RARITY, UPGRADE_MAP, getAscendRoute } from './upgrades.js';
import { CODEX_ENTRIES, CODEX_MAP, enemyCodexInfo, requestPortraits, getPortrait } from './codex.js';
import { loadRunData } from './save.js';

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
    dashPips: $('dash-pips'),
    dashCd: $('dash-cd'),
    dashBtn: $('btn-dash'),
    dashBtnCount: $('dash-btn-count'),
    timer: $('timer'),
    waveLabel: $('wave-label'),
    bossBar: $('boss-bar'),
    bossName: $('boss-name'),
    bossFill: $('boss-fill'),
    kills: $('kills'),
    danger: $('danger'),
    buffList: $('buffs-list'),
    buffCount: $('buff-count'),
    buffPick: $('buff-pick'),
    buffPickCount: $('buff-pick-count'),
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
    pauseBuffTotal: $('pause-buff-total'),
    pauseBuffDetail: $('pause-buff-detail'),
    pauseTabBuffs: $('pause-tab-buffs'),
    pauseTabCodex: $('pause-tab-codex'),
    pauseBuffsPane: $('pause-buffs-pane'),
    pauseCodexPane: $('pause-codex-pane'),
    codexGrid: $('codex-grid'),
    codexDetail: $('codex-detail'),
    gameover: $('gameover'),
    goStats: $('go-stats'),
    goBuffs: $('go-buffs'),
    loading: $('loading'),
    menuRecord: $('menu-record'),
    continueBtn: $('btn-continue'),
    continueInfo: $('continue-info'),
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
      ? '三选一 · 十字键 / 左摇杆 切换卡片 · A 确认 · Y 重抽'
      : '三选一 · 点击卡片或按 1 / 2 / 3 · ← → 切换 + Enter 确认 · Q 重抽';
  }

  function buffChips(upgrades) {
    return upgrades.map(([id, n]) => {
      const def = UPGRADE_MAP.get(id);
      if (!def) return '';
      return `<div class="pb ${def.rarity}"><span class="pi">${def.icon}</span><span class="pn">${def.name}</span><span class="pc">×${n}</span></div>`;
    }).join('') || '<div style="color:#8fa0c0;font-size:12px">暂无强化</div>';
  }

  function cardTagline(def) {
    if (def.kind === 'ascend') return '升华强化';
    if (def.kind === 'weapon') return '武器强化';
    if (def.kind === 'stat') return '属性强化';
    return '特殊模块';
  }

  function levelText(def, n) {
    if (def.kind === 'ascend') return `升华 Lv.${n}/${def.maxLv}`;
    if (def.kind === 'weapon') return `Lv.${def.level}`;
    if (def.unlimited || def.repeatable) return `Lv.${n}（无上限）`;
    return `Lv.${n}/${def.maxLv || 3}`;
  }

  // ---------------- 暂停: 强化详情 + 升华路线 ----------------
  function renderBuffDetail(id) {
    const box = el.pauseBuffDetail;
    if (!box) return;
    const def = UPGRADE_MAP.get(id);
    if (!def) { box.innerHTML = '<div class="detail-empty">未找到该强化</div>'; return; }
    const ownedMap = ui._pauseOwned || new Map();
    const owned = ownedMap.get(id) || 0;
    const route = getAscendRoute(id);
    const ascOwned = route && route.ascDef ? (ownedMap.get(route.ascDef.id) || 0) : 0;
    let routeHtml = '';
    if (def.unlimited) {
      routeHtml = '<div class="route-note">基础属性强化：没有等级上限，可以无限叠加。</div>';
    } else if (def.repeatable) {
      routeHtml = '<div class="route-note">循环补给强化：卡池抽满后的保底补给，可以无限叠加。</div>';
    } else if (!route || !route.ascDef) {
      routeHtml = '<div class="route-note">一次性功能强化，没有升华路线。</div>';
    } else {
      const nodes = route.baseDefs.map((bd) => {
        const bn = ownedMap.get(bd.id) || 0;
        const isWep = bd.kind === 'weapon';
        let st;
        if (ascOwned > 0) st = '已融合 ✦';
        else if (isWep) st = bd.level === 2 ? '初始解锁' : (bn > 0 ? `武器 Lv.${bd.level}` : `Lv.${bd.level} 未解锁`);
        else if (bd.unlimited || bd.repeatable) st = `已拥有 ${bn} 层（可无限叠加）`;
        else st = `已拥有 ${bn}/${bd.maxLv || 3} 层`;
        const cls = ['rnode', ascOwned > 0 ? 'done' : ((bn > 0 || (isWep && bd.level === 2)) ? 'owned' : ''), bd.id === id ? 'sel' : ''].join(' ');
        return `<div class="${cls}"><span class="rni">${bd.icon}</span><span class="rnb"><b>${bd.name}</b><i>${st}</i></span></div>`;
      }).join('<span class="rarrow">›</span>');
      const asc = route.ascDef;
      const ascCls = ['rnode', 'asc', ascOwned > 0 ? 'owned' : '', def.kind === 'ascend' ? 'sel' : ''].join(' ');
      const ascSt = ascOwned > 0 ? `升华 Lv.${ascOwned}/${asc.maxLv}` : '未解锁 · 满级自动融合';
      routeHtml = `<div class="route-flow">${nodes}<span class="rarrow fuse">⚡融合›</span><div class="${ascCls}"><span class="rni">${asc.icon}</span><span class="rnb"><b>${asc.name}</b><i>${ascSt}</i></span></div></div>
        <div class="route-note">任意一张同系基础卡满级（属性/特殊 3 层，武器 Lv.5）时，会自动与同系其他强化融合为升华卡：直接获得全系满级基准效果；之后升华卡会持续出现在升级选项中，最高可升至 Lv.${asc.maxLv}。</div>`;
    }
    let pips = '';
    if (def.kind !== 'weapon' && !def.unlimited && !def.repeatable) {
      const maxLv = def.maxLv || 3;
      const curLv = owned;
      for (let i = 1; i <= maxLv; i++) pips += `<span class="pip ${i <= curLv ? 'on' : ''}"></span>`;
    }
    const rarName = (RARITY[def.rarity] && RARITY[def.rarity].name) || '';
    box.innerHTML = `
      <div class="detail-head">
        <div class="detail-icon ${def.rarity}">${def.icon}</div>
        <div class="detail-title">
          <div class="detail-name ${def.rarity}">${def.name}</div>
          <div class="detail-sub"><span class="dtag ${def.rarity}">${rarName}</span><span class="dtag">${cardTagline(def)}</span><span class="dlevel">${levelText(def, owned)}</span></div>
          ${pips ? `<div class="pips">${pips}</div>` : ''}
        </div>
      </div>
      <div class="detail-desc">${def.desc}</div>
      <div class="detail-section">升华路线</div>
      ${routeHtml}`;
  }

  function renderPauseBuffs() {
    const owned = ui._pauseOwned || new Map();
    const rank = { r5: 5, r4: 4, r3: 3, r2: 2, r1: 1 };
    const entries = [...owned.entries()].filter(([id]) => UPGRADE_MAP.get(id));
    entries.sort((a, b) => {
      const da = UPGRADE_MAP.get(a[0]), db = UPGRADE_MAP.get(b[0]);
      return (rank[db.rarity] - rank[da.rarity]) || da.name.localeCompare(db.name, 'zh');
    });
    el.pauseBuffs.innerHTML = entries.map(([id, n]) => {
      const def = UPGRADE_MAP.get(id);
      return `<button class="pause-buff ${def.rarity}" data-buff="${id}">
        <span class="pbi">${def.icon}</span>
        <span class="pbn">${def.name}</span>
        <span class="pbl">${levelText(def, n)}</span>
      </button>`;
    }).join('') || '<div class="detail-empty">暂无强化</div>';
    let total = 0;
    for (const [, n] of owned) total += n;
    if (el.pauseBuffTotal) el.pauseBuffTotal.textContent = `共 ${total} 层 · ${owned.size} 种`;
  }

  function applyPortrait(id, url) {
    if (!url || !el.pause) return;
    for (const node of el.pause.querySelectorAll(`[data-portrait="${id}"]`)) {
      node.innerHTML = `<img src="${url}" alt="">`;
    }
  }

  function ensureCodex() {
    if (ui._codexBuilt || !el.codexGrid) return;
    ui._codexBuilt = true;
    const cc = document.getElementById('codex-count');
    if (cc) cc.textContent = `${CODEX_ENTRIES.length} 种 · 头像为实时渲染的真实模型`;
    el.codexGrid.innerHTML = CODEX_ENTRIES.map(({ def, boss }) => {
      const info = enemyCodexInfo(def, boss);
      const emoji = boss ? '💀' : (def.type === 'mech' ? '🤖' : '👾');
      const url = getPortrait(def.id);
      const av = url ? `<img src="${url}" alt="${def.name}">` : `<span class="cx-fallback">${emoji}</span>`;
      return `<button class="codex-card ${boss ? 'boss' : def.type}" data-enemy="${def.id}">
        <span class="cx-avatar" data-portrait="${def.id}">${av}</span>
        <span class="cx-info"><b>${def.name}</b><i>${info.typeLabel} · ${info.role}</i><em>${info.unlockTxt}</em></span>
      </button>`;
    }).join('');
  }

  function renderCodexDetail(id) {
    const entry = CODEX_MAP.get(id);
    if (!entry || !el.codexDetail) return;
    const { def, boss } = entry;
    const info = enemyCodexInfo(def, boss);
    for (const n of el.codexGrid.querySelectorAll('.codex-card')) {
      n.classList.toggle('sel', n.getAttribute('data-enemy') === id);
    }
    const url = getPortrait(def.id);
    const emoji = boss ? '💀' : (def.type === 'mech' ? '🤖' : '👾');
    const av = url ? `<img src="${url}" alt="">` : `<span class="cx-fallback big">${emoji}</span>`;
    const skills = info.skills.map((s) => `<div class="skill"><div class="skill-name">▸ ${s.name}</div><div class="skill-desc">${s.desc}</div></div>`).join('');
    const stats = [
      ['生命', fmt(info.stats.hp)], ['速度', fmtDec(info.stats.speed, 1)],
      ['接触伤害', info.stats.touch ? fmt(info.stats.touch) : '—'], ['经验', fmt(info.stats.xp)],
      ...(def.armor ? [['护甲', Math.round(def.armor * 100) + '%']] : []),
      ...(def.shield ? [['护盾', fmt(def.shield)]] : []),
    ].map(([k, v]) => `<div class="cxs"><b>${v}</b><span>${k}</span></div>`).join('');
    el.codexDetail.innerHTML = `
      <div class="detail-head">
        <div class="cx-big-avatar" data-portrait="${def.id}">${av}</div>
        <div class="detail-title">
          <div class="detail-name ${boss ? 'boss' : ''}">${def.name}${def.sub ? ` <small>${def.sub}</small>` : ''}</div>
          <div class="detail-sub"><span class="dtag">${info.typeLabel}</span><span class="dtag">${info.role}</span><span class="dlevel">${info.unlockTxt}</span></div>
          <div class="detail-sub"><span class="dtag biome">${info.biomeTxt}</span></div>
        </div>
      </div>
      <div class="cx-stats">${stats}</div>
      <div class="detail-section">技能说明</div>
      <div class="skill-list">${skills}</div>
      ${info.eliteTxt ? `<div class="detail-section">精英阶级 · 可叠加（倍率封顶）</div><div class="skill"><div class="skill-desc">${info.eliteTxt}</div></div>` : ''}`;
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
      setText(el.waveLabel, `${R.biomeName ? R.biomeName + ' · ' : ''}威胁 ${R.waveLabel}`);
      setText(el.kills, fmt(R.kills));
      const danger = R.diff.dmgS;
      setText(el.danger, '×' + danger.toFixed(1));

      setText(el.lvlBadge.querySelector('b'), String(R.level));

      const xpFrac = R.xp / R.xpNeed;
      el.xpFill.style.width = (Math.min(1, xpFrac) * 100).toFixed(1) + '%';
      setText(el.xpText, `${Math.floor(R.xp)} / ${Math.round(R.xpNeed)}`);

      // 生命/护盾读取玩家实时数值
      const hp = P.hp, maxHp = stats.maxHp;
      const hpFrac = hp / maxHp;
      el.hpFill.style.width = (Math.max(0, Math.min(1, hpFrac)) * 100).toFixed(1) + '%';
      setText(el.hpText, `${Math.ceil(Math.max(0, hp))} / ${Math.round(maxHp)}`);
      const shFrac = stats.shieldMax > 0 ? P.shield / stats.shieldMax : 0;
      el.shieldFill.style.width = (Math.max(0, Math.min(1, shFrac)) * 100).toFixed(1) + '%';
      el.hud.classList.toggle('low-hp', hpFrac < 0.25);

      // 冲刺充能/冷却显示 (HUD 充能条 + 触屏按钮)
      const dashMax = stats.dashMax || 2;
      const dashCh = P.dashCharges != null ? P.dashCharges : dashMax;
      const dashR = dashCh < dashMax ? Math.max(0, P.dashCd || 0).toFixed(1) : '';
      const dashKey = dashCh + '/' + dashMax + '/' + dashR;
      if (ui._dashKey !== dashKey) {
        ui._dashKey = dashKey;
        if (el.dashPips) {
          let html = '';
          for (let i = 0; i < dashMax; i++) html += `<i class="dp${i < dashCh ? ' on' : ''}"></i>`;
          el.dashPips.innerHTML = html;
        }
        if (el.dashCd) setText(el.dashCd, dashCh < dashMax ? dashR + 's' : '就绪');
        if (el.dashBtn) el.dashBtn.classList.toggle('empty', dashCh <= 0);
        if (el.dashBtnCount) setText(el.dashBtnCount, String(dashCh));
      }

      // Boss 血条 (bossActive 为实时引用)
      const boss = run.enemies.bossActive ? run.enemies.bossActive() : null;
      if (boss) {
        el.bossBar.classList.remove('hidden');
        setText(el.bossName, boss.def.name);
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
          return `<div class="buff-ico ${def.rarity}" data-buff="${id}" title="${def.name}（${def.desc}）— 点击查看详情">${def.icon}<span class="n">${n}</span></div>`;
        }).join('');
        let total = 0;
        for (const id of owned) total += run.upgrades.get(id) || 0;
        setText(el.buffCount, String(total));
      }

      // 手动累计模式: 待选强化按钮 (只在局内有攒着的升级次数时出现)
      if (el.buffPick) {
        const pend = R.pendingLevels || 0;
        const showPick = run.cardMode === 'manual' && pend > 0 && run.state === 'playing';
        el.buffPick.classList.toggle('hidden', !showPick);
        if (showPick) setText(el.buffPickCount, '×' + pend);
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
        let stackTxt;
        if (def.repeatable) {
          stackTxt = '循环补给 · 可无限叠加';
        } else if (def.unlimited) {
          stackTxt = ownedN > 0 ? `已有 <b>${ownedN}</b> 层 · 可无限叠加` : '基础强化 · 可无限叠加';
        } else if (def.kind === 'ascend') {
          stackTxt = ownedN > 0 ? `升华 <b>${ownedN}</b> / ${def.maxLv} 级` : `升华卡 · 最高 Lv.${def.maxLv}`;
        } else if (def.kind === 'weapon') {
          stackTxt = ownedN > 0 ? `升至 Lv.${def.level}` : `解锁 Lv.${def.level}（可直接获取）`;
        } else if (ownedN > 0) {
          const maxLv = def.maxLv || 3;
          stackTxt = `已有 <b>${ownedN}</b> / ${maxLv} 层` + (def.ascendable && ownedN >= maxLv - 1 ? ' · <b>下一张满级升华</b>' : '');
        } else {
          stackTxt = def.ascendable ? `可叠加 · 满级(${def.maxLv || 3}层)自动升华` : '功能强化';
        }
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
      ui._cardFocus = 0;
      ui.applyCardFocus();
      el.rerollBtn.classList.toggle('hidden', rerolls <= 0);
      setText(el.rerollCount, '×' + rerolls);
      el.rerollBtn.onclick = () => onReroll();
    },

    /** 选牌焦点: 高亮当前手柄/键盘选中的卡片 */
    applyCardFocus() {
      if (!el.cards) return;
      const cards = el.cards.querySelectorAll('.card');
      if (!cards.length) return;
      if (ui._cardFocus == null || ui._cardFocus >= cards.length) ui._cardFocus = 0;
      cards.forEach((c, i) => c.classList.toggle('gp-sel', i === ui._cardFocus));
      const cur = cards[ui._cardFocus];
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },

    /** 选牌焦点左右切换 */
    moveCardFocus(d) {
      if (!el.cards) return;
      const cards = el.cards.querySelectorAll('.card');
      if (!cards.length) return;
      ui._cardFocus = Math.max(0, Math.min(cards.length - 1, (ui._cardFocus || 0) + d));
      ui.applyCardFocus();
    },

    /** 确认当前高亮的卡片 */
    confirmCardFocus() {
      if (!el.cards) return;
      const cards = el.cards.querySelectorAll('.card');
      const cur = cards[ui._cardFocus || 0];
      if (cur) cur.click();
    },

    hideLevelUp() { el.levelup.classList.add('hidden'); },
    hidePause() { el.pause.classList.add('hidden'); },

    showPause(upgrades) {
      el.pause.classList.remove('hidden');
      ui._pauseOwned = new Map(upgrades);
      ui._pauseTab = 'buffs';
      const ownedIds = [...ui._pauseOwned.keys()];
      ui._pauseSelBuff = ownedIds.length ? ownedIds[0] : null;
      ui._pauseSelCodex = null;
      renderPauseBuffs();
      ui.setPauseTab('buffs', true);
      if (el.pauseBuffDetail) el.pauseBuffDetail.innerHTML = '<div class="detail-empty">点击左侧强化图标<br>查看等级、详细说明与升华路线</div>';
      if (el.codexDetail && !ui._pauseSelCodex) el.codexDetail.innerHTML = '<div class="detail-empty">点击左侧敌人<br>查看技能详细说明与属性</div>';
    },

    /** 切换暂停页签: 'buffs' | 'codex' */
    setPauseTab(tab, silent) {
      ui._pauseTab = tab;
      if (el.pauseTabBuffs) el.pauseTabBuffs.classList.toggle('active', tab === 'buffs');
      if (el.pauseTabCodex) el.pauseTabCodex.classList.toggle('active', tab === 'codex');
      if (el.pauseBuffsPane) el.pauseBuffsPane.classList.toggle('hidden', tab !== 'buffs');
      if (el.pauseCodexPane) el.pauseCodexPane.classList.toggle('hidden', tab !== 'codex');
      if (tab === 'codex') {
        ensureCodex();
        // 分批渲染真实模型头像, 完成后自动填入网格与详情
        requestPortraits(CODEX_ENTRIES.map((e) => e.def), (id, url) => applyPortrait(id, url));
      }
    },

    /** 选中并显示某个已获强化的详情 (可从 HUD 图标/手柄导航调用) */
    selectBuff(id) {
      ui._pauseSelBuff = id;
      ui.setPauseTab('buffs', true);
      if (el.pauseBuffs) {
        for (const n of el.pauseBuffs.querySelectorAll('.pause-buff')) {
          n.classList.toggle('sel', n.getAttribute('data-buff') === id);
        }
        const sel = el.pauseBuffs.querySelector('.pause-buff.sel');
        if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
      }
      renderBuffDetail(id);
    },

    /** 选中并显示某个敌人的图鉴详情 */
    selectCodex(id) {
      ensureCodex();
      ui._pauseSelCodex = id;
      renderCodexDetail(id);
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
      // 中途退出的存档: 显示「继续作战」
      const saved = loadRunData();
      if (el.continueBtn && el.continueInfo) {
        el.continueBtn.classList.toggle('hidden', !saved);
        if (saved) el.continueInfo.textContent = `Lv.${saved.level} · 存活 ${fmtTime(saved.time)} · 击杀 ${fmt(saved.kills)}`;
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
        ? '左摇杆 移动 · B 冲刺 · 主炮自动索敌开火 · X 待选强化 · Y 切换视角 · ✕ 暂停 · ☰ 静音'
        : 'WASD / 方向键 移动 · 空格 冲刺 · 自动开火 · V 视角 · B 待选强化 · T 选牌方式 · P 暂停 · M 静音';
      const mc = document.querySelector('.menu-controls');
      if (mc) mc.innerHTML = connected
        ? '<div><kbd>左摇杆</kbd> 移动坦克 &nbsp;·&nbsp; <kbd>B</kbd> 冲刺闪避 &nbsp;·&nbsp; <kbd>Y</kbd> 切换视角</div><div><kbd>A</kbd> 选牌确认 &nbsp;·&nbsp; <kbd>Y</kbd> 重抽 &nbsp;·&nbsp; <kbd>✕</kbd> 暂停 &nbsp;·&nbsp; <kbd>☰</kbd> 静音</div>'
        : '<div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键 &nbsp;移动坦克 &nbsp;·&nbsp; <kbd>空格</kbd> / <kbd>Shift</kbd> 冲刺闪避 &nbsp;·&nbsp; <kbd>V</kbd> 切换视角</div><div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> &nbsp;选择升级强化 &nbsp;·&nbsp; <kbd>Q</kbd> 重抽</div><div><kbd>P</kbd> 暂停 &nbsp;·&nbsp; <kbd>R</kbd> 重新开始 &nbsp;·&nbsp; <kbd>M</kbd> 静音</div>';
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
    /** 同步选牌模式按钮高亮 (自动弹出 / 累计手动) */
    setCardMode(mode) {
      const m = mode === 'manual' ? 'manual' : 'auto';
      ui._cardMode = m;
      for (const sw of document.querySelectorAll('.mode-switch')) {
        for (const b of sw.querySelectorAll('.mode-opt')) {
          const on = b.dataset.cardMode === m;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
      }
    },
    onBuffPickClick: null, // HUD 待选强化按钮点击回调 (由 main 注入: 打开选牌)
    onBuffIconClick: null, // HUD 强化图标点击回调 (由 main 注入: 暂停并打开详情)
  };

  // ---------------- 暂停界面事件绑定 ----------------
  if (el.pauseTabBuffs) el.pauseTabBuffs.addEventListener('click', () => ui.setPauseTab('buffs'));
  if (el.pauseTabCodex) el.pauseTabCodex.addEventListener('click', () => ui.setPauseTab('codex'));
  if (el.pauseBuffs) el.pauseBuffs.addEventListener('click', (ev) => {
    const node = ev.target.closest ? ev.target.closest('[data-buff]') : null;
    if (!node) return;
    const id = node.getAttribute('data-buff');
    ui._pauseSelBuff = id;
    for (const n of el.pauseBuffs.querySelectorAll('.pause-buff')) {
      n.classList.toggle('sel', n.getAttribute('data-buff') === id);
    }
    renderBuffDetail(id);
  });
  if (el.codexGrid) el.codexGrid.addEventListener('click', (ev) => {
    const node = ev.target.closest ? ev.target.closest('[data-enemy]') : null;
    if (!node) return;
    const id = node.getAttribute('data-enemy');
    ui._pauseSelCodex = id;
    renderCodexDetail(id);
  });
  if (el.buffList) el.buffList.addEventListener('click', (ev) => {
    const node = ev.target.closest ? ev.target.closest('[data-buff]') : null;
    if (!node) return;
    const id = node.getAttribute('data-buff');
    if (ui.onBuffIconClick) ui.onBuffIconClick(id);
  });
  if (el.buffPick) el.buffPick.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (ui.onBuffPickClick) ui.onBuffPickClick();
  });

  return ui;
}
