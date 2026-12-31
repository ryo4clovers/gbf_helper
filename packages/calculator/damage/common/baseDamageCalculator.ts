import { uniqueAttackPercent } from "./battleDamageEffects.js";
import type { NormalAttackPowerResult } from "../normal/normalAttackPowerCalculator.js";
import type { HpDependentAttackResult } from "../normal/hpDependentAttackCalculator.js";
import { effectiveEnemyDefense } from "../normal/normalAttackSkillFrames.js";
import { summarizeWeaponDamageDealt } from "../../weapon/otherWeaponSkillCalculator.js";
import { resolveProtagonistNormalAttackSupport } from "../../protagonist/protagonistNormalAttackSupport.js";
import type {
  DamageCalculationInput,
  DamageModifier,
  DamageModifierStage,
  EffectiveWeaponSkillEffect,
  EnemyTarget,
} from "../../types/index.js";

/** AX attack is party-wide and additive with Perpetuity, independent of summon auras. */
export function axAttackPercent(deck: DamageCalculationInput["deck"]) {
  return deck.weapons.reduce((total, weapon) => total + (weapon.axAttackPercent ?? 0), 0);
}

export function normalAttackBuffModifiers(percent = 0): DamageModifier[] {
  return percent ? [{
    stage: "character-attack", amountPercent: percent, sourceType: "formula",
    sourceId: "battle-normal-attack-up", sourceName: "戦闘中の攻撃UP（通常攻刃）", verificationStatus: "下書き",
  }] : [];
}

export function attackAuraFrames(attackPower: NormalAttackPowerResult) {
  const normalAuras: DamageModifier[] = [];
  const characterAttackContributions: DamageModifier[] = [];
  let characterAttackPercent = attackPower.totalCharacterAttackSummonAuraPercent ?? 0;
  for (const aura of attackPower.characterAttackSummonAuraContributions ?? []) {
    if (aura.normalAttackFrame) characterAttackPercent -= aura.amountPercent;
    const contributions = aura.normalAttackFrame ? normalAuras : characterAttackContributions;
    contributions.push({
      stage: "character-attack",
      amountPercent: aura.amountPercent,
      sourceType: aura.sourcePosition === "main" ? "main-summon" : "sub-summon",
      sourceId: aura.sourceSummonId,
      sourceName: aura.sourceSummonName ?? aura.auraName,
      elementCode: aura.elementCode,
      verificationStatus: aura.verificationStatus,
    });
  }
  return { normalAuras, characterAttackContributions, characterAttackPercent };
}

export type BaseDamageStage =
  | DamageModifierStage
  | "magna-weapon-skill"
  | "evil-weapon-skill"
  | "normal-weapon-skill"
  | "ex-weapon-skill"
  | "weapon-multiplier-down"
  | "normal-stamina"
  | "magna-stamina"
  | "normal-enmity"
  | "magna-enmity"
  | "character-stamina"
  | "character-enmity"
  | "character-overdrive-attack"
  | "character-break-attack"
  | "character-perpetuity-attack"
  | "unique-attack-buff"
  | "stacked-attack-buff"
  | "assassin-attack"
  | "job-support-attack"
  | "drum-master-attack";
export type StageRounding = "none" | "floor" | "ceil";
export type BaseDamageCalculationModel =
  | "defense-first-provisional"
  | "article-2026-07"
  | "article-2026-07-experimental";

export interface ArticleBaseDamageTrace {
  sourceUrl: "https://gbf-dmg-calc.hatenablog.com/entry/2026/07/30/184000";
  bulletPowerMultiplier: 1;
  displayedAttack: number;
  precisionStepRaw: number;
  precisionStep: number;
  shipStepRaw: number;
  shipStep: number;
  furnaceStepRaw: number;
  furnaceStep: number;
  crewAdjustedAttack: number;
  prePostCapDamage: number;
  postCapDamagePercent: number;
  finalRawDamage: number;
  finalRounding: "ceil";
  /** Capture-derived diagnostic hypothesis, separate from the article's source model. */
  weaponSkillRoundingStage?: "normal-weapon-skill" | "ex-weapon-skill";
}

export interface AppliedDamageStage {
  stage: BaseDamageStage;
  inputDamage: number;
  totalPercent: number;
  /** Earlier percentage points in the same additive frame, when this stage adds to an existing frame. */
  additiveBasePercent?: number;
  multiplier: number;
  rawOutputDamage: number;
  outputDamage: number;
  rounding: StageRounding;
  contributions: Array<DamageModifier | EffectiveWeaponSkillEffect>;
}

