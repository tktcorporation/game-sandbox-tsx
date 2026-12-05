/*
 * The AI players' attacks while away, fought off the page's thread (meta/away-fight.ts): each message
 * is one fight to play, answered with how far it has gone a few times a second (the track so far) and
 * then with how it ended. The same steps as on the page, so the result is the same either way. A message
 * to warm it builds the bot's ways ahead, as the first fight would.
 */
import { awayFightSteps, type AwayFightIn } from "./meta/away-fight";
import { NODES } from "./sim/map";
import { findPath } from "./sim/nav";

/** Milliseconds between two answers of how far a fight has gone. */
const EVERY = 60;

const send = (m: unknown) => (self as unknown as { postMessage(m: unknown): void }).postMessage(m);

self.onmessage = (e: MessageEvent<{ id: number; fight: AwayFightIn } | { warm: true }>) => {
  // Readied ahead (island-net.ts `warmAway()`): the bot's ways are built before the first fight asks for them.
  // A warm-up that fails costs nothing: the first fight builds the ways itself.
  if ("warm" in e.data) {
    try {
      NODES.some((a, k) => k > 0 && !!findPath(NODES[k - 1].core.x, NODES[k - 1].core.z, a.core.x, a.core.z));
    } catch {
      /* the first fight builds them */
    }
    return;
  }
  const { id, fight } = e.data;
  try {
    const g = awayFightSteps(fight);
    let last = 0;
    for (;;) {
      const n = g.next();
      if (n.done) return send({ id, out: n.value });
      const t = performance.now();
      if (t - last >= EVERY) {
        last = t;
        send({ id, now: n.value });
      }
    }
  } catch (err) {
    send({ id, error: String(err) });
  }
};
