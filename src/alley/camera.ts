import * as T from "three";
import { center } from "./layout";
import { carStation } from "./props";
export function walking(canvas: HTMLCanvasElement) {
  const camera = new T.PerspectiveCamera(68, 1, 0.042, 155);
  let heading = -0.025,
    pitch = 0.042,
    s = -1.05,
    x = -0.12,
    dx = 0,
    ds = 0,
    phase = 0,
    gait = 0;
  // Four starting points for comparing the wet pavement and mixed lighting.
  function jump(index: number) {
    const pose = [
      [-1.05, -0.12, -0.025, 0.042],
      [6.4, 0.34, -0.075, -0.11],
      [18.4, -0.53, -0.29, -0.094],
      [32, -0.45, -0.347, 0.03],
    ][index];
    if (!pose) return;
    s = pose[0];
    x = center(s) + pose[1];
    heading = pose[2];
    pitch = pose[3];
    dx = ds = gait = phase = 0;
  }
  jump(Number(location.hash.slice(1)) - 1);
  window.addEventListener("hashchange", () => jump(Number(location.hash.slice(1)) - 1));
  const keys = new Set<string>(),
    stick = new T.Vector2(),
    start = new T.Vector2();
  const pad = document.querySelector<HTMLElement>("#pad")!,
    help = document.querySelector<HTMLElement>("#help")!;
  const touch = matchMedia("(pointer:coarse)").matches;
  help.textContent = touch ? "左で歩く　・　右をスワイプして見回す" : "W A S D で歩く　・　ドラッグで見回す　・　F 全画面";
  let look = -1,
    move = -1,
    px = 0,
    py = 0;
  const hide = () => (help.style.opacity = "0");
  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    hide();
    if (e.code === "KeyF" && !e.repeat) {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    }
    if (e.code === "KeyH") help.style.opacity = "1";
    if (e.code === "Home") jump(0);
    if (e.code.startsWith("Digit")) jump(+e.key - 1);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  canvas.onpointerdown = (e) => {
    look = e.pointerId;
    px = e.clientX;
    py = e.clientY;
    canvas.setPointerCapture(look);
    hide();
  };
  canvas.onpointermove = (e) => {
    if (e.pointerId !== look) return;
    heading -= (e.clientX - px) * 0.004;
    pitch = T.MathUtils.clamp(pitch - (e.clientY - py) * 0.004, -1.26, 1.45);
    px = e.clientX;
    py = e.clientY;
  };
  pad.onpointerdown = (e) => {
    move = e.pointerId;
    pad.setPointerCapture(move);
    start.set(e.clientX, e.clientY);
    hide();
  };
  pad.onpointermove = (e) => {
    if (e.pointerId !== move) return;
    stick
      .set(e.clientX, e.clientY)
      .sub(start)
      .multiplyScalar(1 / 35)
      .clampLength(0, 1);
    pad.firstElementChild!.setAttribute("style", "transform:translate(" + stick.x * 32 + "px," + stick.y * 32 + "px)");
  };
  function reset() {
    move = -1;
    stick.set(0, 0);
    pad.firstElementChild!.removeAttribute("style");
  }
  window.onpointerup = window.onpointercancel = (e) => {
    if (e.pointerId === move) reset();
    if (e.pointerId === look) look = -1;
  };
  window.onblur = () => {
    keys.clear();
    reset();
    look = -1;
  };
  function step(dt: number) {
    const k = (a: string) => Number(keys.has(a));
    heading += (k("ArrowLeft") - k("ArrowRight")) * dt * 1.45;
    pitch = T.MathUtils.clamp(pitch + (k("ArrowUp") - k("ArrowDown")) * dt, -1.26, 1.45);
    const v = new T.Vector2(k("KeyD") - k("KeyA") + stick.x, k("KeyW") - k("KeyS") - stick.y)
      .clampLength(0, 1)
      .multiplyScalar(k("ShiftLeft") ? 2.7 : 1.64);
    dx = T.MathUtils.damp(dx, v.x * Math.cos(heading) - v.y * Math.sin(heading), 12, dt);
    ds = T.MathUtils.damp(ds, v.y * Math.cos(heading) + v.x * Math.sin(heading), 12, dt);
    const os = s,
      ox = x;
    s = T.MathUtils.clamp(s + ds * dt, -11, 45);
    const fits = (a: number, b: number) => Math.abs(b - carStation) > 2.03 || Math.abs(a - center(b) - 0.45) > 1.09;
    if (!fits(x, s)) s = os;
    const edge = center(s);
    x = T.MathUtils.clamp(x + dx * dt, edge - 1.88, edge + 1.88);
    if (!fits(x, s)) x = ox;
    const d = Math.hypot(x - ox, s - os);
    phase += d * 4.1;
    gait = T.MathUtils.damp(gait, Math.min(1, (d / Math.max(0.0001, dt)) * 0.8), 9, dt);
    camera.position.set(x + 0.023 * Math.sin(phase) * gait, 1.54 + 0.022 * Math.sin(2 * phase) * gait, -s);
    camera.rotation.set(
      pitch + gait * 0.003 * Math.cos(phase * 2),
      heading + 0.003 * gait * Math.sin(phase),
      0.006 * gait * Math.cos(phase),
      "YXZ",
    );
    camera.updateMatrixWorld();
  }
  return { camera, step };
}
