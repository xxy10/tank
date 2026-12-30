// ============================================================
// touch.js — 触屏虚拟摇杆 (手机端, 模拟量)
// 武器全自动索敌开火, 触屏唯一必需的操作是移动:
// 按住游戏画布任意位置浮现摇杆, 360° 模拟量输出 (方向 + 力度),
// 松开消失; 拖到行程尽头保持满速, 不会中途丢失。
// HUD 按钮 / 菜单 / 强化卡均为 DOM 点击, 触屏原生可用。
// ============================================================

const KNOB_TRAVEL = 64;      // 摇杆头行程半径 (px)
const DEAD_ZONE = 14;       // 死区 (px)
const SMOOTH = 0.55;         // 输出轴平滑系数 (0~1, 越大越跟手)

export function initTouch({ setAxis, onTouch } = {}) {
  const isTouchDevice = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  if (!isTouchDevice) return { enabled: false };
  const canvas = document.getElementById('game');
  if (!canvas || typeof setAxis !== 'function') return { enabled: false };

  // 标记触屏设备: CSS 据此隐藏键鼠提示条等
  document.body.classList.add('touch');
  canvas.style.touchAction = 'none';
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // 摇杆 DOM: 底盘 156px + 摇杆头 68px, 全部内联样式, 不改动全局 CSS
  const base = document.createElement('div');
  Object.assign(base.style, {
    position: 'fixed', width: '156px', height: '156px', margin: '-78px 0 0 -78px',
    borderRadius: '50%', pointerEvents: 'none', display: 'none', zIndex: '60',
    border: '2px solid rgba(90, 225, 255, 0.4)',
    background: 'radial-gradient(circle, rgba(20, 70, 110, 0.22) 38%, rgba(10, 20, 35, 0.5))',
    boxShadow: '0 0 26px rgba(40, 196, 255, 0.18) inset, 0 0 16px rgba(40, 196, 255, 0.12)',
  });
  // 底盘中心点提示
  const dot = document.createElement('div');
  Object.assign(dot.style, {
    position: 'absolute', left: '50%', top: '50%', width: '10px', height: '10px',
    margin: '-5px 0 0 -5px', borderRadius: '50%',
    background: 'rgba(120, 235, 255, 0.35)',
  });
  base.appendChild(dot);
  const knob = document.createElement('div');
  Object.assign(knob.style, {
    position: 'fixed', width: '68px', height: '68px', margin: '-34px 0 0 -34px',
    borderRadius: '50%', pointerEvents: 'none', display: 'none', zIndex: '61',
    background: 'radial-gradient(circle, rgba(140, 240, 255, 0.92) 8%, rgba(45, 150, 205, 0.55) 72%)',
    boxShadow: '0 0 22px rgba(90, 225, 255, 0.5)',
  });
  document.body.appendChild(base);
  document.body.appendChild(knob);

  let pid = null;             // 摇杆指针的 pointerId
  let ox = 0, oy = 0;         // 摇杆锚点
  let outX = 0, outY = 0;      // 平滑后的输出轴 (-1..1)

  function show(x, y) {
    ox = x; oy = y;
    base.style.left = knob.style.left = `${x}px`;
    base.style.top = knob.style.top = `${y}px`;
    base.style.display = knob.style.display = 'block';
  }

  function hide() {
    base.style.display = knob.style.display = 'none';
    outX = 0; outY = 0;
    setAxis(0, 0);
  }

  function move(tx, ty) {
    const dx = tx - ox, dy = ty - oy;
    const dist = Math.hypot(dx, dy);
    if (dist <= DEAD_ZONE) {
      outX += (0 - outX) * SMOOTH;
      outY += (0 - outY) * SMOOTH;
    } else {
      // 死区外线性映射力度: (dist-DEAD)/(TRAVEL-DEAD), 封顶 1
      const mag = Math.min(1, (dist - DEAD_ZONE) / (KNOB_TRAVEL - DEAD_ZONE));
      const nx = dx / dist, ny = dy / dist;
      outX += (nx * mag - outX) * SMOOTH;
      outY += (ny * mag - outY) * SMOOTH;
    }
    setAxis(outX, outY);
    // 摇杆头视觉: 钳制在行程内
    const vd = Math.min(dist, KNOB_TRAVEL);
    const vx = dist > 1e-4 ? (dx / dist) * vd : 0;
    const vy = dist > 1e-4 ? (dy / dist) * vd : 0;
    knob.style.left = `${ox + vx}px`;
    knob.style.top = `${oy + vy}px`;
  }

  // Pointer 事件 + 指针捕获: 即使手指滑出画布也能持续跟踪, 不会中途丢事件
  canvas.addEventListener('pointerdown', (e) => {
    if (pid !== null || e.pointerType === 'mouse') return;  // 鼠标点击不触发摇杆
    pid = e.pointerId;
    try { canvas.setPointerCapture(pid); } catch (err) { /* 部分浏览器忽略 */ }
    e.preventDefault();
    if (typeof onTouch === 'function') onTouch();
    show(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    move(e.clientX, e.clientY);
  });
  const release = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    hide();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  window.addEventListener('blur', () => { if (pid !== null) { pid = null; hide(); } });

  return { enabled: true };
}
