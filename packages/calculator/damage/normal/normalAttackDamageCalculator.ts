import { receivesDivineStampBook } from "../../character/characterIdentity.js";
import { calculateWeaponOverskills, applyDamageCapPenetration } from "../../weapon/weaponOverskills.js";
import {
  calculateDefenseAdjustedBaseDamage,
  elementalSuperiorityPercent,
  type BaseDamageCalculationModel,
  type DefenseAdjustedBaseDamageResult,
} from "../common/baseDamageCalculator.js";
import { calculateArticleBaseDamage } from "../common/articleBaseDamageCalculator.js";
import { calculateDestructionPursuitRoundingCandidates, type DestructionPursuitRoundingCandidate } from "../pursuit/destructionPursuitRounding.js";
import {
  calculateBattleNormalAttackPower,
  type NormalAttackPowerResult,
} from "./normalAttackPowerCalculator.js";
import {
  applyNormalAttackHitStages,
  calculateEffectivePursuitDamage,
  type EffectivePursuitDamageResult,
  type PursuitDamageStages,
} from "../pursuit/pursuitDamageCalculator.js";
import {
  calculateCriticalBodyDamage,
  type CriticalBodyDamageResult,
} from "./criticalBodyDamageCalculator.js";
import {
  summarizeDamageDistribution,
  type DamageDistributionSummary,
  type FinalDamageRounding,
  type NominalDamagePreparation,
} from "../common/randomMultiplierInference.js";
import {
  predictActorIncoming,
  weaponDefensePenalty,
  type IncomingDamagePredictionResult,
} from "../common/incomingDamageCalculator.js";
import type { DamageCalculationInput } from "../../types/index.js";
import { resolveWeaponAttackSequence, weaponSwings } from "./weaponAttackSequence.js";
import { applyWeaponMastery } from "../../protagonist/weaponMastery.js";
import { emblemMainSkill } from "../../protagonist/weaponAbilityActions.js";
import { hasTrample } from "../../protagonist/protagonistNormalAttackSupport.js";
import { calculateNormalAttackSkillFrames, multiattackSupplements } from "./normalAttackSkillFrames.js";
import { prepareNormalAttackActor, resolveNormalAttackSupport, selectedCharacter, resolveCharacterArtifact } from "../../character/characterNormalAttack.js";
import { artifactCriticalRates } from "../../character/characterArtifact.js";
import { masteryCriticalRates, resolveCharacterMastery } from "../../character/characterMastery.js";
import { characterModeAttack } from "../../character/characterLimitBonuses.js";
import { resolveSummonDamageEffects } from "../../summon/summonDamageEffects.js";
import { resolveBattleDamageEffects } from "../common/battleDamageEffects.js";
import {
  calculateProtagonistMultiattackRates,
  type ProtagonistMultiattackRateResult,
} from "./multiattackRateCalculator.js";
import {
  calculateProtagonistHp,
  type ProtagonistHpResult,
} from "../../protagonist/protagonistHpCalculator.js";
import {
  calculateHpDependentAttack,
  dragoonStamina,
  type HpDependentAttackResult,
} from "./hpDependentAttackCalculator.js";
import {
  calculateOtherWeaponSkills,
  type OtherWeaponSkillResult,
} from "../../weapon/otherWeaponSkillCalculator.js";
import {
  PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES,
  type DamageAttenuationProfile,
} from "../common/damageAttenuationCalculator.js";
import type {
  DamageModifier,
  DeckJobCriticalRateBonus,
  EffectiveWeaponSkillEffect,
} from "../../types/index.js";
import {
  calculateArmorBreakDamage,
  type AbilityDamagePredictionResult,
} from "../ability/abilityDamageCalculator.js";

export interface NormalAttackDamageOptions {
  formationPreview?: boolean;
  baseDamageModel?: BaseDamageCalculationModel;
  multiplierMin?: number;
  multiplierMax?: number;
  multiplierStep?: number;
  bodyNominalPreparation?: NominalDamagePreparation;
  pursuitNominalPreparation?: NominalDamagePreparation;
  finalRounding?: FinalDamageRounding;
  bodyFinalRounding?: FinalDamageRounding;
  pursuitFinalRounding?: FinalDamageRounding;
  pursuitSourceSkillId?: string;
  /** Offline diagnostic only: compare fixed hypotheses without selecting a best-fitting model. */
  compareDestructionPursuitRounding?: boolean;
}

export interface CombinedNormalAttackDistribution {
  schemaVersion: 1;
  model: "independent-discrete-components";
  componentCount: number;
  /** Cartesian product count; patterns themselves are intentionally not materialized. */
  combinationCount: number;
  minimumDamage: number;
  maximumDamage: number;
  expectedDamage: number;
}

