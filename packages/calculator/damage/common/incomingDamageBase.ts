// Before affinity and party reductions. Bishop and Spartan samples, 2026-12-28.
export const USED_LIGNOID_ATTACK = 2000;

/** Apply the hit multiplier and random roll to this value before rounding once. */
export function incomingDamageBase(attack: number, defensePercent: number, reductionPercents: number[], rampartReductionPercent = 0) {
  const reductionMultiplier = reductionPercents.reduce((product, percent) => product * (1 - percent / 100), 1);
  const damage = attack * (1 - rampartReductionPercent / 100) / ((100 + defensePercent) / 100) * reductionMultiplier;
  return { damage, reductionMultiplier };
}
