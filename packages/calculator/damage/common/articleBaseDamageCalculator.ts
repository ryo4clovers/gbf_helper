import {
  elementalSuperiorityPercent,
  type AppliedDamageStage,
  type ArticleBaseDamageTrace,
  type DefenseAdjustedBaseDamageResult,
} from "./baseDamageCalculator.js";
import type { NormalAttackPowerResult } from "../normal/normalAttackPowerCalculator.js";
import type { HpDependentAttackResult } from "../normal/hpDependentAttackCalculator.js";
import { effectiveEnemyDefense } from "../normal/normalAttackSkillFrames.js";
import { resolveNormalAttackSupport, characterStaminaPercent, resolveCharacterArtifact } from "../../character/characterNormalAttack.js";
import type {
  DamageCalculationInput,
  DamageModifier,
  EffectiveWeaponSkillEffect,
  EnemyTarget,
} from "../../types/types.js";

const ARTICLE_SOURCE =
  "https://gbf-dmg-calc.hatenablog.com/entry/2026/07/30/184000" as const;

export interface ArticleBaseDamageOptions {
  /** Experimental capture-derived hypothesis; this rounding is not established by the article. */
  weaponSkillRoundingStage?: "normal-weapon-skill" | "ex-weapon-skill";
}

export interface ArticleCrewAttackSteps {
  precisionStepRaw: number;
  precisionStep: number;
  shipStepRaw: number;
  shipStep: number;
  furnaceStepRaw: number;
  furnaceStep: number;
  crewAdjustedAttack: number;
}

/** Reproduces the article's float64 ship ceil and integer-safe furnace ceil. */
export function calculateArticleCrewAttackSteps(
  displayedAttack: number,
  shipPercent: number,
  furnacePercent: number,
): ArticleCrewAttackSteps {
  const precisionStepRaw = displayedAttack / 10;
  const precisionStep = Math.ceil(precisionStepRaw);
  const shipStepRaw = precisionStep * (1 + shipPercent / 100);
  const shipStep = Math.ceil(shipStepRaw);
  // Multiply before dividing so integer percentages do not introduce K+epsilon.
  const furnaceStepRaw = (shipStep * (100 + furnacePercent)) / 100;
  const furnaceStep = Math.ceil(furnaceStepRaw);
  return {
    precisionStepRaw,
    precisionStep,
    shipStepRaw,
    shipStep,
    furnaceStepRaw,
    furnaceStep,
    crewAdjustedAttack: furnaceStep * 10,
  };
}

function appliesToTarget(
  modifier: DamageModifier,
  protagonistElementCode: string | undefined,
  targetElementCode: string | undefined,
  jobClassCode: string | undefined,
): boolean {
  if (modifier.elementCode !== undefined && modifier.elementCode !== protagonistElementCode) return false;
  if (modifier.targetElementCode !== undefined && modifier.targetElementCode !== targetElementCode) return false;
  if (modifier.condition === "non-class-v" && jobClassCode === "5") return false;
  return true;
}

function crewModifier(
  stage: "crew-ship" | "crew-furnace",
  amountPercent: number,
): DamageModifier[] {
  if (amountPercent === 0) return [];
  return [
    {
      stage,
      amountPercent,
      sourceType: "user-input",
      sourceId: stage,
      sourceName: stage === "crew-ship" ? "Crew ship attack" : "Crew furnace attack",
      verificationStatus: "下書き",
    },
  ];
}

function stage(
  name: AppliedDamageStage["stage"],
  inputDamage: number,
  totalPercent: number,
  rawOutputDamage: number,
  outputDamage: number,
  rounding: AppliedDamageStage["rounding"],
  contributions: Array<DamageModifier | EffectiveWeaponSkillEffect>,
  additiveBasePercent?: number,
): AppliedDamageStage {
  return {
    stage: name,
    inputDamage,
    totalPercent,
    ...(additiveBasePercent === undefined ? {} : { additiveBasePercent }),
    multiplier:
      additiveBasePercent === undefined
        ? 1 + totalPercent / 100
        : (1 + (additiveBasePercent + totalPercent) / 100) /
          (1 + additiveBasePercent / 100),
    rawOutputDamage,
    outputDamage,
    rounding,
    contributions,
  };
}

function requireTarget(input: DamageCalculationInput): EnemyTarget & { defense: number } {
  const target = input.battle.enemies.find((enemy) => enemy.slot === input.targetEnemySlot);
  if (target === undefined) throw new Error(`target enemy slot ${input.targetEnemySlot} was not found`);
  if (target.defense === undefined) {
    throw new Error("target enemy defense is unresolved; provide enemyDefenseOverride");
  }
  if (!Number.isFinite(target.defense) || target.defense <= 0) {
    throw new Error("target enemy defense must be a finite positive number");
  }
  return target as EnemyTarget & { defense: number };
}

