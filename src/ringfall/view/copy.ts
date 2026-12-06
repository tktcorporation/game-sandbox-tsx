/**
 * Player-visible copy — single source of truth (docs/ringfall/glossary.md).
 *
 * Every UI string for a defined term must come from here (or helpers below).
 * Renames go through 【元/案/理由】 in glossary.md, then change values here.
 *
 * Lint: `npm run lint:ringfall-copy` — fails on banned synonyms and on raw
 * literals of TERM / PHRASE values outside this file and the allowlist.
 */
import { LEAGUE, leagueOf } from "../meta/trophies";

/** Stable ids for player-facing place / action terms (one concept = one id). */
export type TermId =
  | "camp"
  | "stashShelf"
  | "traderStall"
  | "workshop"
  | "factory"
  | "signal"
  | "gate"
  | "relayBox"
  | "warehouse"
  | "ammo"
  | "refill"
  | "islandGuard"
  | "core"
  | "front"
  | "sortie"
  | "nextHand"
  | "raiseLevel"
  | "raiseLevelReady"
  | "buyAndRaise"
  | "allLevels"
  | "closeLevels"
  | "nextLevel"
  | "lastLevel"
  | "captureCore"
  | "sendToWarehouse"
  | "cutAndExtract"
  | "returningAlive"
  | "arrivedAtWarehouse"
  | "attack"
  | "contest"
  | "revenge"
  | "attackRecord"
  | "lostHolding"
  | "heldHolding"
  | "watch"
  | "today"
  | "tactical"
  | "leap"
  | "shielding"
  | "lostToday"
  | "backToCamp"
  | "hideout"
  | "islandNews"
  | "wares"
  | "buy"
  | "sell"
  | "picked"
  | "emptySlot"
  | "loadout"
  | "otherPlayers"
  | "island"
  | "trophy"
  | "league"
  | "leagueRank"
  | "dailyStars"
  | "dailyBox"
  | "trophyRoad"
  | "period"
  | "nextPeriod"
  | "lastPeriod"
  | "playerName"
  | "changeName"
  | "decide"
  | "organize"
  | "broughtHome"
  | "putInWarehouse"
  | "confirmOrganize"
  | "whereFound"
  | "seeOnMap"
  | "setGoal"
  | "goalActive"
  | "goal"
  | "landed"
  | "defence"
  | "turret"
  | "unplace";

/**
 * Canonical place / action words as the game shows them.
 * Prefer these in new UI. Change a value only with an approved 【元/案/理由】.
 */
