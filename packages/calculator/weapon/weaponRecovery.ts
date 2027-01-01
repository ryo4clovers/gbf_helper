import type { DeckContext } from "../deck/resolution/catalog.js";
import { extinctionHealingCap } from "../environment/memorialItemConfig.js";
import type { DeckSnapshot } from "../types/index.js";
import { calculateOtherWeaponSkills } from "./otherWeaponSkillCalculator.js";
import { percentRecovery } from "./weaponEventRules.js";
import { panaceaAura } from "../protagonist/panacea.js";
import { otherLimitBonusTotal } from "../protagonist/protagonistLimitBonusCatalog.js";

const priestLine = ["120001", "120101", "120201", "120301"];
const recoveryJobs = [...priestLine, "120401", "200201", "200301"];

export function resolveHealingBonuses({ config: { protagonist: p }, selectedJob: job, completion }: DeckContext) {
  const stars = p.otherLimitBonusLevels ?? {};
  const lb = otherLimitBonusTotal(stars, "4", "90", "101");
  const priest = priestLine.includes(p.jobId ?? "");
  const growth = (rows: { level: number; description: string }[] = [], level = 0) =>
    rows.reduce((sum, row) => sum + (row.level <= level ? Number(row.description.match(/(?:^|、)回復力\+(\d+)%/)?.[1] ?? 0) : 0), 0);
  return {
    healingType: recoveryJobs.includes(p.jobId ?? ""),
    amountPercent: lb + (priest ? 5 : 0) + (completion.totals.healing ?? 0)
      + growth(job?.jobLevelBonuses, p.jobLevel) + growth(job?.masterLevelBonuses, p.masterLevel)
      + growth(job?.perfectionProofBonuses, p.perfectionProofLevel),
    capPercent: lb + (priest ? 20 : 0),
    completionCapPercent: completion.totals.healingCap ?? 0,
    memorialItems: p.memorialItems,
  };
}

export type HealingBonuses = ReturnType<typeof resolveHealingBonuses>;

// Party heals use the caster's bonuses. Regeneration uses the recipient's.
export function weaponHealing(deck: DeckSnapshot, bonuses: HealingBonuses & { stackableCapPercent?: number; temporaryAmountPercent?: number },
  rate: number | { percent: number; flat: number; additiveCrest?: boolean; roundBuffedCap?: boolean }, cap: number,
  main: boolean, observed?: { healingType?: boolean; healingCapPercent?: number; maxHp?: number; currentHp?: number },
  allyHealing = 0) {
  const recoveryType = observed?.healingType ?? (main && bonuses.healingType);
  const grace = recoveryType ? deck.effectiveWeaponSkillEffects?.find(e => e.sourceSkillId === "37")?.effectiveAmountPercent ?? 0 : 0;
  const { percent, flat, additiveCrest } = typeof rate === "number" ? { percent: rate, flat: 0 } : rate;
  const scale = (100 + (main ? bonuses.amountPercent : allyHealing) + (bonuses.temporaryAmountPercent ?? 0)) * (100 + grace);
  const healingPercent = percent * scale / 10000;
  const healingFlat = flat * scale / 10000;
  const crest = extinctionHealingCap(bonuses.memorialItems, deck.protagonist.elementCode);
  const completion = main ? bonuses.completionCapPercent : 0;
  const weapon = calculateOtherWeaponSkills(deck).healingCap.effectivePercent;
  const casterCap = main ? bonuses.capPercent + (panaceaAura(deck) === "healing" ? 20 : 0) : allyHealing;
  const stackable = bonuses.stackableCapPercent ?? 0;
  // Minstrel Song with an 18% ring rounds 177 x 1.10 up to 195 before the crest.
  const personalCap = Math.ceil(cap * (1 + casterCap / 100));
  const buffedCap = typeof rate !== "number" && rate.roundBuffedCap
    ? Math.ceil(personalCap * (100 + stackable) / 100) * 100
    : personalCap * (100 + stackable);
  // Job trials fit two ceilings. Keep the first multiplication in this order:
  // 1500 * (1 + 35/100) is just above 2025, whereas 1000 * (1 + 35/100) is exactly 1350.
  const healingCap = observed?.healingCapPercent !== undefined
    ? Math.floor(cap * (100 + observed.healingCapPercent) / 100)
    : additiveCrest
      ? Math.ceil(buffedCap * (100 + completion + crest) * (100 + weapon) / 1000000)
      : Math.floor(Math.floor(cap * (100 + completion) * (100 + crest) / 10000) *
          (100 + casterCap) * (100 + weapon) * (100 + stackable) / 1000000);
  const recovery = observed?.maxHp === undefined ? undefined
    : percentRecovery(healingPercent, healingCap, observed.maxHp, observed.currentHp, healingFlat);
  return { healingPercent, healingCap, ...(flat ? { healingFlat } : {}), ...(recovery === undefined ? {} : { recovery }) };
}