/**
 * Experimental low-damage path based on the article's float64/rounding model.
 * Damage-cap processing remains deferred, so callers must not extrapolate this
 * path to capped damage yet.
 */
export function calculateArticleBaseDamage(
  input: DamageCalculationInput,
  attackPower: NormalAttackPowerResult,
  hpDependentAttack?: HpDependentAttackResult,
  damageElement: "character" | "destruction" = "character",
  options: ArticleBaseDamageOptions = {},
): DefenseAdjustedBaseDamageResult {
  const target = requireTarget(input);
  const protagonistElementCode = input.deck.protagonist.elementCode;
  const jobClassCode = input.deck.protagonist.job?.classCode;
  const accountModifiers = (input.accountBonuses?.modifiers ?? []).filter((modifier) =>
    appliesToTarget(modifier, protagonistElementCode, target.elementCode, jobClassCode),
  );
  const jobModifiers = (input.deck.protagonist.job?.damageModifiers ?? []).filter((modifier) =>
    appliesToTarget(modifier, protagonistElementCode, target.elementCode, jobClassCode),
  );
  const weaponDamageDealtContributions = (input.deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "damage-dealt-up" &&
      (effect.elementCode === undefined || effect.elementCode === protagonistElementCode),
  );
  const shipPercent = damageElement === "destruction" ? 0 : input.crewModifiers?.shipAttackPercent ?? 0;
  const furnacePercent = damageElement === "destruction" ? 0 : input.crewModifiers?.furnaceAttackPercent ?? 0;

  // The article's normal-attack example uses a bullet-power multiplier of 1.
  const crewSteps = calculateArticleCrewAttackSteps(
    attackPower.baseAttack,
    shipPercent,
    furnacePercent,
  );
  const {
    precisionStepRaw,
    precisionStep,
    shipStepRaw,
    shipStep,
    furnaceStepRaw,
    furnaceStep,
    crewAdjustedAttack,
  } = crewSteps;

  const artifactAttackPercent = resolveCharacterArtifact(input).normalAttackPercent;
  const weaponSkillRaw = crewAdjustedAttack * (1 + (attackPower.totalEffectiveNormalAttackPercent + artifactAttackPercent) / 100);
  const weaponSkill = options.weaponSkillRoundingStage === "normal-weapon-skill" ? Math.ceil(weaponSkillRaw) : weaponSkillRaw;
  const magnaWeaponSkill = weaponSkill * (1 + (attackPower.totalEffectiveMagnaAttackPercent ?? 0) / 100);
  const exWeaponSkillRaw = magnaWeaponSkill * (1 + attackPower.totalEffectiveExAttackPercent / 100);
  const exWeaponSkill = options.weaponSkillRoundingStage === "ex-weapon-skill" ? Math.ceil(exWeaponSkillRaw) : exWeaponSkillRaw;
  const characterAttackSummonAuraContributions = attackPower.characterAttackSummonAuraContributions ?? [];
  const characterAttackPercent = attackPower.totalCharacterAttackSummonAuraPercent ?? 0;
  const characterAttackContributions: DamageModifier[] = characterAttackSummonAuraContributions.map(
    (aura): DamageModifier => ({
      stage: "character-attack",
      amountPercent: aura.amountPercent,
      sourceType: aura.sourcePosition === "main" ? "main-summon" : "sub-summon",
      sourceId: aura.sourceSummonId,
      sourceName: aura.sourceSummonName ?? aura.auraName,
      elementCode: aura.elementCode,
      verificationStatus: aura.verificationStatus,
    }),
  );
  const elementalContributions: DamageModifier[] = damageElement === "destruction" ? [] : [
    ...attackPower.elementalSummonAuraContributions.map(
      (aura): DamageModifier => ({
        stage: "elemental-attack",
        amountPercent: aura.amountPercent,
        sourceType: aura.sourcePosition === "main"
          ? "main-summon"
          : aura.sourcePosition === "sub" ? "sub-summon" : "support-summon",
        sourceId: aura.sourceSummonId,
        sourceName: aura.sourceSummonName ?? aura.auraName,
        elementCode: aura.elementCode,
        verificationStatus: aura.verificationStatus,
      }),
    ),
    { stage: "elemental-attack", amountPercent: attackPower.totalWeaponElementalAttackPercent ?? 0,
      sourceType: "formula", sourceId: "weapon-elemental-attack", sourceName: "武器の属性攻撃（上限40%・要検証）", verificationStatus: "下書き" },
    ...accountModifiers.filter((modifier) => modifier.stage === "elemental-attack"),
    ...jobModifiers.filter((modifier) => modifier.stage === "elemental-attack"),
    { stage: "elemental-attack", amountPercent: input.battleEffects?.elementAttackPercent ?? 0,
      sourceType: "user-input", sourceId: "battle-element-attack", sourceName: "戦闘中の属性攻撃UP", verificationStatus: "下書き" },
  ];
  const superiorityPercent = damageElement === "destruction" ? 50 : elementalSuperiorityPercent(protagonistElementCode, target.elementCode);
  if (superiorityPercent !== 0) {
    elementalContributions.push({
      stage: "elemental-attack",
      amountPercent: superiorityPercent,
      sourceType: "formula",
      sourceId: "elemental-superiority",
      sourceName: "Elemental superiority",
      verificationStatus: "下書き",
    });
  }
  const elementalPercent = elementalContributions.reduce(
    (sum, contribution) => sum + contribution.amountPercent,
    0,
  );
  const characterAttackRaw = exWeaponSkill * (1 + characterAttackPercent / 100);
  const jobSupportAttackPercent = resolveNormalAttackSupport(input).perpetuityAttackPercent;
  const jobSupportAttackRaw = characterAttackRaw * (1 + jobSupportAttackPercent / 100);
  const staminaRaw = jobSupportAttackRaw * (hpDependentAttack?.normalStaminaMultiplier ?? 1);
  const magnaStaminaRaw = staminaRaw * (hpDependentAttack?.magnaStaminaMultiplier ?? 1);
  const enmityRaw = magnaStaminaRaw * (hpDependentAttack?.normalEnmityMultiplier ?? 1);
  const characterStamina = characterStaminaPercent(input);
  const characterStaminaRaw = enmityRaw * (1 + characterStamina / 100);
  const elementalRaw = characterStaminaRaw * (1 + elementalPercent / 100);
  const defense = effectiveEnemyDefense(input.deck, target.defense, input.battleEffects);
  const prePostCapDamage = elementalRaw / defense.effectiveDefense;

  const postCapContributions = [
    ...accountModifiers.filter((modifier) => modifier.stage === "damage-dealt"),
    ...jobModifiers.filter((modifier) => modifier.stage === "normal-attack-damage"),
    ...weaponDamageDealtContributions,
  ];
  const targetElementContributions = accountModifiers.filter(
    (modifier) => modifier.stage === "target-element-damage",
  );
  const preTargetDamagePercent = postCapContributions.reduce(
    (sum, contribution) =>
      sum + ("amountPercent" in contribution ? contribution.amountPercent : contribution.effectiveAmountPercent),
    0,
  );
  const targetElementDamagePercent = targetElementContributions.reduce(
    (sum, contribution) => sum + contribution.amountPercent,
    0,
  );
  const postCapDamagePercent = preTargetDamagePercent + targetElementDamagePercent;
  const preTargetDamage = prePostCapDamage * (1 + preTargetDamagePercent / 100);
  const finalRawDamage = prePostCapDamage * (1 + postCapDamagePercent / 100);
  const displayedDamage = Math.ceil(finalRawDamage);

  const stages: AppliedDamageStage[] = [
    stage(
      "crew-ship",
      precisionStep,
      shipPercent,
      shipStepRaw,
      shipStep,
      "ceil",
      crewModifier("crew-ship", shipPercent),
    ),
    stage(
      "crew-furnace",
      shipStep,
      furnacePercent,
      furnaceStepRaw,
      furnaceStep,
      "ceil",
      crewModifier("crew-furnace", furnacePercent),
    ),
    stage(
      "normal-weapon-skill",
      crewAdjustedAttack,
      attackPower.totalEffectiveNormalAttackPercent + artifactAttackPercent,
      weaponSkillRaw,
      weaponSkill,
      options.weaponSkillRoundingStage === "normal-weapon-skill" ? "ceil" : "none",
      [...attackPower.contributions, ...(artifactAttackPercent === 0 ? [] : [{
        stage: "character-attack" as const, amountPercent: artifactAttackPercent, sourceType: "user-input" as const,
        sourceId: "artifact-start-atk-up", sourceName: "アーティファクト開始時攻撃UP（通常攻刃へ加算）", verificationStatus: "下書き" as const,
      }])],
    ),
    ...((attackPower.magnaAttackContributions?.length ?? 0) === 0 ? [] : [stage("magna-weapon-skill", weaponSkill,
      attackPower.totalEffectiveMagnaAttackPercent, magnaWeaponSkill, magnaWeaponSkill, "none", attackPower.magnaAttackContributions)]),
    ...(attackPower.exAttackContributions.length === 0 && options.weaponSkillRoundingStage !== "ex-weapon-skill"
      ? []
      : [stage(
          "ex-weapon-skill",
          magnaWeaponSkill,
          attackPower.totalEffectiveExAttackPercent,
          exWeaponSkillRaw,
          exWeaponSkill,
          options.weaponSkillRoundingStage === "ex-weapon-skill" ? "ceil" : "none",
          attackPower.exAttackContributions,
        )]),
    ...(characterAttackContributions.length === 0
      ? []
      : [stage(
          "character-attack",
          exWeaponSkill,
          characterAttackPercent,
          characterAttackRaw,
          characterAttackRaw,
          "none",
          characterAttackContributions,
        )]),
    ...(jobSupportAttackPercent === 0 ? [] : [stage(
      input.attacker ? "character-perpetuity-attack" : "job-support-attack",
      characterAttackRaw, jobSupportAttackPercent, jobSupportAttackRaw, jobSupportAttackRaw, "none", [],
    )]),
    ...(hpDependentAttack === undefined || hpDependentAttack.staminaContributions.length === 0
      ? []
      : [stage(
          "normal-stamina",
          jobSupportAttackRaw,
          hpDependentAttack.totalEffectiveNormalStaminaPercent,
          staminaRaw,
          staminaRaw,
          "none",
          hpDependentAttack.staminaContributions,
        )]),
    ...(hpDependentAttack === undefined || hpDependentAttack.magnaStaminaContributions.length === 0
      ? []
      : [stage(
          "magna-stamina",
          staminaRaw,
          hpDependentAttack.totalEffectiveMagnaStaminaPercent,
          magnaStaminaRaw,
          magnaStaminaRaw,
          "none",
          hpDependentAttack.magnaStaminaContributions,
        )]),
    ...(hpDependentAttack === undefined || hpDependentAttack.enmityContributions.length === 0
      ? []
      : [stage(
          "normal-enmity",
          magnaStaminaRaw,
          hpDependentAttack.totalEffectiveNormalEnmityPercent,
          enmityRaw,
          enmityRaw,
          "none",
          hpDependentAttack.enmityContributions,
        )]),
    ...(characterStamina === 0 ? [] : [stage("character-stamina", enmityRaw, characterStamina,
      characterStaminaRaw, characterStaminaRaw, "none", [])]),
    stage(
      "elemental-attack",
      characterStaminaRaw,
      elementalPercent,
      elementalRaw,
      elementalRaw,
      "none",
      elementalContributions,
    ),
    stage(
      "damage-dealt",
      prePostCapDamage,
      preTargetDamagePercent,
      preTargetDamage,
      preTargetDamage,
      "none",
      postCapContributions,
    ),
    stage(
      "target-element-damage",
      preTargetDamage,
      targetElementDamagePercent,
      finalRawDamage,
      displayedDamage,
      "ceil",
      targetElementContributions,
      preTargetDamagePercent,
    ),
  ];
  const articleTrace: ArticleBaseDamageTrace = {
    sourceUrl: ARTICLE_SOURCE,
    bulletPowerMultiplier: 1,
    displayedAttack: attackPower.baseAttack,
    precisionStepRaw,
    precisionStep,
    shipStepRaw,
    shipStep,
    furnaceStepRaw,
    furnaceStep,
    crewAdjustedAttack,
    prePostCapDamage,
    postCapDamagePercent,
    finalRawDamage,
    finalRounding: "ceil",
    ...(options.weaponSkillRoundingStage === undefined ? {} : { weaponSkillRoundingStage: options.weaponSkillRoundingStage }),
  };

  return {
    schemaVersion: 1,
    status: "partial",
    model: "article-2026-07",
    targetEnemySlot: target.slot,
    enemyId: target.enemyId,
    defenseAdjustedBaseAttack: crewAdjustedAttack / target.defense,
    defenseRounding: "none",
    attackBeforeDefense: finalRawDamage * defense.effectiveDefense,
    enemyDefense: target.defense,
    defenseIgnore: defense,
    enemyDefenseSource: target.defenseSource,
    unroundedDamageBeforeRandomAndCap: finalRawDamage,
    damageBeforeRandomAndCap: displayedDamage,
    stages,
    articleTrace,
    deferredCapModifiers: [...accountModifiers, ...jobModifiers].filter(
      (modifier) => modifier.stage === "damage-cap" || modifier.stage === "normal-attack-damage-cap",
    ),
    unresolvedStages: ["damage-cap"],
  };
}
