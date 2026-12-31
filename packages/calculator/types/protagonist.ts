import type { DeckStats } from "./common.js";
import type { DamageModifier } from "./damage.js";

export interface DeckJob {
  shieldCount?: number;
  combatGrowth?: ReturnType<typeof import("../protagonist/jobGrowthConfig.js").combatGrowth>;
  masterId: string;
  name?: string;
  classCode?: string;
  typeCode?: string;
  weaponKindCodes: string[];
  baseDoubleAttackRate?: number;
  baseTripleAttackRate?: number;
  jobCompletionDoubleAttackRate?: number;
  jobCompletionTripleAttackRate?: number;
  jobCompletionOverdriveSuppression?: number;
  jobCompletionDebuffSuccessPercent?: number;
  jobCompletionDebuffResistancePercent?: number;
  debuffSuccessLimitBonus?: number;
  debuffResistanceLimitBonus?: number;
  /** Account-wide completed-job attack bonus, despite being nested under the equipped job response. */
  masterBonusAttackPercent?: number;
  /** Account-wide completed-job HP bonus, despite being nested under the equipped job response. */
  masterBonusHpPercent?: number;
  /** Account-wide completed-job defense bonus for the current HP/job conditions. */
  masterBonusDefensePercent?: number;
  masterBonusDamageCapPercent?: number;
  nonClassVDamageCapPercent?: number;
  nonClassVNormalAttackDamagePercent?: number;
  multiattackRateBonuses?: DeckJobMultiattackRateBonus[];
  criticalRateBonuses?: DeckJobCriticalRateBonus[];
  level?: number;
  masterLevel?: number;
  perfectionProofLevel?: number;
  damageModifiers?: DamageModifier[];
}

export interface DeckJobMultiattackRateBonus {
  sourceType: "job-level" | "master-level" | "perfection-proof" | "job-limit-bonus";
  sourceName?: string;
  level: number;
  doubleAttackRatePercent: number;
  tripleAttackRatePercent: number;
  verificationStatus: "検証済み" | "下書き";
}

export interface DeckJobCriticalRateBonus {
  sourceId: string;
  sourceName: string;
  level: number;
  triggerRatePercent: number;
  damageBonusPercent: number;
  verificationStatus: "検証済み" | "下書き";
}

export interface Protagonist extends DeckStats {
  /** Present only in the temporary actor view for an ally's damage calculation. */
  allyTraits?: { lantern?: boolean; characterType?: string; race?: string; weaponKinds: string[]; isPrimal: boolean; characterSlot?: number };
  elementCode?: string;
  job?: DeckJob;
  memorialDoubleAttackRatePercent?: number;
  memorialTripleAttackRatePercent?: number;
}

export interface CalculatorDeckProtagonistConfig {
  shieldCount?: number;
  /** Ordered free slots; fixed job abilities are derived from the job catalog. */
  abilityIds?: (string | null)[];
  attackLimitBonusLevel?: number;
  hpLimitBonusLevel?: number;
  hp2LimitBonusLevel?: number;
  /** LB levels keyed by in-game bonus ID. These are persisted but not yet applied to calculation formulas. ID 103 is accepted only for legacy migration. */
  otherLimitBonusLevels?: Record<string, number>;
  partyHpLimitBonusLevel?: number;
  partyHpLimitBonus2Level?: number;
  partyHpLimitBonus3Level?: number;
  criticalRateLimitBonusLevel?: number;
  criticalRateLimitBonus2Level?: number;
  criticalRateLimitBonus3Level?: number;
  doubleAttackRateLimitBonusLevel?: number;
  doubleAttackRateLimitBonus2Level?: number;
  doubleAttackRateLimitBonus3Level?: number;
  tripleAttackRateLimitBonusLevel?: number;
  tripleAttackRateLimitBonus2Level?: number;
  proficiency1AttackLimitBonusLevel?: number;
  proficiency2AttackLimitBonusLevel?: number;
  proficiency1AttackLimitBonus2Level?: number;
  proficiency2AttackLimitBonus2Level?: number;
  proficiency1AttackLimitBonus3Level?: number;
  proficiency2AttackLimitBonus3Level?: number;
  proficiencyBothAttackLimitBonusLevel?: number;
  proficiencyBothAttackLimitBonus2Level?: number;
  fireAttackLimitBonusLevel?: number;
  fireAttackLimitBonus2Level?: number;
  fireAttackLimitBonus3Level?: number;
  waterAttackLimitBonusLevel?: number;
  waterAttackLimitBonus2Level?: number;
  waterAttackLimitBonus3Level?: number;
  earthAttackLimitBonusLevel?: number;
  earthAttackLimitBonus2Level?: number;
  earthAttackLimitBonus3Level?: number;
  windAttackLimitBonusLevel?: number;
  windAttackLimitBonus2Level?: number;
  windAttackLimitBonus3Level?: number;
  lightAttackLimitBonusLevel?: number;
  lightAttackLimitBonus2Level?: number;
  lightAttackLimitBonus3Level?: number;
  darkAttackLimitBonusLevel?: number;
  darkAttackLimitBonus2Level?: number;
  darkAttackLimitBonus3Level?: number;
  rank?: number;
  elementCode?: string;
  jobId?: string;
  jobNameHint?: string;
  jobLevel?: number;
  masterLevel?: number;
  perfectionProofLevel?: number;
  baseDoubleAttackRate?: number;
  baseTripleAttackRate?: number;
  jobCompletionDoubleAttackRate?: number;
  jobCompletionTripleAttackRate?: number;
  jobCompletionOverdriveSuppression?: number;
  masterBonusAttackPercent?: number;
  masterBonusHpPercent?: number;
  masterBonusDefensePercent?: number;
  masterBonusDamageCapPercent?: number;
  nonClassVDamageCapPercent?: number;
  nonClassVNormalAttackDamagePercent?: number;
  completedJobIds?: string[];
  characterBonuses?: import("../environment/characterBonuses.js").CharacterBonuses;
  mainWeaponCompletionAttackContribution?: number;
  jobGrowthAttackContribution?: number;
  jobGrowthHpContribution?: number;
  attackOverride?: number;
  hpOverride?: number;
  memorialItems?: {
    includeExtinctionCrestInLocalResults: boolean;
    items: Record<string, { enabled: boolean; level?: number; amountPercent?: number; hpEnabled?: boolean; damageEnabled?: boolean }>;
  };
  crewSupport?: {
    airshipEnabled: boolean;
    rainbowFurnaceEnabled: boolean;
    copperGongEnabled: boolean;
    potionMakerEnabled: boolean;
  };
}
