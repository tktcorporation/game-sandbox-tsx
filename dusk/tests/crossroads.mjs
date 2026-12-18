import { expedition } from "./expedition.mjs";
import { districts } from "../districts.js";
import { lane } from "./lanes.mjs";
for (const n of [0,6,11]) {
  for (const code of ["EE","EW","WE","WW"]) {
    const {g,spent}=expedition(districts[n].specs,Number(process.env.LAG ?? 0.25),lane(code),6);
    console.log(n,code,g.end,g.front,g.t.toFixed(1),g.p.kills,g.p.taken,spent);
  }
}
