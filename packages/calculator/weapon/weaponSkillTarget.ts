import type { DeckSnapshot, EffectiveWeaponSkillEffect } from "../types/index.js";
import type { BattleDamageEffects } from "../damage/common/battleDamageEffects.js";

export function matchesWeaponCombatCondition(effect: EffectiveWeaponSkillEffect, state?: BattleDamageEffects) {
  switch (effect.combatCondition) {
    case "red-heat": return !!state?.enemyRedHeat;
    case "divinity": return !!state?.divinity;
    case "blind": return !!state?.enemyBlinded;
    case "charmed": return !!state?.enemyCharmed;
    case "flare": return !!state?.flare;
    case "water-cut": return !!state?.waterDamageCut;
    case "break": return !!(state?.enemyInBreak || state?.enemyOnslaught);
    default: return true;
  }
}

/** Apply actor conditions after resolving grid, level and aura effects shared by the party. */
export function matchesWeaponSkillTarget(
  deck: DeckSnapshot, effect: EffectiveWeaponSkillEffect, elementCode = deck.protagonist.elementCode,
): boolean {
  if (effect.elementCode && elementCode !== undefined && effect.elementCode !== elementCode) return false;
  return matchesWeaponSkillActor(deck.protagonist, effect);
}

export function matchesWeaponSkillActor(
  actor: DeckSnapshot["protagonist"] | undefined, effect: EffectiveWeaponSkillEffect,
): boolean {
  if (effect.protagonistOnly && actor?.allyTraits) return false;
  const { target } = effect;
  if (!target) return true;
  if (!actor) return false;
  const { allyTraits, job } = actor;
  if (target === "primal-or-mc") return !allyTraits || !!allyTraits.lantern || allyTraits.isPrimal;
  if ("characterSlot" in target) return allyTraits?.characterSlot === target.characterSlot;
  if (allyTraits?.lantern) return true;
  if ("characterType" in target) return allyTraits?.characterType === target.characterType;
  if ("race" in target) return allyTraits?.race === target.race;
  const specialties = allyTraits?.weaponKinds ?? job?.weaponKindCodes;
  return specialties?.includes(target.weaponKindCode) ?? false;
}
