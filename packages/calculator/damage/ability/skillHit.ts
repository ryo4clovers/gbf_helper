import { calculateDamageAttenuation, type DamageAttenuationProfile } from "../common/damageAttenuationCalculator.js";

export interface SkillHitStages {
  commonPreAbilityDamage: number;
  effectiveMultiplier: number;
  fixedChargeDamage: number;
  capPercent: number;
  attenuation: DamageAttenuationProfile;
  supplementalDamage: number;
  amplificationPercent: number;
  enemyDamageTakenAmplificationPercent: number;
  specialCap?: 6600000 | 13100000;
  specialChargeCapPercent?: number;
}

// Use the original damage roll, including its critical outcome. Amplify before flat supplemental damage.
export function skillHit(stages: SkillHitStages, randomMultiplier: number, criticalBonus: number, takenPercent = 0) {
  const raw = (stages.commonPreAbilityDamage * stages.effectiveMultiplier * randomMultiplier + stages.fixedChargeDamage)
    * (1 + criticalBonus / 100);
  const attenuated = calculateDamageAttenuation(raw, stages.attenuation, {
    damageCapUpPercent: stages.capPercent, thresholdRounding: "ceil-increase",
  }).damage;
  const taken = Math.max(takenPercent, stages.enemyDamageTakenAmplificationPercent);
  const damage = Math.ceil((attenuated * (1 + taken / 100) + stages.supplementalDamage) * (1 + stages.amplificationPercent / 100));
  return stages.specialCap ? applyChargeSpecialCap(damage, stages.specialCap, stages.specialChargeCapPercent ?? 0) : damage;
}

// Special CA caps apply after amplification. They do not raise ordinary attenuation thresholds.
export function applyChargeSpecialCap(damage: number, cap: 6600000 | 13100000, bonus: number) {
  const scale = (100 + bonus) / 100;
  const [first, second, last] = (cap === 6600000 ? [6, 7, 8] : [12, 14, 15]).map(n => n * 1_000_000 * scale);
  if (damage <= first) return damage;
  return Math.ceil(first + (Math.min(damage, second) - first) * 0.5
    + Math.max(0, Math.min(damage, last) - second) * 0.1 + Math.max(0, damage - last) * 0.00001);
}
