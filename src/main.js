// ============================================================
// main.js — 引导: 装配系统 / 输入(键盘+手柄) / 主循环 / 菜单
// ============================================================
import { createWorld } from './world.js';
import { createFX } from './fx.js';
import { createTank } from './tankModel.js';
import { createEnemySystem } from './enemies.js';
import { createProjectiles } from './projectiles.js';
import { createWeapons } from './weapons.js';
import { createPickups } from './pickups.js';
import { createUI } from './ui.js';
import { createGame } from './game.js';
import { createGamepad } from './gamepad.js';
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
    fx.lightning({ x: cx, y: 2.4, z: cz }, { x: cx + Math.cos(a0) * range, y: 1.2, z: cz + Math.sin(a0) * range }, 0xff3a6a, 0.1);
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
  if (btn === 9) { togglePause(); return; }        // ✕ Start = 暂停
  if (btn === 8) { const m = toggleMute(); ui.toastBig(m ? '静音' : '声音开启', '', 700); return; } // ☰ Select = 静音
  if (st === 'levelup') {
    if (btn === 0) pickCard(0);        // A = 卡1
    else if (btn === 1) pickCard(1);   // B = 卡2
    else if (btn === 2) pickCard(2);   // X = 卡3
    else if (btn === 3) reroll();      // Y = 重抽
    return;
  }
  if (btn === 3) { toggleView(); return; } // Y / △ = 切换视角
  if (btn === 0) { // A = 确认
    if (st === 'menu' || st === 'over' || st === 'paused') {
      if (st === 'paused') togglePause(); else restart();
    }
  }
}

// 切换视角 (战术斜视 <-> 垂直俯视)
function toggleView(force) {
  const st = game.G.state;
  if (st === 'levelup') return;
  const v = world.toggleView(force);
  ui.setViewMode(v.index);
  if (st === 'playing') ui.toastBig(v.name, v.sub, 900);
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
  else if (st === 'paused' && !force) game.setState('playing');
}
function restart() {
  ui.hideGameover();
  ui.hidePause();
  game.start();
}

window.addEventListener('blur', () => {
  keyState.up = keyState.down = keyState.left = keyState.right = false;
  if (game.G.state === 'playing') togglePause(true);
});

// 手柄提示随连接状态切换
function refreshHints() {
  ui.updateControlHints(gp.state.connected);
}
ui.setUpgradesGetter((id) => game.G.upgrades.get(id) || 0);
ui.setViewMode(world.getView().index);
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
document.getElementById('btn-restart').addEventListener('click', restart);
document.getElementById('btn-resume').addEventListener('click', () => togglePause());
document.getElementById('btn-restart-pause').addEventListener('click', restart);
document.getElementById('btn-pause').addEventListener('click', () => togglePause());
const btnView = document.getElementById('btn-view');
if (btnView) btnView.addEventListener('click', () => { resumeAudio(); toggleView(); });

// ---------------- 主循环 ----------------
let last = performance.now() / 1000;
let hintTick = 0;

function applyControls() {
  const s = gp.state;
  game.setInput('left', keyState.left || s.moveX < -0.15);
  game.setInput('right', keyState.right || s.moveX > 0.15);
  game.setInput('up', keyState.up || s.moveY < -0.15);
  game.setInput('down', keyState.down || s.moveY > 0.15);
  for (const btn in s.pressed) {
    if (s.pressed[btn]) onGamepadButton(Number(btn));
  }
}

function loop() {
  requestAnimationFrame(loop);
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, now - last);
  last = now;

  gp.poll();
  applyControls();

  game.update(dt);
  fx.update(dt * (game.G.state === 'levelup' ? 0.4 : 1), now);
  world.update(dt, now, game.G.player.pos);
  world.render();

  hintTick += dt;
  if (hintTick > 2) { hintTick = 0; refreshHints(); }
}

function checkTank() {
  if (tank.ready) {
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
  power: () => game.debugPower(),
};
