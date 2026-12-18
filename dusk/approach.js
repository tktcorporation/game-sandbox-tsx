// South approach. North is -Z. Each pair of streets has a sheltered side route
// and a shorter crossing exposed to a sentry. District exits remain two-way.
export const posts = [
  { x: -22, z: 191, name: "朝市" },
  { x: 22, z: 158, name: "車庫前" },
  { x: -21, z: 124, name: "坂上" },
  { x: 22, z: 90, name: "商店街" },
  { x: -18, z: 56, name: "路地口" },
];

export const additions = [];
const put = (kind, x, z, w, d, h) => additions.push({ kind, x, z, w, d, h });
function lot(left, right, north, south, height, kind = "house") {
  put(kind, (left + right) / 2, (north + south) / 2, right - left, south - north, height);
}
function car(x, z, across = false) {
  put("car", x, z, across ? 4.3 : 2, across ? 2 : 4.3, 1.5);
}
function wall(x, z, length, height, along = false) {
  put("wall", x, z, along ? 0.45 : length, along ? length : 0.45, height);
}
function terrace(x, foot, north, width, count) {
  const landing = foot - count * 0.5;
  for (let i = 0; i < count; i++)
    put("step", x, foot - 0.25 - i * 0.5, 3.6, 0.5, 0.25 * (i + 1));
  lot(x - width / 2, x + width / 2, north, landing, count * 0.25, "deck");
}

// Perimeter buildings face the two service alleys. Stagger the breaks so
// players can duck out of fire without having a straight shot for 180 m.
for (const [side, rows] of [
  [-1, [[41,54],[58,72],[77,86],[89,104],[108,118],[120,132],[138,153],[157,168],[172,181],[184,198],[202,218]]],
  [1, [[41,52],[55,69],[74,85],[87,100],[105,118],[123,138],[141,151],[153,166],[171,182],[186,202],[206,218]]],
]) {
  for (const [i,[north,south]] of rows.entries()) {
    const width = 10 + ((i + side + 1) % 3);
    put([3,7,9].includes(i) ? "shop" : "house", side * (40 - width / 2),
      (north + south) / 2, width, south - north, 5.3 + ((i + side + 1) % 4) * 0.9);
  }
}

// 朝市. Enter under cover from the south loading yard, or stay north of
// the stalls and take an early shot at the rear of the patrol.
lot(-18, -6, 206, 219, 5.4, "shop");
lot(5, 16, 208, 219, 7.3);
lot(5, 16, 188, 202, 6.1, "shop");
lot(-15, -6, 186, 197, 5.5, "shop");
wall(1, 205, 4.5, 1.95);
wall(-18, 198, 4.5, 1.12);
car(-26, 203);
car(-3, 188);
car(22, 196, true);
wall(22, 205, 6, 1.15);
wall(-22, 213, 5, 2);
wall(-26, 185, 4, 1.25);
car(-16, 184, true);
wall(4, 181, 7, 1.2);

// 車庫前. The parking podium overlooks the yard but exposes the player
// to the east corner. The route below it cuts across the parked cars.
lot(-18, -9, 158, 173, 7);
lot(-5, 1, 164, 173, 5.8);
lot(9, 15, 153, 163, 5.6);
terrace(18, 183, 171, 10, 10);
car(10, 171);
car(26, 164);
car(20, 153, true);
wall(16, 165, 4, 1.15);
wall(-23, 175, 7, 2.05);
wall(-23, 160, 5, 1.2);
wall(1, 159, 6, 1.85);
car(-6, 154, true);
wall(26, 179, 5, 1.9, true);

// 坂上. From the high street, drop to the shop court. The lower alley
// along the west facade lets the attacker break contact before the turn.
lot(10, 18, 132, 145, 6.4);
lot(-14, -5, 133, 147, 7.1);
lot(-2, 8, 114, 120, 6.2, "shop");
lot(-16, -9, 114, 119, 5.6);
terrace(3, 147, 133, 8, 12);
car(23, 138);
wall(24, 145, 6, 1.1);
wall(-18, 148, 6, 1.9);
wall(-24, 134, 7, 1.95);
car(-12, 129, true);
wall(-5, 121, 4, 1.12);
wall(-26, 117, 4, 1.15);
car(-24, 108);

// 商店街. The shopfronts make two successive east-west fire lanes.
// A concrete loading platform leads directly to the back of the shops.
lot(13, 23, 117, 127, 7.3, "shop");
lot(-17, -4, 94, 106, 6.3, "shop");
lot(9, 16, 87, 93, 5.3, "shop");
lot(-2, 5, 88, 92, 6, "shop");
terrace(13, 113, 100, 8, 10);
wall(22, 111, 7, 2.1);
car(20, 104);
car(0, 102);
wall(7, 98, 4, 1.1);
wall(26, 96, 4, 1.2);
wall(-22, 97, 5, 1.9);
car(-18, 90, true);

// 路地口. Cross the raised lane or go around it past the houses. The
// exit opens into the three original streets; the southern entry stays clear.
lot(13, 23, 68, 79, 6.4);
lot(-24, -16, 71, 80, 5.5);
lot(0, 8, 66, 77, 7.4);
lot(-10, -3, 51, 62, 6.3);
lot(9, 18, 52, 62, 6.1, "shop");
terrace(-8, 82, 71, 7, 8);
wall(0, 81, 6, 1.1);
car(12, 81, true);
wall(-23, 64, 6, 1.95);
car(-13, 60);
wall(-13, 50, 5, 1.15);
wall(-24, 49, 5, 1.85);
car(4, 57);
car(24, 57, true);
wall(11, 46, 7, 1.2);
wall(0, 52, 5, 1.9);

const south = Math.PI, west = Math.PI / 2, east = 1.5 * Math.PI;
export const sentries = [
  [
    ["Sentinel", -24, 181, south, 2],
    ["Hound", -12, 180, west, 1],
    ["Wisp", -26, 194, south, 1],
    ["Sentinel", -17, 191, west, 1],
  ],
  [
    ["Sentinel", 8, 166, west, 2],
    ["Anchor", 26, 156, 2.25, 0],
    ["Wisp", 18, 160, south, 2],
    ["Hound", 22, 148, south, 0],
  ],
  [
    ["Bastion", -22, 124, east, 0],
    ["Sentinel", -15, 121, east, 1],
    ["Hound", -2, 130, south, 1],
    ["Wisp", -24, 129, east, 2],
  ],
  [
    ["Sentinel", 3, 95, south, 2],
    ["Anchor", 25, 89, 2.3, 0],
    ["Sentinel", 18, 93, west, 1],
    ["Hound", 25, 101, west, 2],
  ],
  [
    ["Bastion", -18, 57, south, 0],
    ["Wisp", -22, 59, east, 1],
    ["Sentinel", -15, 65, east, 1],
    ["Hound", -5, 48, west, 2],
  ],
].flatMap((group, post) => group.map(([type, x, z, yaw, patrol]) =>
  ({ type, x, z, yaw, level: 1 + Math.floor(post / 2), patrol, post })));

// Reference sprint for headless movement checks; not used by the game.
export const path = [
  [-4, 206], [-7, 201], [-22, 201], [-22, 191],
  [-20, 181], [-8, 178], [5, 178], [5, 167], [21, 167], [22, 158],
  [23, 150], [3, 150], [3, 133], [0, 125], [-21, 124],
  [-20, 112], [-8, 111], [4, 111], [4, 96], [22, 96], [22, 90],
  [20, 84], [-8, 84], [-8, 70], [-17, 66], [-18, 56],
  [-18, 47], [0, 47], [0, 35],
];
