-- KEEP's attacks on other players' defences (docs/keep/design.md, 他の人の守りを攻める).
-- Idempotent: safe to re-run (Worker schema.ts).

-- Each player's defence as last placed (a snapshot an attack plays), their trophies and shield.
CREATE TABLE IF NOT EXISTS keep_players (
  id TEXT PRIMARY KEY,            -- the player's public id (a hash of their secret id, worker/keep.ts publicId())
  name TEXT NOT NULL,
  trophies INTEGER NOT NULL DEFAULT 0,
  defence TEXT NOT NULL,          -- JSON: [{ spot, kind, level }] (src/keep/meta/versus.ts)
  shield_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS keep_players_trophies ON keep_players (trophies);

-- An opponent found for an attacker: an attack's result is taken only against one of these.
CREATE TABLE IF NOT EXISTS keep_matches (
  attacker TEXT NOT NULL,
  defender TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (attacker, defender)
);

-- Attacks as they ended, for the defender's 攻められた記録 and for who was attacked lately.
CREATE TABLE IF NOT EXISTS keep_attacks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attacker TEXT NOT NULL,
  defender TEXT NOT NULL,
  won INTEGER NOT NULL,           -- 1 when the core was taken
  downs INTEGER NOT NULL,
  total INTEGER NOT NULL,
  attacker_delta INTEGER NOT NULL,
  defender_delta INTEGER NOT NULL,
  at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS keep_attacks_defender ON keep_attacks (defender, at);
CREATE INDEX IF NOT EXISTS keep_attacks_attacker ON keep_attacks (attacker, at);
