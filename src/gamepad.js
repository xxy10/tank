// ============================================================
// gamepad.js — 手柄轮询: 左摇杆移动 + 按键边沿检测
// ============================================================
const DEAD = 0.16;

export function createGamepad() {
  const state = {
    connected: false,
    name: '',
    moveX: 0, moveY: 0,
    prevButtons: [],
    pressed: {},   // 本帧刚按下
    held: {},      // 持续按住
  };

  function poll() {
    let gp = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) { if (p) { gp = p; break; } }
    } catch (e) { gp = null; }
    if (!gp) {
      state.connected = false;
      state.moveX = 0; state.moveY = 0;
      state.pressed = {};
      return;
    }
    state.connected = true;
    state.name = gp.id;

    // 左摇杆 (带死区)
    let x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    if (Math.abs(x) < DEAD) x = 0;
    if (Math.abs(y) < DEAD) y = 0;

    // 十字键兜底 (摇杆归零时)
    if (x === 0 && y === 0) {
      const b = gp.buttons;
      if (b[14] && b[14].pressed) x -= 1;
      if (b[15] && b[15].pressed) x += 1;
      if (b[12] && b[12].pressed) y -= 1; // 十字键上 = 摇杆上 (-1)
      if (b[13] && b[13].pressed) y += 1; // 十字键下 = 摇杆下 (+1)
    }
    state.moveX = x;
    state.moveY = y;

    // 按键边沿检测
    state.pressed = {};
    state.held = {};
    const bs = gp.buttons;
    for (let i = 0; i < bs.length; i++) {
      const down = !!bs[i].pressed;
      state.held[i] = down;
      if (down && !state.prevButtons[i]) state.pressed[i] = true;
    }
    state.prevButtons = bs.map((b) => !!b.pressed);
  }

  return { poll, state };
}
