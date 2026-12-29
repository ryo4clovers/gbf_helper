import { calculateDamageAttenuation, PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES as profiles } from "./damageAttenuationCalculator.js";

export interface ChainBurstModifiers {
  elementCode: string;
  superiorityPercent: number;
  damagePercent: number;
  capPercent: number;
  supplementalDamage?: number;
  artifactAmplificationPercent?: number;
}

/** Use the actual CA rolls. Echoes and attacks beyond the fourth are not parents. */
export function calculateChainBurst(parentDamage: readonly number[], modifiers: ChainBurstModifiers) {
  if (parentDamage.length < 2) return undefined;
  const parents = parentDamage.slice(0, 4);
  const count = parents.length;
  const sum = parents.reduce((total, value) => total + value, 0);
  const divisor = count === 2 ? 4 : count === 3 ? 3 : 2;
  // Three-chain rolls distinguish rounding here from rounding after the CB bonus.
  // Two-chain rolls also fit this order. Four-chain rounding is still unresolved.
  const base = count === 4 ? sum / divisor : Math.ceil(sum / divisor);
  const superiority = 100 + modifiers.superiorityPercent;
  const damage = 100 + modifiers.damagePercent;
  const raw = base * superiority * damage / 10_000;
  const profile = count === 2 ? profiles.chainBurst2 : count === 3 ? profiles.chainBurst3 : profiles.chainBurst4;
  const attenuation = calculateDamageAttenuation(raw, profile, { damageCapUpPercent: modifiers.capPercent });
  const amplified = attenuation.damage * (1 + (modifiers.artifactAmplificationPercent ?? 0) / 100);
  return { count, sum, divisor, raw, damage: Math.ceil(amplified) + (modifiers.supplementalDamage ?? 0), elementCode: modifiers.elementCode };
}