export const TERM = {
  camp: "野営地",
  stashShelf: "倉庫の棚",
  traderStall: "商人の屋台",
  /** World label + panel head/side for the hideout station. */
  workshop: "作業場",
  factory: "工場",
  signal: "信号所",
  gate: "門",
  relayBox: "中継ボックス",
  warehouse: "倉庫",
  /** The rounds a gun fires, of three kinds (`AMMO`, glossary 弾). */
  ammo: "弾",
  /** Buying the next raid's rounds up to the cap at the shelves (glossary 補充). */
  refill: "補充",
  islandGuard: "島の守り",
  core: "核",
  front: "前線",
  sortie: "出撃",
  nextHand: "次：",
  /** One-line change if the user prefers another verb (glossary). */
  raiseLevel: "レベルを上げる",
  raiseLevelReady: "レベルを上げられる",
  /** The workshop's second way up: the trader's price for what the level lacks, then the level. */
  buyAndRaise: "足りない分を買って上げる",
  allLevels: "全部のレベルを見る",
  closeLevels: "レベルの一覧を閉じる",
  nextLevel: "次のレベル",
  lastLevel: "最後のレベル",
  captureCore: "核 · 制圧",
  sendToWarehouse: "倉庫へ送る",
  cutAndExtract: "切り上げて生還",
  returningAlive: "生還中",
  arrivedAtWarehouse: "倉庫へ届いた",
  /**
   * Map attack on a rival hold / neighbour front (E4). Was 取り返す.
   * 【元】取り返す 【案】攻める — docs/ringfall/glossary.md (adopted).
   */
  attack: "攻める",
  /**
   * Contested coastal hub not yet held by anyone (TKT-204 案 A).
   * 【元】（なし） 【案】取り合う 【理由】誰と取り合う拠点かを先に見せる
   */
  contest: "取り合う",
  /**
   * Defence-log → attack (TKT-204 案 F / CoC revenge).
   * 【元】（なし）／仕返し 【案】やり返す 【理由】取られた行から攻め先へ
   */
  revenge: "やり返す",
  /** The signal station's list of sorties on the player's holdings (glossary.md 攻めの記録). */
  attackRecord: "攻められた記録",
  /** A sortie that took the holding (the log's 取られた). */
  lostHolding: "取られた",
  /** A sortie the holding held against (the log's 守りきった). */
  heldHolding: "守りきった",
  /** Plays a sortie's record on its small map. */
  watch: "見る",
  /** The calendar day the player is on (glossary.md 日 / 今日). No count of days is shown. */
  today: "今日",
  /**
   * Q: a shock that stops the robots in front for a moment.
   * 【元】アーク 【案】電撃 【理由】「アーク」では何が起きるか分からない（プレイヤーの声）
   */
  tactical: "電撃",
  /**
   * Z: a leap straight up and a glide away.
   * 【元】離脱ジャンプ 【案】滑空ジャンプ 【理由】「離脱」は脱出（レイドを出る）と読める。実際は跳んで滑空する移動（プレイヤーの声）
   */
  leap: "滑空ジャンプ",
  /**
   * Island-wide shield after an outer hub is taken (作り順③).
   * 【元】（なし）／保護中（新規島） 【案】守り中 【理由】取られたあとの島全体の盾。新規保護と語を分けず「守り」に寄せる
   */
  shielding: "守り中",
  /**
   * Loss-cap readout for outer hubs (作り順③).
   * 【元】（なし） 【案】今日取られた 【理由】喪失上限が見える。内部名は出さない
   */
  lostToday: "今日取られた",
  backToCamp: "野営地に戻る",
  /** Modules collectively (医務室・倉庫・ポーチ). Not the station name. */
  hideout: "隠れ家",
  islandNews: "島の知らせ",
  wares: "売り物",
  /** 商人の屋台の二つの列（左が売り物、右が倉庫）。 */
  buy: "買う",
  sell: "売る",
  /** 倉庫の棚で、次の出撃に持っていく物に入っている印。 */
  picked: "持っていく",
  /** 持っていく物の、何も入っていない枠。 */
  emptySlot: "空き",
  loadout: "持っていく物",
  /**
   * 信号所の側見出し・カード見出し（glossary.md 別プレイヤー）。
   * 【元】お隣の島 【案】別プレイヤー 【理由】隣り合っている必要はなく、「お隣」では何の相手か分からない
   */
  otherPlayers: "別プレイヤー",
  island: "島",
  /** Ranking T1 — signal station / results. */
  trophy: "トロフィー",
  /**
   * Trophy band label (CoC league; display from day 1).
   * 【元】（なし） 【案】リーグ 【理由】帯の名前の見出し。数値帯は trophies.leagueOf
   */
  league: "リーグ",
  /** A place in a league's order. */
  leagueRank: "順位",
  /**
   * 攻めで取った星の、その日の数（docs/ringfall/daily-stars.md）。野営地の頭・答え合わせ・攻めから戻った帯。
   * 【元】（なし） 【案】今日の星 【理由】日ごとに数え直すのが名前で分かる
   */
  dailyStars: "今日の星",
  /** 今日の星が揃った日に一度だけ出る報酬。 */
  dailyBox: "今日の箱",
  /**
   * トロフィーの節目ごとの一度きりの報酬（docs/ringfall/daily-stars.md）。信号所のカードと答え合わせ。
   * 【元】（なし） 【案】トロフィーの道 【理由】トロフィーを上っていく道の節目で受け取る
   */
  trophyRoad: "トロフィーの道",
  /**
   * The days a league lasts (docs/ringfall/leagues.md).
   * 【元】（なし） 【案】期間 【理由】リーグの区切り。シーズンと呼ぶとリセットに読める
   */
  period: "期間",
  /** The league the trophies now point to, for the next period. */
  nextPeriod: "次の期間",
  /** The league and place of the period before. */
  lastPeriod: "前の期間",
  /** The name other players see. */
  playerName: "名前",
  changeName: "変える",
  decide: "決める",
  /**
   * Post-raid stash tidy (モンハンの報酬画面にあたる).
   * 【元】（なし） 【案】倉庫の整理 【理由】倉庫・倉庫の棚と同じ語でつなぐ
   */
  organize: "倉庫の整理",
  /** Results / organize column for items that came home this raid. */
  broughtHome: "持ち帰った物",
  /** Organize action: move a pending item into the stash. */
  putInWarehouse: "倉庫に入れる",
  /** Organize confirm (enabled when pending is empty). */
  confirmOrganize: "確定",
  /** Entry on a material row to open sources. */
  whereFound: "どこで取れる",
  /** Sources → set that valuable as the goal and open the departure map on that POI. */
  seeOnMap: "地図で見る",
  /** Mark a valuable as the hunt target. */
  setGoal: "目標にする",
  /**
   * Shown instead of 目標にする while that valuable is already the hunt target.
   * 【元】目標にする（押しても状態が分からない） 【案】目標にしている 【理由】いまの目標が一目で分かる
   */
  goalActive: "目標にしている",
  /** Raid toast / map prefix for the hunt target. */
  goal: "目標",
  /**
   * Landing banner verb after the region name.
   * 【元】（なし） 【案】に着いた 【理由】着地で今いる地域を言う
   */
  landed: "に着いた",
  /** The factory's tab where the owner lays out a holding's defence (glossary.md 守り, docs/ringfall/defence-layout.md). */
  defence: "守り",
  /** The factory's piece that never leaves its place (`turrets`). */
  turret: "砲台",
  /** Takes the piece off a place of the defence. */
  unplace: "外す",
} as const satisfies Record<TermId, string>;

