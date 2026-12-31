import { extraLbTables, type ExtraLb } from "../character/characterLbEffects.js";
import { z } from "zod";
import { attackTotal } from "../character/characterLimitBonuses.js";
import { isCharacterBonuses, type CharacterBonuses } from "../environment/characterBonuses.js";
import { parseDeckResponse } from "../parsers/deckParser.js";
import type { CalculatorDeckConfig } from "../types/index.js";
import { createSelectableJobCatalog } from "../catalog/jobCatalogView.js";
import { validateAbilitySelection, normalizeAbilityId, selectableAbilityId } from "../protagonist/protagonistAbilities.js";

const characterLbStars = z.number().int().min(0).max(3);
const idSchema = z
  .union([z.string(), z.number().finite()])
  .transform((value) => String(value).trim())
  .pipe(z.string().min(1));

const finiteNumberSchema = z
  .union([
    z.number().finite(),
    z
      .string()
      .trim()
      .min(1)
      .transform((value, context) => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) {
          context.addIssue({ code: z.ZodIssueCode.custom, message: "expected a finite number" });
          return z.NEVER;
        }
        return parsed;
      }),
  ])
  .pipe(z.number().finite());

const nonNegativeNumberSchema = finiteNumberSchema.pipe(z.number().nonnegative());
const nonNegativeIntegerSchema = finiteNumberSchema.pipe(z.number().int().nonnegative());
const playerRankSchema = finiteNumberSchema.pipe(z.number().int().min(1).max(425));
const ratePercentSchema = finiteNumberSchema.pipe(z.number().min(0).max(100));
const equipmentPlusMarkSchema = finiteNumberSchema.pipe(z.number().int().min(0).max(99));
const positiveSlotSchema = finiteNumberSchema.pipe(z.number().int().positive());
const nameHintSchema = z.string().trim().min(1).optional();

const awakeningSchema = z
  .object({
    level: nonNegativeIntegerSchema.optional(),
    formCode: idSchema.optional(),
  })
  .strict();

const memorialItemSettingsSchema = z
  .object({
    includeExtinctionCrestInLocalResults: z.boolean(),
    items: z.record(z.string().regex(/^\d+$/), z.object({
      enabled: z.boolean(),
      hpEnabled: z.boolean().optional(),
      damageEnabled: z.boolean().optional(),
      level: nonNegativeNumberSchema.optional(),
      amountPercent: nonNegativeNumberSchema.optional(),
    }).strict()),
  })
  .strict();

const crewSupportSettingsSchema = z
  .object({
    airshipEnabled: z.boolean(),
    rainbowFurnaceEnabled: z.boolean(),
    copperGongEnabled: z.boolean(),
    potionMakerEnabled: z.boolean(),
  })
  .strict();

