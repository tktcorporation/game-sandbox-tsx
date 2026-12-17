import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  await page.route("**/fixture.html", (r) =>
    r.fulfill({ contentType: "text/html", body: "<body>Touch</body>" }),
  );
  await page.goto((process.env.BASE || "http://127.0.0.1:3000") + "/fixture.html");
  const result = await page.evaluate(async () => {
    const { sound } = await import("/sound.js");
    let ctx;
    window.AudioContext = class extends OfflineAudioContext {
      constructor() {
        super(2, 48000 * 4, 48000);
        ctx = this;
      }
    };
    const settings = { ambient: 0.6, music: 0.5, sfx: 0.8, ui: 0.42 };
    const s = sound(settings);
    s.start();
    const p = { x: 0, y: 0, z: 0, yaw: 0, eye: 1.64, bob: 3.4, ground: true, slide: 0.5 };
    s.update(p, 0.1, "home");
    s.update(p, 0.2, "raid");
    for (const kind of "shot hit break kill reload switch charge regen hurt attack warn dash capture win loss hover click level".split(
      " ",
    )) {
      s.play(kind, { slot: 2, enemy: { x: 10, y: 0, z: -1, h: 2, type: "Anchor" } }, p, []);
    }
    const buf = await ctx.startRendering();
    const rms = (ch) => Math.sqrt(buf.getChannelData(ch).reduce((n, a) => n + a * a, 0) / buf.length);
    return [rms(0), rms(1)];
  });
  assert(result.every((x) => x > 0 && x < 1));
  assert(result[0] !== result[1]);
  console.log("stereo RMS", result);
} finally {
  await browser.close();
}
