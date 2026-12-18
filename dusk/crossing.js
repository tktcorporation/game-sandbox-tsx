// Compositor-only motion. Input and settlement never wait for this timeline.
export function crossing(root, host, play) {
  const sky = root.querySelector(".mist");
  const quiet = () => !!root.closest(".still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  let last = -Infinity;
  const running = new Set();
  function clear() {
    for (const a of running) a.cancel();
    running.clear();
  }
  function move(node, frames, duration, delay = 0, easing = "cubic-bezier(.19,.71,.24,1)") {
    const a = node.animate(frames, { duration, delay, fill: "backwards", easing });
    running.add(a);
  }
  function arrive(first) {
    clear();
    const now = performance.now();
    const fast = now - last < 180;
    last = now;
    if (quiet()) {
      if (!fast && !first) play?.("click");
      return;
    }
    const time = fast ? 195 : first ? 690 : 460;
    if (!fast) play?.(first ? "rise" : "pass");
    // Let the street show through only while leaving the garage. After
    // that the view stays at altitude, including interrupted transitions.
    if (first) move(host, [{ opacity: 0 }, { opacity: 1 }], 52, 104, "linear");
    move(
      host,
      [
        { transform: first ? "translateY(4%) scale(1.42)" : "translateX(8%) scale(1.19)" },
        { transform: "none" },
      ],
      time,
      first ? 100 : 0,
    );
    const [high, low, lock] = sky.children;
    for (const [layer, top] of [
      [high, true],
      [low, false],
    ]) {
      const y = top ? -1 : 1;
      const x = first ? (top ? 5 : -5) : top ? -12 : -27;
      const ceiling = { transform: `translate(0,${-y * 19}%)`, opacity: fast ? 0.58 : 1 };
      // Fly through the densest part before revealing the next rooftop.
      move(
        layer,
        [
          ...(first ? [{ transform: `translate(0,${y * 56}%)`, opacity: 0.28 }] : []),
          { ...ceiling, offset: first ? 0.2 : 0, easing: "cubic-bezier(.32,.63,.51,1)" },
          { transform: `translate(${x * 0.68}%,${y * 30}%)`, opacity: fast ? 0.16 : 0.81, offset: 0.66 },
          { transform: `translate(${x}%,${y * 73}%)`, opacity: 0 },
        ],
        time * (top ? 1 : 0.9),
        0,
        "linear",
      );
    }
    move(
      lock,
      [
        { transform: "scale(2.2)", opacity: 0 },
        { transform: "scale(1)", opacity: 1, offset: 0.45 },
        { transform: "scale(1.08)", opacity: 0 },
      ],
      time * 0.62,
      time * 0.53,
    );
    move(
      root.querySelector(".match-caption"),
      [
        { transform: "translateX(14px)", opacity: 0.7 },
        { transform: "none", opacity: 1 },
      ],
      Math.min(time, 245),
    );
  }
  return { arrive, clear };
}
