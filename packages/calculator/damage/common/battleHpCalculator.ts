import { receivesDivineStampBook } from "../../character/characterIdentity.js";
import { characterWeaponTraits } from "../../character/characterDisplayedStats.js";
import { calculateCombatHp, calculateProtagonistHp } from "../../protagonist/protagonistHpCalculator.js";
import { resolveEffectiveCharacterHpAuras, resolveEffectiveCharacterHpFlatAuras } from "../../summon/summonAuraEffectResolver.js";
import type { DeckSnapshot, EffectiveWeaponSkillEffect, ResolvedSupportSummon } from "../../types/index.js";

/** One-time Bloodshed damage after max HP is resolved. Never changes healing capacity. */
export function calculateBattleStartHp(maxHp: number | undefined, elementCode: string | undefined,
  effects: EffectiveWeaponSkillEffect[] = []) {
  if (maxHp === undefined) return undefined;
  // The resolver retains the first equipped barrier per element.
  const shield = effects.find(effect => effect.kind === "battle-start-shield" && effect.elementCode === elementCode)?.effectiveAmountFlat;
  const appliedEffects = effects.filter(effect => effect.kind === "battle-start-hp-damage"
    && (effect.elementCode === undefined || effect.elementCode === "0" || effect.elementCode === elementCode));
  const totalPercent = appliedEffects.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0);
  // 20% per copy; shared 40% cap is a secondary-source candidate, not measured here.
  const effectivePercent = Math.min(40, Math.max(0, totalPercent));
  const damage = Math.min(maxHp - 1, Math.floor(maxHp * effectivePercent / 100));
  return { maxHp, hp: maxHp - damage, ...(shield ? { shield } : {}), damage, totalPercent, effectivePercent, appliedEffects,
    issues: appliedEffects.length ? ["battle-start-hp-damage-provisional"] : [] };
}

/** Starting max HP; does not overwrite the party screen's displayed base HP. */
export function calculateBattleHp(deck: DeckSnapshot, supportSummon?: ResolvedSupportSummon, divineStampBookEnabled = false, ringOfDeathHpEnabled = false) {
  const protagonist = calculateProtagonistHp(deck, ringOfDeathHpEnabled);
  const allyEffects = deck.effectiveWeaponSkillEffects?.filter(effect => !effect.protagonistOnly);
  return {
    protagonist,
    protagonistStart: calculateBattleStartHp(protagonist?.hp, deck.protagonist.elementCode, deck.effectiveWeaponSkillEffects),
    characters: deck.characters.map(character => {
      const perpetuityRingPercent = character.perpetuityRing ? 10 : 0;
      // Same explicitly supported general as the damage model. Never infer from name.
      const divineStampBookPercent = divineStampBookEnabled && receivesDivineStampBook(character.masterId) ? 10 : 0;
      const ringOfDeathHpPercent = ringOfDeathHpEnabled && character.elementCode === "6" ? 30 : 0;
      const result = calculateCombatHp({ baseHp: character.hp, elementCode: character.elementCode,
        actor: { allyTraits: characterWeaponTraits(character.masterId) },
        effects: allyEffects,
        auras: resolveEffectiveCharacterHpAuras(deck.summons, character.elementCode, supportSummon),
        flatAuras: resolveEffectiveCharacterHpFlatAuras(deck.summons, character.elementCode, supportSummon),
        otherHpPercent: perpetuityRingPercent + divineStampBookPercent + ringOfDeathHpPercent,
      });
      return { slot: character.slot, characterId: character.masterId, result,
        start: calculateBattleStartHp(result?.hp, character.elementCode, deck.effectiveWeaponSkillEffects),
        perpetuityRingPercent, divineStampBookPercent, ...(ringOfDeathHpPercent ? { ringOfDeathHpPercent } : {}) };
    }),
  };
}
