import {
  inferRandomMultiplierCandidates,
  summarizeDamageDistribution,
  type DamageDistributionSummary,
  type FinalDamageRounding,
  type NominalDamagePreparation,
  type RandomMultiplierInferenceResult,
} from "../damage/common/randomMultiplierInference.js";
import type { BattleActionResult, DeckSnapshot } from "../types/index.js";

export interface DamageValidationOptions {
  damageMode?: "normal" | "advantage";
  randomMultiplierMin?: number;
  randomMultiplierMax?: number;
  multiplierStep?: number;
  inferenceNominalPreparation?: NominalDamagePreparation;
  inferenceFinalRounding?: FinalDamageRounding;
}

export interface DamageValidationResult {
  schemaVersion: 1;
  status: "provisional";
  damageMode: "normal" | "advantage";
  displayedBaseDamage: number;
  acceptedRange: {
    min: number;
    max: number;
    randomMultiplierMin: number;
    randomMultiplierMax: number;
  };
  observed: {
    count: number;
    min: number;
    max: number;
    average: number;
    withinRangeCount: number;
    outliers: number[];
  };
  randomMultiplierInference: RandomMultiplierInferenceResult;
  damageDistribution: DamageDistributionSummary;
}

export function readDisplayedDamage(deck: DeckSnapshot, damageMode: "normal" | "advantage") {
  const damageInfo = deck.displayedDamageInfo;
  if (damageInfo === undefined) throw new Error("deck does not contain displayedDamageInfo");
  const displayedBaseDamage =
    damageMode === "advantage" ? damageInfo.assumedAdvantageDamage : damageInfo.assumedNormalDamage;
  if (displayedBaseDamage === undefined) {
    throw new Error(`deck does not contain displayed ${damageMode} damage`);
  }
  return { damageInfo, displayedBaseDamage };
}

export function observedAttackValues(
  actionResults: BattleActionResult[],
  matchesIndex: (index: number | undefined) => boolean,
) {
  return actionResults.flatMap((result) =>
    result.damage
      .filter(
        (damage) =>
          damage.sourceCommand === "attack" &&
          matchesIndex(damage.concurrentIndex) &&
          damage.critical !== true &&
          damage.missed !== true &&
          damage.guarded !== true,
      )
      .map((damage) => damage.value),
  );
}

export function compareDamage(
  nominalDamage: number,
  values: number[],
  options: DamageValidationOptions,
  defaultRounding: FinalDamageRounding,
) {
  const randomMultiplierMin = options.randomMultiplierMin ?? 0.95;
  const randomMultiplierMax = options.randomMultiplierMax ?? 1.05;
  const inferenceOptions = {
    multiplierMin: randomMultiplierMin,
    multiplierMax: randomMultiplierMax,
    multiplierStep: options.multiplierStep ?? 0.001,
    nominalPreparation: options.inferenceNominalPreparation ?? "none",
    finalRounding: options.inferenceFinalRounding ?? defaultRounding,
  };
  const damageDistribution = summarizeDamageDistribution(nominalDamage, inferenceOptions);
  const outliers = values.filter(
    (value) => value < damageDistribution.minimumDamage || value > damageDistribution.maximumDamage,
  );
  const randomMultiplierInference = inferRandomMultiplierCandidates(nominalDamage, values, inferenceOptions);

  return {
    acceptedRange: {
      min: damageDistribution.minimumDamage,
      max: damageDistribution.maximumDamage,
      randomMultiplierMin,
      randomMultiplierMax,
    },
    observed: {
      count: values.length,
      min: Math.min(...values),
      max: Math.max(...values),
      average: values.reduce((sum, value) => sum + value, 0) / values.length,
      withinRangeCount: values.length - outliers.length,
      outliers,
    },
    randomMultiplierInference,
    damageDistribution,
  };
}
