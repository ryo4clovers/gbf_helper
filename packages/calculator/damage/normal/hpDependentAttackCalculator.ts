import { matchesWeaponSkillTarget } from "../../weapon/weaponSkillTarget.js";
import type { DeckSnapshot, EffectiveWeaponSkillEffect } from "../../types/index.js";

export interface HpDependentAttackResult {
  schemaVersion: 1;
  protagonistCurrentHpPercent: number;
  staminaContributions: EffectiveWeaponSkillEffect[];
  dragoonStaminaPercent?: number;
  magnaStaminaContributions: EffectiveWeaponSkillEffect[];
  enmityContributions: EffectiveWeaponSkillEffect[];
  magnaEnmityContributions: EffectiveWeaponSkillEffect[];
  totalEffectiveNormalStaminaPercent: number;
  totalEffectiveMagnaStaminaPercent: number;
  totalEffectiveNormalEnmityPercent: number;
  totalEffectiveMagnaEnmityPercent: number;
  normalStaminaMultiplier: number;
  magnaStaminaMultiplier: number;
  normalEnmityMultiplier: number;
  magnaEnmityMultiplier: number;
  issues: Array<
    "unverified-normal-stamina" |
    "unverified-magna-stamina" |
    "unverified-normal-enmity" |
    "unverified-magna-enmity"
  >;
}

