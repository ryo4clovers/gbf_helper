import { z } from "zod";
import { emblemWeapon, forgedWeapon } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { debuffRoll, type BattleMode } from "./battleDebuffs.js";

// https://gbf.wiki/Reward_Chests#Bounty_Accuracy (2026-12-31). Bounty has its own resistance.
const factors = [1, 1, 2, 3.33, 4, 5, 10, 20, 25, 25];
const baseRates: Readonly<Record<string, number>> = { "6000": 100, "6001": 125, "6002": 150, "6009": 200 };

// Unmeasured rates are experimental inputs in points before level and resistance.
const points = z.number().min(0).max(1000).optional();
export const bountyInputs = z.object({
  bountyResistance: z.number().min(0).max(100).optional(),
  kingBountyBonus: points, parfaitBonus: points, aperitifBase: points,
  parfaitBase: points, diademBase: points, gambleBase: points,
});
export type BountySettings = z.infer<typeof bountyInputs>;

// Only the main hand changes the number of Bounty Hunter trials or the level cap.
export function bountyWeapon(main?: { weaponId: string; level?: number }) {
  const id = main?.weaponId ?? "";
  const knife = /^104010(?:66|68|69|70|71|72)00$/.test(id) && (main?.level ?? 0) >= 150;
  const extra = forgedWeapon(id)?.family === "oliver" || emblemWeapon(id) === "storyteller";
  return { cap: knife ? 10 : 9, bonus: knife ? 100 : 0, extra };
}

export function rollBounty(id: string, job: DeckSnapshot["protagonist"]["job"], level: number,
  attempts: number, weapon: ReturnType<typeof bountyWeapon>, settings: BountySettings,
  mode: BattleMode, random: () => number, parfait = false) {
  const hunter = Object.hasOwn(baseRates, id);
  const base = hunter ? baseRates[id] : id === "class5-king:fixed:1" ? settings.aperitifBase
    : id === "202741" ? settings.parfaitBase : id === "203131" ? settings.gambleBase
    : id === "diadem" ? settings.diademBase : id === "oliver" || id === "storyteller" ? 100 : undefined;
  const resistance = settings.bountyResistance ?? 0;
  const king = job?.masterId === "140401";
  const passive = ["140001","140101","140201","140301"].includes(job?.masterId ?? "") ? 10 : 0;
  const score = (base ?? 0) + weapon.bonus + passive + (job?.combatGrowth?.bounty ?? 0)
    + (king ? settings.kingBountyBonus ?? 0 : 0) + (king && parfait ? settings.parfaitBonus ?? 0 : 0);
  const rolls = [];
  let successes = 0;
  for (let i = 0; i < attempts + Number(hunter && weapon.extra); i++) {
    const factor = factors[Math.min(level + successes, factors.length - 1)];
    // Keep the legacy scenario assumption only when no base is known.
    const chance = base === undefined ? (mode === "downside" ? 0 : 100 - resistance)
      : Math.min(100, score / factor * (1 - resistance / 100));
    const success = debuffRoll(mode, chance, random);
    if (success) successes++;
    rolls.push({ chance, success });
  }
  return { successes, rolls, assumed: base === undefined, extra: hunter && weapon.extra };
}
