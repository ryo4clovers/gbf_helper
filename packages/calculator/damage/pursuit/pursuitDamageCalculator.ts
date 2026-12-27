import {
  summarizeDamageDistribution,
  type DamageDistributionSummary,
  type RandomMultiplierInferenceOptions,
} from "../common/randomMultiplierInference.js";
import type { DeckSnapshot, EffectiveWeaponSkillEffect } from "../../types/index.js";
import { calculateDamageAttenuation, type DamageAttenuationProfile } from "../common/damageAttenuationCalculator.js";
import { finalizeNormalAttackHit, type NormalAttackHitRoundingStages } from "../normal/normalAttackRounding.js";

export interface PursuitDamageStages extends NormalAttackHitRoundingStages {
  profile: DamageAttenuationProfile;
  damageCapUpPercent: number;
  criticalDamageBonusPercent: number;
}

/** Damage is attenuated before Flurry splitting and per-hit supplemental damage. */
export function applyNormalAttackHitStages(damage: number, percentage: number, stages: PursuitDamageStages): number {
  const attenuated = calculateDamageAttenuation(damage * (1 + stages.criticalDamageBonusPercent / 100), stages.profile,
    { damageCapUpPercent: stages.damageCapUpPercent + (stages.criticalDamageBonusPercent > 0 ? stages.criticalHitBonus?.capPercent ?? 0 : 0),
      thresholdRounding: "ceil-increase" }).damage;
  return finalizeNormalAttackHit(attenuated, percentage, stages, stages.criticalDamageBonusPercent > 0);
}

export interface EffectivePursuitDamageOptions extends RandomMultiplierInferenceOptions {
  kind?: "elemental-pursuit" | "destruction-pursuit" | "passive-pursuit";
  /** Defaults to the protagonist element when available. */
  elementCode?: string;
  /** Selects one pursuit explicitly when a deck contains more than one. */
  sourceSkillId?: string;
  /** Raw pre-cap body damage is required when this staged model is supplied. */
  stages?: PursuitDamageStages;
}

export interface EffectivePursuitDamageIssue {
  code: "unverified-effective-pursuit";
  message: string;
}

export interface EffectivePursuitDamageResult {
  schemaVersion: 1;
  status: "provisional";
  baseDamage: number;
  pursuitEffect: EffectiveWeaponSkillEffect;
  pursuitEffects: EffectiveWeaponSkillEffect[];
  rawPursuitPercentage: number;
  capPercent?: number;
  effectivePursuitPercentage: number;
  nominalPursuitDamage: number;
  damageDistribution: DamageDistributionSummary;
  stages?: PursuitDamageStages;
  issues: EffectivePursuitDamageIssue[];
}

function selectPursuitEffects(
  deck: DeckSnapshot,
  options: EffectivePursuitDamageOptions,
): EffectiveWeaponSkillEffect[] {
  const elementCode = options.elementCode ?? deck.protagonist.elementCode;
  const matches = (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === (options.kind ?? "elemental-pursuit") &&
      (elementCode === undefined || effect.elementCode === undefined || effect.elementCode === elementCode) &&
      (options.sourceSkillId === undefined || effect.sourceSkillId === options.sourceSkillId),
  );
  if (options.kind === "passive-pursuit" && matches.length) return [matches[0]];
  const skillIds = new Set(matches.map((effect) => effect.sourceSkillId));
  const caps = new Set(matches.map((effect) => effect.stackingCapPercent));
  if (matches.length === 0 || skillIds.size !== 1 || caps.size !== 1) {
    const selector = options.sourceSkillId === undefined ? "" : ` for skill ${options.sourceSkillId}`;
    throw new Error(`expected exactly one effective pursuit effect${selector}, found ${matches.length}`);
  }
  return matches;
}

/**
 * Calculates 101 pursuit-damage patterns by default from a resolved effective
 * pursuit percentage and an externally supplied displayed body damage. The
 * fractional pursuit base is preserved until the final per-packet floor.
 */
export function calculateEffectivePursuitDamage(
  deck: DeckSnapshot,
  baseDamage: number,
  options: EffectivePursuitDamageOptions = {},
): EffectivePursuitDamageResult {
  if (!Number.isFinite(baseDamage) || baseDamage < 0) {
    throw new Error("baseDamage must be a finite non-negative number");
  }
  const pursuitEffects = selectPursuitEffects(deck, options);
  const pursuitEffect = pursuitEffects[0];
  const rawPursuitPercentage = Math.round(pursuitEffects.reduce(
    (sum, effect) => sum + effect.effectiveAmountPercent, 0,
  ) * 1_000_000) / 1_000_000;
  const capPercent = pursuitEffect.stackingCapPercent;
  const effectivePursuitPercentage = capPercent === undefined
    ? rawPursuitPercentage : Math.min(capPercent, rawPursuitPercentage);
  const nominalPursuitDamage =
    Math.round(((baseDamage * effectivePursuitPercentage) / 100) * 1_000_000) / 1_000_000;
  const stages = options.stages;
  const damageDistribution = summarizeDamageDistribution(stages ? baseDamage : nominalPursuitDamage, {
    multiplierMin: options.multiplierMin,
    multiplierMax: options.multiplierMax,
    multiplierStep: options.multiplierStep,
    nominalPreparation: options.nominalPreparation ?? "none",
    finalRounding: options.finalRounding ?? "floor",
    ...(stages === undefined ? {} : { damageTransform: {
      id: "pursuit-after-soft-cap",
      apply: (damage: number) => applyNormalAttackHitStages(damage, effectivePursuitPercentage, stages),
    } }),
  });
  const issues: EffectivePursuitDamageIssue[] = [];
  if (
    pursuitEffects.some((effect) => effect.verificationStatus !== "検証済み" ||
      effect.appliedModifiers.some((modifier) => modifier.verificationStatus !== "検証済み"))
  ) {
    issues.push({
      code: "unverified-effective-pursuit",
      message: `Effective pursuit from skill ${pursuitEffect.sourceSkillId} contains draft data.`,
    });
  }

  return {
    schemaVersion: 1,
    status: "provisional",
    baseDamage,
    pursuitEffect,
    pursuitEffects,
    rawPursuitPercentage,
    ...(capPercent === undefined ? {} : { capPercent }),
    effectivePursuitPercentage,
    nominalPursuitDamage,
    damageDistribution,
    ...(stages === undefined ? {} : { stages }),
    issues,
  };
}