const protagonistSchema = z
  .object({
    abilityIds: z.array(z.string().transform(normalizeAbilityId).pipe(z.string().regex(selectableAbilityId)).nullable()).max(3).optional(),
    attackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    hpLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    hp2LimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    otherLimitBonusLevels: z.record(
      z.string().regex(/^\d+$/),
      nonNegativeIntegerSchema.refine((value) => value <= 3),
    ).optional(),
    partyHpLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    partyHpLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    partyHpLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    criticalRateLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    criticalRateLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    criticalRateLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    doubleAttackRateLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    doubleAttackRateLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    doubleAttackRateLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    tripleAttackRateLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    tripleAttackRateLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiency1AttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiency2AttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiency1AttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiency2AttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiency1AttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiency2AttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiencyBothAttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    proficiencyBothAttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    fireAttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    fireAttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    fireAttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    waterAttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    waterAttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    waterAttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    earthAttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    earthAttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    earthAttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    windAttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    windAttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    windAttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    lightAttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    lightAttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    lightAttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    darkAttackLimitBonusLevel: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    darkAttackLimitBonus2Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    darkAttackLimitBonus3Level: nonNegativeIntegerSchema.refine((value) => value <= 3).optional(),
    rank: playerRankSchema.optional(),
    elementCode: idSchema.optional(),
    jobId: idSchema.optional(),
    jobNameHint: nameHintSchema,
    jobLevel: nonNegativeIntegerSchema.optional(),
    masterLevel: nonNegativeIntegerSchema.optional(),
    perfectionProofLevel: nonNegativeIntegerSchema.optional(),
    shieldCount: nonNegativeIntegerSchema.optional(),
    baseDoubleAttackRate: ratePercentSchema.optional(),
    baseTripleAttackRate: ratePercentSchema.optional(),
    jobCompletionDoubleAttackRate: ratePercentSchema.optional(),
    jobCompletionTripleAttackRate: ratePercentSchema.optional(),
    jobCompletionOverdriveSuppression: ratePercentSchema.optional(),
    masterBonusAttackPercent: ratePercentSchema.optional(),
    masterBonusHpPercent: ratePercentSchema.optional(),
    masterBonusDefensePercent: ratePercentSchema.optional(),
    masterBonusDamageCapPercent: ratePercentSchema.optional(),
    nonClassVDamageCapPercent: ratePercentSchema.optional(),
    nonClassVNormalAttackDamagePercent: ratePercentSchema.optional(),
    completedJobIds: z.array(idSchema).optional(),
    characterBonuses: z.custom<CharacterBonuses>(isCharacterBonuses, "キャラの環境設定が正しくありません").optional(),
    mainWeaponCompletionAttackContribution: nonNegativeNumberSchema.optional(),
    jobGrowthAttackContribution: nonNegativeNumberSchema.optional(),
    jobGrowthHpContribution: nonNegativeNumberSchema.optional(),
    attackOverride: nonNegativeNumberSchema.optional(),
    hpOverride: nonNegativeNumberSchema.optional(),
    memorialItems: memorialItemSettingsSchema.optional(),
    crewSupport: crewSupportSettingsSchema.optional(),
  })
  .strict();

const weaponSchema = z
  .object({
    slot: positiveSlotSchema,
    position: z.enum(["main", "grid"]),
    weaponId: idSchema,
    axAttackPercent: z.number().finite().min(0).max(3.5).optional(),
    axAbilityCapPercent: z.number().finite().min(0).max(2).optional(),
    skill1Id: idSchema.optional(),
    emblem: z.enum(["英勇","天聖","魔獄"]).optional(),
    anklet: z.enum(["神撃","神技","神奥"]).optional(),
    feralObservation: z.object({
      skillLevel: z.number().int().min(1).max(10),
      da: z.number().min(0).max(100).optional(), cap: z.number().min(0).max(100).optional(),
      hostility: z.number().min(0).max(10000).optional(),
    }).strict().optional(),
    bountyObservation: z.object({
      skillId: z.enum(["859","2882"]), skillLevel: z.number().int().min(1).max(15),
      level: z.number().int().min(1).max(10), amountPercent: z.number().min(0).max(100),
      frame: z.enum(["normal-attack-up","ex-attack-up"]).optional(),
    }).strict().optional(),
    skillObservation: z.object({
      skillId: z.enum(["37", "497", "579", "321", "826"]),
      skillLevel: z.number().int().min(1).max(15),
      amountPercent: z.number().finite().min(0).max(100),
    }).strict().optional(),
    multiattackObservation: z.object({
      skillId: idSchema,
      skillLevel: z.number().int().min(1).max(15),
      doubleAttackRatePercent: z.number().finite().min(0).max(100),
      tripleAttackRatePercent: z.number().finite().min(0).max(100).optional(),
    }).strict().optional(),
    chargeDamageObservation: z.object({
      skillId: z.literal("913"),
      skillLevel: z.number().int().min(1).max(15),
      hpPercent: z.number().finite().positive().max(100),
      amountPercent: z.number().finite().nonnegative(),
    }).strict().optional(),
    skill2Id: idSchema.optional(),
    skill3Id: idSchema.optional(),
    isJobFallback: z.boolean().optional(),
    nameHint: nameHintSchema,
    level: nonNegativeIntegerSchema.optional(),
    skillLevel: nonNegativeIntegerSchema.optional(),
    exorcisionLevel: z.number().int().min(1).max(5).optional(),
    uncapLevel: nonNegativeIntegerSchema.optional(),
    plusMark: equipmentPlusMarkSchema.optional(),
    awakening: awakeningSchema.optional(),
    attackOverride: nonNegativeNumberSchema.optional(),
    hpOverride: nonNegativeNumberSchema.optional(),
  })
  .strict();