/** The robots' kinds by name: the factory's panel and the defence's pieces. */
export const ROBOT_NAME = { grunt: "グラント", heavy: "ヘビー", drone: "ドローン", charger: "チャージャー", titan: "タイタン" } as const;

/** The places of a holding's defence by what they are (docs/ringfall/defence-layout.md 守りの場所). */
export const SPOT_NAME = { core: "核", gate: "入口", high: "高所", cover: "遮蔽", back: "奥" } as const;

/** Full live phrases built from TERM. */
export const PHRASE = {
  /** The magazine is empty and no rounds of its kind are carried. */
  outOfAmmo: "弾切れ",
  nextWorkshopRaise: `${TERM.nextHand}${TERM.workshop} · ${TERM.raiseLevel}`,
  nextFactoryRaise: `${TERM.nextHand}${TERM.factory} · ${TERM.raiseLevel}`,
  /** Departure opens only at the gate (車両 deleted 2026-11-24). */
  nextGate: `${TERM.nextHand}${TERM.gate}から${TERM.sortie}`,
  sortieDo: `${TERM.sortie}する`,
  /** The departure set to 攻める with no holding on its list. */
  /** The core's sortie (view/jump.ts): its sheet's title, its way back, the prompt at the core and the banners on the way out and back. */
  jumpBack: "戻る",
  jumpPrompt: `別プレイヤーを${TERM.attack}`,

  /** A sortie's results: the core taken, or the holding held against it. */
  sortieTaken: TERM.captureCore,
  sortieHeld: "攻めきれず",
  /** A sortie's clock under the compass: the time left before it ends and the player is taken back; once the core is taken, what comes when it runs out. */
  sortieLeft: "攻めの残り",
  sortieAfter: `${TERM.captureCore}済み · 核ですぐ戻れる`,
  /** The use key at the core a sortie took: back at once. */
  sortieBack: "今すぐ戻る",
  /** Out of the sortie's ground: the seconds before it ends there, and the way to call it off. */
  sortieOutside: "範囲の外 · 核の方へ戻る",
  /** The toast a minute before a sortie ends. */
  sortieMinute: "あと 1 分で戻る",
  factoryRaiseReady: `${TERM.factory} · ${TERM.raiseLevelReady}`,
  sideWorkshop: TERM.workshop,
  sideFactory: TERM.factory,
  islandGuardVia: `の${TERM.islandGuard}に回る`,
  islandGuardWent: `の${TERM.islandGuard}に回った`,
  /** Live capture prompt — 「を始める」 is part of the line today. */
  captureStart: `${TERM.captureCore}を始める`,
  /**
   * Trader / shelves when the warehouse is full and another level exists.
   * 【元】倉庫が満杯：売るか、倉庫の棚で倉庫を上げる
   * 【案】倉庫が満杯：売るか、作業場で倉庫を上げる
   * 【理由】上げる入口を作業場に一本化した（屋台の満杯案内も同じ）
   */
  warehouseFullRaise: `${TERM.warehouse}が満杯：売るか、${TERM.workshop}で${TERM.warehouse}を上げる`,
  /** Shelves when full at the top warehouse level (sell only). */
  warehouseFullSell: `${TERM.warehouse}が満杯：売る`,
  /**
   * Results line when overflow waits for 倉庫の整理 (no silent sale).
   * 【元】倉庫に入らなかった n 点 …クレジット
   * 【案】倉庫に入りきらない n 点 · 倉庫の整理
   * 【理由】売ったのではなく、これから選ぶことを示す
   */
  stashOverflowOrganize: `${TERM.warehouse}に入りきらない`,
  /** Next hand while pending remains. */
  nextOrganize: `${TERM.nextHand}${TERM.stashShelf} · ${TERM.organize}`,
  /** Results / news after organize sold chosen items. */
  organizeSold: `${TERM.organize}で売った`,
} as const;

