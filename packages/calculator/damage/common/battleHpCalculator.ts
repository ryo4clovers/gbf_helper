import { getQuirk } from "../../character/quirkArtifact.js";
import { artifactBattleEffects, artifactHpTrade } from "../../character/characterArtifact.js";
import { perpetuityBonuses } from "../../character/characterEnhancements.js";
import { receivesDivineStampBook } from "../../character/characterIdentity.js";
import { characterWeaponTraits } from "../../character/characterCombatProfiles.js";
import { calculateCombatHp, calculateProtagonistHp } from "../../protagonist/protagonistHpCalculator.js";
import { resolveEffectiveCharacterHpAuras, resolveEffectiveCharacterHpFlatAuras } from "../../summon/summonAuraEffectResolver.js";
import type { DeckSnapshot, EffectiveWeaponSkillEffect, ResolvedSupportSummon } from "../../types/index.js";

/** One-time Bloodshed and artifact costs after max HP is resolved. Never changes healing capacity. */
export function calculateBattleStartHp(maxHp: number | undefined, elementCode: string | undefined,
  effects: EffectiveWeaponSkillEffect[] = [], artifact?: ReturnType<typeof artifactBattleEffects>) {
  if (maxHp === undefined) return undefined;
  // The resolver retains the first equipped barrier per element.
  const weaponShield = effects.find(effect => effect.kind === "battle-start-shield" && effect.elementCode === elementCode)?.effectiveAmountFlat;
  const shield = Math.max(weaponShield ?? 0, artifact?.barrier ?? 0);
  const appliedEffects = effects.filter(effect => effect.kind === "battle-start-hp-damage"
    && (effect.elementCode === undefined || effect.elementCode === "0" || effect.elementCode === elementCode));
  const weaponPercent = appliedEffects.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0);
  // 20% per copy; shared 40% cap is a secondary-source candidate, not measured here.
  // AF adds its own 20 points after the weapon-only limit.
  const artifactCost = artifact?.delayedCap || artifact?.quirk === "gem" ? 20 : 0;
  const effectivePercent = Math.min(40, Math.max(0, weaponPercent)) + artifactCost;
  const damage = Math.min(maxHp - 1, Math.floor(maxHp * effectivePercent / 100));
  return { maxHp, hp: maxHp - damage, ...(shield ? { shield } : {}), damage, totalPercent: weaponPercent + artifactCost, effectivePercent, appliedEffects,
    ...(artifactCost ? { artifactCost } : {}),
    issues: appliedEffects.length || artifactCost ? ["battle-start-hp-damage-provisional"] : [] };
}

/** Starting max HP; does not overwrite the party screen's displayed base HP. */
export function calculateBattleHp(deck: DeckSnapshot, supportSummon?: ResolvedSupportSummon, divineStampBookEnabled = false, ringOfDeathHpEnabled = false) {
  const protagonist = calculateProtagonistHp(deck, ringOfDeathHpEnabled);
  const allyEffects = deck.effectiveWeaponSkillEffects?.filter(effect => !effect.protagonistOnly);
  return {
    protagonist,
    protagonistStart: calculateBattleStartHp(protagonist?.hp, deck.protagonist.elementCode, deck.effectiveWeaponSkillEffects),
    characters: deck.characters.map(character => {
      const artifactHpPercent = artifactHpTrade(character).hp;
      const perpetuityRingPercent = perpetuityBonuses(character).hp;
      // Same explicitly supported general as the damage model. Never infer from name.
      const divineStampBookPercent = divineStampBookEnabled && receivesDivineStampBook(character.masterId) ? 10 : 0;
      const ringOfDeathHpPercent = ringOfDeathHpEnabled && character.elementCode === "6" ? 30 : 0;
      const result = calculateCombatHp({ baseHp: character.hp, elementCode: character.elementCode,
        actor: { allyTraits: { ...characterWeaponTraits(character.masterId, deck), lantern: getQuirk(character) === "lantern" } },
        effects: allyEffects,
        auras: resolveEffectiveCharacterHpAuras(deck.summons, character.elementCode, supportSummon),
        flatAuras: resolveEffectiveCharacterHpFlatAuras(deck.summons, character.elementCode, supportSummon),
        otherHpPercent: artifactHpPercent + perpetuityRingPercent + divineStampBookPercent + ringOfDeathHpPercent,
      });
      return { slot: character.slot, characterId: character.masterId, result,
        start: calculateBattleStartHp(result?.hp, character.elementCode, deck.effectiveWeaponSkillEffects,
          character.position === "front" ? artifactBattleEffects(character) : undefined),
        ...(artifactHpPercent ? { artifactHpPercent } : {}),
        perpetuityRingPercent, divineStampBookPercent, ...(ringOfDeathHpPercent ? { ringOfDeathHpPercent } : {}) };
    }),
  };
}