const summonSchema = z
  .object({
    slot: positiveSlotSchema,
    position: z.enum(["main", "grid", "sub"]),
    summonId: idSchema,
    nameHint: nameHintSchema,
    level: nonNegativeIntegerSchema.optional(),
    uncapLevel: nonNegativeIntegerSchema.optional(),
    transcendenceStage: z.number().int().min(1).max(5).optional(),
    plusMark: equipmentPlusMarkSchema.optional(),
    attackOverride: nonNegativeNumberSchema.optional(),
    hpOverride: nonNegativeNumberSchema.optional(),
  })
  .strict();

const masteryBonusSchema = z.object({
  bonusId: z.string().regex(/^\d{1,16}$/),
  name: z.string().min(1).max(200),
  value: z.number().finite().min(0).max(1_000_000),
  unit: z.enum(["flat", "percent", "rating"]),
}).strict();

const characterSchema = z
  .object({
    displayedStatMode: z.enum(["auto", "manual", "beforeBonuses"]).optional(),
    statsBeforeBonuses: z.object({
      attack: nonNegativeNumberSchema.optional(), hp: nonNegativeNumberSchema.optional(),
    }).strict().optional(),
    mastery: z.object({ ring: z.array(masteryBonusSchema).max(4), earring: z.array(masteryBonusSchema).max(1) }).strict().optional(),
    artifact: z.object({ skills: z.array(z.object({
      skillId: z.string().regex(/^\d+$/).max(16), name: z.string().min(1).max(200),
      effectValue: z.string().max(100),
      slot: z.number().int().min(1).max(4).optional(),
    }).strict()).max(4).refine(skills => {
      const slots = skills.flatMap(s => s.slot === undefined ? [] : [s.slot]);
      return new Set(slots).size === slots.length;
    }, "AFの枠番号が重複しています") }).strict().optional(),
    awakening: awakeningSchema.refine((value) => value.level === undefined || value.level <= 10).optional(),
    perpetuityRing: z.boolean().optional(),
    elementCode: z.enum(["1", "2", "3", "4", "5", "6"]).optional(),
    limitBonuses: z.object({
      slotLevels: z.array(characterLbStars).max(20).optional(),
      attackLevels: z.array(characterLbStars).max(5).optional(),
      defenseLevels: z.array(characterLbStars).max(5).optional(),
      debuffResistanceLevel: characterLbStars.optional(),
      overdriveSuppressionLevel: characterLbStars.optional(),
      earthReductionLevel: characterLbStars.optional(),
      chargeGaugeLevel: characterLbStars.optional(),
      chargeDamageLevel: characterLbStars.optional(),
      chargeCapLevel: characterLbStars.optional(),
      abilityDamageLevel: characterLbStars.optional(),
      supportLevel: characterLbStars.optional(),
      attackFlatBonus: z.number().int().min(0).max(10000).optional(),
      hpFlatBonus: z.number().int().min(0).max(10000).optional(),
      elementAttackLevels: z.array(characterLbStars).max(2).optional(),
      extraLevels: z.record(z.enum(Object.keys(extraLbTables) as [ExtraLb, ...ExtraLb[]]), z.array(characterLbStars).max(5)).optional(),
      elementalLevels: z.record(z.string().regex(/^(?:[火水土風光闇]?属性攻撃力|[火水土風光闇]属性軽減)$/), z.array(characterLbStars).max(5)).optional(),
      doubleAttackLevels: z.array(characterLbStars).max(5).optional(),
      tripleAttackLevels: z.array(characterLbStars).max(5).optional(),
      abilityCapLevels: z.array(characterLbStars).max(3).optional(),
      staminaLevel: characterLbStars.optional(),
      enmityLevel: characterLbStars.optional(),
      overdriveAttackLevel: characterLbStars.optional(),
      tripleAttackLevel: characterLbStars.optional(),
      criticalLevels: z.array(characterLbStars).max(3).optional(),
    }).strict().transform(lb => lb.attackLevels
      ? { ...lb, attackFlatBonus: attackTotal(lb.attackLevels) } : lb).optional(),
    slot: positiveSlotSchema,
    position: z.enum(["front", "back"]),
    characterId: idSchema,
    nameHint: nameHintSchema,
    level: nonNegativeIntegerSchema.optional(),
    uncapLevel: nonNegativeIntegerSchema.optional(),
    plusMark: equipmentPlusMarkSchema.optional(),
    attackOverride: nonNegativeNumberSchema.optional(),
    hpOverride: nonNegativeNumberSchema.optional(),
  })
  .strict();

