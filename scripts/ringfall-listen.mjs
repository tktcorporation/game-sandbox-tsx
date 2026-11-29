/**
 * The RINGFALL listening sheet: every cue and every region's moods rendered offline through the
 * game's own mixer (`window.ringfallRenderWav`, the `?sfx` page), written as MP3 to
 * shots/ringfall/listen/ with a page that plays them grouped as the sound check panel groups them,
 * each with its numbers: length, peak, how much of it is punch (crest), and where its energy lies
 * (low / low-mid / mid / presence / air) with its brightness (spectral centroid). It is how a cue is
 * heard by someone away from a machine running the game (.claude/skills/ringfall-sound).
 *
 *   npm run build && node scripts/ringfall-listen.mjs [--only shot-,hit-] [--no-music]
 *
 * `--only` takes id prefixes; `--no-music` leaves the moods out, `--music-only` the cues. Needs ffmpeg on PATH.
 */
import { createServer } from "node:http";
import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { extname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const music = !args.includes("--no-music");
const musicOnly = args.includes("--music-only");

const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v0/workers/default/assets";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  let path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path.endsWith("/")) path += "index.html";
  try {
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(await readFile(path));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const port = server.address().port;
const out = "shots/ringfall/listen";
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`http://localhost:${port}/ringfall/?sfx`, { waitUntil: "load" });
await page.waitForFunction(() => !!window.ringfallRenderWav);
const list = await page.evaluate(() => window.ringfallListen());

/** The 16-bit stereo WAV's samples, mixed to mono, and its rate. */
function mono(wav) {
  const sr = wav.readUInt32LE(24);
  const ch = wav.readUInt16LE(22);
  const n = (wav.length - 44) / 2 / ch;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let c = 0; c < ch; c++) v += wav.readInt16LE(44 + (i * ch + c) * 2) / 32768;
    x[i] = v / ch;
  }
  return { x, sr };
}

/** In-place radix-2 FFT of re/im (length a power of two). */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(a * k);
        const wi = Math.sin(a * k);
        const ur = re[i + k];
        const ui = im[i + k];
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
      }
  }
}

const BANDS = [
  ["low", 0, 120],
  ["lowmid", 120, 500],
  ["mid", 500, 2000],
  ["pres", 2000, 6000],
  ["air", 6000, 22050],
];

/** Length to -50 dBFS, peak, crest (peak over the loudest 50 ms's RMS) and the energy by band over the whole sound. */
function stats({ x, sr }) {
  let peak = 0;
  let last = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    peak = Math.max(peak, a);
    if (a > 0.00316) last = i;
  }
  const win = Math.floor(sr * 0.05);
  let loud = 0;
  for (let i = 0; i + win <= x.length; i += Math.floor(win / 2)) {
    let w = 0;
    for (let j = i; j < i + win; j++) w += x[j] * x[j];
    loud = Math.max(loud, Math.sqrt(w / win));
  }
  const db = (v) => (v > 0 ? +(20 * Math.log10(v)).toFixed(1) : -99);
  let onset = 0;
  while (onset < x.length && Math.abs(x[onset]) < peak * 0.1) onset++;
  const whole = spectrum(x, sr, 0, Math.max(4096, last + 1));
  // The first 80 ms from the onset: what the ear takes as the sound's hit.
  const attack = spectrum(x, sr, onset, onset + Math.floor(sr * 0.08));
  return { len: +(last / sr).toFixed(2), peak: db(peak), crest: +(db(peak) - db(loud)).toFixed(1), centroid: whole.centroid, bands: whole.bands, attack: attack.bands, attackCentroid: attack.centroid };
}

/** Where the energy of x[from..to] lies: the share in each band, and the spectral centroid. */
function spectrum(x, sr, from, to) {
  const N = to - from < 4096 ? 2048 : 4096;
  const sum = new Float64Array(N / 2);
  // Windows overlap by half and start half a window before `from` (zero-padded), so a sharp attack
  // at the very start falls under a window's middle as well as its edge, and the bands do not depend
  // on where in the window the sound happens to begin.
  for (let s = from - N / 2; s < to; s += N / 2) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (s + i >= from && s + i < to ? (x[s + i] ?? 0) : 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let k = 0; k < N / 2; k++) sum[k] += re[k] * re[k] + im[k] * im[k];
  }
  let total = 0;
  let centroid = 0;
  const bands = Object.fromEntries(BANDS.map(([b]) => [b, 0]));
  for (let k = 1; k < N / 2; k++) {
    const f = (k * sr) / N;
    total += sum[k];
    centroid += f * sum[k];
    for (const [b, lo, hi] of BANDS) if (f >= lo && f < hi) bands[b] += sum[k];
  }
  for (const b of Object.keys(bands)) bands[b] = total ? Math.round((100 * bands[b]) / total) : 0;
  return { bands, centroid: total ? Math.round(centroid / total) : 0 };
}

