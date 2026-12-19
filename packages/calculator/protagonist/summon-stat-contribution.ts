import type { CalculatorDeckConfig, CalculatorDeckSummonConfig } from "../types/index.js";
const finite = (value: number | undefined): value is number => Number.isFinite(value);

import {
  MAX_SUPPORTED_PLAYER_RANK,
  calculateProtagonistRankBaseStats,
} from "./protagonist-displayed-stats.js";

export { MAX_SUPPORTED_PLAYER_RANK, calculateProtagonistRankBaseStats };

function contributesStats(summon: CalculatorDeckSummonConfig) {
  return summon.position === "main" || summon.position === "grid";
}

function statTotal(summons: CalculatorDeckSummonConfig[], key: "attackOverride" | "hpOverride") {
  return summons
    .filter(contributesStats)
    .reduce((total, summon) => total + (finite(summon[key]) ? summon[key] : 0), 0);
}

function reversibleScaledDifference(difference: number, percent: number, rounding: (n: number) => number) {
  if (difference === 0) return 0;
  const absoluteValue = Math.abs(difference) * (1 + percent / 100);
  return Math.sign(difference) * rounding(absoluteValue);
}

/**
 * Rebase imported protagonist display stats after a summon-slot edit.
 *
 * The game response already contains the final protagonist stats, so the editor
 * only applies the changed summon contribution. `sub` (sub-aura) summons do not
 * contribute stats. Attack and HP use the rounding observed in the supplied
 * Wilnas comparisons; the sign handling makes add/remove operations reversible.
 */
export function rebaseProtagonistForSummonChange(config: CalculatorDeckConfig, previousSummons: CalculatorDeckSummonConfig[]) {
  const attackPercent = config.protagonist.masterBonusAttackPercent;
  const hpPercent = config.protagonist.masterBonusHpPercent;
  const attackDifference = statTotal(config.summons, "attackOverride")
    - statTotal(previousSummons, "attackOverride");
  const hpDifference = statTotal(config.summons, "hpOverride")
    - statTotal(previousSummons, "hpOverride");

  if (config.protagonist.attackOverride != null && finite(attackPercent)) {
    config.protagonist.attackOverride += reversibleScaledDifference(
      attackDifference,
      attackPercent,
      Math.ceil,
    );
  }
  if (config.protagonist.hpOverride != null && finite(hpPercent)) {
    config.protagonist.hpOverride += reversibleScaledDifference(
      hpDifference,
      hpPercent,
      Math.floor,
    );
  }
}

function scaledRankDifference(difference: number, percent: number | undefined) {
  if (difference === 0) return 0;
  const multiplier = 1 + (finite(percent) ? percent : 0) / 100;
  return Math.sign(difference) * Math.round(Math.abs(difference) * multiplier);
}

/** Rebases an observed display snapshot by the Rank-only delta. */
export function rebaseProtagonistForRankChange(config: CalculatorDeckConfig, previousRank: number | undefined) {
  const nextRank = config.protagonist.rank;
  if (previousRank === undefined || nextRank === undefined || previousRank === nextRank) return;
  const previous = calculateProtagonistRankBaseStats(previousRank);
  const next = calculateProtagonistRankBaseStats(nextRank);
  if (finite(config.protagonist.attackOverride)) {
    config.protagonist.attackOverride += scaledRankDifference(
      next.attack - previous.attack,
      config.protagonist.masterBonusAttackPercent,
    );
  }
  if (finite(config.protagonist.hpOverride)) {
    config.protagonist.hpOverride += scaledRankDifference(
      next.hp - previous.hp,
      config.protagonist.masterBonusHpPercent,
    );
  }
}

function rebaseCompletionMultiplier(value: number | undefined, previousPercent: number | undefined, nextPercent: number) {
  if (!finite(value) || !finite(previousPercent) || !finite(nextPercent) || previousPercent === nextPercent) {
    return value;
  }
  return Math.round(value / (1 + previousPercent / 100) * (1 + nextPercent / 100));
}

/** Rebases an observed display snapshot when completed-job ATK/HP or main-weapon bonuses change. */
export function rebaseProtagonistForCompletionBonusChange(
  config: CalculatorDeckConfig,
  nextAttackPercent: number,
  nextHpPercent: number,
  nextMainWeaponAttackContribution = 0,
  nextJobGrowthAttackContribution = 0,
  nextJobGrowthHpContribution = 0,
) {
  const previousAttackPercent = config.protagonist.masterBonusAttackPercent;
  const previousMainContribution = config.protagonist.mainWeaponCompletionAttackContribution;
  const previousGrowthAttack = config.protagonist.jobGrowthAttackContribution;
  const previousGrowthHp = config.protagonist.jobGrowthHpContribution;
  if (finite(config.protagonist.attackOverride) && finite(previousAttackPercent)) {
    if (finite(previousMainContribution) && finite(previousGrowthAttack)) {
      const previousMultiplier = 1 + previousAttackPercent / 100;
      const nextMultiplier = 1 + nextAttackPercent / 100;
      config.protagonist.attackOverride = Math.round(
        (config.protagonist.attackOverride / previousMultiplier
          - previousMainContribution
          - previousGrowthAttack
          + nextMainWeaponAttackContribution
          + nextJobGrowthAttackContribution) * nextMultiplier,
      );
    } else {
      config.protagonist.attackOverride = rebaseCompletionMultiplier(
        config.protagonist.attackOverride,
        previousAttackPercent,
        nextAttackPercent,
      );
    }
  }
  if (
    finite(config.protagonist.hpOverride)
    && finite(config.protagonist.masterBonusHpPercent)
    && finite(previousGrowthHp)
  ) {
    const previousMultiplier = 1 + config.protagonist.masterBonusHpPercent / 100;
    const nextMultiplier = 1 + nextHpPercent / 100;
    config.protagonist.hpOverride = Math.round(
      (config.protagonist.hpOverride / previousMultiplier
        - previousGrowthHp
        + nextJobGrowthHpContribution) * nextMultiplier,
    );
  } else {
    config.protagonist.hpOverride = rebaseCompletionMultiplier(
      config.protagonist.hpOverride,
      config.protagonist.masterBonusHpPercent,
      nextHpPercent,
    );
  }
  config.protagonist.mainWeaponCompletionAttackContribution = nextMainWeaponAttackContribution;
  config.protagonist.jobGrowthAttackContribution = nextJobGrowthAttackContribution;
  config.protagonist.jobGrowthHpContribution = nextJobGrowthHpContribution;
}
