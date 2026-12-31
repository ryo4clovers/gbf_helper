import { getQuirk } from "../../character/quirkArtifact.js";
import {
  resolveEffectiveCharacterHpAuras,
  resolveEffectiveCharacterHpFlatAuras,
} from "../../summon/summonAuraEffectResolver.js";
import { resolveEffectiveWeaponSkillEffects } from "../../weapon/weaponEffectResolver.js";
import { characterWeaponActor } from "../../character/characterNormalAttack.js";
import { resolveCharacterSkillBoosts } from "../../character/characterSkillBoosts.js";
import type { DeckSnapshot, ResolvedSupportSummon } from "../../types/index.js";
import type { CalculatorDeckResolutionIssue } from "./issues.js";

export function applyEffects(
  deck: DeckSnapshot,
  issues: CalculatorDeckResolutionIssue[],
  supportSummon?: ResolvedSupportSummon,
  context?: { characterSlot?: number; activeWeaponSkillTypeCount?: number },
): void {
  const ally = context?.characterSlot === undefined ? undefined : deck.characters.find(c => c.slot === context.characterSlot);
  const effectResolution = resolveEffectiveWeaponSkillEffects(
    deck.weapons,
    deck.summons,
    supportSummon,
    resolveCharacterSkillBoosts(deck.characters),
    deck.battleAt,
    ally ? characterWeaponActor(ally, deck) : deck.protagonist,
    context?.activeWeaponSkillTypeCount,
    deck.characters.filter(c => getQuirk(c) === "lantern").map(c => ({ ...c, elementCode: characterWeaponActor(c).elementCode })),
  );
  if (effectResolution.activeWeaponSkillTypes) deck.activeWeaponSkillTypes = effectResolution.activeWeaponSkillTypes;
  deck.effectiveWeaponSkillEffects = effectResolution.effects;
  deck.effectiveCharacterHpAuras = resolveEffectiveCharacterHpAuras(
    deck.summons,
    deck.protagonist.elementCode,
    supportSummon,
  );
  deck.effectiveCharacterHpFlatAuras = resolveEffectiveCharacterHpFlatAuras(
    deck.summons,
    deck.protagonist.elementCode,
    supportSummon,
  );
  issues.push(
    ...effectResolution.issues.map((issue) => ({
      severity: "warning" as const,
      code: issue.code,
      path: issue.path,
      message: issue.message,
    })),
  );
}
