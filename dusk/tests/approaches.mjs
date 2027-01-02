import { paths } from "./map.mjs";
import { run } from "./route-pilot.mjs";
import { districts } from "../districts.js";
const [center, west, east] = paths;
const routes = [
  ["center", center],
  ["west+A", [[3, 13], [-23, 13], ...west.slice(4)]],
  ["deck+B", [[0, 28.25], [22, 28.25], ...east]],
  ["west", [...center.slice(0, 3), [-0.5, -11], [-22, -11], ...west.slice(8)]],
  ["east", [...center.slice(0, 3), [-0.5, -11], ...east.slice(1)]],
];
const leaders = new Set();
let sideLeads = 0;
for (const d of districts) {
  for (const phase of [0, 2, 4]) {
    const results = routes.map(([route, path]) => ({
      key: d.key,
      route,
      phase,
      ...run(d.specs, 0, route.includes("+"), path, phase),
    }));
    for (const r of results) {
      if (r.end === "時間切れ") throw Error("Stuck " + JSON.stringify(r));
      console.log(JSON.stringify(r));
    }
    const best = results.filter((r) => r.win).sort((a, b) => a.time - b.time)[0];
    if (!best) throw Error("No breakthrough " + d.key);
    leaders.add(best.route);
    if (best.route !== "center") sideLeads++;
  }
}
if (sideLeads < 9 || leaders.size < 3) throw Error("Check for a dominant route");