const jobs = [
  ...list.cues.filter((c) => !musicOnly && (!only || only.some((p) => c.id.startsWith(p)))).map((c) => ({ what: `cue:${c.id}`, file: c.id, label: c.label, group: c.group })),
  ...(music && (!only || musicOnly) ? list.regions.flatMap((r) => list.moods.map((m) => ({ what: `mood:${m}:${r}`, file: `music-${r}-${m}`, label: `${r} · ${m}`, group: "曲" }))) : []),
];
const rows = [];
for (const j of jobs) {
  const b64 = await page.evaluate((w) => window.ringfallRenderWav(w), j.what);
  const wav = Buffer.from(b64, "base64");
  const s = stats(mono(wav));
  const tmp = `${out}/${j.file}.wav`;
  await writeFile(tmp, wav);
  // Trimmed to the sound plus a breath, at a size a phone streams at once.
  const keep = j.group === "曲" ? 16 : Math.min(3.2, s.len + 0.25);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-t", String(keep), "-codec:a", "libmp3lame", "-b:a", j.group === "曲" ? "96k" : "128k", `${out}/${j.file}.mp3`]);
  await rm(tmp);
  rows.push({ ...j, ...s });
  console.log(`${j.file.padEnd(28)} ${String(s.len).padStart(5)}s peak ${String(s.peak).padStart(6)} crest ${String(s.crest).padStart(5)} centroid ${String(s.centroid).padStart(5)} Hz  ${BANDS.map(([b]) => `${b} ${String(s.bands[b]).padStart(2)}`).join(" ")} | hit ${BANDS.map(([b]) => String(s.attack[b]).padStart(2)).join(" ")} ${s.attackCentroid}Hz`);
}
await browser.close();
server.close();

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const groups = [...new Set(rows.map((r) => r.group))];
const bar = (b) => `<span class="bands">${BANDS.map(([k]) => `<i class="${k}" style="flex:${b[k] || 0.01}" title="${k} ${b[k]}%"></i>`).join("")}</span>`;
const html = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RINGFALL の音</title>
<style>
:root{color-scheme:dark;--bg:#14171c;--plate:#1e232b;--line:#2c333d;--ink:#e9ecef;--muted:#9aa4b1;--low:#c2603a;--lowmid:#d7a440;--mid:#7fb069;--pres:#4f9bd9;--air:#a98ad8}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Hiragino Sans",sans-serif}
main{max-width:860px;margin:0 auto;padding:20px 16px 60px}
h1{font-size:22px;margin:0 0 4px}p.lead{color:var(--muted);margin:0 0 16px;font-size:13px}
nav{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}nav a{color:var(--ink);background:var(--plate);border:1px solid var(--line);border-radius:999px;padding:4px 12px;text-decoration:none;font-size:13px}
h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid var(--line);padding-bottom:4px}
.row{background:var(--plate);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:8px 0;display:grid;gap:6px}
.top{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.top b{font-size:15px}.top code{color:var(--muted);font-size:11px}
audio{width:100%;height:36px}
.nums{display:flex;flex-wrap:wrap;gap:4px 12px;color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
.bands{display:flex;height:8px;border-radius:4px;overflow:hidden}.bands i{display:block}
.low{background:var(--low)}.lowmid{background:var(--lowmid)}.mid{background:var(--mid)}.pres{background:var(--pres)}.air{background:var(--air)}
.key{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-bottom:8px}.key span::before{content:"";display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px;background:var(--c)}
</style></head><body><main>
<h1>RINGFALL の音</h1>
<p class="lead">ゲームと同じ合成で書き出した音（ヘッドホン推奨）。数字は、長さ・ピーク・クレスト（瞬間の強さ、大きいほど「パン」と立つ）・明るさ（重心の周波数）と、帯域ごとのエネルギーの割合。</p>
<div class="key"><span style="--c:var(--low)">低 &lt;120Hz</span><span style="--c:var(--lowmid)">中低 〜500</span><span style="--c:var(--mid)">中 〜2k</span><span style="--c:var(--pres)">張り 〜6k</span><span style="--c:var(--air)">空気 6k〜</span></div>
<nav>${groups.map((g, i) => `<a href="#g${i}">${esc(g)}</a>`).join("")}</nav>
${groups
  .map(
    (g, i) => `<h2 id="g${i}">${esc(g)}</h2>${rows
      .filter((r) => r.group === g)
      .map(
        (r) => `<div class="row"><div class="top"><b>${esc(r.label)}</b><code>${esc(r.file)}</code></div><audio controls preload="none" src="${esc(r.file)}.mp3"></audio>${bar(r.bands)}<div class="nums"><span>${r.len} 秒</span><span>ピーク ${r.peak} dB</span><span>クレスト ${r.crest} dB</span><span>明るさ ${r.centroid} Hz（出だし ${r.attackCentroid} Hz）</span></div></div>`,
      )
      .join("")}`,
  )
  .join("")}
</main></body></html>`;
await writeFile(`${out}/index.html`, html);
await writeFile(`${out}/stats.json`, JSON.stringify(rows.map(({ file, label, group, len, peak, crest, centroid, bands, attack, attackCentroid }) => ({ file, label, group, len, peak, crest, centroid, bands, attack, attackCentroid })), null, 1));
console.log(`listen: ${rows.length} sounds in ${out}/index.html`);
