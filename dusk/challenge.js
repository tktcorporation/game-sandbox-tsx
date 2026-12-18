// A side objective changes the value of a route, never the victory condition.
// Use the frozen defense only. No UI selection or client score is submitted.
export const bounty = 50;
export function challenge(specs, rules = 3) {
  if (specs.length < 3 && rules >= 7) return { label: "90秒以内に勝利", met: g => g.t <= 90 };
  if (specs.length < 3 && rules >= 4) return { label: "3分以内に勝利", met: g => g.t <= 180 };
  if (specs.length < 3) return { label: "45秒以内に勝利", met: g => g.t <= 45 };
  if (specs.some(e => e.type === "Anchor"))
    return { label: "Bを取らずに勝利", met: g => !g.b };
  if (specs.some(e => e.type === "Bastion"))
    return { label: "Aを取らずに勝利", met: g => !g.a };
  if (rules >= 7) return { label: "中継なしで勝利", met: g => !g.a && !g.b };
  return { label: "両中継と3機撃破で勝利", met: g => g.a && g.b && g.p.kills - (g.p.streetKills || 0) >= 3 };
}
