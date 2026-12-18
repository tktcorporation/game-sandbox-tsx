import { chromium } from "playwright-core";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on("pageerror", (e) => console.error(e));
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(-1000));
});
await p.goto(process.env.BASE || "http://localhost:3000/");
await p.waitForTimeout(2300);
await p.screenshot({ path: "/tmp/look.jpg" });
await b.close();
