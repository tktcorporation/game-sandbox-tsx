// Serve the production assets at BASE. Position fixtures isolate HUD text from combat.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { presets } from "../raid.js";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: {width: 960, height: 540}, reducedMotion:"reduce" });
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.clock.install({time:new Date("2026-01-01T00:00:00Z")});
  await p.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await p.addInitScript(specs => {
    if (!localStorage.getItem("keep.dusk.1"))
      localStorage.setItem("keep.dusk.1", JSON.stringify({specs, credits:417, settings:{quality:0}, records:[]}));
    const paint = CanvasRenderingContext2D.prototype.fillText;
    window.labels = [];
    CanvasRenderingContext2D.prototype.fillText = function(...args) {
      if (this.canvas.classList.contains("keep-overlay")) labels.push(args[0]);
      return paint.apply(this,args);
    };
  }, presets[0]);
  await p.goto(process.env.BASE || "http://localhost:3831/");
  assert.equal(await p.locator('a[href="/keep/"]').count(),0);
  await p.locator('a[href="/dusk/"]').press("Enter");
  await p.waitForSelector("#attack");
  assert.match(await p.title(),/^DUSK/);
  assert.equal(await p.locator('.word[aria-label="DUSK"]').count(),1);
  assert.match(await p.locator("#ui").innerText(),/417/);
  const snap = async name => {
    await p.clock.fastForward(300);
    await p.evaluate(() => document.getAnimations().forEach(a => {
      if (Number.isFinite(a.effect?.getTiming().iterations)) a.finish();
    }));
    if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS+"/"+name+".jpg"});
  };
  await snap("home");
  await p.locator("#attack").press("Enter");
  await p.locator("[data-scout]").press("Enter");
  for (const [x,z,name,expected] of [
    [-22,12,"approach",/回復・補給/],
    [22,0,"relay",/B  波動・砲台停止/],
    [0,-28,"core",/コア奪取まで +6\.\d秒/],
  ]) {
    await p.evaluate(([x,z]) => {
      for (const e of game.enemies) e.hp=0;
      Object.assign(game.p,{x,z});
      labels.length=0;
    },[x,z]);
    await snap(name);
    assert.match(await p.evaluate(()=>labels.join("|")),expected);
    if (name !== "approach") assert.doesNotMatch(await p.evaluate(()=>labels.join("|")), /照準が追います/);
    console.log(name,"OK");
  }
  assert.deepEqual(errors,[]);
} finally {
  await b.close();
}