export interface NormalAttackBodyAttenuationResult {
  weaponOverskills: ReturnType<typeof calculateWeaponOverskills>;
  schemaVersion: 1;
  profile: DamageAttenuationProfile;
  damageCapUpPercent: number;
  capModifiers: Array<DamageModifier | EffectiveWeaponSkillEffect>;
  normalFrameDamageCapRawPercent: number;
  normalFrameDamageCapPercent: number;
  normalFrameDamageCapContributions: EffectiveWeaponSkillEffect[];
  specialFrameDamageCapRawPercent: number;
  specialFrameDamageCapPercent: number;
  specialFrameDamageCapContributions: EffectiveWeaponSkillEffect[];
  postAttenuationPercent: number;
  enemyDamageTakenAmplificationPercent: number;
  randomTargetHitCount: number;
  supplementalDamagePerHit: number;
  criticalHitBonus?: { capPercent?: number; amplificationPercent: number; supplementalDamage: number };
  /** Integer parent and per-packet damage-taken rounding (article model). */
  beforePursuitRounding?: "ceil";
  /** Dealt amplification is additive; enemy damage taken amplification is separate. */
  postAttenuationModel: "additive-percent" | "already-applied-provisional";
  verificationStatus: "下書き";
}

export interface ProtagonistLimitBonusCriticalScenario {
  damageBonusPercent: number;
  damageMultiplier: number;
  nominalDamage: number;
  damageDistribution: DamageDistributionSummary;
}

export interface ProtagonistLimitBonusCriticalResult extends ProtagonistLimitBonusCriticalScenario {
  schemaVersion: 1;
  status: "provisional";
  probabilityModel: "independent-per-limit-bonus";
  sources: DeckJobCriticalRateBonus[];
  combinedWithWeaponSkill?: ProtagonistLimitBonusCriticalScenario;
}

export interface NormalAttackDamageResult {
  attacker?: { characterSlot: number; characterId: string; name?: string; verificationStatus: "下書き";
    modelScope: "abilities-unused" | "explicit-battle-effects"; unresolvedInputs: string[] };
  schemaVersion: 1;
  status: "provisional";
  attackPower: NormalAttackPowerResult;
  hpDependentAttack: HpDependentAttackResult;
  baseDamage: DefenseAdjustedBaseDamageResult;
  bodyDamageAttenuation: NormalAttackBodyAttenuationResult;
  bodyDamageDistribution: DamageDistributionSummary;
  multiattackSupplements?: ReturnType<typeof multiattackSupplements>;
  normalAttackSkillFrames: ReturnType<typeof calculateNormalAttackSkillFrames>;
  normalAttackSupport: ReturnType<typeof resolveNormalAttackSupport>;
  characterArtifact?: ReturnType<typeof resolveCharacterArtifact>;
  characterMastery?: ReturnType<typeof resolveCharacterMastery>;
  /** Legacy response key, retained for existing protagonist callers. */
  protagonistNormalAttackSupport: ReturnType<typeof resolveNormalAttackSupport>;
  summonDamageEffects: ReturnType<typeof resolveSummonDamageEffects>;
  battleDamageEffects: ReturnType<typeof resolveBattleDamageEffects>;
  guaranteedCriticalBodyDamageDistribution?: DamageDistributionSummary;
  criticalBodyDamage?: CriticalBodyDamageResult;
  protagonistLimitBonusCritical?: ProtagonistLimitBonusCriticalResult;
  characterCriticalLevels?: number[];
  characterMasteryCriticalRates?: number[];
  characterArtifactCriticalRates?: number[];
  anilaEcho?: boolean;
  banditEcho?: boolean;
  crestEcho?: boolean;
  demonicEcho?: boolean;
  circleEcho?: boolean;
  superiorEcho?: { elementCode: string; baseDamage: number; postAttenuationPercent: number };
  narmayaEcho?: boolean;
  anilaEchoFirst?: boolean;
  abilityEchoIndex?: number;
  abilityPursuitDamage?: { frame: "skill-side-a"; effectivePursuitPercentage: number; stages: PursuitDamageStages; baseDamage: number; damageDistribution: DamageDistributionSummary };
  pursuitDamage?: EffectivePursuitDamageResult;
  weaponSwings?: { double: ReturnType<typeof weaponSwings>; triple: ReturnType<typeof weaponSwings> };
  destructionPursuitDamage?: EffectivePursuitDamageResult;
  destructionPursuitRoundingCandidates?: DestructionPursuitRoundingCandidate[];
  protagonistHp?: ProtagonistHpResult;
  multiattackRates?: ProtagonistMultiattackRateResult;
  characterWeaponRates?: Pick<ProtagonistMultiattackRateResult, "weaponSkillDoubleAttackRatePercent" | "weaponSkillTripleAttackRatePercent">;
  activeWeaponSkillTypes?: DamageCalculationInput["deck"]["activeWeaponSkillTypes"];
  otherWeaponSkills: OtherWeaponSkillResult;
  incomingDamage?: IncomingDamagePredictionResult;
  abilityDamage?: AbilityDamagePredictionResult;
  totalDamageDistribution: CombinedNormalAttackDistribution;
  issues: Array<
    | "damage-attenuation-profile-provisional"
    | "rounding-order-unresolved"
    | "independent-component-randomness-provisional"
    | "critical-probability-unresolved"
    | "critical-damage-attenuation-unresolved"
    | "weapon-base-defense-unresolved"
    | "supplemental-damage-enemy-hp-cap-unresolved"
    | "destruction-base-rounding-provisional"
    | "flurry-base-rounding-provisional"
    | "flurry-pursuit-rounding-provisional"
  >;
}

function usesArticleBaseDamageModel(model: BaseDamageCalculationModel): boolean {
  return model === "article-2026-07" || model === "article-2026-07-experimental";
}

