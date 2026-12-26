// Keyboard, mouse (pointer lock) and touch controls, all read the same way by the game.
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyE: 'use', KeyF: 'use', Enter: 'use', KeyM: 'map', Tab: 'map',
  Escape: 'pause', KeyP: 'pause', KeyH: 'horn', KeyC: 'cam', KeyQ: 'lookback',
};

export function createInput(root, canvas) {
  const down = new Set(), pressed = new Set();
  const look = { x: 0, y: 0 };
  const touch = { active: false, mx: 0, my: 0, mag: 0 };
  const isTouch = matchMedia('(pointer: coarse)').matches;
  let enabled = false, sens = 1, invert = false, locked = false, onUnlock = null;

  const press = n => { if (!down.has(n)) pressed.add(n); down.add(n); };
  const release = n => down.delete(n);

  addEventListener('keydown', e => {
    const n = KEYS[e.code];
    if (!n || e.target.closest?.('input, select, textarea')) return;
    if (n === 'pause' || enabled) e.preventDefault();
    if (e.repeat || !enabled) return;
    press(n);
  });
  addEventListener('keyup', e => { const n = KEYS[e.code]; if (n) release(n); });
  addEventListener('blur', () => { down.clear(); touch.active = false; touch.mx = touch.my = touch.mag = 0; });

  // mouse look: pointer lock when allowed, otherwise drag with the button held
  let dragging = false;
  canvas.addEventListener('mousedown', e => {
    if (!enabled) return;
    if (!locked && !isTouch && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* not allowed here */ } }
    dragging = true;
  });
  addEventListener('mouseup', () => { dragging = false; });
  addEventListener('mousemove', e => {
    if (!enabled) return;
    if (locked || dragging) { look.x += e.movementX * sens; look.y += e.movementY * sens * (invert ? -1 : 1); }
  });
  document.addEventListener('pointerlockchange', () => {
    const was = locked;
    locked = document.pointerLockElement === canvas;
    if (was && !locked && onUnlock) onUnlock();
  });

  // touch: a stick on the left half, look on the right half, plus buttons
  const ui = root.querySelector('#touch');
  const stick = ui.querySelector('.stick'), knob = ui.querySelector('.knob');
  let stickId = null, lookId = null, sx = 0, sy = 0, lx = 0, ly = 0;
  const R = 52;
  function stickMove(x, y) {
    let dx = x - sx, dy = y - sy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    touch.mx = dx / R; touch.my = -dy / R; touch.mag = Math.min(1, d / R);
  }
  ui.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && !isTouch) return;
    const b = e.target.closest('[data-k]');
    if (b) {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      b.classList.add('down');
      press(b.dataset.k);
      navigator.vibrate?.(6);
      const up = () => { b.classList.remove('down'); release(b.dataset.k); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      return;
    }
    if (e.clientX < innerWidth * 0.45 && stickId === null) {
      stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
      stick.style.left = sx + 'px'; stick.style.top = sy + 'px';
      stick.classList.add('on');
      stickMove(sx, sy);
      touch.active = true;
    } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
    ui.setPointerCapture?.(e.pointerId);
  });
  ui.addEventListener('pointermove', e => {
    if (e.pointerId === stickId) stickMove(e.clientX, e.clientY);
    else if (e.pointerId === lookId) {
      look.x += (e.clientX - lx) * 2.2 * sens;
      look.y += (e.clientY - ly) * 2.2 * sens * (invert ? -1 : 1);
      lx = e.clientX; ly = e.clientY;
    }
  });
  const end = e => {
    if (e.pointerId === stickId) { stickId = null; stick.classList.remove('on'); knob.style.transform = ''; touch.mx = touch.my = touch.mag = 0; touch.active = false; }
    if (e.pointerId === lookId) lookId = null;
  };
  ui.addEventListener('pointerup', end);
  ui.addEventListener('pointercancel', end);

  return {
    isTouch,
    get locked() { return locked; },
    set onUnlock(f) { onUnlock = f; },
    enable(on) {
      enabled = on;
      if (!on) { down.clear(); pressed.clear(); look.x = look.y = 0; if (locked) document.exitPointerLock?.(); }
    },
    lock() { if (!isTouch && canvas.requestPointerLock && !locked) { try { const p = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* ignore */ } } },
    setSettings(s) { sens = s.sens ?? 1; invert = !!s.invert; },
    // movement: x is right, y is forward, each from -1 to 1
    move() {
      let x = (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0), y = (down.has('up') ? 1 : 0) - (down.has('down') ? 1 : 0);
      if (touch.active) { x = touch.mx; y = touch.my; }
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      return { x, y, mag: touch.active ? touch.mag : Math.min(1, l) };
    },
    down: n => down.has(n),
    pressed: n => pressed.has(n),
    takeLook() { const r = { x: look.x, y: look.y }; look.x = look.y = 0; return r; },
    endFrame() { pressed.clear(); },
    press, release,
  };
}
