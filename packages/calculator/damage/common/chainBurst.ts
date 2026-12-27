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
  // Provisional: the three recorded two-chains fit rounding up before multipliers.
  // Keep the unrounded fraction for longer chains until their rounding is observed.
  const superiority = 100 + modifiers.superiorityPercent;
  const damage = 100 + modifiers.damagePercent;
  const raw = count === 2
    ? Math.ceil(sum / divisor) * superiority * damage / 10_000
    : sum * superiority * damage / (divisor * 10_000);
  const profile = count === 2 ? profiles.chainBurst2 : count === 3 ? profiles.chainBurst3 : profiles.chainBurst4;
  const attenuation = calculateDamageAttenuation(raw, profile, { damageCapUpPercent: modifiers.capPercent });
  return { count, sum, divisor, raw, damage: Math.ceil(attenuation.damage) + (modifiers.supplementalDamage ?? 0), elementCode: modifiers.elementCode };
}
