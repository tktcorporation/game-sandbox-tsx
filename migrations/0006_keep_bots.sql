-- KEEP's AI players (docs/keep/design.md, 人が少ないうちの相手; src/keep/meta/bots.ts).
-- Idempotent: safe to re-run (Worker schema.ts).

-- Which of keep_players are the server's own bots. The Worker keeps this list as BOTS is written
-- (worker/keep.ts ensureBots()); every bot's rows are found through it, so they can all be taken out.
CREATE TABLE IF NOT EXISTS keep_bots (
  id TEXT PRIMARY KEY,            -- the bot's id in keep_players (botId(), 00000000-b070-...)
  made_at INTEGER NOT NULL
);

-- Up to when each player's time away has been reckoned for the bots' attacks (reckoned when they
-- next look, GET /api/keep/me: no clock runs them).
CREATE TABLE IF NOT EXISTS keep_away (
  player TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
