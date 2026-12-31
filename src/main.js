// ============================================================
// main.js — 引导: 装配系统 / 输入(键盘+手柄) / 主循环 / 菜单
// ============================================================
import { createWorld } from './world.js';
import { createFX } from './fx.js';
import { createTank } from './tankModel.js';
import { createEnemySystem } from './enemies.js';
import { preloadEnemyModels, enemyModelStats } from './enemyModels.js';
import { createProjectiles } from './projectiles.js';
import { createWeapons } from './weapons.js';
import { createPickups } from './pickups.js';
import { createUI } from './ui.js';
import { createGame } from './game.js';
import { createGamepad } from './gamepad.js';
import { initTouch } from './touch.js';
import { saveRun } from './save.js';
import { sfx, resumeAudio, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const world = createWorld(canvas);
const fx = createFX(world);
const tank = createTank(world);
const enemies = createEnemySystem(world, fx, {});
const projectiles = createProjectiles(world, fx, enemies);
const weapons = createWeapons(tank, projectiles, enemies, fx, world);
const pickups = createPickups(world, fx);
const ui = createUI();
const gp = createGamepad();

const game = createGame(world, fx, tank, enemies, projectiles, weapons, pickups, ui);

// 敌人查询桥给弹丸系统 (走敌人系统内部的空间哈希, 避免每次 O(n) 全表扫描)
projectiles.setQuery((x, z, r) => enemies.query(x, z, r));

// 注入敌人 hooks
enemies.setHooks({
  onKill: (e) => game.onKill(e),
  getStats: () => game.G.stats,
  onDamage: (dmg) => { game.G.run.dmgDealt += dmg; },
  onTouch: (e) => {
    const dmg = e.touch * (0.5 + game.G.run.diff.dmgS * 0.15);
    game.damagePlayer(dmg);
    // 荆棘装甲: 接触伤害按比例反弹
    const th = game.G.stats.thorns || 0;
    if (th > 0 && !e.dead) {
      enemies.damage(e, dmg * th, { sparkColor: 0xffd080 });
      fx.hitSpark(e.pos.x, e.pos.y + e.radius * 0.8, e.pos.z, 0xffd080, 0, 0);
    }
  },
  fireBullet: (x, y, z, vx, vz, dmg, color) => projectiles.spawnEBullet(x, y, z, vx, vz, dmg * (1 + game.G.run.diff.dmgS * 0.2), color),
  shockwave: (x, z, o) => {
    const p = game.G.player;
    const d = Math.hypot(p.pos.x - x, p.pos.z - z);
    if (d < (o.radius || 4) + 1.1) game.damagePlayer(o.dmg * (1 + game.G.run.diff.dmgS * 0.2));
    fx.ring(x, z, { r0: 0.8, r1: (o.radius || 4) * 1.4, dur: 0.45, color: 0xff5a3a, opacity: 0.68 });
    fx.explode(x, z, { radius: (o.radius || 4) * 0.8, color: 0xff5a2a, shake: 0.3 });
    sfx.explosion(1);
  },
  mortarShot: (x, z, tx, tz, dmg, aoe) => {
    projectiles.warnLanding(tx, tz, dmg * (1 + game.G.run.diff.dmgS * 0.2), aoe);
  },
  missileFromBoss: (x, z, dx, dz, speed) => {
    const dmg = 12 * (1 + game.G.run.diff.dmgS * 0.2);
    const p = game.G.player;
    const ddx = p.pos.x - x, ddz = p.pos.z - z;
    const len = Math.hypot(ddx, ddz) || 1;
    projectiles.spawnEBullet(x, 1.6, z, (ddx / len) * speed, (ddz / len) * speed, dmg, 0xff8a3a);
    fx.trail(x, 1.5, z, 0xff9a3a, 0.24, 0.4);
  },
  bossBeam: (e, a0, sweep, dmg, range) => {
    const p = game.G.player;
    const cx = e.pos.x, cz = e.pos.z;
    fx.lightning(cx, 2.4, cz, cx + Math.cos(a0) * range, 1.2, cz + Math.sin(a0) * range, 0xff3a6a, 0.1);
    setTimeout(() => {
      if (e.dead) return;
      const a = a0 + sweep / 2 + (Math.random() - 0.5) * sweep * 0.8;
      const ex = cx + Math.cos(a) * range, ez = cz + Math.sin(a) * range;
      fx.beam(3, { x: cx, y: 2.4, z: cz }, { x: ex, y: 1.1, z: ez }, 0.5, 0xff2244, 1);
      const lineD = pointSegDist(p.pos.x, p.pos.z, cx, cz, ex, ez);
      if (lineD < 1.5) game.damagePlayer(dmg * (1 + game.G.run.diff.dmgS * 0.25));
      setTimeout(() => fx.beam(3, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 0.1, 0, 0), 220);
      sfx.laser();
    }, 500);
  },
  laserBeam: (e, o) => {
    const p = game.G.player;
    const d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    if (d < (o.range || 18) + 0.8) game.damagePlayer(o.dmg * (1 + game.G.run.diff.dmgS * 0.2));
    fx.beam(4, { x: e.pos.x, y: e.pos.y + e.radius, z: e.pos.z },
      { x: e.pos.x + (p.pos.x - e.pos.x), y: 1, z: e.pos.z + (p.pos.z - e.pos.z) }, 0.35, o.color || 0xff2244, 0.9);
    setTimeout(() => fx.beam(4, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 0.1, 0, 0), 260);
    sfx.laser();
  },
  dropMine: (x, z) => projectiles.dropEnemyMine(x, z),
});

function pointSegDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const len2 = vx * vx + vz * vz;
  let t = len2 > 1e-9 ? (wx * vx + wz * vz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + vx * t, cz = az + vz * t;
  return Math.hypot(px - cx, pz - cz);
}

// ---------------- 键盘输入 ----------------
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};
const keyState = { up: false, down: false, left: false, right: false };