/** Local supplementation for recordings missing character enhancement/LB responses. Never overrides displayed stats. */
export function parseCharacterDamageSettings(value: unknown) {
  return z.array(characterSchema.pick({ characterId: true, limitBonuses: true, awakening: true, perpetuityRing: true, artifact: true, mastery: true }))
    .max(5).refine((rows) => new Set(rows.map((row) => row.characterId)).size === rows.length, "Duplicate character settings")
    .parse(value);
}

const calculatorDeckConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    format: z.literal("gbf-helper-calculator-deck"),
    battleAt: z.string().datetime({ offset: true }).optional(),
    name: z.string().trim().min(1).optional(),
    protagonist: protagonistSchema,
    weapons: z.array(weaponSchema).default([]),
    summons: z.array(summonSchema).default([]),
    characters: z.array(characterSchema).default([]),
  })
  .strict()
  .superRefine((config, context) => {
    const reportDuplicateKeys = (
      keys: string[],
      path: Array<string | number>,
      label: string,
    ): void => {
      const seen = new Set<string>();
      keys.forEach((key, index) => {
        if (seen.has(key)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: `duplicate ${label}: ${key}`,
            path: [...path, index],
          });
        }
        seen.add(key);
      });
    };

    reportDuplicateKeys(
      config.weapons.map((weapon) => String(weapon.slot)),
      ["weapons"],
      "weapon slot",
    );
    reportDuplicateKeys(
      config.summons.map((summon) => `${summon.position}:${summon.slot}`),
      ["summons"],
      "summon position/slot",
    );
    reportDuplicateKeys(
      config.characters.map((character) => String(character.slot)),
      ["characters"],
      "character slot",
    );

    if (config.weapons.filter((weapon) => weapon.position === "main").length > 1) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "only one main weapon is allowed", path: ["weapons"] });
    }
    config.weapons.forEach((weapon, index) => {
      if (weapon.isJobFallback && (weapon.axAttackPercent || weapon.axAbilityCapPercent)) {
        context.addIssue({ code: z.ZodIssueCode.custom, message: "代替武器にはEXスキルを設定できません", path: ["weapons", index] });
      }
      if (weapon.isJobFallback === true && (weapon.position !== "main" || weapon.slot !== 1)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "a job fallback weapon is only allowed in main slot 1",
          path: ["weapons", index, "isJobFallback"],
        });
      }
    });
    if (config.summons.filter((summon) => summon.position === "main").length > 1) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "only one main summon is allowed", path: ["summons"] });
    }
  });

function removeUndefinedValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(removeUndefinedValues);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, nested]) => nested !== undefined)
      .map(([key, nested]) => [key, removeUndefinedValues(nested)]),
  );
}

/** Validates user-authored calculator deck JSON and normalizes IDs/numeric strings. */
export function parseCalculatorDeckConfig(input: unknown): CalculatorDeckConfig {
  const config = calculatorDeckConfigSchema.parse(input);
  if (config.protagonist.abilityIds !== undefined) {
    const job = createSelectableJobCatalog().jobs.find(j => j.jobId === config.protagonist.jobId);
    validateAbilitySelection(config.protagonist, job?.abilities);
  }
  return config;
}

