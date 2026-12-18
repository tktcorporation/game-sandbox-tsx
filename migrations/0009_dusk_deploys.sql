-- When an attacker sent their first unit into a raid (Clash of Clans: the battle starts at the
-- first deployment). Before it, a cancel is free; after it, a cancel is a loss (worker/raids.ts).
CREATE TABLE IF NOT EXISTS dusk_deploys (
  raid TEXT PRIMARY KEY, deployed INTEGER NOT NULL
);