window.addEventListener('keydown', (ev) => {
  // 界面导航键 (暂停/菜单/结算): 方向键移动焦点, Enter 确认
  if (game.G.state === 'levelup') {
    if (ev.code === 'ArrowLeft' || ev.code === 'KeyA') { ev.preventDefault(); if (!ev.repeat) ui.moveCardFocus(-1); return; }
    if (ev.code === 'ArrowRight' || ev.code === 'KeyD') { ev.preventDefault(); if (!ev.repeat) ui.moveCardFocus(1); return; }
    if (ev.code === 'Enter' || ev.code === 'NumpadEnter') { ev.preventDefault(); if (!ev.repeat) ui.confirmCardFocus(); return; }
  }
  const navKey = NAV_KEYS[ev.code];
  if (navKey && NAV_STATES.has(game.G.state)) {
    ev.preventDefault();
    if (navKey === 'act') navActivate();
    else navMove(navKey);
    return;
  }
  if (ev.code === 'Space' || ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') {
    ev.preventDefault();
    if (!ev.repeat && game.G.state === 'playing') { resumeAudio(); game.requestDash(); }
    return;
  }
  if (ev.repeat) return;
  resumeAudio();
  const k = KEYMAP[ev.code];
  if (k) { keyState[k] = true; ev.preventDefault(); return; }
  onActionKey(ev.code);
});
window.addEventListener('keyup', (ev) => {
  const k = KEYMAP[ev.code];
  if (k) keyState[k] = false;
});

// 统一动作分发 (键盘)
function onActionKey(code) {
  const st = game.G.state;
  if (code === 'KeyP' || code === 'Escape') { togglePause(); return; }
  if (code === 'KeyM') { const m = toggleMute(); ui.toastBig(m ? '静音' : '声音开启', '', 700); return; }
  if (code === 'KeyV') { toggleView(); return; }
  if (code === 'KeyB') { if (game.openBuffPicker()) sfx.click(); return; }
  if (code === 'KeyT') { toggleCardMode(); return; }
  if (st === 'over' || st === 'paused') { if (code === 'KeyR') restart(); return; }
  if (st === 'levelup') {
    if (code === 'Digit1') pickCard(0);
    else if (code === 'Digit2') pickCard(1);
    else if (code === 'Digit3') pickCard(2);
    else if (code === 'KeyQ' || code === 'KeyZ') reroll();
    return;
  }
  if (st === 'menu' && (code === 'Enter' || code === 'Space')) restart();
}

