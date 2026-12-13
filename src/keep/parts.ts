import {
  SET_LABEL,
  SETS,
  anchor,
  bar,
  body,
  button,
  cards,
  chip,
  columns,
  crosshair,
  damage,
  device,
  headTag,
  heading,
  label,
  mountUi,
  opponentCard,
  over,
  page,
  picture,
  pips,
  ring,
  row,
  split,
  screen,
  sheet,
  stack,
  stat,
  tabs,
  testGround,
  troopCard,
  type Device,
  type RingOpts,
  type SetName,
  type TroopCardData,
} from "./ui";

/*
 * The parts library's sample page (/keep/parts/, docs/keep/ui/README.md): every part in its states
 * with KEEP's own words, a column for each set of tokens, on the screens of a PC and a phone. It is built from the parts alone, as every screen is.
 */

const TROOPS: TroopCardData[] = [
  { kind: "rifle", name: "歩兵", level: 4, max: 10, gauges: [{ name: "体力", was: 120, now: 134 }, { name: "攻撃", was: 18, now: 20 }], cost: { value: 420, time: "12分" }, press: { text: "強化", kind: "act" } },
  { kind: "heavy", name: "重装", level: 2, max: 10, gauges: [{ name: "体力", was: 310, now: 347 }, { name: "攻撃", was: 26, now: 29 }], training: { share: 0.38, left: "7分40秒" }, press: { text: "強化", kind: "act", disabled: true } },
  { kind: "charger", name: "突撃", level: 6, max: 10, gauges: [{ name: "体力", was: 160, now: 179 }, { name: "攻撃", was: 28, now: 31 }], cost: { value: 1180, time: "1時間" }, press: { text: "強化", kind: "act", disabled: true } },
  { kind: "sniper", name: "狙撃", level: 3, max: 10, gauges: [{ name: "体力", was: 90, now: 101 }, { name: "攻撃", was: 64, now: 72 }], cost: { value: 760, time: "30分" }, press: { text: "強化", kind: "act", disabled: true } },
  { kind: "turret", name: "砲台", level: 1, max: 10, gauges: [{ name: "体力", was: 400, now: 448 }, { name: "攻撃", was: 12, now: 13 }], cost: { value: 300, time: "5分" }, press: { text: "強化", kind: "act", disabled: true } },
  { kind: "drone", name: "見張り", level: 10, max: 10, gauges: [{ name: "体力", was: 80, now: null }, { name: "攻撃", was: 9, now: null }], press: { text: "最大", kind: "plain", disabled: true } },
];

function fight(set: SetName, d: Device): HTMLElement {
  return device(set, d, [
    testGround([]),
    anchor("top-left", [over([stat(1280, { icon: "cup", step: 2 })]), over([stat(3, { icon: "star", step: 1, unit: "/ 3", tone: "gain" })])]),
    anchor("top", [over([row([chip("rifle", 3, "enemy"), chip("heavy", 1, "enemy"), chip("sniper", 2, "enemy"), chip("turret", 1, "enemy")])])]),
    anchor("top-right", [over([stat("2:41", { icon: "clock", step: 2 })])]),
    anchor("centre", [stack([row([headTag("重装", 0.42), damage(36), damage(112, true)], "group"), crosshair()], "group", "centre")]),
    anchor("bottom-left", [over([stack([label("体力"), bar(0.72, "mine", 2)])])]),
    anchor("bottom", [button("核を取る", { kind: "act", step: 3, key: "E" })]),
    anchor("bottom-right", [over([stat(24, { step: 4, unit: "/ 30" })])]),
  ]);
}

function barracks(set: SetName): HTMLElement {
  return device(set, "pc", [
    screen({ title: "兵舎", under: tabs(["兵士", "守り", "攻める"], 0) }, [
      stack([row([stat("1,240", { icon: "res", step: 2, name: "資材" })], "in", "end"), cards(TROOPS.map(troopCard))], "group"),
    ]),
  ]);
}

