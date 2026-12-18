import { additions, posts, sentries } from "./approach.js";
import { boxes } from "./map.js";
import { openLink, commitLink } from "./link.js";
import { respond } from "./ai.js";

export const battleBoxes = Object.assign([...boxes, ...additions], { south: 220 });
// Conservative strips keep the collision pass local. Two metres of margin
// covers one fixed step, the body radius and corner separation together.
battleBoxes.nearby = Array.from({length:33}, (_,i) =>
  Object.assign(battleBoxes.filter(b => Math.abs(b.z - (i*8-36)) <= b.d/2+6), { south:220 }));
export const streetStart = { x: 0, z: 215 };
export const advancing = g => g.rules >= 4 && g.front < posts.length;
export const seconds = [7, 9, 10, 9, 11];

// Every published unit remains in its owner's district. Outer patrols inherit
// the garrison's specialty; only the server-pinned layout affects the lineup.
// Reserve posts are behind physical cover. Scouting a flank lets a player
// pre-empt the response, and clearing the ring never spawns a unit in view.
const reserves = [[17,149],[-23,137],[7,83],[-25,45]];
export function patrols(specs) {
  const mobile = specs.filter(s => ["Hound","Wisp","Sentinel"].includes(s.type));
  const response = reserves.map(([x,z], i) => {
    const post = i+1, site = posts[post];
    // Echo the defender's mobile units in roster order across the blocks.
    const source = mobile.length ? mobile[(i+1) % mobile.length] : undefined;
    const type = source?.type ?? (i % 2 ? "Sentinel" : "Hound");
    return { x,z,post,type,level:source?.level ?? 1,patrol:0,reserve:true,
      yaw: Math.atan2(x-site.x,z-site.z) };
  });
  return response.concat(sentries.filter((s,i) => !(i === 3 || (i % 4 === 3 && specs.length < 4))).map(s => {
    const model = mobile.length ? mobile[s.post % mobile.length] : undefined;
    if (!model || s.patrol !== 1 || s.type !== "Sentinel") return s;
    return { ...s, type:model.type, level:model.level };
  }));
}

export function advance(g, dt, emit) {
  const { p, front, progress, last, t } = g;
  const i = front + 3, site = posts[front];
  const hit = g.pendingLink;
  g.pendingLink = null;
  g.zone = -1;
  g.blockers = [];
  if (Math.hypot(p.x-site.x, p.z-site.z) >= 4 || p.y >= 2) {
    if (t - last[i] > 4) progress[i] = Math.max(0, progress[i] - 0.045 * dt);
    return;
  }
  if (last[i] < 0) {
    const reserve = g.enemies.find(e => e.reserve && e.post === front && e.hp > 0);
    const count = respond(g, site, reserve);
    if (count) emit("dispatch", {count,enemy:reserve});
  }
  g.zone = i;
  last[i] = t;
  g.blockers = g.enemies.filter(e => e.hp > 0 && e.speed && e.type !== "Wisp"
    && Math.hypot(e.x-site.x, e.z-site.z) < 4);
  if (g.blockers.length) return;
  openLink(g,site);
  progress[i] = Math.min(1, progress[i] + (dt + (hit ? commitLink(g,hit,emit) : 0))/seconds[front]);
  if (progress[i] < 1) return;
  g.front++;
  g.link = null;
  g.zone = -1;
  g.events.push([Math.floor(t),site.name + " 制圧"]);
  p.shield = 75;
  if (front === 1 || front === 3) p.med++;
  emit("capture", {...site, post:front});
}