/**
 * Landing banner when a hunt goal is set: 「ダム湖に着いた」.
 * 【元】入口名だけ 【案】{地域}に着いた 【理由】目標の地域と揃える
 */
export const landedIn = (region: string) => `${region}${TERM.landed}`;

/**
 * Landing banner sub: 「タイタンは発着場（474 m）」.
 * 【元】（なし） 【案】{入手先}は{拠点}（○ m） 【理由】着地で目標までの距離
 */
export const goalIsAt = (where: string, place: string, metres: number) => (where === place ? `${place}（${metres} m）` : `${where}は${place}（${metres} m）`);

/**
 * Compass mark when hunting: 「タイタン 474m」.
 * 【元】距離だけ 【案】{入手先} ○m 【理由】何へ向かうか分かる
 */
export const goalCompass = (where: string, metres: number) => `${where} ${metres}m`;

/**
 * 島の知らせの一語印。taken = 別プレイヤーに取られた／wiped = 相手の攻めを守りきった／retaken = 核 · 制圧で戻した。
 */
export const LOG_WORD = {
  taken: "奪取",
  wiped: "撃退",
  retaken: "制圧",
} as const;

/** 出撃の行名（同じ一手は同じ行名）。 */
export const PLAN_GOAL = "目的";

/** 信号所に残す島の知らせの件数（2026-11-24 決定）。 */
export const NEWS_KEEP = 10;

/**
 * お隣の拠点を制圧した／攻めきれなかった一行（リザルト／信号所）。
 * 【元】{お隣}の{拠点}を取った · トロフィー +n · 倉庫へ届く
 * 【案】{お隣}の{拠点}を制圧した · … 【理由】核のプロンプトと同じ攻めの物語（TKT-204 案 E）
 */
export function newsIncursion(owner: string, node: string, won: boolean, trop?: number): string {
  if (won) {
    const tropBit = trop != null && trop > 0 ? ` · ${TERM.trophy} +${trop}` : "";
    return `${owner}の${node}を制圧した${tropBit} · 倉庫へ届く`;
  }
  return `${owner}の${node}を攻めきれなかった`;
}

