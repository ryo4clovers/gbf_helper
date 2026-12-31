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

export type PendulumCondition =
  | { kind: "always" }
  | { kind: "multiattack" }
  | { kind: "hp"; minimumPercent: number }
  | { kind: "buffs"; perBuff: number }
  | { kind: "debuffs"; minimum: number };

export type WeaponSkillEffectKind =
  | "magna-attack-up"
  | "evil-attack-up"
  | "weapon-elemental-attack-up"
  | "normal-attack-up"
  | "ex-attack-up"
  | "special-ex-attack-up"
  | "weapon-defense-up"
  | "weapon-defense-down"
  | "weapon-garrison"
  | "elemental-damage-reduction"
  | "arcarum-damage-cap-up"
  | "critical-damage-cap-up"
  | "normal-frame-damage-cap-up"
  | "special-frame-damage-cap-up"
  | "normal-stamina-up"
  | "magna-stamina-up"
  | "normal-enmity-up"
  | "magna-enmity-up"
  | "normal-hp-up"
  | "weapon-hp-down"
  | "battle-start-hp-damage"
  | "weapon-event"
  | "ability-accuracy-up"
  | "debuff-success-up"
  | "guaranteed-overskill-multi"
  | "turn-end-hp-damage"
  | "magna-hp-up"
  | "evil-hp-up"
  | "critical-rate-up"
  | "double-attack-rate-up"
  | "double-attack-rate-down"
  | "triple-attack-rate-up"
  | "healing-cap-up"
  | "debuff-resistance-up"
  | "dodge-counter-rate-up"
  | "dodge-counter-damage-up"
  | "damage-dealt-up"
  | "ability-damage-cap-up"
  | "ability-damage-up"
  | "chain-burst-damage-up"
  | "chain-burst-cap-up"
  | "weapon-multiplier-down"
  | "petrification-immunity"
  | "charge-seal-immunity"
  | "battle-start-shield"
  | "passive-pursuit"
  | "guaranteed-triple-attack"
  | "battle-start-charge"
  | "turn-end-charge-ready"
  | "charge-bar-gain-up"
  | "charge-bar-gain-down"
  | "normal-attack-split"
  | "progressive-attack-split"
  | "charge-damage-up"
  | "charge-damage-cap-up"
  | "charge-supplemental-damage"
  | "special-ability-damage-cap-up"
  | "special-charge-damage-cap-up"
  | "special-ability-damage-dealt-up"
  | "critical-supplemental-damage"
  | "critical-damage-dealt-up"
  | "ability-supplemental-damage"
  | "supplemental-damage"
  | "elemental-pursuit"
  | "destruction-pursuit"
  | "destruction-charge-pursuit"
  | "enemy-defense-ignore"
  | "normal-only-damage-cap-up"
  | "normal-only-damage-dealt-up"
  | "special-normal-damage-dealt-up"
  | "elemental-superiority-damage-up"
  | "neutral-foe-damage-up"
  | "multiattack-supplemental-damage"
  | "repeat-normal-supplemental-damage"
  | "normal-supplemental-damage"
  | "separate-normal-supplemental-damage"
  | "normal-skill-boost";

export type HpDependentAttackCurve =
  | { kind: "stamina"; coefficient: number; levelStepAfter10?: number }
  | { kind: "enmity" };

