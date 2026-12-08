/*
 * Touch controls for phones and tablets, held in landscape. The left half is a
 * floating stick that appears where the thumb lands; the right half turns the
 * view; buttons sit under the right thumb. A fire button also turns the view
 * while held, so aiming and shooting take one thumb.
 */

export interface TouchSink {
  /** Stick vector: x right, z forward, each -1..1. */
  move: { x: number; z: number };
  look(dx: number, dy: number): void;
  /** One-shot action, like a key press (`Space`, `KeyR`, ...). */
  press(code: string): void;
  /** Held action, like a held key (`KeyC`). */
  hold(code: string, on: boolean): void;
  fire(on: boolean): void;
  toggleAds(): void;
  /** Open or close the island map. */
  map(): void;
  /** Show the bag while held. */
  peek(on: boolean): void;
}

const STICK_RADIUS = 56;

/** A field the player types in, where selecting text is still wanted. */
const editable = (t: EventTarget | null) => {
  const el = t instanceof Element ? t : t instanceof Node ? t.parentElement : null;
  return !!el?.closest("input, textarea, [contenteditable]");
};

/**
 * Keeps the browser's own page gestures out of play. iOS Safari ignores
 * `user-scalable=no` and still zooms on a pinch, so its gesture events are
 * cancelled here; `touch-action` in the stylesheet covers double-tap zoom and
 * the other browsers. A long press or a drag over the page's text would start
 * selecting it (the stylesheet's `user-select: none` is the first guard,
 * `selectstart` the second), and a drag of selected text or a picture starts
 * the browser's drag and drop, which swallows the mouse's release and leaves
 * the button held: neither starts.
 */
export function blockPageGestures() {
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });
  document.addEventListener("selectstart", (e) => editable(e.target) || e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());
}

/**
 * Sets up the touch controls. What it returns lets every finger go at once (the
 * stick back to the middle, nothing held), for a screen that takes the controls
 * away mid-press; the page's losing focus or going hidden does the same by itself.
 */
export function setupTouch(sink: TouchSink): { release(): void } {
  const $ = (id: string) => document.getElementById(id)!;
  const root = $("touch");
  const stickBase = $("t-stick-base");
  const stickKnob = $("t-stick-knob");
  const zoneMove = $("t-zone-move");
  const zoneLook = $("t-zone-look");

  // Each finger is tracked by pointer id with its role.
  const fingers = new Map<number, { role: "move" | "look" | "fire"; x: number; y: number; ox: number; oy: number }>();

  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };

  zoneMove.addEventListener("pointerdown", (e) => {
    stop(e);
    zoneMove.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { role: "move", x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
    stickBase.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`;
    stickKnob.style.transform = "translate(-50%, -50%)";
  });
  zoneLook.addEventListener("pointerdown", (e) => {
    stop(e);
    zoneLook.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { role: "look", x: e.clientX, y: e.clientY, ox: 0, oy: 0 });
  });

  // Holding a control must not start the browser's own long press (selecting the
  // buttons' text, its loupe or callout), which takes the finger from the game.
  root.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });

  const onMove = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    // A pointer with nothing pressed lifted where the page did not hear it.
    if (e.buttons === 0) return up(e.pointerId);
    e.preventDefault();
    if (f.role === "move") {
      let dx = e.clientX - f.ox;
      let dy = e.clientY - f.oy;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx *= STICK_RADIUS / len;
        dy *= STICK_RADIUS / len;
      }
      stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      sink.move.x = dx / STICK_RADIUS;
      sink.move.z = -dy / STICK_RADIUS;
    } else {
      sink.look(e.clientX - f.x, e.clientY - f.y);
    }
    f.x = e.clientX;
    f.y = e.clientY;
  };
  function up(id: number) {
    const f = fingers.get(id);
    if (!f) return;
    fingers.delete(id);
    if (f.role === "move") {
      sink.move.x = sink.move.z = 0;
      stickBase.style.display = "none";
    }
    if (f.role === "fire" && ![...fingers.values()].some((o) => o.role === "fire")) sink.fire(false);
  }
  root.addEventListener("pointermove", onMove);
  // A capture lost without its pointerup (the element hidden or taken away mid-press) ends the press too.
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) root.addEventListener(type, (e) => up((e as PointerEvent).pointerId));

  /** What a button lets go of when its finger lifts; for the latch (`ads`) nothing. */
  const releases: (() => void)[] = [];

  for (const btn of Array.from(root.querySelectorAll<HTMLElement>("[data-act]"))) {
    const act = btn.dataset.act!;
    btn.addEventListener("pointerdown", (e) => {
      stop(e);
      btn.setPointerCapture(e.pointerId);
      btn.classList.add("down");
      switch (act) {
        case "fire":
          fingers.set(e.pointerId, { role: "fire", x: e.clientX, y: e.clientY, ox: 0, oy: 0 });
          sink.fire(true);
          break;
        case "crouch":
          sink.hold("KeyC", true);
          break;
        case "ads":
          sink.toggleAds();
          break;
        case "map":
          sink.map();
          break;
        case "bag":
          sink.peek(true);
          break;
        default:
          sink.press(act);
      }
    });
    const release = () => {
      btn.classList.remove("down");
      if (act === "crouch") sink.hold("KeyC", false);
      if (act === "bag") sink.peek(false);
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) btn.addEventListener(type, release);
    if (act !== "ads") releases.push(release);
  }

  // Tapping a weapon card selects it (a page without the cards, as KEEP's, has none).
  for (const i of [0, 1]) {
    document.getElementById(`slot-${i}`)?.addEventListener("pointerdown", (e) => {
      stop(e);
      sink.press(`Digit${i + 1}`);
    });
  }

  /** Lets every finger go: the stick to the middle, the fire, crouch and bag let go. */
  const release = () => {
    for (const id of [...fingers.keys()]) up(id);
    for (const r of releases) r();
  };
  addEventListener("blur", release);
  addEventListener("pagehide", release);
  document.addEventListener("visibilitychange", () => document.hidden && release());
  return { release };
}