// 手柄按键动作
function onGamepadButton(btn) {
  const st = game.G.state;
  if (btn === 9) { togglePause(); return; }        // ✕ Start = 暂停/继续
  if (btn === 8) { const m = toggleMute(); ui.toastBig(m ? '静音' : '声音开启', '', 700); return; } // ☰ Select = 静音
  if (st === 'levelup') {
    // 选牌: 十字键/左摇杆由 lvlStickUpdate 统一处理 (只走一条路径, 避免一次按出两步);
    // 这里只处理肩键切换、A 确认、Y 重抽
    if (btn === 4) { ui.moveCardFocus(-1); if (sfx.click) sfx.click(); return; }
    if (btn === 5) { ui.moveCardFocus(1); if (sfx.click) sfx.click(); return; }
    if (btn === 0) { ui.confirmCardFocus(); return; }
    if (btn === 3) reroll();           // Y = 重抽
    return;
  }
  if (st === 'playing' && btn === 1) { game.requestDash(); return; } // B = 冲刺闪避
  if (btn === 2) { if (game.openBuffPicker()) sfx.click(); return; } // X = 手动打开攒着的强化选牌 (战斗中)
  if (NAV_STATES.has(st)) {
    // 界面导航: 十字键/摇杆方向由 navUpdate 统一处理 (避免与这里重复走两步), A 确认, B (暂停时) 继续
    if (btn === 0) { navActivate(); return; }
    if (btn === 1 && st === 'paused') { togglePause(); return; }
    if (btn === 3 && st === 'paused') { toggleView(); return; }
    return;
  }
  if (btn === 3) { toggleView(); return; } // Y / △ = 切换视角
}

// 切换视角 (战术斜视 <-> 垂直俯视)
function toggleView(force) {
  const st = game.G.state;
  if (st === 'levelup') return;
  const v = world.toggleView(force);
  ui.setViewMode(v.index);
  if (st === 'playing') ui.toastBig(v.name, v.sub, 900);
}

function toggleCardMode() {
  const next = game.G.cardMode === 'manual' ? 'auto' : 'manual';
  game.setCardMode(next);
  sfx.click();
  ui.toastBig(
    next === 'manual' ? '累计手动选牌' : '自动弹出选牌',
    next === 'manual' ? '升级次数会攒着，点右侧按钮或按 B 打开' : '每次升级立即弹出选牌',
    1300,
  );
}
function pickCard(i) {
  const el = document.querySelectorAll('#cards .card')[i];
  if (el) el.click();
}
function reroll() {
  const btn = document.getElementById('btn-reroll');
  if (btn && !btn.classList.contains('hidden')) btn.click();
}

function togglePause(force) {
  const st = game.G.state;
  if (st === 'playing') game.setState('paused');
  else if (st === 'levelup' && force) game.setState('paused');   // 外壳 (安卓返回键/切后台) 强制暂停选牌
  else if (st === 'paused' && !force) game.setState('playing');
}
function restart() {
  ui.hideGameover();
  ui.hidePause();
  game.start();
}

// ---------------- 界面导航 (手柄 / 方向键 + Enter) ----------------
// 暂停、主菜单、结算界面共用, 三个分区:
//   tabs 页签行(左右切换) → list 左侧列表(上下滚动) → btns 底部按钮(左右切换)
// 上下键在分区之间流转, A / Enter 确认当前焦点。
// 选牌界面不参与导航 (卡片本身就是 3 张, A/B/X 直接选)。
const NAV_KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'act', Space: 'act', NumpadEnter: 'act',
};
const NAV_STATES = new Set(['paused', 'menu', 'over']);

function $(id) { return document.getElementById(id); }

/** 当前状态的三个分区 (各为一组有序元素) */
function navZones() {
  const st = game.G.state;
  if (st === 'menu') {
    const btns = [];
    const c = $('btn-continue');
    if (c && !c.classList.contains('hidden')) btns.push(c);
    btns.push($('btn-start'));
    return { tabs: [], list: [], btns: btns.filter(Boolean) };
  }
  if (st === 'over') {
    return { tabs: [], list: [], btns: [$('btn-restart')].filter(Boolean) };
  }
  if (st !== 'paused') return null;
  const list = ui._pauseTab === 'codex'
    ? [...document.querySelectorAll('#codex-grid .codex-card')]
    : [...document.querySelectorAll('#pause-buffs .pause-buff')];
  return {
    tabs: [$('pause-tab-buffs'), $('pause-tab-codex')].filter(Boolean),
    list,
    btns: [$('btn-resume'), $('btn-save-quit'), $('btn-restart-pause')].filter(Boolean),
  };
}