export interface DefenseAdjustedBaseDamageResult {
  schemaVersion: 1;
  status: "partial";
  model: "staged-normal-attack-base" | "article-2026-07";
  targetEnemySlot: number;
  enemyId: string;
  defenseAdjustedBaseAttack: number;
  defenseRounding: "ceil" | "none";
  attackBeforeDefense: number;
  enemyDefense: number;
  defenseIgnore?: ReturnType<typeof effectiveEnemyDefense>;
  enemyDefenseSource?: EnemyTarget["defenseSource"];
  /** Unrounded value used as the normal-attack body's random-damage base. */
  unroundedDamageBeforeRandomAndCap: number;
  /** Rounded value shown as the representative damage in the party screen. */
  damageBeforeRandomAndCap: number;
  stages: AppliedDamageStage[];
  articleTrace?: ArticleBaseDamageTrace;
  deferredCapModifiers: DamageModifier[];
  unresolvedStages: Array<"rounding" | "damage-cap">;
}

function roundCalculation(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function appliesToTarget(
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

export function elementalSuperiorityPercent(
  attackerElementCode: string | undefined,
  targetElementCode: string | undefined,
): number {
  if (attackerElementCode === undefined || targetElementCode === undefined) return 0;
  const advantageTargets: Record<string, string[]> = {
    "1": ["4"],
    "2": ["1"],
    "3": ["2"],
    "4": ["3"],
    "5": ["6"],
    "6": ["5"],
  };
  const disadvantageTargets: Record<string, string[]> = {
    "1": ["2"],
    "2": ["3"],
    "3": ["4"],
    "4": ["1"],
  };
  if (advantageTargets[attackerElementCode]?.includes(targetElementCode)) return 50;
  if (disadvantageTargets[attackerElementCode]?.includes(targetElementCode)) return -25;
  return 0;
}

function applyStage(
  inputDamage: number,
  stage: BaseDamageStage,
  contributions: Array<DamageModifier | EffectiveWeaponSkillEffect>,
  rounding: StageRounding = "none",
  totalPercentOverride?: number,
  additiveBasePercent?: number,
): AppliedDamageStage {
  const totalPercent = roundCalculation(
    totalPercentOverride ??
      contributions.reduce(
        (sum, modifier) =>
          sum + ("amountPercent" in modifier ? modifier.amountPercent : modifier.effectiveAmountPercent),
        0,
      ),
  );
  const multiplier = roundCalculation(
    additiveBasePercent === undefined
      ? 1 + totalPercent / 100
      : (1 + (additiveBasePercent + totalPercent) / 100) / (1 + additiveBasePercent / 100),
  );
  const rawOutputDamage = roundCalculation(inputDamage * multiplier);
  return {
    stage,
    inputDamage,
    totalPercent,
    ...(additiveBasePercent === undefined ? {} : { additiveBasePercent }),
    multiplier,
    rawOutputDamage,
    outputDamage: rounding === "floor" ? Math.floor(rawOutputDamage) : rawOutputDamage,
    rounding,
    contributions,
  };
}

function userInputModifier(
  stage: "crew-ship" | "crew-furnace",
  amountPercent: number | undefined,
): DamageModifier[] {
  if (amountPercent === undefined || amountPercent === 0) return [];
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

/**
 * Applies the provisional in-game display model. The displayed ATK is divided by
 * enemy defense and rounded up before attack frames are applied. The two
 * intermediate floors are based on the observed +0 through +5 Agni series and
 * remain explicitly reported while their exact semantic positions are unresolved.
 */
export function calculateDefenseAdjustedBaseDamage(
  input: DamageCalculationInput,
  attackPower: NormalAttackPowerResult,
  hpDependentAttack?: HpDependentAttackResult,
): DefenseAdjustedBaseDamageResult {
  const target = input.battle.enemies.find((enemy) => enemy.slot === input.targetEnemySlot);
  if (target === undefined) throw new Error(`target enemy slot ${input.targetEnemySlot} was not found`);
  if (target.defense === undefined) {
    throw new Error("target enemy defense is unresolved; provide enemyDefenseOverride");
  }
  if (!Number.isFinite(target.defense) || target.defense <= 0) {
    throw new Error("target enemy defense must be a finite positive number");
  }

  const protagonistElementCode = input.deck.protagonist.elementCode;
  const jobClassCode = input.deck.protagonist.job?.classCode;
  const accountModifiers = (input.accountBonuses?.modifiers ?? []).filter((modifier) =>
    appliesToTarget(modifier, protagonistElementCode, target.elementCode, jobClassCode),
  );
  const jobModifiers = (input.deck.protagonist.job?.damageModifiers ?? []).filter((modifier) =>
    appliesToTarget(modifier, protagonistElementCode, target.elementCode, jobClassCode),
  );
  const weaponDamageDealt = summarizeWeaponDamageDealt(input.deck);
  const damageDealtModifiers = accountModifiers.filter(modifier => modifier.stage === "damage-dealt");
  const damageDealtPercent = roundCalculation(
    damageDealtModifiers.reduce((sum, modifier) => sum + modifier.amountPercent, 0) + weaponDamageDealt.effectivePercent,
  );
  const normalAttackDamageContributions = jobModifiers.filter(
    (modifier) => modifier.stage === "normal-attack-damage",
  );
  const targetElementDamageContributions = accountModifiers.filter(
    (modifier) => modifier.stage === "target-element-damage",
  );
  const previouslyAppliedDamagePercent = roundCalculation(
    normalAttackDamageContributions.reduce((sum, modifier) => sum + modifier.amountPercent, damageDealtPercent),
  );
  const superiorityPercent = elementalSuperiorityPercent(protagonistElementCode, target.elementCode);
  const elementalContributions: DamageModifier[] = [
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
      sourceType: "formula", sourceId: "weapon-elemental-attack", sourceName: "武器属性攻撃（進境75%・その他40%上限、要検証）", verificationStatus: "下書き" },
    ...accountModifiers.filter((modifier) => modifier.stage === "elemental-attack"),
    ...jobModifiers.filter((modifier) => modifier.stage === "elemental-attack"),
  ];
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
  const { normalAuras, characterAttackContributions, characterAttackPercent } = attackAuraFrames(attackPower);
  const buffs = input.battleEffects;
  const uniqueBuff = uniqueAttackPercent(buffs);
  const jobSupport = resolveProtagonistNormalAttackSupport(input.deck, input.mythicalLancerLevel).perpetuityAttackPercent
    + axAttackPercent(input.deck)
    + (buffs?.perpetuityBuffPercent ?? 0);

  const stageDefinitions: Array<{
    stage: BaseDamageStage;
    contributions: Array<DamageModifier | EffectiveWeaponSkillEffect>;
    rounding?: StageRounding;
    totalPercentOverride?: number;
    additiveBasePercent?: number;
  }> = [
    {
      stage: "damage-dealt",
      contributions: [...damageDealtModifiers, ...weaponDamageDealt.contributions],
      totalPercentOverride: damageDealtPercent,
    },
    {
      stage: "crew-ship",
      contributions: userInputModifier("crew-ship", input.crewModifiers?.shipAttackPercent),
      rounding: "floor",
    },
    {
      stage: "normal-attack-damage",
      contributions: normalAttackDamageContributions,
      rounding: "floor",
    },
    { stage: "elemental-attack", contributions: elementalContributions },
    {
      stage: "normal-weapon-skill",
      contributions: [...attackPower.contributions, ...normalAuras, ...normalAttackBuffModifiers((buffs?.normalBuffPercent ?? 0) - (buffs?.quirkPenalty ?? 0))],
      totalPercentOverride: attackPower.totalEffectiveNormalAttackPercent + (buffs?.normalBuffPercent ?? 0) - (buffs?.quirkPenalty ?? 0),
    },
    ...((attackPower.magnaAttackContributions?.length ?? 0) === 0 ? [] : [{ stage: "magna-weapon-skill" as const,
      contributions: attackPower.magnaAttackContributions, totalPercentOverride: attackPower.totalEffectiveMagnaAttackPercent }]),
    ...((attackPower.evilAttackContributions?.length ?? 0) === 0 ? [] : [{ stage: "evil-weapon-skill" as const,
      contributions: attackPower.evilAttackContributions, totalPercentOverride: attackPower.totalEffectiveEvilAttackPercent }]),
    ...(attackPower.exAttackContributions.length === 0
      ? []
      : [{
          stage: "ex-weapon-skill" as const,
          contributions: attackPower.exAttackContributions,
          totalPercentOverride: attackPower.totalEffectiveExAttackPercent,
        }]),
    ...(attackPower.weaponMultiplierPenalty ? [{
      stage: "weapon-multiplier-down" as const,
      contributions: attackPower.weaponMultiplierPenalty.contributions,
      totalPercentOverride: -attackPower.weaponMultiplierPenalty.percent,
      additiveBasePercent: (attackPower.normalAttackSkillMultiplier
        * (1 + (attackPower.totalEffectiveMagnaAttackPercent ?? 0) / 100)
        * (1 + (attackPower.totalEffectiveEvilAttackPercent ?? 0) / 100)
        * attackPower.exAttackSkillMultiplier - 1) * 100,
    }] : []),
    ...(characterAttackContributions.length === 0
      ? []
      : [{
          stage: "character-attack" as const,
          contributions: characterAttackContributions,
          totalPercentOverride: characterAttackPercent,
        }]),
    ...(jobSupport ? [{ stage: "job-support-attack" as const, contributions: [], totalPercentOverride: jobSupport }] : []),
    ...(!input.attacker && input.deck.protagonist.job?.masterId === "270201"
      ? [{ stage: "drum-master-attack" as const, contributions: [], totalPercentOverride: -60 }] : []),
    ...(uniqueBuff ? [{ stage: "unique-attack-buff" as const, contributions: [], totalPercentOverride: uniqueBuff }] : []),
    ...(buffs?.stackedBuffPercent ? [{ stage: "stacked-attack-buff" as const, contributions: [], totalPercentOverride: buffs.stackedBuffPercent }] : []),
    ...(hpDependentAttack === undefined || (!hpDependentAttack.dragoonStaminaPercent && hpDependentAttack.staminaContributions.length === 0)
      ? []
      : [{
          stage: "normal-stamina" as const,
          contributions: hpDependentAttack.staminaContributions,
          totalPercentOverride: hpDependentAttack.totalEffectiveNormalStaminaPercent,
        }]),
    ...(hpDependentAttack === undefined || hpDependentAttack.magnaStaminaContributions.length === 0
      ? []
      : [{
          stage: "magna-stamina" as const,
          contributions: hpDependentAttack.magnaStaminaContributions,
          totalPercentOverride: hpDependentAttack.totalEffectiveMagnaStaminaPercent,
        }]),
    ...(hpDependentAttack === undefined || hpDependentAttack.enmityContributions.length === 0
      ? []
      : [{
          stage: "normal-enmity" as const,
          contributions: hpDependentAttack.enmityContributions,
          totalPercentOverride: hpDependentAttack.totalEffectiveNormalEnmityPercent,
        }]),
    ...(hpDependentAttack === undefined || hpDependentAttack.magnaEnmityContributions.length === 0
      ? []
      : [{
          stage: "magna-enmity" as const,
          contributions: hpDependentAttack.magnaEnmityContributions,
          totalPercentOverride: hpDependentAttack.totalEffectiveMagnaEnmityPercent,
        }]),
    ...(input.deck.weaponAssassinPercent ? [{
      stage: "assassin-attack" as const, contributions: [], totalPercentOverride: input.deck.weaponAssassinPercent,
    }] : []),
    {
      stage: "crew-furnace",
      contributions: userInputModifier("crew-furnace", input.crewModifiers?.furnaceAttackPercent),
    },
    {
      stage: "target-element-damage",
      contributions: targetElementDamageContributions,
      // These effects are observed to add to the already-applied damage-dealt
      // and normal-attack-damage percentages instead of multiplying them again.
      additiveBasePercent:
        targetElementDamageContributions.length === 0 ? undefined : previouslyAppliedDamagePercent,
    },
  ];
  const stages: AppliedDamageStage[] = [];
  const defense = effectiveEnemyDefense(input.deck, target.defense, input.battleEffects);
  const defenseAdjustedBaseAttack = Math.ceil(attackPower.baseAttack / defense.effectiveDefense);
  let stagedDamage = defenseAdjustedBaseAttack;
  for (const definition of stageDefinitions) {
    const applied = applyStage(
      stagedDamage,
      definition.stage,
      definition.contributions,
      definition.rounding,
      definition.totalPercentOverride,
      definition.additiveBasePercent,
    );
    stages.push(applied);
    stagedDamage = applied.outputDamage;
  }
  const attackBeforeDefense = roundCalculation(stagedDamage * defense.effectiveDefense);

  return {
    schemaVersion: 1,
    status: "partial",
    model: "staged-normal-attack-base",
    targetEnemySlot: target.slot,
    enemyId: target.enemyId,
    defenseAdjustedBaseAttack,
    defenseRounding: "ceil",
    attackBeforeDefense,
    enemyDefense: target.defense,
    defenseIgnore: defense,
    enemyDefenseSource: target.defenseSource,
    unroundedDamageBeforeRandomAndCap: roundCalculation(stagedDamage),
    damageBeforeRandomAndCap: Math.floor(roundCalculation(stagedDamage)),
    stages,
    deferredCapModifiers: [...accountModifiers, ...jobModifiers].filter(
      (modifier) => modifier.stage === "damage-cap" || modifier.stage === "normal-attack-damage-cap",
    ),
    unresolvedStages: ["rounding", "damage-cap"],
  };
}

/** Diagnostic only: folds all still-unresolved stages into one effective divisor. */
export function inferCompositeDefenseDivisor(
  attackBeforeDefense: number,
  displayedBaseDamage: number,
): number {
  if (!Number.isFinite(attackBeforeDefense) || attackBeforeDefense < 0) {
    throw new Error("attackBeforeDefense must be a finite non-negative number");
  }
  if (!Number.isFinite(displayedBaseDamage) || displayedBaseDamage <= 0) {
    throw new Error("displayedBaseDamage must be a finite positive number");
  }
  return roundCalculation(attackBeforeDefense / displayedBaseDamage);
}
