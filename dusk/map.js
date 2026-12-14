// X east, Z south. Footprints are shared across simulation, navigation and art.
export const entries = [
  { x: 0, z: 35 },
  { x: -22, z: 35 },
  { x: 22, z: 35 },
];
export const boxes = [];
function put(kind, x, z, w, d, h) {
  boxes.push({ kind, x, z, w, d, h });
}

// Row houses enclose the streets. Both cross-streets at +12 and -10
// continue to the perimeter. The northern row frames the plaza.
for (const side of [-1, 1]) {
  for (const [i, z] of [34, 22, 3, -19, -32].entries()) {
    put("house", side * 33, z, 13, i === 2 ? 12 : 10, 5.3 + ((i + side + 1) % 3) * 1.25);
  }
  for (const [z, w, d, h] of [
    [34, 11, 10, 6.3],
    [22, 12, 11, 5.8],
    [0.5, 12, 12, 6.5],
    [-19, 11, 9, 5.6],
  ]) {
    put(
      z === 0.5 || (z === -19 && side > 0) ? "shop" : "house",
      side * (5 + w / 2),
      z,
      w,
      d,
      h + (side > 0 ? 0.5 : 0),
    );
  }
  put("house", side * 19, -36, 10, 7, 6.4);
  put("house", side * 6, -38, 10, 4, 7.5);
}

// West zig-zag. Offsets leave a crouch-height wall and a tall blind corner.
put("wall", -24, 25, 5, 0.4, 2);
put("wall", -19, 18, 4, 0.45, 1.1);
put("wall", -24, 6, 5, 0.4, 1.9);
put("car", -19, -5, 2, 4, 1.5);
put("wall", -24, -18, 5, 0.4, 2.1);
put("wall", -15, -26, 6, 0.4, 1.25);

// Offset cars and a fence break long sightlines down the centre.
put("car", -0.8, 10, 4.4, 1.9, 1.5);
put("wall", 3, 0, 4, 0.4, 1.9);
put("car", -3, -7, 1.9, 4.2, 1.5);
put("wall", -1, -18, 5, 0.45, 2);
put("wall", 6, -26, 4, 0.45, 1.1);
put("car", -9, -30, 2, 4.2, 1.5);

// East parking deck. North edge drops onto the cross-street.
for (let i = 0; i < 12; i++) put("step", 22, 28 - i * 0.5, 3.8, 0.5, (i + 1) * 0.25);
put("deck", 21, 19, 7, 6.5, 3);
put("car", 25, 5, 2, 4.4, 1.5);
put("wall", 19, -5, 4, 0.4, 1.2);
put("car", 21, -18, 4.3, 1.9, 1.5);
put("wall", 15, -27, 4, 0.4, 1.8);

export function valid(x, z, r = 0.8) {
  return (
    Number.isFinite(x + z) &&
    Math.max(Math.abs(x), Math.abs(z)) + r <= 40 &&
    !boxes.some(
      (b) =>
        Math.max(0, Math.abs(x - b.x) - b.w / 2) ** 2 + Math.max(0, Math.abs(z - b.z) - b.d / 2) ** 2 < r * r,
    )
  );
}
