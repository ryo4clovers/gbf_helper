import type { EffectiveWeaponSkillEffect } from "../types/index.js";

/** Apply the boosted per-copy limit before combining weapons. Never mutate the cached deck. */
export function weaponEffectAtTurn(effect: EffectiveWeaponSkillEffect, turn = 1, hpPercent = 100): EffectiveWeaponSkillEffect {
  if (effect.amountPercentAtZeroHp !== undefined) {
    const zero = effect.amountPercentAtZeroHp;
    const amount = zero + (effect.effectiveAmountPercent - zero) * hpPercent / 100;
    return { ...effect, effectiveAmountPercent: Math.round(amount * 1e6) / 1e6 };
  }
  if (turn === 1 || effect.turnGrowthCapPercent === undefined) return effect;
  const amount = Math.min(effect.turnGrowthCapPercent, turn * effect.effectiveAmountPercent);
  return { ...effect, effectiveAmountPercent: Math.round(amount * 1e6) / 1e6 };
}
