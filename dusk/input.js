export function input(el, active, pause, settings) {
  const held = new Set(),
    pending = new Set();
  const keys = {},
    map = (e) => settings.bind?.[e.code] || e.code;
  // Keep a short tap visible for at least one fixed step, including after a slow render.
  function press(code) {
    held.add(code);
    pending.add(code);
    keys[code] = true;
  }
  function release(code) {
    held.delete(code);
    if (!pending.has(code)) keys[code] = false;
  }
  function consumed() {
    for (const code of pending) if (!held.has(code)) keys[code] = false;
    pending.clear();
  }
  let acquired = false;
  function clear() {
    acquired = false;
    held.clear();
    pending.clear();
    for (const k in keys) delete keys[k];
  }
  addEventListener("keydown", (e) => {
    if (!active()) return;
    e.preventDefault();
    if (e.code === "Escape") pause();
    else if (!e.repeat) press(map(e));
  });
  addEventListener("keyup", (e) => release(map(e)));
  addEventListener("blur", () => {
    clear();
    if (active()) pause();
  });
  el.oncontextmenu = (e) => e.preventDefault();
  el.onmousedown = (e) => {
    if (active() && (e.button === 0 || e.button === 2)) {
      press(e.button === 2 ? "Aim" : "Fire");
      if (!document.pointerLockElement) lock();
    }
  };
  addEventListener("mouseup", (e) => {
    if (e.button === 0 || e.button === 2) release(e.button === 2 ? "Aim" : "Fire");
  });
  function look(dx, dy) {
    const p = active();
    if (!p) return;
    const s = 0.002 * settings.sens * (1 - p.ads * (1 - settings.aim));
    if (Math.hypot(dx, dy) * s > 0.012) p.manualLook = 0.1;
    p.yaw -= dx * s;
    p.pitch = Math.min(1.53, Math.max(-1.53, p.pitch - dy * s * (settings.invert ? -1 : 1)));
  }
  addEventListener("mousemove", (e) => {
    if (document.pointerLockElement || e.buttons) look(e.movementX, e.movementY);
  });
  document.addEventListener("pointerlockchange", () => {
    // An unlock queued by the previous pause may arrive after resume.
    // Only lose a lock that this run actually acquired.
    const lost = acquired && !document.pointerLockElement;
    acquired = document.pointerLockElement === el && !!active();
    if (lost && active()) pause();
  });
  function lock() {
    if (!matchMedia("(pointer:coarse)").matches) el.requestPointerLock?.()?.catch(() => {});
  }
  return { keys, lock, clear, look, consumed, press, release };
}