const nav = { zone: 'btns', idx: { tabs: 0, list: 0, btns: 0 }, holdDir: null, holdT: 0, rep: 0 };

function navSel() {
  const z = navZones();
  if (!z) return null;
  const arr = z[nav.zone];
  if (!arr || !arr.length) return null;
  return arr[Math.min(nav.idx[nav.zone], arr.length - 1)];
}

function navSync() {
  const z = navZones();
  if (!z) return;
  const sel = navSel();
  for (const zone of ['tabs', 'list', 'btns']) {
    for (const it of z[zone]) it.classList.toggle('gp-sel', it === sel);
  }
  if (sel && sel.scrollIntoView) {
    const r = sel.getBoundingClientRect();
    if (r.bottom > innerHeight - 8 || r.top < 8) sel.scrollIntoView({ block: 'nearest' });
  }
}

/** 方向移动: 分区内移动, 到边界再跨分区 */
function navMove(dir) {
  const z = navZones();
  if (!z) return;
  if (nav.zone === 'tabs' || nav.zone === 'btns') {
    // 页签/按钮行: 左右在本行移动, 上下跳到相邻分区
    const arr = z[nav.zone];
    if (dir === 'left' || dir === 'right') {
      if (arr && arr.length) {
        nav.idx[nav.zone] = (nav.idx[nav.zone] + (dir === 'right' ? 1 : -1) + arr.length) % arr.length;
      }
    } else if (dir === 'down' && nav.zone === 'tabs' && z.list.length) nav.zone = 'list';
    else if (dir === 'up' && nav.zone === 'btns' && z.list.length) nav.zone = 'list';
    else if (dir === 'up' && nav.zone === 'tabs' && z.btns.length) nav.zone = 'btns';
    else if (dir === 'down' && nav.zone === 'btns' && z.tabs.length) nav.zone = 'tabs';
  } else {
    // 列表区: 上下逐项滚动, 头尾越界跳到页签/按钮
    const arr = z.list;
    if (dir === 'down') {
      if (nav.idx.list < arr.length - 1) nav.idx.list++;
      else if (z.btns.length) nav.zone = 'btns';
    } else if (dir === 'up') {
      if (nav.idx.list > 0) nav.idx.list--;
      else if (z.tabs.length) nav.zone = 'tabs';
    } else if (dir === 'left' || dir === 'right') {
      if (z.tabs.length) nav.zone = 'tabs';
    }
  }
  navSync();
  if (gp.state.connected && sfx.click) sfx.click();
}

/** 确认: 触发当前焦点元素 (列表项同时联动右侧详情) */
function navActivate() {
  const sel = navSel();
  if (!sel) return;
  sel.click();
  // 列表项点击后右侧详情联动由 ui 的事件代理处理; 页签切换后列表分区重置
  const z = navZones();
  if (z && nav.zone === 'tabs') { nav.zone = 'list'; nav.idx.list = 0; navSync(); }
}

/** 每帧驱动: 摇杆/十字键长按连续移动 (推杆立即一步, 停 320ms 后每 110ms 一步) */
function navUpdate(dt, moveX, moveY) {
  const dir = moveY < -0.5 ? 'up' : moveY > 0.5 ? 'down' : moveX < -0.5 ? 'left' : moveX > 0.5 ? 'right' : null;
  if (!dir) { nav.holdDir = null; nav.holdT = 0; nav.rep = 0; return; }
  if (dir !== nav.holdDir) {
    nav.holdDir = dir; nav.holdT = 0; nav.rep = 0;
    navMove(dir);
    return;
  }
  nav.holdT += dt;
  if (nav.holdT >= 0.32) {
    const step = Math.floor((nav.holdT - 0.32) / 0.11);
    if (step > nav.rep) { nav.rep = step; navMove(dir); }
  }
}

/** 进入导航状态时给默认焦点: 暂停 → 继续作战; 菜单/结算 → 第一个按钮 */
function navEnterState(state) {
  nav.zone = 'btns';
  nav.idx = { tabs: 0, list: 0, btns: 0 };
  navSync();
}

