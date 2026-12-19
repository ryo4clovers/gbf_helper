import { calculateNormalAttackPower, type NormalAttackPowerResult } from "../damage/normal/normalAttackPowerCalculator.js";
import {
  compareDamage,
  observedAttackValues,
  readDisplayedDamage,
  type DamageValidationOptions,
  type DamageValidationResult,
} from "./damageValidation.js";
import type { BattleActionResult, DeckSnapshot } from "../types/index.js";

export type NormalAttackValidationOptions = DamageValidationOptions;

export interface NormalAttackValidationResult extends DamageValidationResult {
  attackPower: NormalAttackPowerResult;
}

/** Validates non-critical normal-attack body packets against the UI estimate. */
export function validateDisplayedNormalAttackDamage(
  deck: DeckSnapshot,
  actionResults: BattleActionResult[],
  options: NormalAttackValidationOptions = {},
): NormalAttackValidationResult {
  const damageMode = options.damageMode ?? "normal";
  const { displayedBaseDamage } = readDisplayedDamage(deck, damageMode);
  const values = observedAttackValues(actionResults, (index) => (index ?? 0) === 0);
  if (values.length === 0) throw new Error("no eligible observed normal attack damage was found");
  const comparison = compareDamage(displayedBaseDamage, values, options, "ceil");

  return {
    schemaVersion: 1,
    status: "provisional",
    damageMode,
    displayedBaseDamage,
    attackPower: calculateNormalAttackPower(deck),
    ...comparison,
  };
}
