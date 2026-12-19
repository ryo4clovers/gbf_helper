import {
  compareDamage,
  observedAttackValues,
  readDisplayedDamage,
  type DamageValidationOptions,
  type DamageValidationResult,
} from "./damageValidation.js";
import type { BattleActionResult, DeckSnapshot } from "../types/index.js";

export interface PursuitValidationOptions extends DamageValidationOptions {
  effectIconIncludes?: string;
  concurrentIndex?: number;
}

export interface PursuitValidationResult extends DamageValidationResult {
  displayedPursuitPercentage: number;
  nominalPursuitDamage: number;
}

/**
 * Compares a displayed pursuit percentage with observed concurrent normal-attack
 * components. The observed default preserves the fractional pursuit base and
 * floors each packet only after applying its independent random multiplier.
 */
export function validateDisplayedPursuitDamage(
  deck: DeckSnapshot,
  actionResults: BattleActionResult[],
  options: PursuitValidationOptions = {},
): PursuitValidationResult {
  const damageMode = options.damageMode ?? "normal";
  const effectIconIncludes = options.effectIconIncludes ?? "concurrent_attack";
  const concurrentIndex = options.concurrentIndex ?? 1;
  const randomMultiplierMin = options.randomMultiplierMin ?? 0.95;
  const randomMultiplierMax = options.randomMultiplierMax ?? 1.05;
  if (
    !Number.isFinite(randomMultiplierMin) ||
    !Number.isFinite(randomMultiplierMax) ||
    randomMultiplierMin <= 0 ||
    randomMultiplierMax < randomMultiplierMin
  ) {
    throw new Error("random multiplier range must be finite, positive, and ordered");
  }

  const { damageInfo, displayedBaseDamage } = readDisplayedDamage(deck, damageMode);
  const matchingEffects = damageInfo.effectValues.filter(
    (effect) => effect.icon?.includes(effectIconIncludes) && effect.percentage !== undefined,
  );
  if (matchingEffects.length !== 1) {
    throw new Error(
      `expected exactly one percentage effect matching icon fragment ${JSON.stringify(effectIconIncludes)}, found ${matchingEffects.length}`,
    );
  }
  const displayedPursuitPercentage = matchingEffects[0].percentage;
  if (displayedPursuitPercentage === undefined) {
    throw new Error("matching pursuit effect does not contain a percentage");
  }

  const values = observedAttackValues(actionResults, (index) => index === concurrentIndex);
  if (values.length === 0) throw new Error("no eligible observed pursuit damage was found");

  const nominalPursuitDamage =
    Math.round(((displayedBaseDamage * displayedPursuitPercentage) / 100) * 1_000_000) / 1_000_000;

  return {
    schemaVersion: 1,
    status: "provisional",
    damageMode,
    displayedBaseDamage,
    displayedPursuitPercentage,
    nominalPursuitDamage,
    ...compareDamage(nominalPursuitDamage, values, options, "floor"),
  };
}
