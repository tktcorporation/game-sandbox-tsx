// Local duo-server. Fresh account; do not publish.
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium",args:["--no-sandbox","--enable-unsafe-swiftshader"]});
try {
  const p=await browser.newPage({viewport:{width:1000,height:620}, reducedMotion:"reduce"});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{if(m.text().includes("Shader Error")) errors.push(m.text())});
  await p.goto("http://127.0.0.1:"+(process.env.PORT||3945)+"/dusk/");
  const press=sel=>p.locator(sel).press("Enter");
  await press("#defense");
  const title=()=>p.locator(".tac h2").textContent();
  assert.match(await title(),/山城/);
  const anchor=()=>press("[data-add=Anchor]");
  await anchor();
  assert.match(await title(),/排水機場/);
  await press("[data-cmd=undo]");
  assert.match(await title(),/山城/);
  await anchor();
  await press("[data-cmd=play]");
  await p.waitForFunction(()=>!!window.game);
  assert(await p.evaluate(()=>game.boxes.some(b=>b.kind==="turbine") && game.p.z<=35));
  assert.deepEqual(errors,[]);
  console.log("Castle → Anchor → works → undo → castle → works drill passed");
} finally { await browser.close(); }
