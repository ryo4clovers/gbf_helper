import type { DeckStats } from "./common.js";
export interface DeckSkill {
  sourceKey: "skill1" | "skill2" | "skill3" | "skill4";
  id?: string;
  name?: string;
  description?: string;
  releaseLevel?: number;
  verificationStatus?: "検証済み" | "下書き";
  source?: string;
  confirmedAt?: string;
  effects?: WeaponSkillEffectDefinition[];
}

export type WeaponSkillEffectKind =
  | "magna-attack-up"
  | "weapon-elemental-attack-up"
  | "normal-attack-up"
  | "ex-attack-up"
  | "special-ex-attack-up"
  | "weapon-defense-up"
  | "normal-frame-damage-cap-up"
  | "special-frame-damage-cap-up"
  | "normal-stamina-up"
  | "magna-stamina-up"
  | "normal-enmity-up"
  | "normal-hp-up"
  | "weapon-hp-down"
  | "battle-start-hp-damage"
  | "magna-hp-up"
  | "critical-rate-up"
  | "double-attack-rate-up"
  | "triple-attack-rate-up"
  | "healing-cap-up"
  | "debuff-resistance-up"
  | "damage-dealt-up"
  | "ability-damage-cap-up"
  | "ability-damage-up"
  | "charge-damage-up"
  | "charge-damage-cap-up"
  | "charge-supplemental-damage"
  | "special-ability-damage-cap-up"
  | "special-ability-damage-dealt-up"
  | "ability-supplemental-damage"
  | "supplemental-damage"
  | "elemental-pursuit"
  | "destruction-pursuit"
  | "enemy-defense-ignore"
  | "normal-only-damage-cap-up"
  | "normal-only-damage-dealt-up"
  | "special-normal-damage-dealt-up"
  | "elemental-superiority-damage-up"
  | "normal-supplemental-damage"
  | "separate-normal-supplemental-damage"
  | "normal-skill-boost";

export type HpDependentAttackCurve =
  | { kind: "stamina"; coefficient: number }
  | { kind: "enmity" };

export interface WeaponSkillEffectDefinition {
  kind: WeaponSkillEffectKind;
  elementCode?: string;
  /** Percentage effects use this field; fixed per-hit effects use amountFlat. */
  amountPercent?: number;
  amountFlat?: number;
  /** Shared cap when multiple occurrences of this pursuit skill are combined. */
  stackingCapPercent?: number;
  skillLevel?: number;
  boostGroup?: "normal" | "magna";
  targetSkillNamePrefixes?: string[];
  /** Converts the table's reference amount into an amount at the configured current HP. */
  hpDependentCurve?: HpDependentAttackCurve;
  mainWeaponOnly?: boolean;
  /** Optional equipment-grid condition evaluated before the effect is resolved. */
  activationCondition?: {
    kind: "minimum-same-weapon-kind-count";
    count: number;
  } | { kind: "minimum-weapon-level"; level: number }
    | { kind: "skill-boost-range"; boostGroup: "normal" | "magna" | "any";
        targetSkillNamePrefixes: string[]; minimumPercent?: number; maximumPercent?: number };
  /** Multiplies one skill occurrence by matching equipment in the current grid. */
  gridScaling?: {
    kind: "same-weapon-kind-count";
  } | { kind: "skill-name-prefix-weapon-count"; prefix: string };
  note?: string;
  /** Verification is recorded per numeric effect, so one skill may mix confirmed and provisional levels. */
  verificationStatus?: "検証済み" | "下書き";
  source?: string;
  confirmedAt?: string;
}