/** 选牌页摇杆/十字键左右切换 (推杆立即一步, 停 300ms 后每 160ms 一步) */
const lvlStick = { dir: 0, holdT: 0, rep: 0 };
function lvlStickUpdate(dt, moveX, moveY) {
  const dir = Math.abs(moveX) >= Math.abs(moveY)
    ? (moveX < -0.5 ? -1 : moveX > 0.5 ? 1 : 0)
    : 0;
  if (!dir) { lvlStick.dir = 0; lvlStick.holdT = 0; lvlStick.rep = 0; return; }
  if (dir !== lvlStick.dir) {
    lvlStick.dir = dir; lvlStick.holdT = 0; lvlStick.rep = 0;
    ui.moveCardFocus(dir);
    if (sfx.click) sfx.click();
    return;
  }
  lvlStick.holdT += dt;
  if (lvlStick.holdT >= 0.3) {
    const step = Math.floor((lvlStick.holdT - 0.3) / 0.16);
    if (step > lvlStick.rep) {
      lvlStick.rep = step;
      ui.moveCardFocus(dir);
      if (sfx.click) sfx.click();
    }
  }
}

window.addEventListener('blur', () => {
  keyState.up = keyState.down = keyState.left = keyState.right = false;
  touchAxis.x = 0; touchAxis.y = 0;
  game.setAxis(0, 0);
  if (game.G.state === 'playing') togglePause(true);
});

// ---------------- 触屏 (手机端浮动摇杆, 模拟量) ----------------
const touchAxis = { x: 0, y: 0 };
initTouch({
  setAxis: (x, y) => { touchAxis.x = x; touchAxis.y = y; },
  onTouch: () => resumeAudio(),
});

// ---------------- 桌面全屏 (F11) ----------------
window.addEventListener('keydown', (ev) => {
  if (ev.code !== 'F11') return;
  ev.preventDefault();
  const tauri = window.__TAURI_INTERNALS__;
  if (tauri && typeof tauri.invoke === 'function') { tauri.invoke('toggle_fullscreen').catch(() => {}); return; }
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

// 手柄提示随连接状态切换
function refreshHints() {
  ui.updateControlHints(gp.state.connected);
}
ui.setUpgradesGetter((id) => game.G.upgrades.get(id) || 0);
ui.setViewMode(world.getView().index);
// 选牌模式切换 (自动弹出 / 累计手动), 选牌页与暂停页的开关按钮共用
ui.setCardMode(game.G.cardMode);
ui.onBuffPickClick = () => { if (game.openBuffPicker()) sfx.click(); };
for (const b of document.querySelectorAll('.mode-switch .mode-opt')) {
  b.addEventListener('click', () => {
    game.setCardMode(b.dataset.cardMode);
    sfx.click();
    if (game.G.state !== 'levelup' && b.dataset.cardMode === 'manual') {
      ui.toastBig('累计手动选牌', '升级次数会攒着，点右侧按钮或按 B 打开', 1300);
    } else if (game.G.state !== 'levelup' && b.dataset.cardMode === 'auto') {
      ui.toastBig('自动弹出选牌', '每次升级立即弹出选牌', 1000);
    }
  });
}
// 点击 HUD 强化图标: 暂停并打开该强化的详情面板
ui.onBuffIconClick = (id) => {
  if (game.G.state === 'playing') { togglePause(true); ui.selectBuff(id); }
  else if (game.G.state === 'paused') ui.selectBuff(id);
};
refreshHints();
window.addEventListener('gamepadconnected', (e) => {
  ui.toastBig('手柄已连接', String(e.gamepad.id || 'Gamepad').slice(0, 24), 1400);
  refreshHints();
});
window.addEventListener('gamepaddisconnected', refreshHints);

// ---------------- 按钮 ----------------
document.getElementById('btn-start').addEventListener('click', () => { resumeAudio(); restart(); });
document.getElementById('btn-continue').addEventListener('click', () => { resumeAudio(); if (!game.resume()) restart(); });
document.getElementById('btn-restart').addEventListener('click', restart);
document.getElementById('btn-resume').addEventListener('click', () => togglePause());
document.getElementById('btn-restart-pause').addEventListener('click', restart);
document.getElementById('btn-save-quit').addEventListener('click', () => {
  saveRun(game.G);
  game.setState('menu');
});
document.getElementById('btn-pause').addEventListener('click', () => togglePause());
const btnView = document.getElementById('btn-view');
if (btnView) btnView.addEventListener('click', () => { resumeAudio(); toggleView(); });
const btnDash = document.getElementById('btn-dash');
if (btnDash) {
  btnDash.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); resumeAudio(); game.requestDash(); });
  btnDash.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

