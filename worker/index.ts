/// <reference types="@cloudflare/workers-types" />

import { handleApi } from "./api";
import { handleDusk } from "./dusk";
import { MIGRATIONS } from "./migrations";
export { IslandDO } from "./island-do";

interface Env {
  ASSETS: Fetcher;
  /** RINGFALL's database; absent until one is connected (docs/ringfall/multiplayer.md). */
  DB?: D1Database;
  /** RINGFALL's islands, one Durable Object for each island code in this Worker. */
  ISLAND?: DurableObjectNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname.startsWith("/api/dusk/")) return handleDusk(request, env.DB, MIGRATIONS);
    return (await handleApi(request, { ...env, MIGRATIONS })) ?? env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
