import assert from "node:assert/strict";
import { goal } from "../training.js";
import { challenge } from "../challenge.js";
const force = (...types) => types.map(type=>({type}));
const get = (...types) => challenge(force(...types));
const timed = get("Sentinel");
assert(timed.met({t:45}));
assert(!timed.met({t:45.01}));
for (const [type, site] of [["Anchor","b"],["Bastion","a"]]) {
  const contract = get("Sentinel","Wisp",type);
  assert(contract.met({[site]:false}));
  assert(!contract.met({[site]:true}));
}
const sweep = get("Sentinel","Hound","Wisp");
assert(sweep.met({a:true,b:true,p:{kills:3}}));
assert(!sweep.met({a:true,b:true,p:{kills:2}}));
assert(!sweep.met({a:false,b:true,p:{kills:3}}));
assert.match(goal({credits:110}).label,/あと 40 CR/);
assert.equal(goal({credits:250,training:{dash:1}}).key,"med");
assert.equal(goal({credits:999,training:{dash:2,med:2,shield:2}}),undefined);
console.log("Contracts, thresholds and wallet-specific upgrade goal OK");
