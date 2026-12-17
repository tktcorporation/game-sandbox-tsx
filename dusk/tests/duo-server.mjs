// Run after npm run build, from the repository root:
// node --import tsx dusk/tests/duo-server.mjs
// Local-only browser fixture. Each launch starts with an empty database.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { handleDusk } from "../../worker/dusk.ts";

const sqlite = new DatabaseSync(":memory:");
const migrations = ["0007_dusk.sql", "0008_dusk_raids.sql", "0009_dusk_deploys.sql"].map((name) => ({
  name,
  sql: readFileSync(new URL(`../../migrations/${name}`, import.meta.url), "utf8"),
}));
const db = {
  prepare(query) {
    const stmt = () => sqlite.prepare(query.replace(/\?\d+/g, "?"));
    let params = [];
    return {
      bind(...values) {
        params = values;
        return this;
      },
      run() {
        return stmt().run(...params);
      },
      all() {
        return { results: stmt().all(...params) };
      },
    };
  },
  batch(q) {
    return q.map((stmt) => stmt.run());
  },
};

const port = Number(process.env.PORT || 3121);
const origin = "http://127.0.0.1:" + port;
const assets = ".cloudflare/output/v1/workers/default/assets";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    const path = url.pathname;
    if (path.startsWith("/api/dusk/")) {
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(req.method === "POST" ? { body: req, duplex: "half" } : {}),
      });
      const result = await handleDusk(request, db, migrations);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    if (path === "/dusk" || path === "/") {
      res.writeHead(302, { Location: "/dusk/" + url.search }).end();
      return;
    }
    const file = path === "/dusk/" ? "/dusk/index.html" : path;
    if (!/^\/(?:dusk|assets)\/[\w./-]+$/.test(file) || file.includes("..") || !types[extname(file)]) {
      res.writeHead(404).end();
      return;
    }
    const bytes = await readFile(assets + file);
    res.writeHead(200, { "Content-Type": types[extname(file)], "Cache-Control": "no-store" });
    res.end(bytes);
  } catch (err) {
    if (err.code === "ENOENT") res.writeHead(404).end();
    else {
      console.error(err);
      res.writeHead(500).end();
    }
  }
}).listen(port, "127.0.0.1", () => console.log(origin + "/dusk/"));