export interface WeaponSkillEffectDefinition {
  kind: WeaponSkillEffectKind;
  elementCode?: string;
  /** Explicit foe requirement, including for destruction damage. */
  targetElementCode?: string;
  incomingElementCode?: string;
  /** Percentage effects use this field; fixed per-hit effects use amountFlat. */
  amountPercent?: number;
  amountFlat?: number;
  /** For linear HP scaling, amountFlat is the value at full health. */
  amountFlatAtZeroHp?: number;
  hitNumber?: 2 | 3 | 4;
  /** Shared cap for pursuit, weapon skill boosts or Taboo amplification. */
  stackingCapPercent?: number;
  skillLevel?: number;
  boostGroup?: "normal" | "magna" | "evil";
  targetSkillNamePrefixes?: string[];
  /** Converts the table's reference amount into an amount at the configured current HP. */
  hpDependentCurve?: HpDependentAttackCurve;
  mainWeaponOnly?: boolean;
  target?: "primal-or-mc" | { characterType: string } | { race: string } | { weaponKindCode: string } | { characterSlot: number };
  fridayAfternoonOnly?: boolean;
  protagonistOnly?: boolean;
  /** Only the strongest active contribution per effect kind and group applies. */
  exclusiveGroup?: string;
  activeThroughTurn?: number;
  requiresHpObservation?: boolean;
  requiresMultiattackObservation?: boolean;
  combatCondition?: "blind" | "charmed" | "flare" | "water-cut" | "break" | "divinity" | "red-heat";
  /** Before aura boosts. amountPercent is the increment per turn. */
  turnGrowthCapPercent?: number;
  amountPercentAtZeroHp?: number;
  pendulumCondition?: PendulumCondition;
  pursuitCondition?: "triple" | "third" | "petrified" | "charmed" | "bounty";
  /** Optional equipment-grid condition evaluated before the effect is resolved. */
  activationCondition?: {
    kind: "minimum-same-weapon-kind-count";
    count: number;
  } | {
    kind: "minimum-active-skill-types";
    count: number;
  } | { kind: "maximum-weapon-level"; level: number }
    | { kind: "minimum-weapon-level"; level: number; levelByWeaponId?: Record<string, number>; weaponIds?: string[]; minimumUncapLevel?: number; allowMainWeapon?: boolean }
    | { kind: "skill-boost-range"; boostGroup: "normal" | "magna" | "any"; requiresTranscendence?: boolean;
        targetSkillNamePrefixes: string[]; minimumPercent?: number; maximumPercent?: number };
  /** Multiplies one skill occurrence by matching equipment in the current grid. */
  gridScaling?: {
    kind: "same-weapon-kind-count";
    maximumCount?: number;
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
    minimumWeaponLevel?: number;
    upgrade?: { level: number; skillId: string };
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
  /** The pre-Apotheosis stages have no confirmed native skill IDs yet. */
  opusMajesty?: { initial: DeckSkill; upgraded: DeckSkill };
  /** Only this tier has a confirmed native skill ID for the element. */
  godblade?: { elementCode: string; tier: 2 | 3 };
  godshield?: { elementCode: string; tier: 2 | 3 };
  godstrike?: { elementCode: string; incomingElementCode: string; targetSkillNamePrefixes: string[] };
  name: string;
  description: string;
  effects: WeaponSkillEffectDefinition[];
  /** Skill components intentionally left out of calculation until their numeric rules are known. */
  unsupportedEffects?: string[];
  /** Only report these unresolved effects when equipped in the main hand at this level or higher. */
  unsupportedMainWeaponMinLevel?: number;
  unsupportedMinLevel?: number;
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
  observedHpPercent?: number;
  target?: WeaponSkillEffectDefinition["target"];
  combatCondition?: WeaponSkillEffectDefinition["combatCondition"];
  /** After boosts. effectiveAmountPercent is the first turn increment. */
  turnGrowthCapPercent?: number;
  amountPercentAtZeroHp?: number;
  pendulumCondition?: PendulumCondition;
  pursuitCondition?: "triple" | "third" | "petrified" | "charmed" | "bounty";
  activeThroughTurn?: number;
  protagonistOnly?: boolean;
  exclusiveGroup?: string;
  sourceWeaponSlot: number;
  sourceWeaponId: string;
  sourceSkillId: string;
  sourceSkillName: string;
  kind: WeaponSkillEffectKind;
  elementCode?: string;
  targetElementCode?: string;
  incomingElementCode?: string;
  baseAmountPercent: number;
  effectiveAmountPercent: number;
  baseAmountFlat?: number;
  effectiveAmountFlat?: number;
  amountFlatAtZeroHp?: number;
  hitNumber?: 2 | 3 | 4;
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

export interface MultiattackObservation {
  skillId: string;
  skillLevel: number;
  doubleAttackRatePercent: number;
  tripleAttackRatePercent?: number;
}

export interface ChargeDamageObservation {
  skillId: "913";
  skillLevel: number;
  hpPercent: number;
  amountPercent: number;
}

interface WeaponOptions {
  /** Individual EX (AX) bonuses, distinct from the EX weapon ATK frame. */
  axAttackPercent?: number;
  axAbilityCapPercent?: number;
  emblem?: "英勇" | "天聖" | "魔獄";
  anklet?: "神撃" | "神技" | "神奥";
  feralObservation?: { skillLevel: number; da?: number; cap?: number; hostility?: number };
  bountyObservation?: { skillId: "859" | "2882"; skillLevel: number; level: number; amountPercent: number; frame?: "normal-attack-up" | "ex-attack-up" };
}

export interface DeckWeapon extends DeckStats, WeaponOptions {
  skillObservation?: { skillId: "37" | "497" | "579" | "321" | "826"; skillLevel: number; amountPercent: number };
  chargeDamageObservation?: ChargeDamageObservation;
  multiattackObservation?: MultiattackObservation;
  exorcisionLevel?: number;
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

export interface CalculatorDeckWeaponConfig extends WeaponOptions {
  skill1Id?: string;
  skillObservation?: { skillId: "37" | "497" | "579" | "321" | "826"; skillLevel: number; amountPercent: number };
  chargeDamageObservation?: ChargeDamageObservation;
  multiattackObservation?: MultiattackObservation;
  /** Selected second skill, including Draconic Teluma and Opus pendulums. */
  skill2Id?: string;
  /** Imported third skill ID. Do not substitute a different Opus pendulum or Destroyer anklet. */
  skill3Id?: string;
  exorcisionLevel?: number;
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