/**
 * Live core prompt for a rival-held hub (TKT-204 案 E).
 * 【元】E 核 · 制圧を始める 浄水場 【案】E ツバキの浄水場を攻める
 */
export function attackCapturePrompt(whoHub: string): string {
  return attackGoal(whoHub);
}

/**
 * Mid-capture / toast while holding a rival hub's core (TKT-204 案 E).
 * 【元】核 · 制圧 浄水場 【案】ツバキの浄水場を制圧
 */
export function attackCapturing(whoHub: string): string {
  return `${whoHub}を制圧`;
}

/**
 * Toast / result after seizing a rival hub (TKT-204 案 E).
 * 【元】制圧した · 浄水場 【案】ツバキの浄水場を制圧した
 */
export function attackSeized(whoHub: string): string {
  return `${whoHub}を制圧した`;
}

/**
 * トロフィーの前後と内訳（リザルト／信号所／起動時）。増減が無い側は出さない。
 * 【元】トロフィー {前} → {後}（取った +a · 取られた −b）
 * 【案】…（取った +a · 守りきった +d · 取られた −b）
 * 【理由】攻め／守りの内訳（design-direction トロフィーと物資）
 */
/**
 * A line of 島の知らせ or the trophies as markup: each part between ' · ' (and a （…） after the
 * count) its own span, so the line reads as names and numbers beside each other, not a sentence.
 */
export function lineHtml(line: string): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const why = line.indexOf("（");
  const head = why < 0 ? line : line.slice(0, why);
  const parts = head.split(" · ").map((p) => `<span>${esc(p)}</span>`).join('<i class="dot"> · </i>');
  return why < 0 ? parts : `${parts}<span class="trop-why">${esc(line.slice(why))}</span>`;
}

export function trophyLine(before: number, after: number, gained = 0, lost = 0, defended = 0, failed = 0): string {
  const parts: string[] = [];
  if (gained > 0) parts.push(`取った +${gained}`);
  if (defended > 0) parts.push(`守りきった +${defended}`);
  if (failed > 0) parts.push(`攻めきれず −${failed}`);
  if (lost > 0) parts.push(`取られた −${lost}`);
  const mid = parts.length ? `（${parts.join(" · ")}）` : "";
  return `${TERM.trophy} ${before.toLocaleString("ja-JP")} → ${after.toLocaleString("ja-JP")}${mid}`;
}

/**
 * Trophy header label with league band (day-1 surface).
 * 【元】トロフィー 【案】トロフィー · 銅 【理由】リーグ帯を常時見せる（開始 1000＝銅）
 */
export function trophyHead(trophies: number, league?: number | null): string {
  // The league joined for the period when the server has told it, else the trophies' band.
  return `${TERM.trophy} · ${league != null ? (LEAGUE[league]?.name ?? leagueOf(trophies).name) : leagueOf(trophies).name}`;
}

/** 島の知らせの控え: 新しい行を先頭に足し、最新 NEWS_KEEP 件だけ残す。 */
export function pushNews(prev: readonly string[], lines: readonly string[]): string[] {
  const fresh = lines.map((s) => s.trim()).filter(Boolean);
  if (!fresh.length) return prev.length ? [...prev] : [];
  return [...fresh, ...prev].slice(0, NEWS_KEEP);
}

/**
 * 起動時の一枚（留守中の対人）: 控えに増えた行のうち、トロフィー行は別枠、残りは島の知らせ。
 * 同じ文が二度入っても件数で差を取る（Set だと二度目が落ちる）。どちらも空なら null。
 */
export function awaySheetParts(
  beforeNews: readonly string[],
  afterNews: readonly string[],
): { lines: string[]; trop: string | null } | null {
  const left = new Map<string, number>();
  for (const l of beforeNews) {
    if (!l.trim()) continue;
    left.set(l, (left.get(l) ?? 0) + 1);
  }
  const fresh: string[] = [];
  for (const l of afterNews) {
    if (!l.trim()) continue;
    const n = left.get(l) ?? 0;
    if (n > 0) left.set(l, n - 1);
    else fresh.push(l);
  }
  if (!fresh.length) return null;
  const trop = fresh.find((l) => l.startsWith(TERM.trophy)) ?? null;
  const lines = trop ? fresh.filter((l) => l !== trop) : fresh;
  if (!lines.length && !trop) return null;
  return { lines, trop };
}

