// Draws today's map and plan 1 beside other games' maps at one scale (docs/ringfall/greybox.md).
// Their shapes are not drawn: each is a rectangle of its measured size with its named places as dots
// spread evenly (schematic), so no other game's map is copied. The numbers and their sources are in
// the doc's table. Run after scripts/ringfall-greybox.ts, which draws the island's own top view.
//
//   node scripts/ringfall-map-compare.mjs
import sharp from "sharp";

const DIR = "docs/ringfall/img/greybox";
const FONT = "Noto Sans CJK JP";

// [name, width m, depth m, named places]
const NEAR = [
  ["Kings Canyon（Apex）", 1706, 1879, 19],
  ["World's Edge（Apex）", 2080, 1769, 15],
  ["Storm Point（Apex）", 2060, 2060, 17],
  ["Hunt の各マップ", 1000, 1000, 16],
];
const FAR = [
  ["Erangel（PUBG）", 8000, 8000, 25],
  ["BotW（祠と塔）", 8650, 8650, 135],
  ["Gray Zone Warfare", 6480, 6480, 16],
  ["Ghost of Tsushima", 5350, 5350, 0],
  ["Elden Ring", 3670, 3670, 0],
];
const ISLAND = { w: 2600, d: 2100 };

const hash = (a, b) => {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** `n` dots spread over a w×d rectangle on a jittered grid. */
function dots(w, d, n, seed) {
  const cols = Math.max(1, Math.round(Math.sqrt((n * w) / d)));
  const rows = Math.ceil(n / cols);
  const out = [];
  for (let k = 0; k < n; k++) {
    const i = k % cols, j = Math.floor(k / cols);
    out.push([((i + 0.2 + 0.6 * hash(seed + k, 1)) / cols) * w, ((j + 0.2 + 0.6 * hash(seed + k, 2)) / rows) * d]);
  }
  return out;
}

async function panel(title, items, scale, island, height) {
  const gap = 40;
  let x = gap;
  const parts = [];
  const comps = [];
  const iw = Math.round(ISLAND.w * scale), id = Math.round(ISLAND.d * scale);
  const top = 90;
  // The island: the drawn top view of today's map and of plan 1, at the same scale.
  for (const [file, label] of island) {
    comps.push({ input: await sharp(`${DIR}/${file}.jpg`).resize(iw, id).toBuffer(), left: x, top });
    parts.push(`<text x="${x}" y="${top + id + 30}" font-size="22" fill="#222">${label}</text>`);
    parts.push(`<text x="${x}" y="${top + id + 56}" font-size="18" fill="#555">陸 2.8〜3.2 km²、拠点 21</text>`);
    x += Math.max(iw, 240) + gap;
  }
  for (const [name, w, d, n] of items) {
    const pw = Math.round(w * scale), pd = Math.round(d * scale);
    parts.push(`<rect x="${x}" y="${top}" width="${pw}" height="${pd}" fill="#e9e4d6" stroke="#6b6555" stroke-width="2"/>`);
    for (const [u, v] of dots(w, d, n, name.length * 97)) parts.push(`<circle cx="${x + u * scale}" cy="${top + v * scale}" r="${Math.max(3, Math.min(7, 140 * scale))}" fill="#c0392b"/>`);
    parts.push(`<text x="${x}" y="${top + pd + 30}" font-size="22" fill="#222">${name}</text>`);
    parts.push(`<text x="${x}" y="${top + pd + 56}" font-size="18" fill="#555">${(w / 1000).toFixed(1)}×${(d / 1000).toFixed(1)} km${n ? `、名のある場所 ${n}` : ""}</text>`);
    x += Math.max(pw, 240) + gap;
  }
  const width = x;
  // A 1 km bar.
  const bar = 1000 * scale;
  parts.push(`<rect x="${width - gap - bar}" y="40" width="${bar}" height="8" fill="#222"/><text x="${width - gap - bar}" y="32" font-size="18" fill="#222">1 km</text>`);
  parts.push(`<text x="${gap}" y="46" font-size="28" fill="#111">${title}</text>`);
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="${FONT}">${parts.join("")}</svg>`);
  return sharp({ create: { width, height, channels: 3, background: "#fbfaf6" } }).composite([...comps, { input: svg, left: 0, top: 0 }]);
}

const near = await panel("同じ縮尺：撃ち合いの地図（赤い点は名のある場所の数、並びは模式）", NEAR, 0.22, [["now-top", "今のマップ"], ["hills-top", "案1 起伏の島"]], 650);
await near.jpeg({ quality: 84 }).toFile(`${DIR}/compare-near.jpg`);
const far = await panel("同じ縮尺：広い地図（左の小さい絵が RINGFALL の島）", FAR, 0.05, [["hills-top", "RINGFALL"]], 600);
await far.jpeg({ quality: 84 }).toFile(`${DIR}/compare-far.jpg`);
console.log("compare-near.jpg, compare-far.jpg");
