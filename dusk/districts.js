import { presets } from "./raid.js";

const south = Math.PI,
  west = Math.PI / 2,
  east = (3 * Math.PI) / 2;
const grades = ["初級", "標準", "上級", "特級"];

// Each patrol is authored relative to the unit's facing. No runtime relocation.
function district(tier, name, hint, placements) {
  const specs = placements.map(([type, x, z, yaw = south, patrol = 0]) => ({
    type,
    x,
    z,
    yaw,
    patrol,
    level: Math.min(tier + 1, 3),
  }));
  return { tier, name: grades[tier] + "　" + name, hint, specs };
}

// Preserve exact pre-career snapshots for recovery by name and specifications.
export const originals = [
  { tier: 0, name: "初級　灯通り", hint: "中央に歩哨、西の横道に追跡機", specs: presets[0] },
  district(0, "藍染横丁", "西の偵察機が路地の仲間を呼ぶ", [
    ["Wisp", -22, 0, south, 2],
    ["Hound", -22, -11],
    ["Sentinel", -15, -29, west, 1],
    ["Sentinel", 0, -30],
  ]),
  district(0, "銀杏坂", "中央を狙う固定砲はBで停止", [
    ["Anchor", 2, -12],
    ["Wisp", 19, -12, south, 1],
    ["Sentinel", 4, -31, east, 2],
    ["Sentinel", -2, -30],
  ]),
  { tier: 1, name: "標準　東雲坂", hint: "東の駐車場を二重に警戒", specs: presets[1] },
  district(1, "小雨町", "二つの中継点に偵察機と追跡機", [
    ["Wisp", -22, -2, south, 3],
    ["Hound", -19, -10],
    ["Wisp", 22, -3, south, 3],
    ["Hound", 24, -10],
    ["Sentinel", 2, -12, south, 2],
    ["Sentinel", -4, -29, west, 2],
    ["Sentinel", 1, -30],
  ]),
  district(1, "石垣町", "西の重装機が歩哨をかばう", [
    ["Bastion", -21, -14],
    ["Sentinel", -19, -16, south, 1],
    ["Anchor", -10, -11, east],
    ["Wisp", 2, -11, west, 1],
    ["Bastion", 0, -30],
  ]),
  { tier: 2, name: "上級　北庭", hint: "広場の両脇に固定砲", specs: presets[2] },
  district(2, "藤見辻", "北の交差点を挟む二基の固定砲", [
    ["Anchor", -16, -12, east],
    ["Anchor", 16, -10, west],
    ["Hound", -19, -17],
    ["Hound", 19, -10],
    ["Sentinel", -4, -28, west, 2],
    ["Sentinel", 3, -30, east, 1],
    ["Sentinel", 0, -30],
  ]),
  district(2, "朝霧橋", "中央は重装、裏道は高速の追撃", [
    ["Bastion", 2, -20],
    ["Wisp", -2, -16, south, 2],
    ["Hound", -18, -28, west],
    ["Hound", 14, -29, east],
    ["Wisp", -2, -31, west, 2],
    ["Bastion", 0, -30],
  ]),
  district(3, "宵月台", "三方向から追跡機が広場に合流", [
    ["Hound", -11, -28, west],
    ["Hound", 11, -28, east],
    ["Hound", 2, -20],
    ["Wisp", -3, -29, west, 1],
    ["Wisp", 1, -14, south, 2],
    ["Sentinel", -21, -13, south, 2],
    ["Sentinel", -2, -13, south, 2],
    ["Sentinel", 0, -30],
  ]),
  district(3, "白鷺坂", "Bを守る重装機と広場の交差射線", [
    ["Bastion", 22, -10],
    ["Sentinel", 20, -12, south, 1],
    ["Hound", -13, -29, west],
    ["Anchor", 8, -31, 2.22],
    ["Anchor", -7, -25, 4.5],
    ["Sentinel", 0, -30],
  ]),
  district(3, "烏森", "重装二列、両翼に追跡機", [
    ["Sentinel", -4, -22, south, 1],
    ["Bastion", 2, -21],
    ["Hound", -15, -29, west],
    ["Hound", 18, -10],
    ["Bastion", 0, -30],
    ["Sentinel", -3, -31, south, 2],
  ]),
].map((d, i) => ({ ...d, key: "ai-" + i }));

const revisions = {
  "ai-1": district(0, "藍染横丁", "中央の偵察機が横道の追跡機を呼ぶ", [
    ["Wisp", 1, -6, south, 1],
    ["Hound", -8, -11, west],
    ["Sentinel", -15, -29, west, 1],
    ["Sentinel", 0, -30],
  ]),
  "ai-2": district(0, "銀杏坂", "中央を狙う固定砲はBで停止", [
    ["Anchor", 0, -14],
    ["Wisp", 2, -10, south, 1],
    ["Sentinel", -3, -12, south, 1],
    ["Sentinel", -2, -30],
  ]),
  "ai-4": district(1, "小雨町", "東の駐車場と中継点で追跡機が待つ", [
    ["Wisp", 19, 10, south, 1],
    ["Hound", 12, 13, west],
    ["Wisp", 22, -3, south, 3],
    ["Hound", 24, -10],
    ["Sentinel", 2, -12, south, 2],
    ["Sentinel", -4, -29, west, 2],
    ["Sentinel", 1, -30],
  ]),
  "ai-5": district(1, "石垣町", "中央の重装機が歩哨をかばう", [
    ["Bastion", 1, -12],
    ["Sentinel", -2, -14, south, 1],
    ["Anchor", -2, -10, south],
    ["Wisp", 3, -9, south, 1],
    ["Bastion", 0, -30],
  ]),
  "ai-7": district(2, "藤見辻", "交差点で二基の固定砲が交差", [
    ["Anchor", 0, -14],
    ["Anchor", 3, -10, 2.9],
    ["Hound", -8, -10, east],
    ["Hound", 18, -10],
    ["Sentinel", -4, -28, west, 2],
    ["Sentinel", -3, -11, south, 1],
    ["Sentinel", 0, -30],
  ]),
  "ai-9": district(3, "宵月台", "交差点を両脇から追跡機が挟む", [
    ["Hound", -7, -10, east],
    ["Hound", 8, -11, west],
    ["Hound", 2, -20],
    ["Wisp", 2, -22, south, 1],
    ["Wisp", 21, -14, south, 2],
    ["Sentinel", 3, -10, south, 2],
    ["Sentinel", -2, -13, south, 2],
    ["Sentinel", 0, -30],
  ]),
  "ai-8": district(2, "朝霧橋", "中央に重装二列、東に追跡機", [
    ["Bastion", 2, -20],
    ["Wisp", 22, -2, south, 2],
    ["Hound", 18, -11, west],
    ["Hound", -15, -29, west],
    ["Wisp", -2, -31, west, 2],
    ["Bastion", 0, -30],
  ]),
};
export const districts = originals.map(d => revisions[d.key] ? { ...revisions[d.key], key: d.key } : d);
