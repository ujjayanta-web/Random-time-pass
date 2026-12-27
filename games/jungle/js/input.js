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
  addEventListener('blur', () => { down.clear(); resetTouch(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { down.clear(); resetTouch(); } });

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

  // touch: a stick on the left side, look on the right side, plus buttons
  const ui = root.querySelector('#touch');
  const stick = ui.querySelector('.stick'), knob = ui.querySelector('.knob');
  let stickId = null, lookId = null, sx = 0, sy = 0, lx = 0, ly = 0;
  const held = new Map();   // finger (pointer id) -> the button it is holding
  const R = 52;
  function stickMove(x, y) {
    let dx = x - sx, dy = y - sy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    touch.mx = dx / R; touch.my = -dy / R; touch.mag = Math.min(1, d / R);
  }
  function stickEnd() {
    stickId = null; stick.classList.remove('on'); knob.style.transform = '';
    touch.mx = touch.my = touch.mag = 0; touch.active = false;
  }
  function buttonUp(id) {
    const b = held.get(id);
    if (!b) return;
    held.delete(id);
    if (![...held.values()].includes(b)) { b.classList.remove('down'); release(b.dataset.k); }
  }
  // forget every finger: the phone can take touches away (a notification, switching apps, a system swipe)
  // without the lift ever reaching the page, and a finger the game still thinks is down blocks the controls
  function resetTouch() {
    stickEnd(); lookId = null;
    for (const id of [...held.keys()]) buttonUp(id);
  }
  const capture = (el, id) => { try { el.setPointerCapture(id); } catch { /* the pointer is already gone */ } };
  ui.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && !isTouch) return;
    e.preventDefault();
    const b = e.target.closest('[data-k]');
    if (b) {
      capture(b, e.pointerId);
      held.set(e.pointerId, b);
      b.classList.add('down');
      press(b.dataset.k);
      navigator.vibrate?.(6);
      return;
    }
    // a new thumb on the left always takes the stick, and one on the right always takes the camera,
    // even if the game missed the lift of the finger that had it before
    if (e.clientX < innerWidth * 0.45) {
      stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
      stick.style.left = sx + 'px'; stick.style.top = sy + 'px';
      stick.classList.add('on');
      stickMove(sx, sy);
      touch.active = true;
    } else { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
    capture(ui, e.pointerId);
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
    if (e.pointerId === stickId) stickEnd();
    if (e.pointerId === lookId) lookId = null;
    buttonUp(e.pointerId);
  };
  ui.addEventListener('pointerup', end);
  ui.addEventListener('pointercancel', end);
  // losing the capture (the touch layer hidden, the browser taking over) also ends that finger
  ui.addEventListener('lostpointercapture', e => { if (e.target === ui || held.get(e.pointerId) === e.target) end(e); });
  // when no finger is left on the screen, nothing can still be held
  const noFingers = e => { if (!e.touches || e.touches.length === 0) resetTouch(); };
  document.addEventListener('touchend', noFingers);
  document.addEventListener('touchcancel', noFingers);

  // keep the browser from zooming the page: two thumbs on the controls look like a pinch to it, and a page
  // zoomed in a menu could not be zoomed back out once the game's touch layer covers the screen
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => {
    // one finger may still scroll a menu; anything else is the game's
    if (e.touches.length > 1 || !e.target.closest?.('#menu')) e.preventDefault();
  }, { passive: false });
  let lastTap = 0;
  document.addEventListener('touchend', e => {
    // a quick second tap would zoom on some phones; let buttons and links still take it as a tap
    const now = performance.now();
    if (now - lastTap < 320 && e.touches.length === 0 && !e.target.closest?.('button, a, input, label')) e.preventDefault();
    lastTap = now;
  }, { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault());

  return {
    isTouch,
    get locked() { return locked; },
    set onUnlock(f) { onUnlock = f; },
    enable(on) {
      enabled = on;
      resetTouch();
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
