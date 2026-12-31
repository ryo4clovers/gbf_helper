import { characterElementAttack } from "../../character/characterLimitBonuses.js";
import { summerStrengthPercent, uniqueAttackPercent } from "./battleDamageEffects.js";
import {
  appliesToTarget,
  attackAuraFrames,
  normalAttackBuffModifiers,
  axAttackPercent,
  elementalSuperiorityPercent,
  type AppliedDamageStage,
  type ArticleBaseDamageTrace,
  type DefenseAdjustedBaseDamageResult,
} from "./baseDamageCalculator.js";
import type { NormalAttackPowerResult } from "../normal/normalAttackPowerCalculator.js";
import type { HpDependentAttackResult } from "../normal/hpDependentAttackCalculator.js";
import { effectiveEnemyDefense } from "../normal/normalAttackSkillFrames.js";
import { summarizeWeaponDamageDealt } from "../../weapon/otherWeaponSkillCalculator.js";
import { selectedCharacter, resolveNormalAttackSupport, characterHpBonuses, resolveCharacterArtifact } from "../../character/characterNormalAttack.js";
import type {
  DamageCalculationInput,
  DamageModifier,
  EffectiveWeaponSkillEffect,
  EnemyTarget,
} from "../../types/index.js";

const ARTICLE_SOURCE =
  "https://gbf-dmg-calc.hatenablog.com/entry/2026/07/30/184000" as const;

