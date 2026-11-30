-- League periods (docs/ringfall/leagues.md): each player's league for one period, fixed at their
-- first report in it, and the trophies they last reported in it (the period's standing).
-- Idempotent: safe to re-run (Worker schema.ts).

CREATE TABLE IF NOT EXISTS league_members (
  period INTEGER NOT NULL,        -- periodOf(now).n (meta/leagues.ts)
  player_id TEXT NOT NULL REFERENCES players(id),
  league INTEGER NOT NULL,        -- 0 = 見習い … 6 = 伝説, set once in the period
  trophies INTEGER NOT NULL,      -- the trophies last reported in the period
  updated_at INTEGER NOT NULL,    -- when they were reported (ties go to who got there first)
  PRIMARY KEY (period, player_id)
);

CREATE INDEX IF NOT EXISTS league_members_board ON league_members (period, league, trophies);
