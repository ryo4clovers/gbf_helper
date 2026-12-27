import type { EffectiveWeaponSkillEffect } from "../types/index.js";
import type { BattleDamageEffects } from "../damage/common/battleDamageEffects.js";

/** Input is already filtered by attacker element and cap type. Only the pendulum frame competes. */
export function resolvePendulumCaps(effects: EffectiveWeaponSkillEffect[], state: BattleDamageEffects = {}, hpPercent = 100) {
  const contributions: EffectiveWeaponSkillEffect[] = [];
  let strongest: EffectiveWeaponSkillEffect | undefined;
  for (const effect of effects) {
    const condition = effect.pendulumCondition;
    if (!condition) {
      contributions.push(effect);
      continue;
    }
    if (condition.kind === "multiattack" && (state.normalAttackCount ?? 1) < 2) continue;
    if (condition.kind === "debuffs" && (state.enemyDebuffCount ?? 0) < condition.minimum) continue;
    let amount = effect.effectiveAmountPercent;
    if (condition.kind === "buffs") amount = Math.min(amount, condition.perBuff * (state.buffCount ?? 0));
    // Astral Pierce endpoints are documented. The shape between them is provisional.
    if (condition.kind === "hp") amount = condition.minimumPercent + (amount - condition.minimumPercent) * hpPercent / 100;
    if (amount > (strongest?.effectiveAmountPercent ?? 0)) {
      strongest = { ...effect, effectiveAmountPercent: amount };
    }
  }
  if (strongest) contributions.push(strongest);
  return contributions;
}
