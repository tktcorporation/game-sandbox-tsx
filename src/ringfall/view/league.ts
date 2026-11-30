/*
 * 信号所のリーグ（`#hub-league`、docs/ringfall/leagues.md）: 今の期間に入っているリーグと順位、
 * 期間の残り、次の期間のリーグ、前の期間の順位。下にリーグごとの一覧（上位と自分の前後）を並べ、
 * 札で別のリーグの上位も見られる。名前はここで変える。開くたびに今のトロフィーと名前を送ってから読む。
 */
import { readLeague, sendStanding } from "../island-net";
import { cleanName, loadIdentity, rename } from "../meta/identity";
import { errorText } from "../meta/island-errors";
import { LEAGUE_PERIOD, leagueName, nextLeague, parseBoard, type LeagueBoard, type StandingRow } from "../meta/leagues";
import { LEAGUE, TROPHY } from "../meta/trophies";
import type { Profile } from "../meta/profile";
import { TERM, leagueTitle, periodLeft, rankLine } from "./copy";
import { lockIcon } from "./icons";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => Math.max(0, Math.round(n)).toLocaleString("ja-JP");

type Conn = { t: "wait" } | { t: "none" } | { t: "error"; error: string } | { t: "ok"; board: LeagueBoard };

export class LeaguePanel {
  private conn: Conn = { t: "wait" };
  /** Bumped by each read, so a late answer to an earlier one is dropped. */
  private ask = 0;
  /** The league shown when the player picked another than their own. */
  private view: number | null = null;
  /** Whether the name is being typed. */
  private naming = false;

  constructor(private get: () => Profile) {}

  /** The signal station opened: the standing sent, then the player's own league read. */
  open() {
    this.view = null;
    this.naming = false;
    void this.read(true);
  }

  /** The trophies moved while the station is open (the island's sync): sent again and the board read anew, on the league shown. */
  resend() {
    void this.read(true);
  }

  cancel() {
    this.ask++;
  }

  private async read(send: boolean) {
    const ask = ++this.ask;
    if (this.conn.t !== "ok") this.conn = { t: "wait" };
    this.paint();
    if (send) await sendStanding(this.get().trophies ?? TROPHY.start);
    if (ask !== this.ask) return;
    // With no league of their own yet, the player first sees the league their trophies point to.
    const r = await readLeague(nextLeague(this.get().trophies ?? TROPHY.start), this.view ?? undefined);
    if (ask !== this.ask) return;
    if (!r.ok) this.conn = r.error === "no-island-server" || r.error === "no-database" ? { t: "none" } : { t: "error", error: r.error };
    else this.conn = { t: "ok", board: r.body };
    this.paint();
  }

  /** Draws `raw` as the board read (the shots gate); false when it does not read. */
  show(raw: unknown): boolean {
    const b = parseBoard(raw);
    if (!b) return false;
    this.ask++;
    this.conn = { t: "ok", board: b };
    this.paint();
    return true;
  }

  /** Handles one of the section's buttons (`lg-…`). */
  act(act: string, arg: string) {
    if (act === "lg-retry") return void this.read(true);
    if (act === "lg-tab") {
      const k = Number(arg);
      const own = this.conn.t === "ok" ? this.conn.board.mine?.league : undefined;
      this.view = k === own ? null : k;
      return void this.read(false);
    }
    if (act === "lg-name") {
      this.naming = true;
      this.paint();
      const el = document.getElementById("lg-name-in") as HTMLInputElement | null;
      el?.focus();
      el?.select();
      return;
    }
    if (act === "lg-name-ok") return this.saveName();
  }

  /** The name typed in, kept and sent; one that is not a name is left as it was. */
  private saveName() {
    const el = document.getElementById("lg-name-in") as HTMLInputElement | null;
    const n = el ? cleanName(el.value) : null;
    if (el && document.activeElement === el) el.blur();
    this.naming = false;
    if (n && n !== loadIdentity().name) {
      rename(n);
      return void this.read(true);
    }
    this.paint();
  }

