import type { DeckContext } from "../deck/resolution/catalog.js";
import { extinctionHealingCap } from "../environment/memorialItemConfig.js";
import type { DeckSnapshot } from "../types/index.js";
import { calculateOtherWeaponSkills } from "./otherWeaponSkillCalculator.js";
import { percentRecovery } from "./weaponEventRules.js";

const priestLine = ["120001", "120101", "120201", "120301"];
const recoveryJobs = [...priestLine, "120401", "200201", "200301"];

export function resolveHealingBonuses({ config: { protagonist: p }, selectedJob: job, completion }: DeckContext) {
  const stars = p.otherLimitBonusLevels ?? {};
  const lb = [0, 1, 3, 5][stars["4"] ?? 0] + 5 * ((stars["90"] ?? 0) + (stars["101"] ?? 0));
  const priest = priestLine.includes(p.jobId ?? "");
  const growth = (rows: { level: number; description: string }[] = [], level = 0) =>
    rows.reduce((sum, row) => sum + (row.level <= level ? Number(row.description.match(/(?:^|、)回復力\+(\d+)%/)?.[1] ?? 0) : 0), 0);
  return {
    healingType: recoveryJobs.includes(p.jobId ?? ""),
    amountPercent: lb + (priest ? 5 : 0) + (completion.totals.healing ?? 0)
      + growth(job?.jobLevelBonuses, p.jobLevel) + growth(job?.masterLevelBonuses, p.masterLevel)
      + growth(job?.perfectionProofBonuses, p.perfectionProofLevel),
    capPercent: lb + (priest || p.jobId === "120401" ? 20 : 0),
    completionCapPercent: completion.totals.healingCap ?? 0,
    memorialItems: p.memorialItems,
  };
}

export type HealingBonuses = ReturnType<typeof resolveHealingBonuses>;

// Party heals use the caster's bonuses. Regeneration uses the recipient's.
export function weaponHealing(deck: DeckSnapshot, bonuses: HealingBonuses, rate: number, cap: number,
  main: boolean, observed?: { healingType?: boolean; healingCapPercent?: number; maxHp?: number; currentHp?: number },
  allyHealing = 0) {
  const recoveryType = observed?.healingType ?? (main && bonuses.healingType);
  const grace = recoveryType ? deck.effectiveWeaponSkillEffects?.find(e => e.sourceSkillId === "37")?.effectiveAmountPercent ?? 0 : 0;
  const healingPercent = rate * (100 + (main ? bonuses.amountPercent : allyHealing)) * (100 + grace) / 10000;
  const crest = extinctionHealingCap(bonuses.memorialItems, deck.protagonist.elementCode);
  // Provisional rounding order fitted to the 956 / 809 / 1147 observations for 2354.
  const base = Math.floor(cap * (100 + (main ? bonuses.completionCapPercent : 0)) * (100 + crest) / 10000);
  const weapon = calculateOtherWeaponSkills(deck).healingCap.effectivePercent;
  const healingCap = observed?.healingCapPercent === undefined
    ? Math.floor(base * (100 + (main ? bonuses.capPercent : allyHealing)) * (100 + weapon) / 10000)
    : Math.floor(cap * (100 + observed.healingCapPercent) / 100);
  const recovery = observed?.maxHp === undefined ? undefined
    : percentRecovery(healingPercent, healingCap, observed.maxHp, observed.currentHp);
  return { healingPercent, healingCap, ...(recovery === undefined ? {} : { recovery }) };
}
