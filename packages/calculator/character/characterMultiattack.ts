import { multiattackEnhancements } from "./characterEnhancements.js";
import type { DeckCharacter } from "../types/index.js";
import type { ProtagonistMultiattackRateResult } from "../damage/normal/multiattackRateCalculator.js";
import { resolveCharacterModelId } from "./characterIdentity.js";
import { characterMultiattackLb } from "./characterLimitBonuses.js";
import { ILSA_ID } from "./ilsaBattleState.js";
import { ANILA, GRIMNIR, NARMAYA } from "./windSupport.js";

// Base rates before guaranteed attacks. Anila from the deck master, Cidala
// and Sariel provisional from gbf.wiki (see calculator-current-spec).
const baseRates = new Map([
  [ANILA, { da: 5, ta: 2 }],
  ["3040512000", { da: 12, ta: 6 }],
  ["3040611000", { da: 12, ta: 6 }],
]);

export function characterMultiattackMode(characterId: string) {
  const id = resolveCharacterModelId(characterId);
  if (baseRates.has(id)) return "auto";
  if (id === GRIMNIR || id === NARMAYA || id === ILSA_ID) return "guaranteed";
  return "manual";
}

type WeaponRates = Pick<ProtagonistMultiattackRateResult,
  "weaponSkillDoubleAttackRatePercent" | "weaponSkillTripleAttackRatePercent">;
type CrestRates = { extinctionCrestDoubleAttackRatePercent?: number; extinctionCrestTripleAttackRatePercent?: number };

// Weapon rates are already actor-specific and capped within the weapon frame.
export function characterMultiattackRates(character: DeckCharacter, weapon: WeaponRates, crest: CrestRates, hpPercent = 100) {
  const base = baseRates.get(resolveCharacterModelId(character.masterId));
  if (!base) return;
  const { da, ta } = multiattackEnhancements(character, hpPercent);
  const lb = characterMultiattackLb(character);
  const clamp = (value: number) => Math.min(100, Math.max(0, value));
  return {
    doubleAttackRatePercent: clamp(base.da + da + lb.da
      + weapon.weaponSkillDoubleAttackRatePercent
      + (crest.extinctionCrestDoubleAttackRatePercent ?? 0)),
    tripleAttackRatePercent: clamp(base.ta + ta + lb.ta
      + weapon.weaponSkillTripleAttackRatePercent
      + (crest.extinctionCrestTripleAttackRatePercent ?? 0)),
  };
}
