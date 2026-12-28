import type { DeckWeaponSkillEnhancement, DeckWeapon, EffectiveWeaponSkillEffect, CalculatorDeckWeaponConfig } from "./weapon.js";
import type { Protagonist, CalculatorDeckProtagonistConfig } from "./protagonist.js";
import type { DeckCharacter, CalculatorDeckCharacterConfig } from "./character.js";
import type { DeckSummon, EffectiveCharacterHpAura, EffectiveCharacterHpFlatAura, CalculatorDeckSummonConfig } from "./summon.js";

export interface DeckDisplayedEffectValue {
  index: number;
  icon?: string;
  /** Original UI-formatted value, such as `5.85％`. */
  valueText?: string;
  /** Parsed only when `valueText` is a percentage; 5.85 means 5.85%. */
  percentage?: number;
  isMax?: boolean;
}

/** Game UI estimates included in `deck.damage_info`; not authoritative combat results. */
export interface DeckDisplayedDamageInfo {
  assumedAdvantageElementCode?: string;
  assumedNormalElementCode?: string;
  assumedAdvantageDamage?: number;
  assumedNormalDamage?: number;
  hp?: number;
  effectValues: DeckDisplayedEffectValue[];
  weaponSkillEnhancement?: DeckWeaponSkillEnhancement;
}

export interface DeckSnapshot {
  battleAt?: string;
  schemaVersion: 1;
  name?: string;
  groupName?: string;
  orderNo?: number;
  priority?: number;
  protagonist: Protagonist;
  characters: DeckCharacter[];
  weapons: DeckWeapon[];
  summons: DeckSummon[];
  displayedDamageInfo?: DeckDisplayedDamageInfo;
  effectiveWeaponSkillEffects?: EffectiveWeaponSkillEffect[];
  weaponUniqueAttackPercent?: number;
  weaponPerpetuityPercent?: number;
  weaponAssassinPercent?: number;
  weaponAssassinSource?: "1831" | "1930";
  activeWeaponSkillTypes?: { count: number; estimated: boolean; representativeSkillIds: string[] };
  effectiveCharacterHpAuras?: EffectiveCharacterHpAura[];
  effectiveCharacterHpFlatAuras?: EffectiveCharacterHpFlatAura[];
}

/** Stable, user-editable calculator input. It never contains game instance/account IDs. */
export interface CalculatorDeckConfig {
  /** ISO timestamp with offset. Omit for the current time. */
  battleAt?: string;
  schemaVersion: 1;
  format: "gbf-helper-calculator-deck";
  name?: string;
  protagonist: CalculatorDeckProtagonistConfig;
  weapons: CalculatorDeckWeaponConfig[];
  summons: CalculatorDeckSummonConfig[];
  characters: CalculatorDeckCharacterConfig[];
}