/** 島の知らせ: 核 · 制圧で拠点を戻した行（旧・取り返した）。 */
export function newsRetaken(at: string): string {
  return `${at}を制圧した · 倉庫へ届く`;
}

/**
 * 島の知らせ: 別プレイヤーの攻めに陣地を取られた行。失うのは陣地とその収入だけ（島の守りは倉庫へ戻る）。
 */
export function newsTaken(at: string, who: string): string {
  return `${who}に${at}を取られた`;
}

/**
 * 島の知らせ: 相手の攻めを守りきった行。
 * 【元】{拠点}で{誰}を撃退した
 * 【案】{誰}が{拠点}を攻めた · 守りきった
 * 【理由】相手の普段のレイドで攻められる。育てた守りが効いたことを言う（方向 A）
 */
export function newsWipedEnemy(at: string, who: string): string {
  return `${who}が${at}を${TERM.attack} · 守りきった`;
}

/**
 * The next hand to the front's node. Every raid sets out from the gate, so the line names only
 * where to go (【元】次：門から出撃 · 前線：{拠点} 【理由】18 字を超える文。門は言わずとも分かる).
 */
export function nextFront(name: string): string {
  return `${TERM.nextHand}${TERM.front} · ${name}`;
}

/** The next hand while the front waits on a node taking root (docs/ringfall/rooting.md): the node and its time left. */
export function nextRooting(name: string, clock: string): string {
  return `${TERM.nextHand}${name}が根づく · ${clock}`;
}

/** First sessions: the front's node with 核 · 制圧, so the line's middle is named. */
export function nextFrontCapture(name: string): string {
  return `${TERM.nextHand}${name} · ${TERM.captureCore}`;
}

/** Next-hand line for another player's holding (E4: 攻める); the owner is on the departure. */
export function nextAttack(hub: string): string {
  return `${TERM.nextHand}${hub}を${TERM.attack}`;
}

/** The core's sortie sheet's title (view/jump.ts): 「浄水場の核から攻める」. */
export function jumpTitle(hub: string): string {
  return `${hub}の核から${TERM.attack}`;
}

/** The departure's line for a holding the signal station pointed at, after its owner's name: 「 · 補給所の核から攻める」. */
export function reachFrom(hub: string): string {
  return ` · ${hub}の核から${TERM.attack}`;
}

/** The same line while the player does not hold that node: 「 · 先に補給所を取る」. */
export function reachAfter(hub: string): string {
  return ` · 先に${hub}を取る`;
}

/** Back from the core's sortie: 「浄水場の核に戻った」. */
export function jumpHome(hub: string): string {
  return `${hub}の核に戻った`;
}

/**
 * Goal / 出撃の目的 for a rival hub (TKT-204 案 D).
 * 【元】前線：浄水場 【案】ツバキの浄水場を攻める 【理由】野営と出撃を同じ言い方に
 */
export function attackGoal(whoHub: string): string {
  return `${whoHub}を${TERM.attack}`;
}

/**
 * Scout defence line under an 攻める row (TKT-204 案 B).
 * 【元】（なし） 【案】工場 Lv3 · 島の守り 1 【理由】CoC の攻撃前の守り要約
 */
export function attackScoutDef(factory: number, guard: number): string {
  return `${TERM.factory} Lv${factory} · ${TERM.islandGuard} ${guard}`;
}

/**
 * Island shield remaining time (作り順③).
 * 【元】（なし） 【案】守り中 · あと 3:24 【理由】残り時間が分かる（CoC の盾タイマー）
 */
