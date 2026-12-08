import { defaultName, type Attacked, type Posted, type Rival } from "./meta/versus";

/*
 * The browser's side of /api/keep/ (worker/keep.ts). Who the player is lives in localStorage
 * (`keep.me`: a secret id drawn once and the name shown to others); every request carries the id.
 * Any failure (no server, no database, offline) answers null, and the game plays on with the AI's
 * layouts alone: nothing here is waited on but the opponent being found.
 */

const ME = "keep.me";

export interface Me {
  id: string;
  name: string;
}

export const me: Me = (() => {
  try {
    const o = JSON.parse(localStorage.getItem(ME) ?? "null") as Partial<Me> | null;
    if (o && typeof o.id === "string" && typeof o.name === "string") return { id: o.id, name: o.name };
  } catch {
    // Drawn afresh below.
  }
  const id = crypto.randomUUID();
  const fresh = { id, name: defaultName(id) };
  try {
    localStorage.setItem(ME, JSON.stringify(fresh));
  } catch {
    // A private window plays under a new id each time.
  }
  return fresh;
})();

async function api<T>(method: string, path: string, body?: unknown): Promise<T | null> {
  try {
    const res = await fetch(`/api/keep/${path}`, {
      method,
      headers: { authorization: `Bearer ${me.id}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok || res.status === 202) return null;
    const j = (await res.json()) as T & { ok?: boolean };
    return j.ok === false ? null : j;
  } catch {
    return null;
  }
}

/** The defence as now placed, kept on the server for others to attack. The player's trophies, or null. */
export const sendDefence = (soldiers: Posted[]) => api<{ trophies: number }>("PUT", "defence", { name: me.name, soldiers }).then((r) => r?.trophies ?? null);

/** An opponent, other than `skip`; `none` when the server has no one to offer, null when there is no server. */
export async function findRival(skip?: string): Promise<Rival | "none" | null> {
  try {
    const res = await fetch("/api/keep/match", {
      method: "POST",
      headers: { authorization: `Bearer ${me.id}`, "content-type": "application/json" },
      body: JSON.stringify(skip ? { skip } : {}),
    });
    if (!res.ok || res.status === 202) return null;
    const j = (await res.json()) as { ok: boolean; rival?: Rival; error?: string };
    return j.ok && j.rival ? j.rival : j.error === "no-rival" ? "none" : null;
  } catch {
    return null;
  }
}

/** How an attack on `defender` ended; the player's trophies after it, or null. */
export const reportAttack = (defender: string, won: boolean, downs: number, total: number) =>
  api<{ trophies: number }>("POST", "attacks", { defender, won, downs, total }).then((r) => r?.trophies ?? null);

/** The player's trophies, shield and the attacks on their defence, or null. */
export const readMe = () => api<{ trophies: number; shield: number; attacked: Attacked[] }>("GET", "me");
