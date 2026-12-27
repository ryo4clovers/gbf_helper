import { calculateDamageAttenuation, PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES as profiles } from "./damageAttenuationCalculator.js";

export interface ChainBurstModifiers {
  elementCode: string;
  superiorityPercent: number;
  damagePercent: number;
  capPercent: number;
  supplementalDamage?: number;
}

/** Use the actual CA rolls. Echoes and attacks beyond the fourth are not parents. */
export function calculateChainBurst(parentDamage: readonly number[], modifiers: ChainBurstModifiers) {
  if (parentDamage.length < 2) return undefined;
  const parents = parentDamage.slice(0, 4);
  const count = parents.length;
  const sum = parents.reduce((total, value) => total + value, 0);
  const divisor = count === 2 ? 4 : count === 3 ? 3 : 2;
  const raw = sum * (100 + modifiers.superiorityPercent) * (100 + modifiers.damagePercent) / (divisor * 10_000);
  const profile = count === 2 ? profiles.chainBurst2 : count === 3 ? profiles.chainBurst3 : profiles.chainBurst4;
  const attenuation = calculateDamageAttenuation(raw, profile, { damageCapUpPercent: modifiers.capPercent });
  return { count, sum, divisor, raw, damage: Math.ceil(attenuation.damage) + (modifiers.supplementalDamage ?? 0), elementCode: modifiers.elementCode };
}