function hasSelectedPursuit(input: DamageCalculationInput, sourceSkillId: string | undefined): boolean {
  const elementCode = input.deck.protagonist.elementCode;
  return (input.deck.effectiveWeaponSkillEffects ?? []).some(
    (effect) =>
      effect.kind === "elemental-pursuit" &&
      (elementCode === undefined || effect.elementCode === undefined || effect.elementCode === elementCode) &&
      (sourceSkillId === undefined || effect.sourceSkillId === sourceSkillId),
  );
}

/**
 * Connects staged pre-random damage to body and pursuit distributions. Body and
 * pursuit use independent rolls, matching the observed concurrent hit pairs.
 */
export function calculateNormalAttackDamage(
  input: DamageCalculationInput,
  options: NormalAttackDamageOptions = {},
): NormalAttackDamageResult {
  const character = selectedCharacter(input);
  const dragoon = dragoonStamina(input);
  input = prepareNormalAttackActor(input);
  if (!character) input = { ...input, battleEffects: applyWeaponMastery(input.deck, input.battleEffects, input.battle.turn) };
  const characterArtifact = resolveCharacterArtifact(input);
  const target = input.battle.enemies.find((enemy) => enemy.slot === input.targetEnemySlot);
  const characterMastery = resolveCharacterMastery(character, input.protagonistCurrentHpPercent ?? 100, target?.maxHp);
  const attackPower = calculateBattleNormalAttackPower(input.deck, input.battle);
  const hpDependentAttack = calculateHpDependentAttack(
    input.deck,
    input.protagonistCurrentHpPercent ?? 100,
    dragoon,
  );
  const baseDamageModel = options.baseDamageModel ?? "article-2026-07";
  if (character && !usesArticleBaseDamageModel(baseDamageModel)) throw new Error("Character normal attacks require the article-2026-07 model");
  const useArticleModel = usesArticleBaseDamageModel(baseDamageModel);
  const baseDamage = useArticleModel
    ? calculateArticleBaseDamage(input, attackPower, hpDependentAttack, "character", {
        formationPreview: options.formationPreview,
        modeAttackPercent: characterModeAttack(character, input.battleEffects),
      })
    : calculateDefenseAdjustedBaseDamage(input, attackPower, hpDependentAttack);
  const weaponDefenseDownPercent = weaponDefensePenalty(input.deck);
  const otherWeaponSkills = calculateOtherWeaponSkills(input.deck, target?.maxHp, input.protagonistCurrentHpPercent, input.battleEffects);
  const normalAttackSkillFrames = calculateNormalAttackSkillFrames(input.deck, target?.elementCode, target?.maxHp, input.battleEffects);
  const sequence = resolveWeaponAttackSequence(input.deck, input.battleEffects);
  const support = resolveNormalAttackSupport(input);
  const protagonistNormalAttackSupport = { ...support, randomTargetHitCount: Math.max(support.randomTargetHitCount, sequence.splits[0]) };
  // Trample applies to each normal hit and echo, never to the following Beast Fang.
  const trample = !character && hasTrample(input.deck) && input.battleEffects?.normalAttackCount === 3;
  const trampleAmount = trample ? Math.min(100_000, Math.floor((target?.maxHp ?? 0) / 100)) : 0;
  const battleDamageEffects = resolveBattleDamageEffects(input.battleEffects, protagonistNormalAttackSupport.supplementalDamage,
    Math.max(protagonistNormalAttackSupport.normalAttackSupplementalDamage, trampleAmount));
  const summonDamageEffects = resolveSummonDamageEffects(input.deck, target?.elementCode, target?.maxHp,
    input.protagonistCurrentHpPercent ?? 100, input.battleEffects);
  const sharedRandomOptions = {
    multiplierMin: options.multiplierMin,
    multiplierMax: options.multiplierMax,
    multiplierStep: options.multiplierStep,
  };
  const rates = calculateProtagonistMultiattackRates(input.deck, input.battle.turn, input.protagonistCurrentHpPercent, input.battleEffects, input.mythicalLancerLevel);
  const weaponOverskills = calculateWeaponOverskills(input.deck, input.battle.turn, input.protagonistCurrentHpPercent, input.battleEffects);
  const standard = PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES.normalAttack;
  const normal = input.battleEffects?.sumoBout ? { ...standard, name: "取組（候補）",
    lines: standard.lines.map(line => ({ ...line, threshold: line.threshold * 1.5 })) } : standard;
  const bodyAttenuationProfile = applyDamageCapPenetration(input.deck.weaponAssassinPercent
    ? PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES.assassin : normal,
    weaponOverskills.damageCapPenetrationPercent);
  const accountDamageCapUpPercent = baseDamage.deferredCapModifiers.reduce(
    (sum, modifier) => sum + modifier.amountPercent,
    0,
  );
  const normalFrameDamageCapContributions = (input.deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "normal-frame-damage-cap-up" &&
      (effect.elementCode === undefined || effect.elementCode === input.deck.protagonist.elementCode),
  );
  const normalFrameDamageCapRawPercent = normalFrameDamageCapContributions.reduce(
    (sum, effect) => sum + effect.effectiveAmountPercent,
    0,
  );
  const normalFrameDamageCapPercent = Math.min(20, normalFrameDamageCapRawPercent);
  const specialFrameDamageCapContributions = (input.deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "special-frame-damage-cap-up" &&
      (effect.elementCode === undefined || effect.elementCode === input.deck.protagonist.elementCode),
  );
  const specialFrameDamageCapRawPercent = specialFrameDamageCapContributions.reduce(
    (sum, effect) => sum + effect.effectiveAmountPercent,
    0,
  );
  const specialFrameDamageCapPercent = Math.min(20, specialFrameDamageCapRawPercent);
  const mainHand = input.deck.weapons.find(w => w.position === "main");
  const beltCap = !character && mainHand?.emblem === "英勇" &&
    emblemMainSkill(input.deck.protagonist.job?.masterId, mainHand.masterId) === "belt" ? 10 : 0;
  const bodyDamageCapUpPercent =
    accountDamageCapUpPercent + normalFrameDamageCapPercent + specialFrameDamageCapPercent + beltCap
    + otherWeaponSkills.arcarumDamageCap.effectivePercent
    + normalAttackSkillFrames.damageCap.effectivePercent + protagonistNormalAttackSupport.damageCapPercent + summonDamageEffects.capPercent
    + (character ? 0 : (input.deck.protagonist.job?.combatGrowth?.cap ?? 0) + (input.deck.protagonist.job?.masterId === "240301" ? 10 : 0));
  const preAttenuationNominalDamage = baseDamage.articleTrace?.prePostCapDamage
    ?? baseDamage.unroundedDamageBeforeRandomAndCap;
  const advantageous = elementalSuperiorityPercent(input.deck.protagonist.elementCode, target?.elementCode) > 0;
  const canWeaponSkillCritical = advantageous || target?.elementCode === "7" || input.battleEffects?.piercingSight || input.battleEffects?.lastStorm;
  const targetAmplification = (normalAttackSkillFrames.neutralFoe?.effectivePercent ?? 0)
    + (advantageous ? normalAttackSkillFrames.elementalSuperiority.effectivePercent : 0);
  const byHit = multiattackSupplements(input.deck, otherWeaponSkills, target?.maxHp);
  const postAttenuationPercent = (baseDamage.articleTrace?.postCapDamagePercent ?? 0)
    + characterArtifact.fullHpAmplificationPercent + Math.max(characterArtifact.entryAmplification, characterArtifact.ability.amplificationPercent, characterArtifact.actions.amp)
    + protagonistNormalAttackSupport.normalAttackAmplificationPercent + (input.battleEffects?.jobNormalAmpPercent ?? 0) + (input.battleEffects?.jobAllAmpPercent ?? 0)
    + normalAttackSkillFrames.damageAmplification.effectivePercent
    + normalAttackSkillFrames.specialDamageAmplification.effectivePercent
    + summonDamageEffects.amplificationPercent + targetAmplification;
  // Keep the attacker's grid, but recalculate the elemental stage for mixed-element echoes.
  const echo = input.battleEffects;
  const superiorElement = useArticleModel && !advantageous &&
    (echo?.anilaEcho || echo?.banditEcho || echo?.demonicEcho || echo?.crestEcho || echo?.circleEcho || echo?.narmayaEcho)
    ? ["1","2","3","4","5","6"].find(code => elementalSuperiorityPercent(code, target?.elementCode) > 0) : undefined;
  const superiorBase = superiorElement && calculateArticleBaseDamage(input, attackPower, hpDependentAttack, "character", {
    formationPreview: options.formationPreview, modeAttackPercent: characterModeAttack(character, input.battleEffects),
    hitElementCode: superiorElement,
  });
  const standardSupplemental = Math.max(characterMastery.supplementalDamage, characterArtifact.chargeSpentSupplemental, characterArtifact.actions.supplemental);
  const supplementalDamagePerHit = otherWeaponSkills.supplementalDamage.effectiveAmount
    + normalAttackSkillFrames.supplementalDamage.effectiveAmount
    + normalAttackSkillFrames.separateSupplementalDamage.effectiveAmount
    + battleDamageEffects.supportSkillSupplementalDamage + battleDamageEffects.enemySupplementalDamage
    + summonDamageEffects.supplementalDamage
    // Standard and the existing normal-only buff are provisional separate categories.
    + battleDamageEffects.normalAttackSupplementalDamage + standardSupplemental
    + characterArtifact.normalAttackSupplementalDamage;
  const criticalHit = otherWeaponSkills.criticalHit;
  // Standard supplemental damage is already present in every hit; Keen replaces only the smaller amount.
  const keen = Math.max(0, (input.battleEffects?.criticalSupplementalDamage ?? 0) - standardSupplemental);
  const conditionalCap = (support.wind?.criticalCap ?? 0) + characterArtifact.criticalCapPercent;
  const criticalStages = criticalHit || keen || conditionalCap ? { criticalHitBonus: {
    ...(criticalHit?.damageCap || conditionalCap ? { capPercent: (criticalHit?.damageCap?.effectivePercent ?? 0) + conditionalCap } : {}),
    amplificationPercent: criticalHit?.damageDealt.effectivePercent ?? 0,
    supplementalDamage: (criticalHit?.supplementalDamage ?? 0) + keen,
  } } : {};
  const bodyDamageAttenuation: NormalAttackBodyAttenuationResult = {
    ...criticalStages,
    schemaVersion: 1,
    profile: bodyAttenuationProfile,
    weaponOverskills,
    damageCapUpPercent: bodyDamageCapUpPercent,
    capModifiers: [
      ...baseDamage.deferredCapModifiers,
      ...normalFrameDamageCapContributions,
      ...specialFrameDamageCapContributions,
    ],
    normalFrameDamageCapRawPercent,
    normalFrameDamageCapPercent,
    normalFrameDamageCapContributions,
    specialFrameDamageCapRawPercent,
    specialFrameDamageCapPercent,
    specialFrameDamageCapContributions,
    postAttenuationPercent,
    enemyDamageTakenAmplificationPercent: battleDamageEffects.enemyDamageTakenAmplificationPercent,
    randomTargetHitCount: protagonistNormalAttackSupport.randomTargetHitCount,
    supplementalDamagePerHit,
    ...(useArticleModel ? { beforePursuitRounding: "ceil" as const } : {}),
    postAttenuationModel:
      baseDamage.articleTrace === undefined ? "already-applied-provisional" : "additive-percent",
    verificationStatus: "下書き",
  };
  const criticalHitDamage = (damage: number, bonus: number) => applyNormalAttackHitStages(
    damage, 100, { ...bodyDamageAttenuation, criticalDamageBonusPercent: bonus },
  );
  const bodyAttenuationTransform = {
    id: `damage-attenuation:${bodyAttenuationProfile.id}`,
    apply: (damage: number) =>
      applyNormalAttackHitStages(damage, 100, { ...bodyDamageAttenuation, criticalDamageBonusPercent: 0 }),
  };
  // Preserve the fractional base through randomness. The previous Flurry ceil
  // compensated for precision lost in HP-dependent attack multipliers.
  const bodyNominalPreparation = options.bodyNominalPreparation ?? "none";
  const bodyDamageDistribution = summarizeDamageDistribution(preAttenuationNominalDamage, {
    ...sharedRandomOptions,
    nominalPreparation: bodyNominalPreparation,
    finalRounding:
      options.bodyFinalRounding ??
      options.finalRounding ??
      (useArticleModel ? "ceil" : "floor"),
    damageTransform: bodyAttenuationTransform,
  });
  // Preserve the calibrated low-damage/displayed-base path. Soft caps, split
  // hits and supplemental damage require raw input and the staged model.
  const passive = options.pursuitSourceSkillId === undefined ? sequence.normal.source : undefined;
  const needsStagedPursuit = !!passive || sequence.variable || !!criticalHit || conditionalCap > 0 || keen > 0 || protagonistNormalAttackSupport.randomTargetHitCount > 1 || supplementalDamagePerHit > 0
    || !!byHit || targetAmplification > 0
    || battleDamageEffects.enemyDamageTakenAmplificationPercent > 0
    || preAttenuationNominalDamage * (options.multiplierMax ?? 1.05) > bodyAttenuationProfile.lines[0].threshold * (1 + bodyDamageCapUpPercent / 100);
  const guaranteedCriticalPercent = canWeaponSkillCritical && protagonistNormalAttackSupport.criticalTriggerRatePercent === 100
    ? protagonistNormalAttackSupport.criticalDamageBonusPercent : 0;
  const pursuitDamage = passive || hasSelectedPursuit(input, options.pursuitSourceSkillId)
    ? calculateEffectivePursuitDamage(input.deck, needsStagedPursuit ? preAttenuationNominalDamage : baseDamage.damageBeforeRandomAndCap, {
        ...sharedRandomOptions,
        ...(passive ? { kind: "passive-pursuit" as const } : {}),
        sourceSkillId: passive?.sourceSkillId ?? options.pursuitSourceSkillId,
        nominalPreparation: options.pursuitNominalPreparation ?? bodyNominalPreparation,
        finalRounding: options.pursuitFinalRounding ?? options.finalRounding ?? "floor",
        ...(needsStagedPursuit ? { stages: {
          ...criticalStages, profile: bodyAttenuationProfile, damageCapUpPercent: bodyDamageCapUpPercent, postAttenuationPercent,
          enemyDamageTakenAmplificationPercent: battleDamageEffects.enemyDamageTakenAmplificationPercent,
          randomTargetHitCount: protagonistNormalAttackSupport.randomTargetHitCount,
          supplementalDamagePerHit, criticalDamageBonusPercent: guaranteedCriticalPercent,
          beforePursuitRounding: "ceil",
        } } : {}),
      })
    : undefined;
  const abilityPursuitPercent = input.battleEffects?.abilityNormalPursuitPercent ?? 0;
  const abilityPursuitDamage = abilityPursuitPercent > 0 ? { frame: "skill-side-a" as const,
    effectivePursuitPercentage: abilityPursuitPercent, baseDamage: preAttenuationNominalDamage,
    damageDistribution: summarizeDamageDistribution(preAttenuationNominalDamage, { ...sharedRandomOptions,
      nominalPreparation: bodyNominalPreparation, finalRounding: "floor", damageTransform: {
        id: "skill-side-a-echo", apply: (damage) => applyNormalAttackHitStages(damage, abilityPursuitPercent,
          { ...bodyDamageAttenuation, criticalDamageBonusPercent: guaranteedCriticalPercent, beforePursuitRounding: "ceil" }) } }),
    stages: { ...bodyDamageAttenuation, criticalDamageBonusPercent: guaranteedCriticalPercent, beforePursuitRounding: "ceil" as const } } : undefined;
  const guaranteedCriticalBodyDamageDistribution = canWeaponSkillCritical && protagonistNormalAttackSupport.criticalTriggerRatePercent === 100
    ? summarizeDamageDistribution(preAttenuationNominalDamage, {
        ...sharedRandomOptions, nominalPreparation: bodyNominalPreparation,
        finalRounding: options.bodyFinalRounding ?? options.finalRounding ?? (useArticleModel ? "ceil" : "floor"),
        damageTransform: { id: "job-support-critical", apply: (damage) =>
          criticalHitDamage(damage, protagonistNormalAttackSupport.criticalDamageBonusPercent) },
      }) : undefined;
  const hasDestructionPursuit = (input.deck.effectiveWeaponSkillEffects ?? []).some(
    (effect) => effect.kind === "destruction-pursuit" && (effect.elementCode === undefined || effect.elementCode === input.deck.protagonist.elementCode),
  );
  const destructionPursuitDamage = hasDestructionPursuit && useArticleModel
    ? calculateEffectivePursuitDamage(input.deck,
        calculateArticleBaseDamage(input, attackPower, hpDependentAttack, "destruction").articleTrace!.prePostCapDamage,
        // Independent light/dark captures support rounding the amplified split,
        // rather than the base before randomness. Keep the formula provisional.
        { ...sharedRandomOptions, kind: "destruction-pursuit", nominalPreparation: "none", stages: {
          ...criticalStages, profile: bodyAttenuationProfile, damageCapUpPercent: bodyDamageCapUpPercent,
          postAttenuationPercent: postAttenuationPercent + (advantageous ? 0 : normalAttackSkillFrames.elementalSuperiority.effectivePercent),
          enemyDamageTakenAmplificationPercent: battleDamageEffects.enemyDamageTakenAmplificationPercent,
          randomTargetHitCount: protagonistNormalAttackSupport.randomTargetHitCount, supplementalDamagePerHit,
          criticalDamageBonusPercent: protagonistNormalAttackSupport.criticalDamageBonusPercent,
          beforePursuitRounding: "ceil",
        } }) : undefined;
  const criticalBodyDamage = canWeaponSkillCritical
    ? calculateCriticalBodyDamage(input.deck, baseDamage, {
        ...(criticalHit || keen || conditionalCap ? { stagedDamage: (roll: number, multiplier: number) => {
          const damage = criticalHitDamage(preAttenuationNominalDamage * roll, (multiplier - 1) * 100 + guaranteedCriticalPercent);
          return bodyDamageDistribution.finalRounding === "ceil" ? Math.ceil(damage) : Math.floor(damage);
        } } : {}),
        multiplierMin: options.multiplierMin,
        multiplierMax: options.multiplierMax,
        multiplierStep: options.multiplierStep,
      })
    : undefined;
  const criticalLimitBonusSources = canWeaponSkillCritical
    ? (input.deck.protagonist.job?.criticalRateBonuses ?? [])
    : [];
  const criticalScenario = (damageBonusPercent: number): ProtagonistLimitBonusCriticalScenario => {
    damageBonusPercent += guaranteedCriticalPercent;
    const damageMultiplier = 1 + damageBonusPercent / 100;
    const distributionOptions = {
      nominalPreparation: bodyNominalPreparation,
      finalRounding:
        options.bodyFinalRounding ??
        options.finalRounding ??
        (useArticleModel ? "ceil" as const : "floor" as const),
      damageTransform: {
        id: `protagonist-critical:${damageBonusPercent}`,
        apply: (damage: number) => criticalHitDamage(damage, damageBonusPercent),
      },
    };
    const damageDistribution = summarizeDamageDistribution(preAttenuationNominalDamage, {
      ...sharedRandomOptions,
      ...distributionOptions,
    });
    const nominalDamage = summarizeDamageDistribution(preAttenuationNominalDamage, {
      multiplierMin: 1,
      multiplierMax: 1,
      multiplierStep: 1,
      ...distributionOptions,
    }).minimumDamage;
    return { damageBonusPercent, damageMultiplier, nominalDamage, damageDistribution };
  };
  const protagonistLimitBonusCritical = criticalLimitBonusSources.length === 0
    ? undefined
    : (() => {
        const damageBonusPercent = criticalLimitBonusSources.reduce(
          (sum, source) => sum + source.damageBonusPercent,
          0,
        );
        const limitBonusScenario = criticalScenario(damageBonusPercent);
        const weaponDamageBonusPercent = criticalBodyDamage === undefined
          ? 0
          : (criticalBodyDamage.criticalDamageMultiplier - 1) * 100;
        return {
          schemaVersion: 1 as const,
          status: "provisional" as const,
          probabilityModel: "independent-per-limit-bonus" as const,
          sources: criticalLimitBonusSources,
          ...limitBonusScenario,
          ...(criticalBodyDamage === undefined
            ? {}
            : { combinedWithWeaponSkill: criticalScenario(damageBonusPercent + weaponDamageBonusPercent) }),
        };
      })();
  const distributions = [
    guaranteedCriticalBodyDamageDistribution ?? bodyDamageDistribution,
    ...(pursuitDamage === undefined ? [] : [pursuitDamage.damageDistribution]),
    ...(abilityPursuitDamage === undefined ? [] : [abilityPursuitDamage.damageDistribution]),
    ...(destructionPursuitDamage === undefined ? [] : [destructionPursuitDamage.damageDistribution]),
  ];
  const abilityPostAttenuationPercent = [
    ...(input.accountBonuses?.modifiers ?? []).filter(
      (modifier) => (modifier.stage === "damage-dealt" || modifier.stage === "target-element-damage")
        && (!modifier.elementCode || modifier.elementCode === input.deck.protagonist.elementCode)
        && (!modifier.targetElementCode || modifier.targetElementCode === target?.elementCode),
    ).map((modifier) => modifier.amountPercent),
    otherWeaponSkills.damageDealt.effectivePercent,
    otherWeaponSkills.specialAbilityDamageDealt.effectivePercent,
    summonDamageEffects.amplificationPercent,
    targetAmplification,
  ].reduce((sum, amount) => sum + amount, 0);
  const generalDamageCapPercent = baseDamage.deferredCapModifiers
    .filter((modifier) => modifier.stage === "damage-cap")
    .reduce((sum, modifier) => sum + modifier.amountPercent, 0);
  const abilityDamage = input.abilityDamage === undefined || baseDamage.articleTrace === undefined
    ? undefined
    : calculateArmorBreakDamage({
        commonPreAbilityDamage: baseDamage.articleTrace.prePostCapDamage,
        abilityDamageUpPercent: input.abilityDamage.abilityDamageUpPercent + otherWeaponSkills.abilityDamage.effectivePercent
          + (input.battleEffects?.abilityBuffPercent ?? 0),
        limitBonusPercent: input.abilityDamage.limitBonusPercent,
        damageCapUpPercent:
          generalDamageCapPercent
          + otherWeaponSkills.arcarumDamageCap.effectivePercent
          + normalFrameDamageCapPercent
          + specialFrameDamageCapPercent
          + protagonistNormalAttackSupport.damageCapPercent
          + summonDamageEffects.capPercent
          + input.abilityDamage.abilityDamageCapUpPercent
          + (input.battleEffects?.jobAbilityCapPercent ?? 0)
          + otherWeaponSkills.abilityDamageCap.effectivePercent
          + otherWeaponSkills.specialAbilityDamageCap.effectivePercent,
        limitBonusDamageCapUpPercent: input.abilityDamage.limitBonusDamageCapUpPercent,
        supplementalDamagePerHit:
          otherWeaponSkills.supplementalDamage.effectiveAmount
          + otherWeaponSkills.abilitySupplementalDamage.effectiveAmount + summonDamageEffects.supplementalDamage
          + battleDamageEffects.supportSkillSupplementalDamage + battleDamageEffects.enemySupplementalDamage,
        postAttenuationPercent: abilityPostAttenuationPercent,
        multiplierMin: options.multiplierMin,
        multiplierMax: options.multiplierMax,
        multiplierStep: options.multiplierStep,
      });

  const artifactRates = canWeaponSkillCritical ? artifactCriticalRates(character) : [];
  const masteryRates = canWeaponSkillCritical ? masteryCriticalRates(character) : [];
  return {
    schemaVersion: 1,
    status: "provisional",
    ...(character ? { attacker: { characterSlot: character.slot, characterId: character.masterId, name: character.name,
      verificationStatus: "下書き" as const,
      modelScope: input.battleEffects ? "explicit-battle-effects" as const : "abilities-unused" as const,
      unresolvedInputs: [
        ...(character.perpetuityRing === undefined ? ["perpetuityRing"] : []),
        ...(receivesDivineStampBook(character.masterId) && input.divineStampBookEnabled === undefined ? ["divineStampBookEnabled"] : []),
        ...(character.limitBonuses === undefined ? ["limitBonuses"] : []),
        ...(artifactRates.length || masteryRates.length || character.limitBonuses?.criticalLevels?.some(level => level > 0) ? ["character-critical-lb-non-proc"] : []),
        ...(character.awakening?.formCode === undefined ? ["awakeningForm"] : []),
        ...(character.awakening?.level === undefined ? ["awakeningLevel"] : []),
        ...(character.mastery === undefined ? ["overMastery-aetherialMastery-effects"]
          : characterMastery.unsupportedBonuses.map((id) => `mastery-bonus-${id}`)),
        ...(character.artifact === undefined ? ["artifact"] : resolveCharacterArtifact(input).unsupportedSkills.map((id) => `artifact-skill-${id}`)),
      ] } } : {}),
    attackPower,
    hpDependentAttack,
    baseDamage,
    bodyDamageAttenuation,
    bodyDamageDistribution,
    normalAttackSkillFrames,
    normalAttackSupport: protagonistNormalAttackSupport,
    ...(character ? { characterArtifact } : {}),
    ...(character ? { characterMastery } : {}),
    protagonistNormalAttackSupport,
    summonDamageEffects,
    battleDamageEffects,
    ...(artifactRates.length ? { characterArtifactCriticalRates: artifactRates } : {}),
    ...(masteryRates.length ? { characterMasteryCriticalRates: masteryRates } : {}),
    ...(canWeaponSkillCritical && character?.limitBonuses?.criticalLevels?.some(level => level > 0)
      ? { characterCriticalLevels: character.limitBonuses.criticalLevels } : {}),
    ...(input.battleEffects?.anilaEcho ? { anilaEcho: true } : {}),
    ...(input.battleEffects?.banditEcho ? { banditEcho: true } : {}),
    ...(echo?.crestEcho ? { crestEcho: true } : {}),
    ...(echo?.demonicEcho ? { demonicEcho: true } : {}),
    ...(echo?.circleEcho ? { circleEcho: true } : {}),
    ...(superiorElement && superiorBase ? { superiorEcho: {
      elementCode: superiorElement,
      baseDamage: superiorBase.articleTrace?.prePostCapDamage ?? superiorBase.unroundedDamageBeforeRandomAndCap,
      postAttenuationPercent: postAttenuationPercent + normalAttackSkillFrames.elementalSuperiority.effectivePercent,
    } } : {}),
    ...(input.battleEffects?.narmayaEcho ? { narmayaEcho: true } : {}),
    ...(input.battleEffects?.anilaEchoFirst ? { anilaEchoFirst: true } : {}),
    ...(input.battleEffects?.abilityEchoIndex ? { abilityEchoIndex: input.battleEffects.abilityEchoIndex } : {}),
    guaranteedCriticalBodyDamageDistribution,
    criticalBodyDamage,
    protagonistLimitBonusCritical,
    pursuitDamage,
    ...(byHit ? { multiattackSupplements: byHit } : {}),
    ...(sequence.variable ? { weaponSwings: { double: weaponSwings(sequence, 2, support.randomTargetHitCount),
      triple: weaponSwings(sequence, 3, support.randomTargetHitCount) } } : {}),
    abilityPursuitDamage,
    destructionPursuitDamage,
    ...(options.compareDestructionPursuitRounding && destructionPursuitDamage ? {
      destructionPursuitRoundingCandidates: calculateDestructionPursuitRoundingCandidates(input, attackPower, hpDependentAttack, destructionPursuitDamage),
    } : {}),
    protagonistHp: character ? undefined : calculateProtagonistHp(input.deck, input.accountBonuses?.ringOfDeath?.hpEnabled),
    // Party inputs are already effective rates. Report the weapon part separately to avoid adding it twice.
    ...(character ? { characterWeaponRates: {
      weaponSkillDoubleAttackRatePercent: rates.weaponSkillDoubleAttackRatePercent,
      weaponSkillTripleAttackRatePercent: rates.weaponSkillTripleAttackRatePercent,
    } } : { multiattackRates: rates }),
    ...(input.deck.activeWeaponSkillTypes ? { activeWeaponSkillTypes: input.deck.activeWeaponSkillTypes } : {}),
    otherWeaponSkills,
    abilityDamage,
    incomingDamage: input.incomingDamage && predictActorIncoming(input.deck, input.battle.turn ?? 1,
      input.protagonistCurrentHpPercent ?? 100, { ...input.incomingDamage,
        defensePercent: input.incomingDamage.defensePercent + support.mythicalLancerLevel * 10 + (support.wind?.defense ?? 0) - (input.battleEffects?.bloodOath ? 30 : 0)
          + (input.battleEffects?.defenseBuffPercent ?? 0) - (input.battleEffects?.defensePenaltyPercent ?? 0) }, target?.elementCode,
      { minimum: options.multiplierMin, maximum: options.multiplierMax }, weaponDefenseDownPercent),
    totalDamageDistribution: {
      schemaVersion: 1,
      model: "independent-discrete-components",
      componentCount: distributions.length,
      combinationCount: distributions.reduce((count, distribution) => count * distribution.patternCount, 1),
      minimumDamage: distributions.reduce((sum, distribution) => sum + distribution.minimumDamage, 0),
      maximumDamage: distributions.reduce((sum, distribution) => sum + distribution.maximumDamage, 0),
      expectedDamage: distributions.reduce((sum, distribution) => sum + distribution.expectedDamage, 0),
    },
    issues: [
      ...(input.incomingDamage && weaponDefenseDownPercent >= 100 ? (["weapon-base-defense-unresolved"] as const) : []),
      "damage-attenuation-profile-provisional",
      ...(destructionPursuitDamage ? ["destruction-base-rounding-provisional" as const] : []),
      ...(protagonistNormalAttackSupport.randomTargetHitCount > 1 ? ["flurry-base-rounding-provisional" as const] : []),
      ...(pursuitDamage?.stages?.beforePursuitRounding ? ["flurry-pursuit-rounding-provisional" as const] : []),
      ...(baseDamage.unresolvedStages.includes("rounding")
        ? (["rounding-order-unresolved"] as const)
        : []),
      ...(pursuitDamage === undefined ? [] : (["independent-component-randomness-provisional"] as const)),
      ...(criticalBodyDamage === undefined && protagonistLimitBonusCritical === undefined
        ? []
        : (["critical-probability-unresolved"] as const)),
      ...(criticalBodyDamage === undefined && protagonistLimitBonusCritical === undefined
        ? []
        : (["critical-damage-attenuation-unresolved"] as const)),
      ...((target?.maxHp !== undefined || !(trample || otherWeaponSkills.supplementalDamage.effectiveAmount ||
        byHit || criticalHit?.supplementalDamage || otherWeaponSkills.abilitySupplementalDamage.effectiveAmount || otherWeaponSkills.chargeSupplementalDamage.effectiveAmount ||
        normalAttackSkillFrames.supplementalDamage.effectiveAmount)) && !summonDamageEffects.enemyHpCapUnresolved && !characterMastery.enemyHpCapUnresolved
        ? []
        : (["supplemental-damage-enemy-hp-cap-unresolved"] as const)),
    ],
  };
}