function scout(set: SetName): HTMLElement {
  return device(set, "pc", [
    testGround([]),
    anchor("centre", [
      sheet("偵察", [
        opponentCard({ name: "みなと", trophies: 1312, win: 28, lose: 12, kinds: [{ kind: "rifle", count: 4 }, { kind: "heavy", count: 2 }, { kind: "turret", count: 1 }, { kind: "drone", count: 2 }] }),
        row([button("次へ", { kind: "plain", step: 2 }), button("攻める", { kind: "act", step: 3, key: "Enter" })], "in", "between"),
      ]),
    ]),
  ]);
}

function kit(set: SetName): HTMLElement {
  return device(set, "pc", [
    screen({ title: "部品の見本" }, [
      stack(
        [
          stack([heading("トロフィー 1,280", 4), heading("兵舎", 3), heading("強化の中身", 2), label("体力・攻撃・資材", 1)], "group"),
          row([button("攻める", { kind: "act", step: 3, key: "Enter" }), button("強化", { kind: "act", cost: { icon: "res", value: 420 } }), button("次へ", { kind: "plain" }), button("盾を外す", { kind: "danger" }), button("強化", { kind: "act", disabled: true })]),
          row([pips(4, 10), chip("cup", 1280, "gain"), chip("shield", "2時間", "mine"), chip("rifle", 3, "enemy"), stat("+28", { icon: "cup", tone: "gain" }), stat("−12", { icon: "cup", tone: "loss" })], "group"),
          row([bar(0.8, "mine", 2), bar(0.45, "enemy", 2), bar(0.3, "gain", 2), bar(0.15, "warn", 2)], "group"),
          body("核を取られた守りは1時間、盾で守られる。盾のあいだは誰にも攻められないが、自分から攻めると盾は外れる。"),
        ],
        "group",
      ),
    ]),
  ]);
}

/** 配置 on a phone: a post pressed, the ring of kinds open on it (P-7), one out for want of room. */
const RING_SAMPLE: RingOpts = {
  choices: [
    { mark: "rifle", name: "歩兵", cost: 1, chosen: true, onPress: () => {} },
    { mark: "heavy", name: "重装", cost: 2, onPress: () => {} },
    { mark: "charger", name: "突撃", cost: 1, onPress: () => {} },
    { mark: "drone", name: "見張り", cost: 1, onPress: () => {} },
    { mark: "sniper", name: "狙撃", cost: 2, out: true, onPress: () => {} },
    { mark: "turret", name: "砲台", cost: 2, out: true, onPress: () => {} },
  ],
  remove: { name: "外す", onPress: () => {} },
};
const rings: (() => void)[] = [];
function defence(set: SetName): HTMLElement {
  const pic = picture("配置図");
  const r = ring(pic);
  rings.push(() => r.show({ x: 150, y: 75 }, RING_SAMPLE));
  return device(set, "phone", [
    screen({ title: "配置" }, [split([pic.el], [stack([row([label("兵舎の枠", 2), stat(15, { step: 2, unit: "/ 16" })], "in", "between"), pips(15, 16)]), row([chip("rifle", 5, "mine"), chip("heavy", 2, "mine")])])]),
  ]);
}

function column(set: SetName): HTMLElement {
  return stack(
    [
      heading(SET_LABEL[set], 4),
      stack([label("戦い・PC"), fight(set, "pc")]),
      stack([label("戦い・スマホ"), fight(set, "phone")]),
      stack([label("偵察・PC"), scout(set)]),
      stack([label("兵舎・PC"), barracks(set)]),
      stack([label("配置・スマホ"), defence(set)]),
      stack([label("部品・PC"), kit(set)]),
    ],
    "group",
  );
}

function draw(): void {
  const p = page(SETS[0], [stack([heading("KEEP 部品集", 3), columns(SETS.map(column))], "group")]);
  document.body.replaceChildren(p);
  // A ring measures itself, so it opens once the page stands.
  requestAnimationFrame(() => rings.forEach((f) => f()));
}

mountUi();
draw();
