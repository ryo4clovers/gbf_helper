// Shared between a single observed action, turn planning and the HP owner.
export const mutinyIds = ["475", "476", "478", "479"];
export const sharpPercent = { "1831": 100, "1930": 30 };
export const sharpChargeCap = 500000;
export function lightningProc(level: number) {
  // Lv200, CA off: the recorded turn ends were 2, 0, 1, 2, 0 after opening at 1.
  return { nextStacks: level >= 2 ? 0 : level + 1, target: level >= 2 ? "wind" : "mc",
    assassinPercent: sharpPercent["1930"], turns: 1, normalCap: 1160000, chargeCapIncrease: sharpChargeCap };
}
export const mutinyDuration = 3;
export const weaponStackLimits: Record<string, number> = {
  "538": 100, "475": 5, "476": 5, "478": 5, "479": 5, "1080": 5, "1139": 3, "1828": 3, "2428": 5,
};
export const gemBarrier = { chancePercent: 10, counterMultiplier: 1.5, dodgeCounters: 1, turns: 1 };
export const cursedHalberd = { chancePercent: 10, cutPercent: 30 };
export const dodgeHeal = 500;
export const oldSchoolHostility = 150;
export const bloodsipMultiplier = 1;
export function cappedWeaponStacks(id: string, count: number) {
  return Math.min(weaponStackLimits[id], count);
}
export type WeaponStacks = Record<string, { count: number; expiresOnTurn?: number }>;

// The action generator already counted the non-weapon hits for the next turn.
export function countWeaponAbilityHits(previous: number, level: number, hits: number, lancer: boolean) {
  const crossed = Math.floor((previous % 40 + hits) / 40);
  return { protagonistHitCount: previous + hits, mythicalLancerLevel: lancer ? Math.min(5, level + crossed) : level };
}

export function addWeaponStacks(stacks: WeaponStacks, id: string, amount: number, turn: number) {
  const count = cappedWeaponStacks(id, (stacks[id]?.count ?? 0) + amount);
  // An incoming hit on T1 affects attacks T2–4. Renew all stacks together.
  // Feral Roar tracks targeting, including evasion. 100 is the simulation horizon, not an inferred DA cap.
  stacks[id] = id === "538" ? { count, expiresOnTurn: turn + 6 } : mutinyIds.includes(id) ? { count, expiresOnTurn: turn + 1 + mutinyDuration } : { count };
  return count;
}

export const perseverance = { rate: 12, cap: 1200, minimumBuffs: 12 };
export function endRecovery(id: string, buffCount = 0, crest?: number, burn?: number) {
  switch (id) {
    case "605": case "638": return { rate: 10, cap: 200 };
    case "1829": if (buffCount >= perseverance.minimumBuffs) return { rate: perseverance.rate, cap: perseverance.cap }; break;
    case "1662": if (crest === 5) return { rate: 10, cap: 1000 }; break;
    case "1755": if (crest === 5) return { rate: 0, cap: 0, gauge: 10 }; break;
    case "2354": if (burn !== undefined && burn >= 7) return { rate: 10, cap: 500, gauge: 10 }; break;
  }
}

export const sunDrainCap = 1900;

export function cappedRecovery(amount: number, cap: number, maxHp: number, hp: number | undefined) {
  // A preview with only max HP requests the potential heal. An explicit zero means defeated.
  if (hp !== undefined && (hp <= 0 || hp >= maxHp)) return 0;
  return Math.max(0, Math.min(Math.floor(amount), cap, maxHp - (hp ?? 0)));
}

export function percentRecovery(percent: number, cap: number, maxHp: number, hp: number | undefined, flat = 0) {
  // Normalize decimal percentages before truncation (e.g. 10% x 1.14).
  return cappedRecovery((maxHp * Math.round(percent * 1e6) + Math.round(flat * 1e8)) / 1e8, cap, maxHp, hp);
}
