// Mystic exhaustion halves attack independently of active unique buffs.
export function uniqueAttackPercent(effects?: BattleDamageEffects) {
  const boost = effects?.uniqueBuffPercent ?? 0;
  return effects?.stancePenalty ? boost / 2 - 50 : boost;
}

export function summerStrengthPercent(hpPercent: number) {
  return Math.min(20, 10 + hpPercent / 5);
}

/** Explicit, provisional battle effects; application/expiry belongs to the caller's battle state. */
export interface BattleDamageEffects {
  normalBuffPercent?: number;
  quirkPenalty?: number;
  fangStacks?: number;
  uniqueBuffPercent?: number;
  stancePenalty?: boolean;
  stackedBuffPercent?: number;
  perpetuityBuffPercent?: number;
  defenseBuffPercent?: number;
  defensePenaltyPercent?: number;
  elementAttackPercent?: number;
  /** Guaranteed critical buff (advantage only), general cap, and Skill Side A echo. */
  criticalDamageBonusPercent?: number;
  defeatedPositions?: number[];
  tripleZeroLost?: true;
  allyDebuffed?: boolean;
  /** Keen competes with earring supplemental damage, independently of weapon supplements. */
  criticalSupplementalDamage?: number;
  damageCapPercent?: number;
  /** Status 1066 adds percentage points to skill multipliers before attenuation. */
  abilityBuffPercent?: number;
  jobAbilityCapPercent?: number;
  jobAbilitySupplemental?: number;
  jobChargePercent?: number;
  jobChargeCapPercent?: number;
  jobSpecialChargeCapPercent?: number;
  sumoBout?: boolean;
  jobNormalAmpPercent?: number;
  jobAllAmpPercent?: number;
  jobDefenseIgnorePercent?: number;
  abilityNormalPursuitPercent?: number;
  /** Number of newer weak-element echoes preceding the Skill Side A echo. */
  abilityEchoIndex?: number;
  anilaEcho?: boolean;
  banditEcho?: boolean;
  crestEcho?: boolean;
  demonicEcho?: boolean;
  circleEcho?: boolean;
  narmayaEcho?: boolean;
  anilaEchoFirst?: boolean;
  piercingSight?: boolean;
  summerStrength?: boolean;
  summerPartyStrength?: boolean;
  fallingMist?: boolean;
  jobAssassinPercent?: 20 | 30 | 50 | 100 | 280 | 300;
  jobAbilityEchoPercent?: 20;
  breakAssassinPercent?: number;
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
  jobSupplementalDamage?: number;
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
    if (key === "defeatedPositions" && Array.isArray(value) && value.every(slot => Number.isInteger(slot) && slot >= 0 && slot <= 5)) continue;
    if ((key === "stancePenalty" || key === "sumoBout" || key === "allyDebuffed" || key === "bloodOath" || key === "arcarum" || key === "enemyPetrified" || key === "enemyCharmed" ||
        key === "enemyRedHeat" || key === "divinity" || key === "anilaEcho" || key === "narmayaEcho" || key === "anilaEchoFirst" ||
        key === "summerStrength" || key === "summerPartyStrength" || key === "piercingSight" || key === "lastStorm" || key === "fallingMist" ||
        key === "enemyBlinded" || key === "enemyInBreak" || key === "enemyInOverdrive" || key === "banditEcho" || key === "demonicEcho" || key === "crestEcho" || key === "circleEcho" ||
        key === "enemyOnslaught" || key === "flare" || key === "waterDamageCut" || key === "tripleZeroLost") && typeof value === "boolean") continue;
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new Error(`${key} must be finite and non-negative`);
  }
  const standardDefenseDownPercent = Math.min(50, effects.enemyDefenseDownPercent ?? 0);
  const beyondCapDefenseDownPercent = effects.enemyDefenseDownBeyondCapPercent ?? 0;
  const totalDefenseDownPercent = standardDefenseDownPercent + beyondCapDefenseDownPercent;
  if (totalDefenseDownPercent >= 100) throw new Error("Total enemy defense DOWN must be below 100%");
  return {
    standardDefenseDownPercent, beyondCapDefenseDownPercent, totalDefenseDownPercent,
    enemySupplementalDamage: (effects.enemySupplementalDamage ?? 0) + (effects.jobSupplementalDamage ?? 0),
    enemyDamageTakenAmplificationPercent: effects.enemyDamageTakenAmplificationPercent ?? 0,
    normalAttackSupplementalDamage: Math.max(normalAttackSupportAmount, effects.normalAttackSupplementalDamage ?? 0),
    normalAttackSupplementalDamageSources: { support: normalAttackSupportAmount, buff: effects.normalAttackSupplementalDamage ?? 0 },
    supportSkillSupplementalDamage: Math.max(protagonistSupportAmount, effects.supportSkillSupplementalDamage ?? 0),
    verificationStatus: "下書き" as const,
  };
}
