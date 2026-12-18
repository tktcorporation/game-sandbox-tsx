// Real menu components; substitutes only local opponents, navigation and the server.
// Low DPR keeps SwiftShader work bounded. FPS gameplay and hardware performance are outside this test.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  server: { host: "127.0.0.1", port: 3928, hmr: false, watch: null },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    hasTouch: true,
    deviceScaleFactor: 0.25,
    viewport: { width: 844, height: 390 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.route("**/test-candidates", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0} #ui{position:fixed;inset:0}</style><main id="ui"></main>',
    }),
  );
  await page.goto(new URL("test-candidates", server.resolvedUrls.local[0]).href);
  await page.evaluate(async () => {
    await import("/shell.css");
    const { rivals } = await import("/rivals.js"),
      { districts } = await import("/districts.js"),
      { workshop } = await import("/workshop.js");
    const gl = WebGL2RenderingContext.prototype;
    const contexts = new WeakSet();
    window.count = { contexts: 0 };
    for (const kind of ["Program", "Texture", "Buffer", "VertexArray", "Framebuffer"]) {
      count[kind] = 0;
      for (const prefix of ["create", "delete"]) {
        const key = prefix + kind,
          method = gl[key];
        gl[key] = function (...args) {
          if (!contexts.has(this)) {
            contexts.add(this);
            count.contexts++;
          }
          const result = method.apply(this, args);
          if (prefix === "create" ? result : args[0]) count[kind] += prefix === "create" ? 1 : -1;
          return result;
        };
      }
    }
    const profile = { attack: 1000, defense: 1000, battles: 5, defenses: 0, trophies: 20, credits: 325 };
    const targets = [
      { id: "abc123", name: "区画 abc123", version: 1, rating: 1101, specs: districts[4].specs },
      ...districts,
    ];
    const db = { records: [], settings: { reduced: false } };
    const ui = document.querySelector("#ui");
    window.session = {};
    let dispose;
    const clear = () => {
      dispose?.();
      dispose = null;
      ui.replaceChildren();
    };
    const candidates = () => {
      clear();
      dispose = rivals(ui, db, targets, profile, {
        session,
        home: clear,
        start: choose,
        train,
      });
    };
    function choose(target) {
      window.chosen = target.id || target.key;
      clear();
      ui.innerHTML = "<button data-cmd=back>戻る</button>";
      ui.firstElementChild.onclick = candidates;
    }
    function train() {
      clear();
      workshop(ui, profile, { home: clear, go: candidates, units: clear, purchase: () => {} });
    }
    window.candidates = candidates;
    window.frame = () => new Promise((res) => requestAnimationFrame(res));
    window.check = () => {
      const { candidate } = session;
      const target = targets.find((t) => (t.id || t.key) === candidate);
      const qa = (q) => document.querySelector(q);
      if (
        !qa(".match [data-name]").textContent.includes(target.name) ||
        qa("[data-scout]").dataset.target !== candidate ||
        qa(".match").dataset.target !== candidate ||
        qa("[data-name]").dataset.target !== candidate
      )
        throw Error("mismatched selection");
      // The base is shown whole behind the list (a glance), never as something to inspect.
      if (!qa(".match-glance canvas") || qa(".match-glance [tabindex], .match-glance button"))
        throw Error("missing or interactive base glance");
      if (qa("[data-rival-unit], [data-pin], [data-preview], [data-compare], [data-roster], .match-hint"))
        throw Error("unexpected scouting controls");
      if (!qa("[data-source]").textContent.includes(target.id ? "公開" : "端末"))
        throw Error("wrong account");
      return candidate;
    };
    candidates();
  });
  for (const [width, height] of [
    [744, 390],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      await frame();
      await frame();
    });
    const fits = await page.evaluate(() =>
      [...document.querySelectorAll(".match-caption strong,.match-prize,[data-scout]")].every((n) => {
        const box = n.getBoundingClientRect();
        return (
          box.bottom <= innerHeight &&
          box.right <= innerWidth * 0.55 &&
          box.left >= 0 &&
          box.width > 0 &&
          box.top >= 0
        );
      }),
    );
    if (!fits)
      console.log(
        await page
          .locator("aside, .match-row, footer,[data-scout]")
          .evaluateAll((ns) => ns.map((n) => [n.className, n.getBoundingClientRect().toJSON()])),
      );
    assert(fits, "visible opponents with street visible " + width);
    assert.equal(await page.locator("[data-select]").count(),0);
    const first = await page.evaluate(() => check());
    await page.tap("[data-next]");
    const second = await page.evaluate(() => check());
    await page.tap("[data-next]");
    const third = await page.evaluate(() => check());
    assert.equal(new Set([first,second,third]).size,3);
    await page.tap("[data-next]");
    assert.equal(await page.evaluate(() => check()), first);
  }
  const result = await page.evaluate(async () => {
    // Calibrate input burst to a single second. Actual dispatch span is reported
    // separately because software rendering may stall the browser event loop.
    const times = [],
      start = performance.now(),
      canvas = document.querySelector("canvas"),
      camera = JSON.stringify(session.camera);
    const wait = (ms) => new Promise((res) => setTimeout(res, Math.max(0, ms)));
    for (let i = 0; i < 10; i++) {
      await wait(start + i * 100 - performance.now());
      const before = performance.now();
      document.activeElement.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
      times.push(performance.now() - before);
      check();
      if (document.querySelector("canvas") !== canvas || JSON.stringify(session.camera) !== camera)
        throw Error("camera or canvas moved");
    }
    return { times, elapsed: performance.now() - start, id: check() };
  });
  console.log("10 changes, synchronous JS (ms)", result);
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => window.chosen), undefined, "selection alone cannot deploy");
  const afterEnter = await page.evaluate(() => check());
  assert.notEqual(afterEnter, result.id);
  await page.locator("[data-scout]").press("Enter");
  assert.equal(await page.evaluate(() => window.chosen), afterEnter);
  await page.locator("[data-cmd=back]").press("Enter");
  assert.equal(await page.evaluate(() => check()), afterEnter);
  const cdp = await page.context().newCDPSession(page);
  const samples = [];
  async function sample(i) {
    // Each layout owns a different number of meshes. Compare like for like.
    await page.evaluate(async () => {
      for(let i=0; i<2 && check()!=="abc123"; i++) document.querySelector("[data-next]").click();
      if (check()!=="abc123") throw Error("missing public layout");
      await frame();
      await frame();
    });
    await cdp.send("HeapProfiler.collectGarbage");
    const memory = await cdp.send("Memory.getDOMCounters");
    const gpu = await page.evaluate(() => ({ ...count, canvas: document.querySelectorAll("canvas").length }));
    console.log(i, { ...memory, ...gpu });
    samples.push({ cycles: i, ...memory, ...gpu });
    return { ...memory, ...gpu };
  }
  // Default to interruption before the next paint, with a frame-wait cycle
  // at the end of each batch. FULL_PAINT=1 waits on every screen transition.
  const cycles = async (n) =>
    page.evaluate(
      async ({ n, full }) => {
        const click = (q) => document.querySelector(q).click();
        const scores = [];
        for (let i = 0; i < n; i++) {
          const begin = performance.now();
          const paint = full || i === n - 1;
          click("[data-next]");
          const selected = check();
          if (paint) await frame();
          click("[data-scout]");
          if (paint) await frame();
          if (chosen !== selected) throw Error("deployed wrong opponent");
          click("[data-cmd=back]");
          click("[data-school]");
          if (paint) await frame();
          click("[data-action=go]");
          if (paint) await frame();
          if (check() !== selected) throw Error("selection lost");
          scores.push(performance.now() - begin);
        }
        return scores;
      },
      { n, full: process.env.FULL_PAINT === "1" },
    );
  await cycles(4);
  const before = await sample(0);
  const times = [];
  for (let i = 1; i <= 5; i++) {
    times.push(...(await cycles(10)));
    const next = await sample(i * 10);
    for (const key of ["contexts", "canvas", "Texture", "Program", "Buffer", "VertexArray", "Framebuffer"])
      assert.equal(next[key], before[key], key);
    assert(next.jsEventListeners <= before.jsEventListeners + 4, "listeners grew");
    assert(next.nodes <= before.nodes + 5, "DOM nodes grew");
  }
  times.sort((a, b) => a - b);
  console.log("Cycle p50/p95 ms (including interruptions)", times[24], times[47]);
  assert.deepEqual(errors, []);
  const report = {
    fixture:
      "Chromium local opponents and menus, low DPR. Cycle quantiles include interrupted mounts. Counters are net WebGL creates minus deletes after GC, not GPU memory.",
    deviceScaleFactor: 0.25,
    touchViewports: [
      [744, 390],
      [844, 390],
    ],
    plannedIntervalMs: 100,
    burst: result,
    interruptedCycles: process.env.FULL_PAINT === "1" ? 0 : 45,
    samples,
    cycleP50Ms: times[24],
    cycleP95Ms: times[47],
    errors,
  };
  await writeFile(
    process.env.CANDIDATE_REPORT || "/tmp/candidate-stress.json",
    JSON.stringify(report, null, 2) + "\n",
  );
} finally {
  await browser.close();
  await server.close();
}