  /**
   * Enter in the name field keeps it, but not the Enter that confirms an input method's conversion:
   * that one ends the conversion and the typing goes on (`isComposing`, and WebKit's `keyCode` 229).
   */
  key(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return;
    if (this.naming && e.key === "Enter" && (e.target as HTMLElement | null)?.id === "lg-name-in") {
      e.preventDefault();
      this.saveName();
    }
  }

  /** Whether the name's field is on the page: then nothing redraws it, so typing (and an input method's conversion) goes on. */
  typing(): boolean {
    return this.naming && document.getElementById("lg-name-in") !== null;
  }

  /** Draws the section; while the name is being typed only the board is drawn anew, the field itself left as it is. */
  paint() {
    const el = document.getElementById("hub-league");
    if (!el) return;
    const board = document.getElementById("lg-board");
    if (this.typing() && board) board.innerHTML = this.board();
    else el.innerHTML = this.html();
  }

  html(): string {
    const name = loadIdentity().name;
    const nameRow = this.naming
      ? `<div class="lg-name"><small>${TERM.playerName}</small><input id="lg-name-in" type="text" maxlength="24" value="${esc(name)}" autocomplete="off"><button type="button" data-act="lg-name-ok">${TERM.decide}</button></div>`
      : `<div class="lg-name"><small>${TERM.playerName}</small><b>${esc(name)}</b><button type="button" data-act="lg-name">${TERM.changeName}</button></div>`;
    return `<div class="mod open up-card lg-card"><div class="mod-head"><strong>${TERM.league}</strong></div><div class="mod-body"><div id="lg-board">${this.board()}</div>${nameRow}</div></div>`;
  }

  /** The section but the name's field: the league and place, the tabs and the board, or why there is none. */
  private board(): string {
    const c = this.conn;
    if (c.t !== "ok") {
      return c.t === "wait"
        ? `<p class="exp-wait">…</p>`
        : c.t === "none"
          ? `<p class="lock-note">${lockIcon()}${errorText("no-island-server")}</p>`
          : `<p class="lock-note">${lockIcon()}${esc(errorText(c.error))}<button type="button" data-act="lg-retry">もう一度</button></p>`;
    }
    const b = c.board;
    const trop = this.get().trophies ?? TROPHY.start;
    const mine = b.mine;
    const own = mine?.league ?? nextLeague(trop);
    const next = nextLeague(trop);
    const left = periodLeft(b.period.end - Date.now());
    const head =
      `<div class="lg-head"><span class="lg-badge lg-${own}">${esc(leagueTitle(leagueName(own)))}</span>` +
      `<b class="lg-rank">${mine ? esc(rankLine(mine.rank, mine.size)) : "—"}</b><small class="lg-left">${esc(left)}</small></div>`;
    const moves =
      (mine && next !== mine.league
        ? `<p class="lg-move ${next > mine.league ? "up" : "down"}">${TERM.nextPeriod} · ${esc(leagueTitle(leagueName(next)))}</p>`
        : "") +
      (b.last ? `<p class="lg-last">${TERM.lastPeriod} · ${esc(leagueName(b.last.league))} ${b.last.rank}位</p>` : "");
    const tabs = `<div class="lg-tabs">${LEAGUE.map(
      (l, k) =>
        `<button type="button" class="lg-tab lg-${k}${k === b.league ? " on" : ""}${k === own ? " own" : ""}" data-act="lg-tab" data-arg="${k}"><span>${esc(l.name)}</span><small>${b.counts[k] ?? 0}</small></button>`,
    ).join("")}</div>`;
    const row = (r: StandingRow) =>
      `<li class="lg-row${r.me ? " me" : ""}"><span class="lg-n">${r.rank}</span><span class="lg-who">${esc(r.name)}</span><b>${num(r.trophies)}</b></li>`;
    const list = b.top.length
      ? `<ol class="lg-list">${b.top.map(row).join("")}${b.around.length ? `<li class="lg-gap">…</li>${b.around.map(row).join("")}` : ""}</ol>`
      : `<p class="lg-empty">—</p>`;
    const title = `<h4 class="fac-sub">${esc(leagueTitle(leagueName(b.league)))} · ${TERM.leagueRank} ${LEAGUE_PERIOD.top}</h4>`;
    return `${head}${moves}${tabs}${title}${list}`;
  }
}
