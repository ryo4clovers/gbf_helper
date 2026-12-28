import type { CharacterNormalAttackContext } from "./character.js";
import type { BattleDamageEffects } from "../damage/common/battleDamageEffects.js";
import type { DeckSnapshot } from "./deck.js";
import type { BattleSnapshot } from "./battle.js";
import type { AccountBonusSnapshot } from "./common.js";

export type DamageModifierStage =
  | "elemental-attack"
  | "character-attack"
  | "crew-ship"
  | "crew-furnace"
  | "normal-attack-damage"
  | "damage-dealt"
  | "target-element-damage"
  | "damage-cap"
  | "normal-attack-damage-cap";

/** A normalized percentage modifier whose calculation frame remains explicit. */
export interface DamageModifier {
  stage: DamageModifierStage;
  amountPercent: number;
  sourceType:
    | "account-item"
    | "job-master-bonus"
    | "job-limit-bonus"
    | "main-summon"
    | "sub-summon"
    | "support-summon"
    | "user-input"
    | "formula";
  sourceId: string;
  sourceName: string;
  /** Character element required by the modifier; omitted for all-element effects. */
  elementCode?: string;
  /** Enemy element required by target-specific damage effects. */
  targetElementCode?: string;
  condition?: "non-class-v";
  verificationStatus: "検証済み" | "下書き";
}

export interface CrewDamageModifierInput {
  /** Separate multiplicative crew-airship stage. */
  shipAttackPercent?: number;
  /** Separate multiplicative crew-furnace/support stage. */
  furnaceAttackPercent?: number;
}

export interface DamageCalculationInput {
  divineStampBookEnabled?: boolean;
  /** Selected front-line character; absent retains the protagonist path. */
  attacker?: CharacterNormalAttackContext;
  /** Effects active at this attack; the calculator does not advance their duration. */
  battleEffects?: BattleDamageEffects;
  schemaVersion: 1;
  deck: DeckSnapshot;
  battle: BattleSnapshot;
  targetEnemySlot: number;
  /** Current protagonist HP as a percentage of maximum HP. Defaults to 100. */
  protagonistCurrentHpPercent?: number;
  /** Current battle level; absent uses the equipped weapon count at battle start. */
  mythicalLancerLevel?: number;
  /** Fighter Origin level at the start of this action; absent is zero. */
  fighterSpiritLevel?: number;
  accountBonuses?: AccountBonusSnapshot;
  crewModifiers?: CrewDamageModifierInput;
  incomingDamage?: {
    enemyAttack: number;
    defensePercent: number;
    elementalDamageReductionPercents: number[];
    fullHpDefensePercent?: number;
    overdriveReductionPercent?: number;
    rampartReductionPercent?: number;
  };
  abilityDamage?: {
    abilityDamageUpPercent: number;
    limitBonusPercent: number;
    abilityDamageCapUpPercent: number;
    limitBonusDamageCapUpPercent: number;
  };
}