/**
 * Converts a live game deck response to the stable, user-editable config.
 * Account/instance IDs and game UI calculation results are intentionally omitted.
 */
export function convertDeckResponseToCalculatorDeckConfig(input: unknown): CalculatorDeckConfig {
  const snapshot = parseDeckResponse(input);
  const config = {
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    name: snapshot.name,
    protagonist: {
      elementCode: snapshot.protagonist.elementCode,
      jobId: snapshot.protagonist.job?.masterId,
      jobNameHint: snapshot.protagonist.job?.name,
      jobLevel: snapshot.protagonist.job?.level,
      masterLevel: snapshot.protagonist.job?.masterLevel,
      perfectionProofLevel: snapshot.protagonist.job?.perfectionProofLevel,
      shieldCount: snapshot.protagonist.job?.shieldCount,
      baseDoubleAttackRate: snapshot.protagonist.job?.baseDoubleAttackRate,
      baseTripleAttackRate: snapshot.protagonist.job?.baseTripleAttackRate,
      jobCompletionDoubleAttackRate: snapshot.protagonist.job?.jobCompletionDoubleAttackRate,
      jobCompletionTripleAttackRate: snapshot.protagonist.job?.jobCompletionTripleAttackRate,
      jobCompletionOverdriveSuppression: snapshot.protagonist.job?.jobCompletionOverdriveSuppression,
      masterBonusAttackPercent: snapshot.protagonist.job?.masterBonusAttackPercent,
      masterBonusHpPercent: snapshot.protagonist.job?.masterBonusHpPercent,
      masterBonusDamageCapPercent: snapshot.protagonist.job?.masterBonusDamageCapPercent,
      nonClassVDamageCapPercent: snapshot.protagonist.job?.nonClassVDamageCapPercent,
      nonClassVNormalAttackDamagePercent: snapshot.protagonist.job?.nonClassVNormalAttackDamagePercent,
      attackOverride: snapshot.protagonist.attack,
      hpOverride: snapshot.protagonist.hp,
    },
    weapons: snapshot.weapons.map((weapon) => ({
      slot: weapon.slot,
      position: weapon.position,
      weaponId: weapon.masterId,
      axAttackPercent: weapon.axAttackPercent,
      axAbilityCapPercent: weapon.axAbilityCapPercent,
      skill1Id: weapon.skills.find(skill => skill.sourceKey === "skill1")?.id,
      skill2Id: weapon.skills.find(skill => skill.sourceKey === "skill2")?.id,
      skill3Id: weapon.skills.find(skill => skill.sourceKey === "skill3")?.id,
      isJobFallback: weapon.isJobFallback,
      nameHint: weapon.name,
      level: weapon.level,
      skillLevel: weapon.skillLevel,
      exorcisionLevel: weapon.exorcisionLevel,
      uncapLevel: weapon.uncapLevel,
      plusMark: weapon.plusMark,
      awakening: weapon.awakening,
      attackOverride: weapon.attack,
      hpOverride: weapon.hp,
    })),
    summons: snapshot.summons.map((summon) => ({
      slot: summon.slot,
      position: summon.position,
      summonId: summon.masterId,
      nameHint: summon.name,
      level: summon.level,
      uncapLevel: summon.uncapLevel,
      transcendenceStage: summon.transcendenceStage,
      plusMark: summon.plusMark,
      attackOverride: summon.attack,
      hpOverride: summon.hp,
    })),
    characters: snapshot.characters.map((character) => ({
      awakening: character.awakening,
      perpetuityRing: character.perpetuityRing,
      elementCode: character.elementCode,
      limitBonuses: character.limitBonuses,
      artifact: character.artifact,
      mastery: character.mastery,
      slot: character.slot,
      position: character.position,
      characterId: character.masterId,
      nameHint: character.name,
      level: character.level,
      uncapLevel: character.uncapLevel,
      plusMark: character.plusMark,
      attackOverride: character.attack,
      hpOverride: character.hp,
    })),
  };
  return parseCalculatorDeckConfig(removeUndefinedValues(config));
}
