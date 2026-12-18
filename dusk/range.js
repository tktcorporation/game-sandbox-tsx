export function range() {
  const boxes = [
    [-8, 15, 1, 32, 4],
    [8, 15, 1, 32, 4],
    [3, 21, 4, 1, 1],
    [-4, 26, 2, 2, 2],
    [0, -8, 20, 1, 5],
    ...[1, 2, 3, 4, 5].map((i) => [5, 32 - i, 3, 1, i * 0.21]),
  ].map(([x, z, w, d, h]) => ({ x, z, w, d, h }));
  const enemies = [
    [0, 23],
    [-4, 18],
    [4, 8],
    [0, -5],
  ].map(([x, z]) => ({ x, y: 0, z, h: 2, r: 0.6, hp: 100, shield: 20, type: "Sentinel", yaw: Math.PI }));
  return {
    boxes,
    enemies,
    p: { x: 0, y: 0, z: 35, yaw: 0, pitch: 0, eye: 1.62, ads: 0, hp: 100, shield: 75 },
  };
}
