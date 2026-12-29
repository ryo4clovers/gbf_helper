/** Explicit, provisional battle effects; application/expiry belongs to the caller's battle state. */
export interface BattleDamageEffects {
  normalBuffPercent?: number;
  quirkPenalty?: number;
  fangStacks?: number;
  uniqueBuffPercent?: number;
  stackedBuffPercent?: number;
  perpetuityBuffPercent?: number;
  defenseBuffPercent?: number;
  defensePenaltyPercent?: number;
  elementAttackPercent?: number;
  /** Guaranteed critical buff (advantage only), general cap, and Skill Side A echo. */
  criticalDamageBonusPercent?: number;
  defeatedPositions?: number[];
  allyDebuffed?: boolean;
  /** Keen competes with earring supplemental damage, independently of weapon supplements. */
  criticalSupplementalDamage?: number;
  damageCapPercent?: number;
  abilityNormalPursuitPercent?: number;
  /** Number of newer weak-element echoes preceding the Skill Side A echo. */
  abilityEchoIndex?: number;
  anilaEcho?: boolean;
  narmayaEcho?: boolean;
  anilaEchoFirst?: boolean;
  piercingSight?: boolean;
  summerStrength?: boolean;
  fallingMist?: boolean;
  lastStorm?: boolean;
  bloodOath?: boolean;
  enemyPetrified?: boolean;
  enemyCharmed?: boolean;
  enemyRedHeat?: boolean;
  divinity?: boolean;
  /** Observed number of active weapon skill types on the attacking character, including Valuables. */
  activeWeaponSkillTypeCount?: number;
  enemyBlinded?: boolean;
  enemyInBreak?: boolean;
  enemyInOverdrive?: boolean;
  enemyOnslaught?: boolean;
  flare?: boolean;
  waterDamageCut?: boolean;
  arcarum?: boolean;
  buffCount?: number;
  enemyDebuffCount?: number;
  normalAttackCount?: number;
  /** One-based attack action of this actor during the turn's attack phase. */
  attackActionNumber?: number;
  enemyBountyLevel?: number;
  enemyDefenseDownPercent?: number;
  enemyDefenseDownBeyondCapPercent?: number;
  enemySupplementalDamage?: number;
  /** Normal-hit damage taken amplification, separate from dealt amplification and flat supplements. */
  enemyDamageTakenAmplificationPercent?: number;
  /** Support Skill B: take the strongest amount, including the protagonist's support. */
  supportSkillSupplementalDamage?: number;
  /** Normal-only buff: provisional max with Coupled Confection, separate from Support Skill B and Standard. */
  normalAttackSupplementalDamage?: number;
}

export function resolveBattleDamageEffects(effects: BattleDamageEffects = {}, protagonistSupportAmount = 0, normalAttackSupportAmount = 0) {
  if (!Number.isFinite(protagonistSupportAmount) || protagonistSupportAmount < 0) {
    throw new Error("Protagonist support supplemental damage must be finite and non-negative");
  }
  if (!Number.isFinite(normalAttackSupportAmount) || normalAttackSupportAmount < 0) {
    throw new Error("Normal attack support supplemental damage must be finite and non-negative");
  }
  for (const [key, value] of Object.entries(effects)) {
    if (key === "defeatedPositions" && Array.isArray(value) && value.every(slot => Number.isInteger(slot) && slot >= 0 && slot <= 3)) continue;
    if ((key === "allyDebuffed" || key === "bloodOath" || key === "arcarum" || key === "enemyPetrified" || key === "enemyCharmed" ||
        key === "enemyRedHeat" || key === "divinity" || key === "anilaEcho" || key === "narmayaEcho" || key === "anilaEchoFirst" ||
        key === "summerStrength" || key === "piercingSight" || key === "lastStorm" || key === "fallingMist" ||
        key === "enemyBlinded" || key === "enemyInBreak" || key === "enemyInOverdrive" ||
        key === "enemyOnslaught" || key === "flare" || key === "waterDamageCut") && typeof value === "boolean") continue;
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new Error(`${key} must be finite and non-negative`);
  }
  const standardDefenseDownPercent = Math.min(50, effects.enemyDefenseDownPercent ?? 0);
  const beyondCapDefenseDownPercent = effects.enemyDefenseDownBeyondCapPercent ?? 0;
  const totalDefenseDownPercent = standardDefenseDownPercent + beyondCapDefenseDownPercent;
  if (totalDefenseDownPercent >= 100) throw new Error("Total enemy defense DOWN must be below 100%");
  return {
    standardDefenseDownPercent, beyondCapDefenseDownPercent, totalDefenseDownPercent,
    enemySupplementalDamage: effects.enemySupplementalDamage ?? 0,
    enemyDamageTakenAmplificationPercent: effects.enemyDamageTakenAmplificationPercent ?? 0,
    normalAttackSupplementalDamage: Math.max(normalAttackSupportAmount, effects.normalAttackSupplementalDamage ?? 0),
    normalAttackSupplementalDamageSources: { support: normalAttackSupportAmount, buff: effects.normalAttackSupplementalDamage ?? 0 },
    supportSkillSupplementalDamage: Math.max(protagonistSupportAmount, effects.supportSkillSupplementalDamage ?? 0),
    verificationStatus: "下書き" as const,
  };
}
