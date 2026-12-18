// Bake an original twilight cloud bank. Density comes from warped value
// noise. Sample toward the sunset to shade the inner folds and silver edge.
import sharp from "sharp";
import { fileURLToPath } from "node:url";
const width = 896,
  height = 512;
const table = new Float32Array(65536);
let seed = 175;
for (let i = 0; i < table.length; i++) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  table[i] = seed / 4294967296;
}
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = smooth(x - i),
    k = (i + 256 * j) & 65535;
  return mix(
    mix(table[k], table[(k + 1) & 65535], f),
    mix(table[(k + 256) & 65535], table[(k + 257) & 65535], f),
    smooth(y - j),
  );
}
function density(u, v) {
  let x = 5 * u + noise(u * 7, v * 6),
    y = v * 3 + 0.45 * noise(u * 4 + 10, v * 5);
  let f = 0;
  for (let w = 0.53; w > 0.003; w *= 0.54) {
    f += w * (noise(x, y) - 0.5);
    const nx = 1.77 * x + 1.1 * y;
    y = 1.77 * y - 1.1 * x + 16;
    x = nx;
  }
  return v - 0.39 + f * 0.96;
}
const pixels = Buffer.alloc(width * height * 4);
for (let i = 0; i < width * height; i++) {
  const u = (i % width) / width,
    v = Math.floor(i / width) / height;
  const d = density(u, v);
  const slope = (d - density(u + 0.025, v - 0.055)) * 2.7 + (d - density(u + 0.005, v - 0.013)) * 2;
  const light = clamp(0.53 + 0.55 * slope - 0.76 * d);
  const sunset = clamp((0.22 - d) * 2.3 + 0.35 * slope);
  for (let c = 0; c < 3; c++)
    pixels[4 * i + c] = mix(mix([16, 33, 57][c], [152, 185, 211][c], light), [255, 193, 157][c], sunset);
  pixels[4 * i + 3] = 255 * smooth(clamp((d + 0.14) * 3.7));
}
await sharp(pixels, { raw: { width, height, channels: 4 } })
  .webp({ quality: 87 })
  .toFile(fileURLToPath(new URL("../mist.webp", import.meta.url)));
