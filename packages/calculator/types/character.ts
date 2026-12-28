import type { DeckStats } from "./common.js";
import type { DeckAwakening } from "./weapon.js";

export interface DeckCharacter extends DeckStats {
  mastery?: CharacterMasteryBonuses;
  artifact?: CharacterArtifact;
  limitBonuses?: CharacterLimitBonuses;
  awakening?: DeckAwakening;
  perpetuityRing?: boolean;
  slot: number;
  position: "front" | "back";
  /** Present for imported game snapshots; omitted for user-authored configurations. */
  instanceId?: string;
  masterId: string;
  name?: string;
  elementCode?: string;
  rarityCode?: string;
  level?: number;
  uncapLevel?: number;
  plusMark?: number;
}

export interface CalculatorDeckCharacterConfig {
  displayedStatMode?: "auto" | "manual" | "beforeBonuses";
  statsBeforeBonuses?: { attack?: number; hp?: number };
  mastery?: CharacterMasteryBonuses;
  artifact?: CharacterArtifact;
  elementCode?: string;
  limitBonuses?: CharacterLimitBonuses;
  awakening?: DeckAwakening;
  perpetuityRing?: boolean;
  slot: number;
  position: "front" | "back";
  characterId: string;
  nameHint?: string;
  level?: number;
  uncapLevel?: number;
  plusMark?: number;
  attackOverride?: number;
  hpOverride?: number;
}

export interface CharacterLimitBonuses {
  attackFlatBonus?: number;
  hpFlatBonus?: number;
  elementAttackLevels?: number[];
  abilityCapLevels?: number[];
  staminaLevel?: number;
  enmityLevel?: number;
  overdriveAttackLevel?: number;
  criticalLevels?: number[];
}

export interface CharacterNormalAttackContext {
  characterSlot: number;
  currentHpPercent?: number;
  /** Explicit battle state, required for Valentine Cidala. */
  coupledConfectionActive?: boolean;
  /** Observed outcomes, not the number of random buffs rolled. */
  artifactStartBuffs?: { attackUp: boolean; damageCapUp: boolean };
}

export interface CharacterArtifact {
  /** Only master skill IDs and displayed effects; no owned-item identifiers. */
  skills: Array<{ skillId: string; name: string; effectValue: string }>;
}

export interface CharacterMasteryBonuses {
  /** Current applied effects only; pending rolls and item inventory are excluded. */
  ring: CharacterMasteryBonus[];
  earring: CharacterMasteryBonus[];
}

export interface CharacterMasteryBonus {
  bonusId: string;
  name: string;
  value: number;
  unit: "flat" | "percent" | "rating";
}
