import type { Migration } from "./schema";
import init from "../migrations/0001_init.sql?raw";
import islands from "../migrations/0002_islands.sql?raw";
import trophies from "../migrations/0003_trophies_contested.sql?raw";
import leagues from "../migrations/0004_leagues.sql?raw";
import keep from "../migrations/0005_keep.sql?raw";
import keepBots from "../migrations/0006_keep_bots.sql?raw";
import dusk from "../migrations/0007_dusk.sql?raw";
import duskRaids from "../migrations/0008_dusk_raids.sql?raw";
import duskDeploys from "../migrations/0009_dusk_deploys.sql?raw";

/**
 * Every migration in migrations/, in order, as the Worker applies them (worker/schema.ts). A new
 * migration file is added here too; scripts/ringfall-server.ts fails when the two lists differ.
 */
export const MIGRATIONS: readonly Migration[] = [
  { name: "0001_init.sql", sql: init },
  { name: "0002_islands.sql", sql: islands },
  { name: "0003_trophies_contested.sql", sql: trophies },
  { name: "0004_leagues.sql", sql: leagues },
  { name: "0005_keep.sql", sql: keep },
  { name: "0006_keep_bots.sql", sql: keepBots },
  { name: "0007_dusk.sql", sql: dusk },
  { name: "0008_dusk_raids.sql", sql: duskRaids },
  { name: "0009_dusk_deploys.sql", sql: duskDeploys },
];
