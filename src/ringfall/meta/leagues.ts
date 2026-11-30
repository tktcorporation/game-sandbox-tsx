/*
 * リーグの期間（docs/ringfall/leagues.md）: 島は終わりなく育つが、順位は期間ごとに区切る。
 * 期間は LEAGUE_PERIOD.days 日、日本の月曜 0 時に始まる。期間のあいだ入っているリーグは、
 * その期間に初めて報告したときのトロフィーの帯（`leagueIndex()`）で決まり、期間が終わるまで変わらない。
 * トロフィーはそのまま次の期間へ持ち越し、次のリーグはその時のトロフィーの帯で決まる。
 * 純粋な決まりだけを置き、サーバー（worker/api.ts）とブラウザ（island-net.ts、view/league.ts）が同じものを読む。
 */
import { LEAGUE, leagueIndex } from "./trophies";

export const LEAGUE_PERIOD = {
  /** 1 期間の日数。 */
  days: 7,
  /** 一覧の上位の人数。 */
  top: 50,
  /** 自分の前後に出す人数（片側）。 */
  around: 3,
} as const;

const DAY = 24 * 3600 * 1000;
/** 1970-01-05（月）0 時（日本時間）: 期間の数え始め。 */
const EPOCH = Date.UTC(1970, 0, 4, 15);

/** 時刻 `now` の期間: 通し番号と、始まりと終わり（エポックミリ秒）。 */
export function periodOf(now: number): { n: number; start: number; end: number } {
  const len = LEAGUE_PERIOD.days * DAY;
  const n = Math.floor((now - EPOCH) / len);
  const start = EPOCH + n * len;
  return { n, start, end: start + len };
}

/** リーグの番号（0 = 見習い … 6 = 伝説）として読めるか。 */
export const isLeague = (k: unknown): k is number => typeof k === "number" && Number.isInteger(k) && k >= 0 && k < LEAGUE.length;

/** リーグの名前。 */
export const leagueName = (k: number): string => LEAGUE[Math.max(0, Math.min(LEAGUE.length - 1, k))]!.name;

/** 一覧の 1 行: 順位、名前、トロフィー、自分か。 */
export interface StandingRow {
  rank: number;
  name: string;
  trophies: number;
  me?: boolean;
}

/** `GET /api/league` の答え。 */
export interface LeagueBoard {
  period: { n: number; start: number; end: number };
  /** 一覧のリーグ。 */
  league: number;
  /** 各リーグにこの期間いる人数。 */
  counts: number[];
  /** そのリーグの上位。 */
  top: StandingRow[];
  /** 自分の前後（上位に入っていないとき）。 */
  around: StandingRow[];
  /** 自分のこの期間のリーグと順位（この期間に報告がなければ null）。 */
  mine: { league: number; rank: number; trophies: number; size: number } | null;
  /** 自分の前の期間のリーグと順位。 */
  last: { league: number; rank: number; size: number } | null;
}

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

function parseRow(raw: unknown): StandingRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isInt(r.rank, 1, 1e9) || typeof r.name !== "string" || !isInt(r.trophies, 0, 1e6)) return null;
  return { rank: r.rank, name: r.name, trophies: r.trophies, ...(r.me === true ? { me: true } : {}) };
}

const rows = (raw: unknown): StandingRow[] | null => {
  if (!Array.isArray(raw)) return null;
  const out = raw.map(parseRow);
  return out.every((r): r is StandingRow => r !== null) ? out : null;
};

/** サーバーの答えを読む。読めなければ null。 */
export function parseBoard(raw: unknown): LeagueBoard | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const p = b.period as Record<string, unknown> | undefined;
  if (!p || !isInt(p.n, -1e6, 1e6) || !isInt(p.start, 0, Number.MAX_SAFE_INTEGER) || !isInt(p.end, 0, Number.MAX_SAFE_INTEGER)) return null;
  if (!isLeague(b.league) || !Array.isArray(b.counts) || b.counts.length !== LEAGUE.length || !b.counts.every((c) => isInt(c, 0, 1e9))) return null;
  const top = rows(b.top);
  const around = rows(b.around);
  if (!top || !around) return null;
  let mine: LeagueBoard["mine"] = null;
  if (b.mine) {
    const m = b.mine as Record<string, unknown>;
    if (!isLeague(m.league) || !isInt(m.rank, 1, 1e9) || !isInt(m.trophies, 0, 1e6) || !isInt(m.size, 1, 1e9)) return null;
    mine = { league: m.league, rank: m.rank, trophies: m.trophies, size: m.size };
  }
  let last: LeagueBoard["last"] = null;
  if (b.last) {
    const l = b.last as Record<string, unknown>;
    if (!isLeague(l.league) || !isInt(l.rank, 1, 1e9) || !isInt(l.size, 1, 1e9)) return null;
    last = { league: l.league, rank: l.rank, size: l.size };
  }
  return { period: { n: p.n, start: p.start, end: p.end }, league: b.league, counts: b.counts as number[], top, around, mine, last };
}

/** 今のトロフィーで次の期間に入るリーグ。 */
export const nextLeague = (trophies: number): number => leagueIndex(trophies);
