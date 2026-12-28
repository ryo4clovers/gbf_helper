import type { calculateCharacterDisplayedStats } from "../character/characterDisplayedStats.js";
import type { DeckSnapshot, ResolvedSupportSummon } from "../types/index.js";
import { resolveHealingBonuses } from "../weapon/weaponRecovery.js";
import { loadDeckContext } from "./resolution/catalog.js";
import { resolveDeckStats } from "./resolution/stats.js";
import { collectIssues } from "./resolution/issues.js";
import type { CalculatorDeckResolutionIssue } from "./resolution/issues.js";
import { buildSnapshot } from "./resolution/snapshot.js";
import { applyEffects } from "./resolution/effects.js";

export type { CalculatorDeckResolutionIssue, CalculatorDeckResolutionIssueCode } from "./resolution/issues.js";

export interface CalculatorDeckResolution {
  characterStats: ReturnType<typeof calculateCharacterDisplayedStats>[];
  schemaVersion: 1;
  mode: "catalog-derived" | "catalog-with-overrides";
  deck: DeckSnapshot;
  healing: ReturnType<typeof resolveHealingBonuses>;
  issues: CalculatorDeckResolutionIssue[];
  protagonistAbilityCompletion: { damagePercent: number; capPercent: number; specified: boolean };
  protagonistDefenseCompletion: { fullHpDefensePercent: number; overdriveReductionPercent: number; dodgePercent: number };
  protagonistNormalAttackChargeGain: { amountPerAttack: number; specified: boolean };
}

/**
 * Resolves the stable user-editable config without inventing unavailable master
 * data. Overrides become observed stats; unresolved mechanics are reported.
 */
export function resolveCalculatorDeckConfig(
  input: unknown,
  supportSummon?: ResolvedSupportSummon,
  contextForSkills?: { characterSlot?: number; activeWeaponSkillTypeCount?: number },
): CalculatorDeckResolution {
  const context = loadDeckContext(input);
  const { config, completion } = context;
  const stats = resolveDeckStats(context);
  const { characterStats, displayedStats } = stats;
  const issues = collectIssues(context, stats);
  const deck = buildSnapshot(context, stats);
  applyEffects(deck, issues, supportSummon, contextForSkills);

  return {
    schemaVersion: 1,
    mode: displayedStats === undefined ? "catalog-with-overrides" : "catalog-derived",
    deck,
    characterStats,
    healing: resolveHealingBonuses(context),
    protagonistDefenseCompletion: {
      fullHpDefensePercent: completion.fullHpDefensePercent,
      overdriveReductionPercent: completion.totals.overdriveDamageReduction ?? 0,
      dodgePercent: completion.totals.dodge ?? 0,
    },
    issues,
    protagonistAbilityCompletion: {
      damagePercent: completion.totals.abilityDamage ?? 0,
      capPercent: completion.totals.abilityDamageCap ?? 0,
      specified: config.protagonist.completedJobIds !== undefined,
    },
    protagonistNormalAttackChargeGain: {
      amountPerAttack: completion.totals.normalAttackChargeGain ?? 0,
      specified: config.protagonist.completedJobIds !== undefined,
    },
  };
}
