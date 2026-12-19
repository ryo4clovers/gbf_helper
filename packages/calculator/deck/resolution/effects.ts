import {
  resolveEffectiveCharacterHpAuras,
  resolveEffectiveCharacterHpFlatAuras,
} from "../../summon/summonAuraEffectResolver.js";
import { resolveEffectiveWeaponSkillEffects } from "../../weapon/weaponEffectResolver.js";
import { resolveCharacterSkillBoosts } from "../../character/characterSkillBoosts.js";
import type { DeckSnapshot, ResolvedSupportSummon } from "../../types/index.js";
import type { CalculatorDeckResolutionIssue } from "./issues.js";

export function applyEffects(
  deck: DeckSnapshot,
  issues: CalculatorDeckResolutionIssue[],
  supportSummon?: ResolvedSupportSummon,
): void {
  const effectResolution = resolveEffectiveWeaponSkillEffects(
    deck.weapons,
    deck.summons,
    supportSummon,
    resolveCharacterSkillBoosts(deck.characters),
  );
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