export function shieldLine(remainMs: number): string {
  const sec = Math.max(0, Math.ceil(remainMs / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const clock = h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  return `${TERM.shielding} · あと ${clock}`;
}

/**
 * Outer-hub loss cap readout (作り順③).
 * 【元】（なし） 【案】今日取られた 1/1 【理由】喪失上限が見える
 */
export function lostTodayLine(lost: number, cap: number): string {
  return `${TERM.lostToday} ${lost}/${cap}`;
}

/**
 * League band change on results (TKT-219).
 * 【元】（なし） 【案】リーグ · 銅 → 銀 【理由】昇格・降格が一目で分かる
 */
export function leagueChangeLine(from: string, to: string): string {
  return `${TERM.nextPeriod} · ${from} → ${to}${TERM.league}`;
}

/**
 * League win-bonus materials preview / results (TKT-219).
 * 【元】（なし） 【案】物資 +3 【理由】勝ちボーナスをトロフィーと分けて見せる
 */
export function winBonusMark(n: number): string {
  return `物資 +${n}`;
}

/**
 * Scout odds under an 攻める row (TKT-218).
 * 【元】トロフィー +32 【案】トロフィー +N / −M 【理由】取れば +N・失敗で −M を攻める前に見せる
 */
export function attackScoutTrop(win: number, lose: number): string {
  return `${TERM.trophy} +${win} / −${lose}`;
}

/**
 * Raid star + trophy delta on results (TKT-218).
 * 【元】（なし） 【案】★★☆ · トロフィー +20 【理由】星と増減をリザルトに出す
 */
export function raidStarsLine(stars: number, delta: number): string {
  const s = Math.max(0, Math.min(3, Math.round(stars)));
  const marks = `${"★".repeat(s)}${"☆".repeat(3 - s)}`;
  const signed = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : "+0";
  return `${marks} · ${TERM.trophy} ${signed}`;
}

/**
 * First-time multiplayer guide cards (TKT-204 案 C / 2026-11-26 early-MP).
 * Shown at first camp (not only at the gate).
 */
export const MP_HOWTO_CARDS: readonly { title: string; body: string }[] = [
  {
    title: TERM.otherPlayers,
    // 【元】お隣の島は最初から外側の拠点を攻めてくる。
    // 【案】地図にも最初から出る、を足す 【理由】初日可視化：隣島の存在を地図で先に見せる
    // 【元】…外側の拠点を攻めてくる。
    // 【案】島で占領した拠点を攻めてくる 【理由】攻められる場所＝占領した陣地（holdings-raid.md）
    body: `${TERM.otherPlayers}の島は地図に最初から出る。留守のあいだ、島で占領した拠点を攻めてくる。`,
  },
  {
    title: TERM.attack,
    // 【元】門の「攻める」に別プレイヤーの陣地が一覧で出る。選ぶとその拠点へ短く攻めに行く。取れば…
    // 【案】自分の核から出る 【理由】攻めは、同じ拠点を持つ相手へ自分の核から出る形になった（sim/jump.ts）
    body: `自分の拠点の核から、同じ拠点を持つ別プレイヤーを攻めに出られる。取れば${TERM.trophy}が増え、終わると核に戻る。`,
  },
  {
    title: TERM.captureCore,
    // 【元】相手の拠点を核 · 制圧すると…
    // 【案】相手の拠点の核を制圧すると… 【理由】ユーザー承認済み（TKT-218）
    body: `相手の拠点の核を制圧すると${TERM.trophy}が増える。取られたら${TERM.islandNews}から${TERM.revenge}。`,
  },
];

/** Guide next / done button labels (TKT-204 案 C). */
export const mpHowtoNext = (last: boolean): string => (last ? "分かった" : "次へ");

/** Re-export for view callers (canonical: meta/neighbours.ts). */
export { aiLabel } from "../meta/neighbours";

/** 拠点の収入 collected at the camp (glossary.md 拠点の収入): made by the clock at each holding. */
export function incomeLine(credits: number): string {
  return `拠点の収入 +${credits.toLocaleString("ja-JP")} クレジット`;
}

/** 島の守り of holdings lost, back in the stash (決定 B: a holding taken never takes its owner's things). */
export function parcelsBackLine(n: number): string {
  return `${TERM.islandGuard} ×${n} · 倉庫へ戻った`;
}

/** 拠点の収入 already collected at holdings another player had taken before, given back to them. */
export function clawBackLine(credits: number): string {
  return `取られた陣地の収入 −${credits.toLocaleString("ja-JP")} クレジット`;
}

export function moduleRaiseReady(moduleName: string): string {
  return `${moduleName} · ${TERM.raiseLevelReady}`;
}

export function relayOf(poiName: string): string {
  return `${poiName}の${TERM.relayBox}`;
}

/**
 * Hard-banned in UI sources. Lint fails.
 * Adopted synonyms from glossary live here (not in PENDING).
 */
export const BANNED: { bad: string; keep: TermId; note: string }[] = [
  { bad: "デポ", keep: "relayBox", note: "brief は中継ボックス" },
  { bad: "depot", keep: "relayBox", note: "内部英名をプレイヤーに出さない" },
  { bad: "parcel", keep: "islandGuard", note: "島の守り" },
  { bad: "pad", keep: "core", note: "発着場は拠点名で出す" },
  { bad: "工房", keep: "workshop", note: "画面ラベルは作業場" },
  { bad: "自軍のロボット", keep: "factory", note: "側タイトルも工場" },
  { bad: "次の段を上げる", keep: "raiseLevel", note: "レベルを上げる" },
  { bad: "次の段を上げられる", keep: "raiseLevelReady", note: "レベルを上げられる" },
  { bad: "段を上げる", keep: "raiseLevel", note: "レベルを上げる" },
  { bad: "遠征", keep: "attack", note: "遠征は無くなった。別プレイヤーの陣地は攻めで取る" },
  { bad: "仕返し", keep: "revenge", note: "やり返す（TKT-204 案 F）" },
  { bad: "取り返す", keep: "attack", note: "攻めるに統合（E4）" },
  { bad: "お隣", keep: "otherPlayers", note: "別プレイヤー（隣り合っている必要はない）" },
  { bad: "アーク", keep: "tactical", note: "電撃（何が起きるかが分かる名前）" },
  { bad: "離脱ジャンプ", keep: "leap", note: "滑空ジャンプ（脱出と読まれない）" },
  /**
   * Exact match only in lint (送る ⊂ 倉庫へ送る). 中継ボックスの「倉庫へ送る」は別 TERM.
   */
  { bad: "送る", keep: "sendToWarehouse", note: "倉庫へ送るは別語" },
];

/**
 * Pending renames (glossary 【元/案/理由】). Lint warns only after TERM[keep] no longer equals
 * `bad` (so the live SoT can keep the old word until approval). Nested-in-other-TERM bad
 * words use exact match (same as BANNED) so 倉庫へ送る is never flagged for 送る.
 */
export const PENDING_SYNONYMS: { bad: string; keep: TermId; note: string }[] = [];

/** TERM + PHRASE string values, longest first — for lint. */
export const COPY_VALUES = [...Object.values(TERM), ...Object.values(PHRASE)].sort((a, b) => b.length - a.length);

/** A league's name as a heading: 銀リーグ. */
export const leagueTitle = (name: string) => `${name}${TERM.league}`;

/** A place in a league: 12位 / 48. */
export const rankLine = (rank: number, size: number) => `${rank}位 / ${size}`;

/** The time a build has left: 2時間5分 from an hour up, 4分30秒 under it (docs/ringfall/build-time.md). */
export function buildClock(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}時間${Math.floor((s % 3600) / 60)}分`;
  return s >= 60 ? `${Math.floor(s / 60)}分${String(s % 60).padStart(2, "0")}秒` : `${s}秒`;
}

/** The time left in the period: 残り 3日 5時間, or 残り 5時間 on its last day. */
export function periodLeft(ms: number): string {
  const h = Math.max(0, Math.floor(ms / 3600000));
  const d = Math.floor(h / 24);
  return d > 0 ? `残り ${d}日 ${h % 24}時間` : `残り ${h}時間`;
}
