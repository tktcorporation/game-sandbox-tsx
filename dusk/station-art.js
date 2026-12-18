// Yūnagi elevated stop. Clear the entire underside between the six piers.
// Roots are absolute, while the train walls and platform signs use local +Z.
export function stationArt({
  boxes, face, box, panel, sign, paint, solid, lights, dark, iron, trim, lantern, white, cable,
}) {
  const orange = 0xf46c29, sea = 0x10738a, silver = 0xced1ca, glass = 0x152738;
  const station = sign("夕 凪 町 駅", "#114454", "#fff2c6", 1.75);
  const local = sign("普通　汐見台", "#101d22", "#ff954b", 2);
  const stairs = sign("ホーム　↑　１", "#152636", "#fff3cb", 1.6);
  const number = sign("ゆうなぎちょう", "#ede5d5", "#0c3543", 0.66);
  const pierX = boxes.filter(b => b.kind === "pier").map(b => b.x);
  const sides = [-1, 1];
  const origin = { x: 0, z: 0 };
  face(origin, 0);
  box(0, 3.85, 80, 80, 0.7, 9, 0x99969a);
  for (const x of pierX) {
    box(x, 1.75, 80, 1.6, 3.5, 3, 0x979396);
    box(x, 0.24, 80, 1.64, 0.48, 3.04, 0x555460);
    box(x, 3.27, 80, 1.64, 0.46, 3.04, 0x77757a);
    for (const side of sides) {
      const z = 80 + side * 1.51;
      panel(solid, x, 1.32, z, 1.56, 0.41, 0x323344);
      panel(solid, x, 1.32, z + side * 0.01, 1.54, 0.24, orange);
      panel(solid, x, 1.32, z + side * 0.02, 0.11, 0.24, white);
      box(x + side * 0.69, 1.75, z, 0.067, 3.45, 0.072, iron);
    }
  }
  // Dark web, rivet ribs, white cap and route colour band on each girder.
  for (const s of sides) {
    const edge = 80 + 4.51 * s;
    box(0, 3.87, edge, 80, 0.61, 0.08, 0x253040);
    box(0, 3.93, edge, 80, 0.17, 0.09, sea);
    box(0, 4.14, edge, 80, 0.11, 0.11, silver);
    box(0, 3.57, edge, 80, 0.095, 0.11, trim);
    for (let i = -39; i < 40; i += 3) box(i, 3.85, edge, 0.087, 0.57, 0.13, iron);
    for (let i = -38; i < 40; i += 6) {
      const z = 80 + s * 2.81;
      box(i, 3.47, z, 2.83, 0.06, 0.41, dark);
      box(i, 3.42, z, 2.66, 0.05, 0.22, white, lantern);
      // Reflected strip on damp concrete.
      paint(i, z, 1.84, 0.091, 0x897454);
    }
    box(0, 3.44, 80 + s * 2.21, 80, 0.089, 0.12, iron);
    // Tactile strips, dark joints, warning line and alternating pavers.
    paint(0, 80 + s * 2.04, 80, 0.28, 0xffb33e, 4.211);
    paint(0, 80 + s * 1.78, 80, 0.085, white, 4.213);
    for (let x = -39; x < 40; x += 2) {
      paint(x, 80 + s * 3.06, 0.027, 2.86, 0x60586a, 4.215);
      for (const shift of [-0.5,0,0.5])
        paint(x + shift, 80 + s * 2.04, 0.065, 0.21, 0xbc8131, 4.216);
    }
    box(0, 4.263, 80 + s * 0.64, 80, 0.115, 0.109, iron);
    box(0, 4.318, 80 + s * 0.64, 80, 0.035, 0.14, silver);
  }
  paint(0, 80, 80, 3.23, 0x413c44, 4.206);
  for (let x = -39.5; x < 40; x += 0.72) paint(x, 80, 0.24, 2.1, 0x625349, 4.218);
  for (const side of sides) {
    face({ x: 0, z: 80 }, side > 0 ? 0 : Math.PI);
    box(0, 3.83, 4.59, 5.3, 0.99, 0.16, dark);
    panel(station, 0, 3.83, 4.683, 5.17, 0.91);
    panel(stairs, 16 * side, 3.85, 4.59, 3.25, 0.63);
    for (const x of [-27, 28]) panel(number, x, 3.85, 4.59, 3.47, 0.63);
  }

  // Rectifier gantries at the ends carry the contact and messenger wires.
  // Their supports stay beyond the playable area so shots across the east
  // platform cannot strike an unmodelled obstruction.
  face(origin, 0);
  for (const x of [-40.4, 40.4]) {
    for (const z of [76,84]) box(x, 5.2, z, 0.24, 10.4, 0.24, iron);
    box(x, 10.3, 80, 0.24, 0.27, 8.4, iron);
  }
  for (const z of [79.75,80.25]) {
    cable([-40.4,10.25,z],[40.4,10.25,z],0.85);
    box(0, 8.96, z, 81, 0.038, 0.043, dark);
    for (let x = -40; x <= 40; x += 5) {
      const h = 0.44 + 0.85 * (x / 40.4) ** 2;
      box(x, 8.96 + h / 2, z, 0.024, h, 0.025, dark);
    }
  }

  // Twin silver EMUs. Four pairs of sliding doors, flush windows, rooftop
  // coolers, bellows, bogies and separate cab destination lights.
  if (boxes.some(b => b.kind === "bellows")) {
    box(-20, 5.84, 80, 1.04, 2.63, 2.13, dark);
    for (let i = -3; i <= 3; i++) box(-20 + i * 0.13, 5.84, 80, 0.067, 2.69, 2.24, iron);
  }
  for (const x of [-10, -30]) {
    face({ x, z: 80 }, 0);
    box(0, 6.25, 0, 18.97, 2.91, 2.91, silver);
    box(0, 7.75, 0, 18.86, 0.26, 2.69, 0x939ea7);
    box(0, 4.63, 0, 18.48, 0.47, 2.48, dark);
    for (const dx of [-6.65, 6.65]) {
      box(dx, 4.53, 0, 2.93, 0.31, 2.74, 0x313441);
      box(dx, 7.98, 0, 3.86, 0.31, 1.86, iron);
      for (let j = -9; j <= 9; j++) box(dx+j*0.193,8.14,0,0.095,0.04,1.52,dark);
    }
    for (const s of sides) {
      face({ x, z: 80 }, s > 0 ? 0 : Math.PI);
      panel(solid, 0, 5.57, 1.467, 18.92, 0.32, sea);
      panel(solid, 0, 5.33, 1.467, 18.92, 0.095, orange);
      box(0, 7.45, 1.464, 18.91, 0.11, 0.045, sea);
      box(0, 4.88, 1.458, 18.92, 0.11, 0.056, iron);
      for (const dx of [-6.9,-2.3,2.3,6.9]) {
        box(dx, 6.05, 1.467, 1.58, 2.34, 0.028, dark);
        for (const direction of sides) {
          const u = dx + direction * 0.382;
          panel(solid, u, 6.05, 1.488, 0.74, 2.23, 0xc4ccce);
          panel(solid, u, 5.57, 1.49, 0.74, 0.32, sea);
          panel(solid, u, 5.33, 1.49, 0.74, 0.095, orange);
          panel(solid, u, 6.54, 1.492, 0.53, 1.01, dark);
          panel(lantern, u, 6.54, 1.495, 0.44, 0.92, 0x8d886e);
        }
      }
      for (const dx of [-8.54,-4.6,0,4.6,8.54]) {
        const w = Math.abs(dx)>7 ? 1.1 : 2.74;
        panel(solid, dx, 6.51, 1.47, w, 1.27, glass);
        panel(lantern, dx, 6.51, 1.475, w-0.11, 1.13, 0x979580);
        panel(solid, dx, 6.83, 1.48, w, 0.05, trim);
        if (w>2) panel(solid, dx, 6.51, 1.48, 0.055, 1.21, trim);
      }
    }
    face({ x, z: 80 }, Math.PI / 2);
    box(0, 6.18, 9.45, 2.86, 2.85, 0.1, 0x252e3c);
    panel(solid, 0, 6.46, 9.51, 2.63, 1.53, glass);
    panel(solid, 0, 6.38, 9.52, 0.087, 1.58, iron);
    panel(solid, 0, 5.57, 9.52, 2.83, 0.32, sea);
    panel(solid, 0, 5.33, 9.52, 2.83, 0.095, orange);
    panel(local, 0, 7.21, 9.53, 1.73, 0.37);
    for (const s of sides) {
      box(1.12*s, 5.55, 9.53, 0.41, 0.25, 0.07, dark);
      panel(x === -10 ? lantern : lights, 1.12*s, 5.55, 9.57, 0.31, 0.16);
    }
  }
  face(origin,0);
}
