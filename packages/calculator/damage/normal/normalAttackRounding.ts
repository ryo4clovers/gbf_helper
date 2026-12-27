export interface NormalAttackHitRoundingStages {
  addedHitMultiplier?: number;
  criticalHitBonus?: { capPercent?: number; amplificationPercent: number; supplementalDamage: number };
  postAttenuationPercent: number;
  enemyDamageTakenAmplificationPercent?: number;
  randomTargetHitCount: number;
  supplementalDamagePerHit: number;
  /** Integer parent -> floor echo -> ceil damage-taken increase -> flat supplement. */
  beforePursuitRounding?: "ceil";
}

/** Provisional: preserve IEEE-754 roundoff when rounding the cap increase. */
export function scaleDamageCapThreshold(threshold: number, damageCapUpPercent: number): number {
  return threshold + Math.ceil(threshold * (damageCapUpPercent / 100));
}

/** Shared by the server and battle UI; supplemental damage is added last. */
export function finalizeNormalAttackHit(attenuatedDamage: number, percentage: number, stages: NormalAttackHitRoundingStages, critical = false): number {
  const bonus = critical ? stages.criticalHitBonus : undefined;
  const supplemental = stages.supplementalDamagePerHit + (bonus?.supplementalDamage ?? 0);
  const amplified = attenuatedDamage / stages.randomTargetHitCount
    * (1 + (stages.postAttenuationPercent + (bonus?.amplificationPercent ?? 0)) / 100);
  const takenPercent = stages.enemyDamageTakenAmplificationPercent ?? 0;
  if (stages.beforePursuitRounding === "ceil") {
    const roundedParent = Math.ceil(amplified);
    const parent = stages.addedHitMultiplier === undefined ? roundedParent : Math.floor(roundedParent * stages.addedHitMultiplier);
    const hit = Math.floor(parent * (percentage / 100));
    return hit + Math.ceil(hit * (takenPercent / 100)) + supplemental;
  }
  // Retained for the legacy displayed-base path and explicit rounding diagnostics.
  return amplified * (stages.addedHitMultiplier ?? 1) * (percentage / 100) * (1 + takenPercent / 100)
    + supplemental;
}
