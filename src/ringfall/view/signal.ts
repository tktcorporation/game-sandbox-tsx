/*
 * 信号所（Signal Station）パネルの上の部分（`#hub-exped`）: 自分の島とサーバーの同期。
 * 開くたびに同期し、届いた知らせを hub へ渡す。見えるのは同期に失敗したときの一行だけ
 * （トロフィーとその日の島の守りは野営地の帯に出る）。攻める相手はここでは探さない:
 * 出撃地図の輪とレイド中の核（sim/jump.ts）、攻められた記録の「やり返す」から行く。
 */
import { syncOwn, takeReport, takeSync } from "../island-net";
import type { IslandLogEntry } from "../meta/island-sync";
import { errorText } from "../meta/island-errors";
import { type Profile } from "../meta/profile";
import { lockIcon } from "./icons";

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

  /** The section as HTML: only a failed sync shows (with a retry), since the league under it says when there is no server or it is asking, and the camp's own line carries the trophies and the day's guard. */
  html(): string {
    const c = this.conn;
    return c.t === "error" ? `<p class="lock-note">${lockIcon()}${esc(errorText(c.error))}<button type="button" data-act="exp-retry">もう一度</button></p>` : "";
  }
}
