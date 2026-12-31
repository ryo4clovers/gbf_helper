import {
  scaleDamageCapThreshold,
  finalizeNormalAttackHit,
} from "@gbf/calculator/damage/normal/normalAttackRounding.js";
type Payload = Record<string, any>;

export function bodyDamageForMultiplier(
  result: Payload,
  multiplier: number,
  criticalDamageBonusPercent: number,
  {
    pursuitPercent = 100,
    rawBaseDamage = undefined as number | undefined,
    finalRounding = result.bodyDamageDistribution.finalRounding,
    attenuation = result.bodyDamageAttenuation,
  } = {},
) {
  const inputDamage =
    (rawBaseDamage ??
      (result.guaranteedCriticalBodyDamageDistribution ?? result.bodyDamageDistribution).preparedNominalDamage ??
      result.baseDamage.articleTrace?.prePostCapDamage ??
      result.baseDamage.unroundedDamageBeforeRandomAndCap) *
    multiplier *
    (1 + (result.thirdHitPercent ?? 0) / 100) * (1 + criticalDamageBonusPercent / 100);
  let inputStart = 0;
  let attenuatedDamage = 0;
  for (let index = 0; inputStart < inputDamage; index += 1) {
    const line = attenuation.profile.lines[index];
    const inputEnd = Math.min(
      inputDamage,
      line === undefined ? inputDamage : scaleDamageCapThreshold(line.threshold, attenuation.damageCapUpPercent + (criticalDamageBonusPercent > 0 ? attenuation.criticalHitBonus?.capPercent ?? 0 : 0)),
    );
    const passRate = index === 0 ? 1 : attenuation.profile.lines[index - 1].passRate;
    attenuatedDamage += (inputEnd - inputStart) * passRate;
    inputStart = inputEnd;
  }
  const supplementalDamage =
    attenuation.supplementalDamagePerHit ?? result.otherWeaponSkills?.supplementalDamage?.effectiveAmount ?? 0;
  const finalDamage = finalizeNormalAttackHit(attenuatedDamage, pursuitPercent, {
    ...attenuation,
    randomTargetHitCount: attenuation.randomTargetHitCount ?? 1,
    supplementalDamagePerHit: supplementalDamage + (criticalDamageBonusPercent > 0
      ? result.swingBonus?.critical ?? 0 : result.swingBonus?.normal ?? 0),
  }, criticalDamageBonusPercent > 0);
  return finalRounding === "ceil" ? Math.ceil(finalDamage) : Math.floor(finalDamage);
}
