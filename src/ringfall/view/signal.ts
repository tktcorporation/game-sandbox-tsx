/*
 * 信号所（Signal Station）パネルの上の部分（`#hub-exped`）: トロフィーと、その日の島の守り。
 * 開くたびに自分の島をサーバーと同期し、届いた知らせを hub へ渡す。攻める相手はここでは探さない:
 * 出撃地図の輪とレイド中の核（sim/jump.ts）、攻められた記録の「やり返す」から行く。
 */
import { cachedLeague, syncOwn, takeReport, takeSync } from "../island-net";
import { periodOf } from "../meta/leagues";
import type { IslandLogEntry } from "../meta/island-sync";
import { errorText } from "../meta/island-errors";
import { type Profile } from "../meta/profile";
import { lostTodayLine, shieldLine, trophyHead } from "./copy";
import { lockIcon } from "./icons";
import { guardOn, OUTER_GUARD, shieldRemainingMs } from "../meta/outer-guard";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Where the section stands with the server: asking, no server, a failure, or connected. */
type Conn = { t: "wait" } | { t: "none" } | { t: "error"; error: string } | { t: "ok" };

export class SignalPanel {
  private conn: Conn = { t: "wait" };
  /** Bumped by each open, so a late answer to an earlier one is dropped. */
  private ask = 0;

  constructor(
    private get: () => Profile,
    private put: (p: Profile) => void,
    private news: (entries: IslandLogEntry[]) => void,
  ) {}

  /** The signal station opened: this island read anew. */
  open() {
    void this.connect();
  }

  private async connect() {
    const ask = ++this.ask;
    if (this.conn.t !== "ok") this.conn = { t: "wait" };
    this.paint();
    const r = await syncOwn(this.get(), false);
    if (ask !== this.ask) {
      // Closed meanwhile: a first claim's report still clears the nodes taken back it named.
      if (r.ok && r.body.synced.reported?.length) {
        const profile = takeReport(this.get(), r.body);
        if (profile !== this.get()) this.put(profile);
      }
      return;
    }
    if (!r.ok) {
      this.conn = r.error === "no-island-server" || r.error === "no-database" ? { t: "none" } : { t: "error", error: r.error };
      return this.paint();
    }
    this.conn = { t: "ok" };
    const { profile, news } = takeSync(this.get(), r.body);
    if (profile !== this.get()) this.put(profile);
    if (news.length) this.news(news);
    this.paint();
  }

  /** The panel closed: answers to its open still in flight are dropped (a raid may start meanwhile; the next open reads the island again). */
  cancel() {
    this.ask++;
  }

  /** Handles one of the section's buttons (`exp-…`). */
  act(act: string) {
    if (act === "exp-retry") void this.connect();
  }

  /** Redraws the section from the profile as it now stands (the hub took a change in from elsewhere). */
  redraw() {
    this.paint();
  }

  private paint() {
    const el = document.getElementById("hub-exped");
    if (el) el.innerHTML = this.html();
  }

  /** The section as HTML. */
  html(): string {
    const p = this.get();
    const c = this.conn;
    // Trophy is the signal station's primary ranking readout: large number first.
    const tropN = p.trophies ?? 0;
    const trop = `<div class="exp-trophy"><small>${trophyHead(tropN, cachedLeague(periodOf(Date.now()).n))}</small><b>${tropN}</b></div>`;
    // 作り順③: island shield / loss cap under the trophy (protected state + remaining time).
    const now = Date.now();
    const remain = shieldRemainingMs(p.outerGuard, now);
    const guard = guardOn(p.outerGuard, now);
    const shield =
      remain > 0
        ? `<p class="exp-shield">${esc(shieldLine(remain))}</p>`
        : guard.lost > 0
          ? `<p class="exp-shield">${esc(lostTodayLine(guard.lost, OUTER_GUARD.lossCap))}</p>`
          : "";
    // With no island server, or a failure, one line says so; connected, nothing more is needed here.
    const line =
      c.t === "wait"
        ? `<p class="exp-wait">…</p>`
        : c.t === "none"
          ? `<p class="lock-note">${lockIcon()}${errorText("no-island-server")}</p>`
          : c.t === "error"
            ? `<p class="lock-note">${lockIcon()}${esc(errorText(c.error))}<button type="button" data-act="exp-retry">もう一度</button></p>`
            : "";
    return `<div class="mod open up-card exp-card">${trop}${shield}${line ? `<div class="mod-body"><div class="exp-foot">${line}</div></div>` : ""}</div>`;
  }
}
