-- Dusk guest IDs are independent of legacy KEEP and RINGFALL identities.
CREATE TABLE IF NOT EXISTS dusk_bases (
  guest TEXT NOT NULL,
  version INTEGER NOT NULL,
  specs TEXT NOT NULL,
  published INTEGER NOT NULL,
  PRIMARY KEY(guest,version)
);
CREATE INDEX IF NOT EXISTS dusk_recency ON dusk_bases(published DESC);
CREATE TABLE IF NOT EXISTS dusk_reports (
  attacker TEXT NOT NULL,
  raid TEXT NOT NULL,
  defender TEXT NOT NULL,
  version INTEGER NOT NULL,
  record TEXT NOT NULL,
  received INTEGER NOT NULL,
  PRIMARY KEY(attacker,raid)
);
CREATE INDEX IF NOT EXISTS dusk_inbox ON dusk_reports(defender,received DESC);
