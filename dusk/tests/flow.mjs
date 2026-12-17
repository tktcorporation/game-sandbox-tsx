import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const dir = process.env.SHOTS || "/tmp/keep-flow";
await mkdir(dir, { recursive: true });
const errors = [];
async function test(mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: mobile,
    isMobile: mobile,
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  const click = (sel) => page.locator(sel).first().click();
  const shot = async (name) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: dir + "/" + (mobile ? "mobile-" : "") + name + ".jpg", quality: 90 });
    console.log(name);
  };
  await page.goto(process.env.BASE || "http://localhost:3000/");
  if (mobile) {
    await page.waitForSelector("#rotate[open]");
    await shot("rotate");
    await page.setViewportSize({width:844, height:390});
  }
  await page.waitForSelector("#attack");
  await shot("home");
  if (!mobile) {
    await click("#units");
    await click("#level");
    assert.equal(await page.locator('[data-k="Sentinel"] strong').textContent(), "Lv. 2");
    await shot("units");
    await click("#home");
    await click("#options");
    await page.waitForSelector(".ko-reset");
    await shot("settings");
    await page.keyboard.press("Escape");
    await click("#defense");
    await click('[data-add="Wisp"]');
    await click('[data-cmd="save"]');
    await page.waitForSelector(".tac dialog[open]");
    await click('[data-cmd="confirm"]');
    await page.waitForSelector('[data-cmd="save"]:enabled');
    await shot("editor");
    await click('[data-cmd="play"]');
    await page.waitForFunction(() => window.game?.p?.ammo === 30);
    await shot("entry-center");
    await page.keyboard.press("Escape");
    await click("#opts");
    await page.waitForSelector(".ko-reset");
    await page.keyboard.press("Escape");
    await click("#resume");
    await page.waitForTimeout(800);
    await page.keyboard.press("Escape");
    await click("#exit");
    await page.waitForSelector(".kr-data");
    await shot("loss");
    await page.getByRole("button", { name: "ホーム" }).click();
    await click("#history");
    await shot("history");
    await page.reload();
    await page.waitForSelector("#attack");
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")));
    assert.equal(db.credits, 200);
    assert.equal(db.records.length, 1);
    assert.equal(db.specs.length, 5);
  }
  await click("#attack");
  await shot("scout");
  assert.equal(await page.locator("[data-entry]").count(), 0);
  if (!mobile) {
    await click('[data-preview]');
    await shot("entry-center-preview");
    await click("#peek .primary");
  } else {
    await click('[data-scout]');
  }
  await page.waitForFunction(() => window.game?.p?.ammo > 0);
  if (mobile) {
    await page.setViewportSize({ width: 844, height: 390 });
    await shot("raid");
    await page.locator('[data-code="pause"]').tap();
    await page.waitForSelector("#resume");
  } else {
    await page.mouse.down({ button: "right" });
    await page.waitForFunction(() => game.p.ads > 0.92);
    await shot("aim");
    await page.mouse.up({ button: "right" });
  }
  await page.close();
}
try {
  await test(false);
  await test(true);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
