import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 690 } });
  page.setDefaultTimeout(3500);
  page.on("pageerror", console.error);
  await page.route("**/fixture.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<body style="margin:0;font-family:sans-serif"><main></main></body>',
    }),
  );
  await page.goto((process.env.BASE || "http://127.0.0.1:3000") + "/fixture.html");
  await page.evaluate(async () => {
    const { tactical } = await import("/tactical.js");
    const { load } = await import("/base.js");
    const db = load();
    window.show = (edit) => {
      window.clean?.();
      const target = { specs: db.specs, name: "本部" };
      window.clean = tactical(document.querySelector("main"), {
        edit,
        db,
        target,
        targets: [target],
        store: async (s) => {
          window.saved = s;
          return "保存済み";
        },
        start: (t, i) => (window.result = i),
      });
    };
    show(true);
  });
  for (const key of ["add=Wisp", "cmd=rotate", "cmd=patrol", "cmd=save", 'entry="2"', "cmd=play"])
    await page.locator("[data-" + key + "]").click();
  assert.equal(await page.evaluate(() => saved.at(-1).patrol), 4);
  assert.equal(await page.evaluate(() => result), 2);
  await page.screenshot({ path: "/tmp/tac-editor.png" });
  await page.evaluate(() => show(false));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: "/tmp/tac-scout.png" });
} finally {
  await browser.close();
}
