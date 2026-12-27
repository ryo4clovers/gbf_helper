import type { DeckStats } from "./common.js";
/**
 * Summon placement in a deck.
 * `grid` is a normal sub-summon slot whose stats count; `sub` is the
 * sub-aura-only slot whose stats do not count. Both can activate sub-only auras.
 */
export type SummonPosition = "main" | "grid" | "sub";

export type SummonAuraEffectKind =
  | "elemental-attack-up"
  | "normal-skill-boost"
  | "character-attack-up"
  | "character-defense-up"
  | "character-hp-up"
  | "character-hp-down"
  | "character-hp-flat"
  | "damage-cap-up"
  | "damage-dealt-up"
  | "supplemental-damage"
  | "utility";

export type SummonAuraEffectDefinition =
  | { kind: "damage-cap-up" | "damage-dealt-up"; elementCode: string; amountPercent: number;
      activation: "always" | "main-only" | "sub-only"; stackingGroup: string; description: string;
      targetElementCode?: string }
  | { kind: "supplemental-damage"; elementCode: string; amountFlat: number;
      activation: "always" | "main-only" | "sub-only"; stackingGroup: string; description: string;
      enemyMaxHpPercent?: number; minimumHpPercent?: number }
  | {
      kind: "elemental-attack-up";
      elementCode: string;
      amountPercent: number;
      activation: "always" | "main-only" | "sub-only";
      requiredPartyCharacterIds?: string[];
      stackingGroup?: string;
      description: string;
    }
  | {
      kind: "normal-skill-boost";
      elementCode: string;
      amountPercent: number;
      /** Defaults to normal for backward compatibility with existing primal auras. */
      boostGroup?: "normal" | "magna" | "evil";
      targetSkillNamePrefixes: string[];
      activation: "always" | "main-only" | "sub-only";
      description: string;
    }
  | {
      kind: "character-attack-up" | "character-defense-up";
      elementCode: string;
      amountPercent: number;
      activation: "always" | "main-only" | "sub-only";
      description: string;
    }
  | {
      kind: "character-hp-up" | "character-hp-down";
      elementCode: string;
      amountPercent: number;
      activation: "always" | "main-only" | "sub-only";
      /** Effects with the same element and stacking group keep only the strongest source. */
      stackingGroup: string;
      description: string;
    }
  | {
      kind: "character-hp-flat";
      /** Element code 0 applies to every element. */
      elementCode: string;
      amount: number;
      activation: "always" | "main-only" | "sub-only";
      description: string;
    }
  | {
      kind: "utility";
      description: string;
    };

export interface EffectiveCharacterHpAura {
  kind: "character-hp-up" | "character-hp-down";
  elementCode: string;
  amountPercent: number;
  stackingGroup: string;
  sourceSummonSlot: number;
  sourcePosition: "main" | "sub" | "support";
  sourceSummonId: string;
  sourceSummonName?: string;
  sourceAuraName: string;
  verificationStatus: "検証済み" | "下書き";
}

export interface EffectiveCharacterHpFlatAura {
  kind: "character-hp-flat";
  elementCode: string;
  amount: number;
  sourceSummonSlot: number;
  sourcePosition: "main" | "sub" | "support";
  sourceSummonId: string;
  sourceSummonName?: string;
  sourceAuraName: string;
  verificationStatus: "検証済み" | "下書き";
}

export interface SummonMasterCatalogEntry {
  auraMinimumLevel?: number;
  summonId: string;
  name: string;
  elementCode: string;
  rarityCode: string;
  auraName: string;
  callDescription?: string;
  auraDescription: string;
  auraEffects: SummonAuraEffectDefinition[];
  /** Exact uncap states that differ from the catalog's default selectable state. */
  auraOverrides?: Array<{
    uncapLevel: number;
    minimumLevel?: number;
    transcendenceStage?: number;
    auraDescription: string;
    auraEffects: SummonAuraEffectDefinition[];
    verificationStatus: "検証済み" | "下書き";
    source: string;
    confirmedAt?: string;
  }>;
  verificationStatus: "検証済み" | "下書き";
  source: string;
  confirmedAt?: string;
  /** Whether this summon may be chosen in the pre-quest support summon slot. */
  supportSelectable: boolean;
  levelStats?: {
    maximumLevel: number;
    points: Array<{ level: number; uncapLevel: number; attack: number; hp: number }>;
  };
  selectionDefaults?: {
    level: number;
    uncapLevel: number;
    plusMark: number;
    attack: number;
    hp: number;
  };
}

export interface DeckSummonAura {
  name: string;
  description: string;
  effects: SummonAuraEffectDefinition[];
  verificationStatus: "検証済み" | "下書き";
  source: string;
  confirmedAt?: string;
}

export interface DeckSummon extends DeckStats {
  slot: number;
  position: SummonPosition;
  /** Present for imported game snapshots; omitted for user-authored configurations. */
  instanceId?: string;
  masterId: string;
  name?: string;
  elementCode?: string;
  rarityCode?: string;
  level?: number;
  uncapLevel?: number;
  transcendenceStage?: number;
  plusMark?: number;
  aura?: DeckSummonAura;
}

export interface CalculatorDeckSummonConfig {
  slot: number;
  position: SummonPosition;
  summonId: string;
  nameHint?: string;
  level?: number;
  uncapLevel?: number;
  transcendenceStage?: number;
  plusMark?: number;
  attackOverride?: number;
  hpOverride?: number;
}
