-- One immutable pairing. A single conditional UPDATE settles both sides.
CREATE TABLE IF NOT EXISTS dusk_raids (
  raid TEXT PRIMARY KEY, attacker TEXT NOT NULL, defender TEXT NOT NULL,
  version INTEGER NOT NULL, entry INTEGER NOT NULL, training TEXT NOT NULL,
  started INTEGER NOT NULL, rules INTEGER NOT NULL, state TEXT NOT NULL,
  record TEXT, received INTEGER, reward INTEGER DEFAULT 0, defense INTEGER DEFAULT 0,
  gap INTEGER DEFAULT 0, delta INTEGER DEFAULT 0, trophy INTEGER DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS dusk_one_open ON dusk_raids(attacker) WHERE state='active';
CREATE INDEX IF NOT EXISTS dusk_attack_log ON dusk_raids(attacker,received DESC);
CREATE INDEX IF NOT EXISTS dusk_defend_log ON dusk_raids(defender,received DESC);
CREATE INDEX IF NOT EXISTS dusk_pair ON dusk_raids(attacker,defender,received DESC);
CREATE TABLE IF NOT EXISTS dusk_training (
  purchase TEXT PRIMARY KEY, owner TEXT NOT NULL, skill TEXT NOT NULL,
  level INTEGER NOT NULL, price INTEGER NOT NULL, UNIQUE(owner,skill,level)
);
CREATE TABLE IF NOT EXISTS dusk_hidden (
  guest TEXT PRIMARY KEY, through_version INTEGER NOT NULL
);