// 关页/切后台前抢存一次进度 (安卓壳的 onPause 也会先走 JS 暂停存档)
window.addEventListener('pagehide', () => saveRun(game.G));
document.addEventListener('visibilitychange', () => { if (document.hidden) saveRun(game.G); });

// ---------------- 主循环 ----------------
let last = performance.now() / 1000;
let hintTick = 0;

function applyControls() {
  const s = gp.state;
  // 移动轴三源合并: 触屏摇杆 > 键盘方向 > 手柄摇杆, 统一走模拟量接口
  let ax = touchAxis.x, ay = touchAxis.y;
  if (Math.hypot(ax, ay) < 0.01) {
    const kx = (keyState.right ? 1 : 0) - (keyState.left ? 1 : 0);
    const ky = (keyState.down ? 1 : 0) - (keyState.up ? 1 : 0);
    if (kx || ky) { ax = kx; ay = ky; }
    else if (Math.abs(s.moveX) > 0.15 || Math.abs(s.moveY) > 0.15) { ax = s.moveX; ay = s.moveY; }
  }
  game.setAxis(ax, ay);
  for (const btn in s.pressed) {
    if (s.pressed[btn]) onGamepadButton(Number(btn));
  }
}

let navPrev = null;
function loop() {
  requestAnimationFrame(loop);
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, now - last);
  last = now;

  gp.poll();
  applyControls();

  // 界面导航: 状态切换时重置焦点, 摇杆/十字键长按连续移动
  if (game.G.state !== navPrev) {
    navPrev = game.G.state;
    if (NAV_STATES.has(navPrev)) navEnterState(navPrev);
    else if (navPrev === 'levelup') ui.applyCardFocus();
    else for (const n of document.querySelectorAll('.gp-sel')) n.classList.remove('gp-sel');
  }
  if (NAV_STATES.has(game.G.state)) navUpdate(dt, gp.state.moveX, gp.state.moveY);
  else if (game.G.state === 'levelup') lvlStickUpdate(dt, gp.state.moveX, gp.state.moveY);

  game.update(dt);
  fx.update(dt * (game.G.state === 'levelup' ? 0.4 : 1), now);
  world.update(dt, now, game.G.player.pos);
  world.render();

  hintTick += dt;
  if (hintTick > 2) { hintTick = 0; refreshHints(); }
}

// 预加载敌人与 BOSS 的真实 GLB 模型 (与坦克加载并行; 单项失败自动回退程序化模型)
let enemyModelsReady = false;
const loadTxt = document.getElementById('loading-text');
preloadEnemyModels((done, total) => {
  if (loadTxt) loadTxt.textContent = `正在装载敌方模型 ${done} / ${total}…`;
}).then(() => {
  enemyModelsReady = true;
  if (loadTxt) loadTxt.textContent = '正在准备战场…';
});

function checkTank() {
  if (tank.ready && enemyModelsReady) {
    ui.hideLoading();
    ui.showMenu();
    game.setState('menu');
  } else {
    setTimeout(checkTank, 200);
  }
}
checkTank();
loop();

// ---------------- 调试钩子 ----------------
window.__steel = {
  start: () => restart(),
  togglePause: (force) => togglePause(force),   // 原生壳 (Android 返回键/切后台) 调用
  addXp: (n) => game.debugAddXp(n),
  spawn: (id, n, tier) => game.debugSpawn(id, n, tier),
  give: (id) => game.debugGive(id),
  time: (t) => game.debugTime(t),
  god: () => game.debugGod(),
  killAll: () => game.debugKillAll(),
  state: () => game.G.state,
  stats: () => game.G.stats,
  G: () => game.G,
  gamepad: () => gp.state,
  view: (i) => toggleView(i),
  cardMode: (m) => game.setCardMode(m),
  openPicker: () => game.openBuffPicker(),
  power: () => game.debugPower(),
  models: () => enemyModelStats(),
  biome: (id) => game.debugBiome(id),   // 调试切换生态区舞台: wasteland/lava/crystal/industrial/hive
  sweep: () => game.debugSweep(),       // 立即触发一次集群掠过事件
  dash: () => game.requestDash(),
  dashInfo: () => game.debugDash(),
  step: (dt) => game.update(dt || 0.016),   // 调试: 手动推进一帧游戏逻辑 (无渲染)
};