export interface ArticleBaseDamageOptions {
  modeAttackPercent?: number;
  /** Multi-element skills keep the character's weapon grid but resolve affinity per hit. */
  hitElementCode?: string;
  formationPreview?: boolean;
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
  const weaponDamageDealt = summarizeWeaponDamageDealt(input.deck);
  const hitElement = options.hitElementCode ?? protagonistElementCode;
  // Crew bonuses apply to the caster's ATK before splitting a multi-element skill.
  const destruction = damageElement === "destruction";
  const shipPercent = destruction ? 0 : input.crewModifiers?.shipAttackPercent ?? 0;
  const furnacePercent = destruction ? 0 : input.crewModifiers?.furnaceAttackPercent ?? 0;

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
  const normalBuff = (input.battleEffects?.normalBuffPercent ?? 0) - (input.battleEffects?.quirkPenalty ?? 0);
  const normalPercent = attackPower.totalEffectiveNormalAttackPercent + artifactAttackPercent + normalBuff;
  const weaponSkillRaw = crewAdjustedAttack * (1 + normalPercent / 100);
  const weaponSkill = options.weaponSkillRoundingStage === "normal-weapon-skill" ? Math.ceil(weaponSkillRaw) : weaponSkillRaw;
  const magnaWeaponSkill = weaponSkill * (1 + (attackPower.totalEffectiveMagnaAttackPercent ?? 0) / 100);
  const evilWeaponSkill = magnaWeaponSkill * (1 + (attackPower.totalEffectiveEvilAttackPercent ?? 0) / 100);
  const exWeaponSkillRaw = evilWeaponSkill * (1 + attackPower.totalEffectiveExAttackPercent / 100);
  const exWeaponSkill = options.weaponSkillRoundingStage === "ex-weapon-skill" ? Math.ceil(exWeaponSkillRaw) : exWeaponSkillRaw;
  const { normalAuras, characterAttackContributions, characterAttackPercent } = attackAuraFrames(attackPower);
  // An off-element hit retains the all-element bonus but not the caster's elemental buffs.
  const elementalContributions: DamageModifier[] = destruction ? []
    : hitElement !== protagonistElementCode ? accountModifiers.filter(m => m.stage === "elemental-attack" && !m.elementCode)
    : [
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
      sourceType: "formula", sourceId: "weapon-elemental-attack", sourceName: "武器の属性攻撃（進境75%・その他40%上限、要検証）", verificationStatus: "下書き" },
    ...accountModifiers.filter((modifier) => modifier.stage === "elemental-attack"),
    ...jobModifiers.filter((modifier) => modifier.stage === "elemental-attack"),
    { stage: "elemental-attack", amountPercent: input.battleEffects?.elementAttackPercent ?? 0,
      sourceType: "user-input", sourceId: "battle-element-attack", sourceName: "戦闘中の属性攻撃UP", verificationStatus: "下書き" },
  ];
  // Only a matching in-battle ATK buff triggers Enchant Spell. Auras and grid bonuses do not.
  if (!destruction && !input.attacker && hitElement === protagonistElementCode &&
      input.deck.protagonist.job?.masterId === "210301" && (input.battleEffects?.elementAttackPercent ?? 0) > 0) {
    elementalContributions.push({
      stage: "elemental-attack", amountPercent: 50, sourceType: "formula",
      sourceId: "enchant-spell", sourceName: "エンチャントスペル", verificationStatus: "下書き",
    });
  }
  const member = destruction ? undefined : selectedCharacter(input);
  const lbPercent = member ? characterElementAttack(member, hitElement, protagonistElementCode) : 0;
  if (lbPercent) elementalContributions.push({
    stage: "elemental-attack", amountPercent: lbPercent, sourceType: "user-input",
    sourceId: "character-element-lb", sourceName: "キャラクター属性攻撃LB",
    elementCode: hitElement, verificationStatus: "下書き",
  });
  const superiorityPercent = destruction || input.battleEffects?.piercingSight ? 50 : elementalSuperiorityPercent(hitElement, target.elementCode);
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
  // First Dash subtracts percentage points from the product, not a percentage of that product.
  const penalty = attackPower.weaponMultiplierPenalty;
  const afterPenalty = exWeaponSkill - crewAdjustedAttack * (penalty?.percent ?? 0) / 100;
  const characterAttackRaw = afterPenalty * (1 + characterAttackPercent / 100) * (1 + (input.deck.weaponUniqueAttackPercent ?? 0) / 100);
  const support = resolveNormalAttackSupport(input);
  const preview = options.formationPreview && !input.attacker;
  const jobSupportAttackPercent = support.perpetuityAttackPercent + (input.deck.weaponPerpetuityPercent ?? 0)
    + axAttackPercent(input.deck)
    + (input.battleEffects?.perpetuityBuffPercent ?? 0)
    - (preview ? support.wind?.attack ?? 0 : 0);
  const jobSupportAttackRaw = characterAttackRaw * (1 + jobSupportAttackPercent / 100);
  const uniqueBuff = uniqueAttackPercent(input.battleEffects);
  const stackedBuff = input.battleEffects?.stackedBuffPercent ?? 0;
  const drum = !input.attacker && input.deck.protagonist.job?.masterId === "270201";
  const drumRaw = drum ? jobSupportAttackRaw * 0.4 : jobSupportAttackRaw;
  const uniqueRaw = drumRaw * (1 + uniqueBuff / 100);
  const stackedRaw = uniqueRaw * (1 + stackedBuff / 100);
  const staminaRaw = stackedRaw * (hpDependentAttack?.normalStaminaMultiplier ?? 1);
  const magnaStaminaRaw = staminaRaw * (hpDependentAttack?.magnaStaminaMultiplier ?? 1);
  const enmityRaw = magnaStaminaRaw * (hpDependentAttack?.normalEnmityMultiplier ?? 1);
  const magnaEnmityRaw = enmityRaw * (hpDependentAttack?.magnaEnmityMultiplier ?? 1);
  const { stamina, enmity: characterEnmity } = characterHpBonuses(input);
  // Summer Anila's two frames add, each using the recipient's current HP.
  const frames = Number(!!input.battleEffects?.summerStrength) + Number(!!input.battleEffects?.summerPartyStrength);
  const characterStamina = stamina + frames * summerStrengthPercent(input.protagonistCurrentHpPercent ?? 100);
  const characterStaminaRaw = magnaEnmityRaw * (1 + characterStamina / 100);
  const characterEnmityRaw = characterStaminaRaw * (1 + characterEnmity / 100);
  // OD LB and Rhomphaia's attack boost did not stack. The LB alone does not unlock assassin caps.
  const assassin = preview ? 0 : input.deck.weaponAssassinPercent ?? 0;
  const sharp = Math.max(assassin, options.modeAttackPercent ?? 0);
  const sharpRaw = characterEnmityRaw * (1 + sharp / 100);
  const elementalRaw = sharpRaw * (1 + elementalPercent / 100);
  const defense = effectiveEnemyDefense(input.deck, target.defense, input.battleEffects);
  const prePostCapDamage = elementalRaw / defense.effectiveDefense;

  const postCapModifiers = [
    ...accountModifiers.filter((modifier) => modifier.stage === "damage-dealt"),
    ...jobModifiers.filter((modifier) => modifier.stage === "normal-attack-damage"),
  ];
  const targetElementContributions = accountModifiers.filter(
    (modifier) => modifier.stage === "target-element-damage",
  );
  const preTargetDamagePercent = postCapModifiers.reduce((sum, modifier) => sum + modifier.amountPercent, 0)
    + weaponDamageDealt.effectivePercent;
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
      normalPercent,
      weaponSkillRaw,
      weaponSkill,
      options.weaponSkillRoundingStage === "normal-weapon-skill" ? "ceil" : "none",
      [...attackPower.contributions, ...normalAuras, ...normalAttackBuffModifiers(normalBuff), ...(artifactAttackPercent === 0 ? [] : [{
        stage: "character-attack" as const, amountPercent: artifactAttackPercent, sourceType: "user-input" as const,
        sourceId: "artifact-start-atk-up", sourceName: "アーティファクト開始時攻撃UP（通常攻刃へ加算）", verificationStatus: "下書き" as const,
      }])],
    ),
    ...((attackPower.magnaAttackContributions?.length ?? 0) === 0 ? [] : [stage("magna-weapon-skill", weaponSkill,
      attackPower.totalEffectiveMagnaAttackPercent, magnaWeaponSkill, magnaWeaponSkill, "none", attackPower.magnaAttackContributions)]),
    ...((attackPower.evilAttackContributions?.length ?? 0) === 0 ? [] : [stage("evil-weapon-skill", magnaWeaponSkill,
      attackPower.totalEffectiveEvilAttackPercent, evilWeaponSkill, evilWeaponSkill, "none", attackPower.evilAttackContributions)]),
    ...(attackPower.exAttackContributions.length === 0 && options.weaponSkillRoundingStage !== "ex-weapon-skill"
      ? []
      : [stage(
          "ex-weapon-skill",
          evilWeaponSkill,
          attackPower.totalEffectiveExAttackPercent,
          exWeaponSkillRaw,
          exWeaponSkill,
          options.weaponSkillRoundingStage === "ex-weapon-skill" ? "ceil" : "none",
          attackPower.exAttackContributions,
        )]),
    ...(penalty ? [stage("weapon-multiplier-down", exWeaponSkill, -penalty.percent, afterPenalty,
      afterPenalty, "none", penalty.contributions, crewAdjustedAttack ? (exWeaponSkill / crewAdjustedAttack - 1) * 100 : 0)] : []),
    ...(characterAttackContributions.length === 0
      ? []
      : [stage(
          "character-attack",
          afterPenalty,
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
    ...(drum ? [stage("drum-master-attack", jobSupportAttackRaw, -60, drumRaw, drumRaw, "none", [])] : []),
    ...(uniqueBuff ? [stage("unique-attack-buff", drumRaw, uniqueBuff, uniqueRaw, uniqueRaw, "none", [])] : []),
    ...(stackedBuff ? [stage("stacked-attack-buff", uniqueRaw, stackedBuff, stackedRaw, stackedRaw, "none", [])] : []),
    ...(hpDependentAttack === undefined || (!hpDependentAttack.dragoonStaminaPercent && hpDependentAttack.staminaContributions.length === 0)
      ? []
      : [stage(
          "normal-stamina",
          stackedRaw,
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
    ...(hpDependentAttack === undefined || hpDependentAttack.magnaEnmityContributions.length === 0
      ? []
      : [stage(
          "magna-enmity",
          enmityRaw,
          hpDependentAttack.totalEffectiveMagnaEnmityPercent,
          magnaEnmityRaw,
          magnaEnmityRaw,
          "none",
          hpDependentAttack.magnaEnmityContributions,
        )]),
    ...(characterStamina === 0 ? [] : [stage("character-stamina", magnaEnmityRaw, characterStamina,
      characterStaminaRaw, characterStaminaRaw, "none", [])]),
    ...(characterEnmity ? [stage("character-enmity", characterStaminaRaw, characterEnmity,
      characterEnmityRaw, characterEnmityRaw, "none", [])] : []),
    ...(sharp ? [stage(sharp > assassin
      ? input.battleEffects?.enemyInBreak ? "character-break-attack" : "character-overdrive-attack"
      : "assassin-attack",
      characterEnmityRaw, sharp, sharpRaw, sharpRaw, "none", [])] : []),
    stage(
      "elemental-attack",
      sharpRaw,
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
      [...postCapModifiers, ...weaponDamageDealt.contributions],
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
