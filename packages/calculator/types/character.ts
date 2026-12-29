import type { DeckStats } from "./common.js";
import type { DeckAwakening } from "./weapon.js";

export interface DeckCharacter extends DeckStats {
  mastery?: CharacterMasteryBonuses;
  artifact?: CharacterArtifact;
  limitBonuses?: CharacterLimitBonuses & {
    /** Repeated stars for legacy single-value fields, derived only for this snapshot. */
    repeatedLevels?: Partial<Record<CharacterLbSingleField, number[]>>;
  };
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

export type CharacterLbSingleField = Extract<keyof CharacterLimitBonuses, `${string}Level`>;

export interface CharacterLimitBonuses {
  slotLevels?: number[];
  attackLevels?: number[];
  defenseLevels?: number[];
  debuffResistanceLevel?: number;
  overdriveSuppressionLevel?: number;
  earthReductionLevel?: number;
  chargeGaugeLevel?: number;
  chargeDamageLevel?: number;
  chargeCapLevel?: number;
  abilityDamageLevel?: number;
  supportLevel?: number;
  attackFlatBonus?: number;
  hpFlatBonus?: number;
  /** Legacy own-element stars. New layouts keep each named element separate. */
  elementAttackLevels?: number[];
  extraLevels?: Partial<Record<import("../character/characterLbEffects.js").ExtraLb, number[]>>;
  elementalLevels?: Record<string, number[]>;
  doubleAttackLevels?: number[];
  tripleAttackLevels?: number[];
  abilityCapLevels?: number[];
  staminaLevel?: number;
  enmityLevel?: number;
  overdriveAttackLevel?: number;
  tripleAttackLevel?: number;
  criticalLevels?: number[];
}

export interface CharacterNormalAttackContext {
  characterSlot: number;
  currentHpPercent?: number;
  /** Explicit battle state, required for Valentine Cidala. */
  coupledConfectionActive?: boolean;
  /** Observed outcomes, not the number of random buffs rolled. */
  artifactEntry?: boolean;
  chargeSpentLastTurn?: number;
  artifactActions?: import("../character/artifactActions.js").ActionProgress;
  abilityProgress?: import("../character/abilityProgress.js").AbilityProgress;
  artifactStartBuffs?: { attackUp: boolean; damageCapUp: boolean };
}

export interface CharacterArtifact {
  /** Slot is one-based. Older saves have ordered skills only. ID "0" is a manual entry. */
  skills: Array<{ slot?: number; skillId: string; name: string; effectValue: string }>;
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
