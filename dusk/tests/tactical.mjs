import { measureUI } from "./measure.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1120, height: 690 },
    deviceScaleFactor: Number(process.env.DPR || 1),
  });
  page.setDefaultTimeout(40000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fixture.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<body style="margin:0;font-family:sans-serif"><main></main></body>',
    }),
  );
  await page.goto((process.env.BASE || "http://127.0.0.1:3000") + "/fixture.html");
  await page.evaluate(async () => {
    await import("/shell.css");
    const { tactical } = await import("/tactical.js");
    const { load } = await import("/base.js");
    const db = load();
    window.session = {};
    db.settings.reduced = true;
    window.show = (edit) => {
      window.clean?.();
      const target = { specs: db.specs, name: "本部" };
      window.clean = tactical(document.querySelector("main"), {
        edit,
        db,
        session: edit ? session : {},
        target,
        targets: [target],
        store: async (s) => {
          window.saved = s;
          return "保存済み";
        },
        start: (t, i) => {
          window.result = i;
          t.specs.pop();
          window.clean();
          window.clean = null;
        },
      });
    };
    show(true);
  });
  const press = (key) => page.locator("[data-" + key + "]").press("Enter");
  await page.locator("[data-add=Wisp]").click();
  for (const key of ["cmd=rotate", "cmd=patrol"]) await press(key);
  await page.waitForFunction(() => session.camera);
  const canvas = page.locator(".tac-map canvas");
  await canvas.hover();
  const range = () =>
    page.evaluate(() => Math.hypot(...session.camera.position.map((x, i) => x - session.camera.target[i])));
  const initial = await range();
  await page.mouse.wheel(0, -150);
  await page.waitForFunction(
    (old) => Math.hypot(...session.camera.position.map((x, i) => x - session.camera.target[i])) < old,
    initial,
  );
  const before = await page.evaluate(() => structuredClone(session));
  assert.equal(before.local.length, 5);
  assert.equal(before.local.at(-1).patrol, 4);
  assert.equal(before.selected, 4);
  assert.equal(before.undo.length, 3);
  await press("cmd=play");
  assert.equal(await page.evaluate(() => result), 0);
  await page.evaluate(() => show(true));
  assert.match(await page.locator(".tac-version").innerText(), /未保存/);
  assert.equal(await page.locator("[data-entry],[aria-label=侵入口]").count(), 0);
  assert.equal(await page.locator('[data-unit="4"]').getAttribute("aria-pressed"), "true");
  const after = await page.evaluate(() => structuredClone(session));
  for (const field of ["selected", "local", "undo"]) assert.deepEqual(after[field], before[field]);
  assert(
    Math.abs(
      (await range()) - Math.hypot(...before.camera.position.map((x, i) => x - before.camera.target[i])),
    ) < 0.001,
  );
  assert.deepEqual(after.camera.target, before.camera.target);
  await page.keyboard.press("Control+z");
  assert.equal(await page.evaluate(() => session.local.at(-1).patrol), 2);
  await press("cmd=patrol");
  await press('unit="0"');
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => session.local[0].z), before.local[0].z + 1);
  await press("cmd=undo");
  assert.deepEqual(await page.evaluate(() => session.local), before.local);
  await press("cmd=save");
  assert.equal(await page.evaluate(() => !!window.saved), false);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("dialog").isVisible(), false);
  await press("cmd=save");
  await press("cmd=confirm");
  assert.equal(await page.evaluate(() => saved.at(-1).patrol), 4);
  for (const [width, height, limit] of [
    [1366, 768, 0.3],
    [1920, 1080, 0.3],
    [744, 390, 0.4],
    [844, 390, 0.4],
  ]) {
    await page.setViewportSize({ width, height });
    const chrome = (await measureUI(page, "edit")).percent / 100;
    console.log(width,height,chrome);
    assert.ok(chrome < limit, `Editor controls occupy ${chrome} of ${width}×${height}`);
    assert.equal(
      await page.locator(".tac aside").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      true,
    );
  }
  await page.setViewportSize({ width: 1120, height: 690 });
  await page.screenshot({ path: "/tmp/tac-editor.png" });
  await page.evaluate(() => show(false));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: "/tmp/tac-scout.png" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