export interface WeaponMasterCatalogEntry {
  weaponId: string;
  name: string;
  nameEn?: string;
  elementCode: string;
  weaponKindCode: string;
  rarityCode: string;
  seriesId?: string;
  selectionDefaults?: {
    level?: number;
    uncapLevel?: number;
    skillLevel?: number;
    attack?: number;
    hp?: number;
  };
  levelStats?: {
    maximumLevel: number;
    points: Array<{ level: number; attack: number; hp: number }>;
  };
  uncaps?: {
    minimum: number;
    base: number;
    maximum: number;
    reduced: number;
    verificationStatus: "検証済み" | "下書き";
    source: string;
  };
  /** Weapon-wide maximum. Stage-specific caps are derived from uncapLevel. */
  skillLevelCap?: {
    maximum: number;
    verificationStatus: "検証済み" | "下書き";
    source: string;
  };
  skillSlots: Array<{
    sourceKey: DeckSkill["sourceKey"];
    skillId: string;
  }>;
  /** Wiki-listed names/descriptions whose game skill_id and numeric effects are not verified yet. */
  listedSkills?: Array<{
    sourceKey: DeckSkill["sourceKey"];
    name: string;
    description: string;
  }>;
  verificationStatus: "検証済み" | "下書き";
  source: string;
  confirmedAt?: string;
}

export interface WeaponSkillCatalogEntry {
  skillId: string;
  name: string;
  description: string;
  effects: WeaponSkillEffectDefinition[];
  /** Skill components intentionally left out of calculation until their numeric rules are known. */
  unsupportedEffects?: string[];
  verificationStatus: "検証済み" | "下書き";
  source: string;
  confirmedAt?: string;
}

export type AppliedWeaponSkillModifier =
  | {
      kind: "normal-skill-boost";
      sourceType: "character-passive";
      sourceCharacterSlot: number;
      sourceCharacterId: string;
      sourceCharacterName: string;
      sourcePassiveName: string;
      amountPercent: number;
      verificationStatus: "検証済み" | "下書き";
      source: string;
    }
  | {
      kind: "normal-skill-boost";
      sourceType: "weapon-skill";
      sourceWeaponSlot: number;
      sourceSkillId: string;
      sourceSkillName: string;
      amountPercent: number;
      verificationStatus: "検証済み" | "下書き";
    }
  | {
      kind: "normal-skill-boost";
      sourceType: "summon-aura";
      sourceSummonSlot: number;
      sourcePosition: "main" | "sub" | "support";
      sourceSummonId: string;
      sourceSummonName?: string;
      sourceAuraName: string;
      amountPercent: number;
      verificationStatus: "検証済み" | "下書き";
    };

export interface EffectiveWeaponSkillEffect {
  sourceWeaponSlot: number;
  sourceWeaponId: string;
  sourceSkillId: string;
  sourceSkillName: string;
  kind: WeaponSkillEffectKind;
  elementCode?: string;
  baseAmountPercent: number;
  effectiveAmountPercent: number;
  baseAmountFlat?: number;
  effectiveAmountFlat?: number;
  stackingCapPercent?: number;
  hpDependentCurve?: HpDependentAttackCurve;
  activationCondition?: WeaponSkillEffectDefinition["activationCondition"];
  gridScaling?: WeaponSkillEffectDefinition["gridScaling"];
  gridScaleMultiplier?: number;
  skillLevel?: number;
  verificationStatus: "検証済み" | "下書き";
  appliedModifiers: AppliedWeaponSkillModifier[];
}

export interface DeckAwakening {
  level?: number;
  formCode?: string;
}

export interface DeckWeapon extends DeckStats {
  slot: number;
  position: "main" | "grid";
  /** Present for imported game snapshots; omitted for user-authored configurations. */
  instanceId?: string;
  /** The game-generated weapon used for stats while the visible main slot is empty. */
  isJobFallback?: boolean;
  masterId: string;
  name?: string;
  elementCode?: string;
  weaponKindCode?: string;
  rarityCode?: string;
  seriesId?: string;
  level?: number;
  skillLevel?: number;
  uncapLevel?: number;
  plusMark?: number;
  awakening?: DeckAwakening;
  bonusAttack?: number;
  bonusHp?: number;
  skills: DeckSkill[];
}

export interface DeckWeaponSkillEnhancement {
  normal?: number;
  magna?: number;
  evil?: number;
}

export interface CalculatorDeckWeaponConfig {
  slot: number;
  position: "main" | "grid";
  weaponId: string;
  /** Keeps a game-generated main weapon in calculations without presenting it as equipped. */
  isJobFallback?: boolean;
  nameHint?: string;
  level?: number;
  skillLevel?: number;
  uncapLevel?: number;
  plusMark?: number;
  awakening?: DeckAwakening;
  attackOverride?: number;
  hpOverride?: number;
}