function roundPercentage(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function roundBaseSkillPercentage(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function staminaSkillLevelCoefficient(skillLevel: number, levelStepAfter10?: number): number {
  if (levelStepAfter10 !== undefined && skillLevel > 10) {
    return 10 + (skillLevel - 10) * levelStepAfter10;
  }
  return skillLevel <= 15 ? skillLevel : 15 + (skillLevel - 15) * 0.4;
}

function calculateRawStaminaAmountPercent(
  coefficient: number,
  skillLevel: number,
  hpPercent: number,
  levelStepAfter10?: number,
): number {
  if (hpPercent < 25) return 0;
  const skillCoefficient = staminaSkillLevelCoefficient(skillLevel, levelStepAfter10);
  return 2.1 + (hpPercent / (coefficient - skillCoefficient)) ** 2.9;
}

/** Calculates the unboosted normal-stamina amount at the supplied HP percentage. */
export function calculateStaminaAmountPercent(
  coefficient: number,
  skillLevel: number,
  hpPercent: number,
  levelStepAfter10?: number,
): number {
  return roundBaseSkillPercentage(
    calculateRawStaminaAmountPercent(coefficient, skillLevel, hpPercent, levelStepAfter10),
  );
}

/** Calculates the unboosted enmity amount from its HP50% reference amount. */
export function calculateEnmityAmountPercent(
  amountAtHalfHpPercent: number,
  hpPercent: number,
): number {
  const hpDecreaseRatio = 1 - hpPercent / 100;
  return roundPercentage(
    amountAtHalfHpPercent * (1 + 2 * hpDecreaseRatio) * hpDecreaseRatio,
  );
}

function amountAtCurrentHp(
  effect: EffectiveWeaponSkillEffect,
  hpPercent: number,
): EffectiveWeaponSkillEffect {
  const curve = effect.hpDependentCurve;
  const skillLevel = effect.skillLevel;
  if (curve === undefined || skillLevel === undefined) return effect;
  const rawBaseAmountPercent = curve.kind === "stamina"
    ? calculateRawStaminaAmountPercent(curve.coefficient, skillLevel, hpPercent, curve.levelStepAfter10)
    : calculateEnmityAmountPercent(effect.baseAmountPercent, hpPercent);
  const baseAmountPercent = rawBaseAmountPercent;
  const boostMultiplier = effect.baseAmountPercent === 0
    ? 1
    : effect.effectiveAmountPercent / effect.baseAmountPercent;
  return {
    ...effect,
    baseAmountPercent,
    // Keep stamina precision through aura scaling and damage calculation. Six-decimal
    // rounding crosses a final integer boundary in the 2026-10-05 Ilsa comparison.
    // Enmity retains its existing rounding until separately verified.
    effectiveAmountPercent: curve.kind === "stamina"
      ? rawBaseAmountPercent * boostMultiplier
      : roundPercentage(rawBaseAmountPercent * boostMultiplier),
  };
}

/** Normal and Magna sum boosted copies separately, each with its own 800% limit. */
function sumEnmity(effects: EffectiveWeaponSkillEffect[]): number {
  return roundPercentage(Math.min(800, effects.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0)));
}

/** Order of the Dragoon follows the caster's HP even when computing an ally's attack.
 * Provisional fit to the table at https://gbf.wiki/Cavalier#Order_of_the_Dragoon */
export function dragoonStamina(input: { deck: DeckSnapshot; protagonistCurrentHpPercent?: number; battleEffects?: { defeatedPositions?: number[] } }) {
  const hp = input.protagonistCurrentHpPercent ?? 100;
  if (input.deck.protagonist.job?.masterId !== "420301" || hp < 50 || input.battleEffects?.defeatedPositions?.includes(0)
    || !input.deck.weapons.some(w => w.position === "main" && w.weaponKindCode === "6")) return 0;
  return 15 * (hp / 100) ** 3.3;
}

export function calculateHpDependentAttack(
  deck: DeckSnapshot,
  protagonistCurrentHpPercent = 100,
  dragoonStaminaPercent = 0,
): HpDependentAttackResult {
  if (
    !Number.isFinite(protagonistCurrentHpPercent) ||
    protagonistCurrentHpPercent <= 0 ||
    protagonistCurrentHpPercent > 100
  ) {
    throw new Error("protagonistCurrentHpPercent must be greater than 0 and at most 100");
  }
  const applicable = (deck.effectiveWeaponSkillEffects ?? [])
    .filter((effect) => matchesWeaponSkillTarget(deck, effect))
    .map((effect) => amountAtCurrentHp(effect, protagonistCurrentHpPercent));
  const staminaContributions = applicable.filter((effect) => effect.kind === "normal-stamina-up");
  const magnaStaminaContributions = applicable.filter(
    (effect) => effect.kind === "magna-stamina-up",
  );
  const enmityContributions = applicable.filter((effect) => effect.kind === "normal-enmity-up");
  const magnaEnmityContributions = applicable.filter((effect) => effect.kind === "magna-enmity-up");
  const totalEffectiveNormalStaminaPercent =
    staminaContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, dragoonStaminaPercent);
  const totalEffectiveMagnaStaminaPercent =
    magnaStaminaContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0);
  const totalEffectiveNormalEnmityPercent = sumEnmity(enmityContributions);
  const totalEffectiveMagnaEnmityPercent = sumEnmity(magnaEnmityContributions);
  const issues: HpDependentAttackResult["issues"] = [];
  if (staminaContributions.some((effect) => effect.verificationStatus !== "検証済み")) {
    issues.push("unverified-normal-stamina");
  }
  if (magnaStaminaContributions.some((effect) => effect.verificationStatus !== "検証済み")) {
    issues.push("unverified-magna-stamina");
  }
  if (enmityContributions.some((effect) => effect.verificationStatus !== "検証済み")) {
    issues.push("unverified-normal-enmity");
  }
  if (magnaEnmityContributions.some((effect) => effect.verificationStatus !== "検証済み")) {
    issues.push("unverified-magna-enmity");
  }
  return {
    schemaVersion: 1,
    protagonistCurrentHpPercent,
    staminaContributions,
    ...(dragoonStaminaPercent ? { dragoonStaminaPercent } : {}),
    magnaStaminaContributions,
    enmityContributions,
    magnaEnmityContributions,
    totalEffectiveNormalStaminaPercent,
    totalEffectiveMagnaStaminaPercent,
    totalEffectiveNormalEnmityPercent,
    totalEffectiveMagnaEnmityPercent,
    // Display rounding belongs in the view, not in the damage multipliers.
    normalStaminaMultiplier: 1 + totalEffectiveNormalStaminaPercent / 100,
    magnaStaminaMultiplier: 1 + totalEffectiveMagnaStaminaPercent / 100,
    normalEnmityMultiplier: 1 + totalEffectiveNormalEnmityPercent / 100,
    magnaEnmityMultiplier: 1 + totalEffectiveMagnaEnmityPercent / 100,
    issues,
  };
}
