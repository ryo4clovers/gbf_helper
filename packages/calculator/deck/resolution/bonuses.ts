import type {
  CalculatorDeckProtagonistConfig,
  DamageModifier,
  DeckJobCriticalRateBonus,
  DeckJobMultiattackRateBonus,
} from "../../types/index.js";
import { combatGrowth } from "../../protagonist/jobGrowthConfig.js";
import { otherLimitBonusTotal } from "../../protagonist/protagonistLimitBonusCatalog.js";
import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_LIMIT_BONUS_VALUES,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
} from "../../protagonist/protagonistDisplayedStats.js";
import type { DeckContext } from "./catalog.js";

function elementAttackLimitBonusModifiers(protagonist: CalculatorDeckProtagonistConfig): DamageModifier[] {
  return PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS.filter(
    (definition) => definition.elementCode === protagonist.elementCode,
  ).flatMap((definition) => {
    const level = protagonist[definition.fieldKey] ?? 0;
    return level === 0
      ? []
      : [
          {
            stage: "elemental-attack" as const,
            amountPercent: PROTAGONIST_LIMIT_BONUS_VALUES.elementAttack[level],
            sourceType: "job-limit-bonus" as const,
            sourceId: definition.sourceId,
            sourceName: definition.sourceName,
            elementCode: definition.elementCode,
            verificationStatus: definition.verificationStatus,
          },
        ];
  });
}

function damageCapLimitBonusModifiers(protagonist: CalculatorDeckProtagonistConfig): DamageModifier[] {
  const levels = protagonist.otherLimitBonusLevels ?? {};
  return [
    { id: "36", values: [0, 3, 6, 10], stage: "damage-cap" as const },
    { id: "39", values: [0, 1, 3, 5], stage: "damage-cap" as const },
    { id: "118", values: [0, 1, 2, 3], stage: "normal-attack-damage-cap" as const },
  ].flatMap(({ id, values, stage }) =>
    levels[id]
      ? [
          {
            stage,
            amountPercent: values[levels[id]],
            sourceType: "job-limit-bonus" as const,
            sourceId: `limit-bonus-${id}`,
            sourceName: `ダメージ上限LB ${id}`,
            verificationStatus: "下書き" as const,
          },
        ]
      : [],
  );
}

function masterDamageModifiers(protagonist: CalculatorDeckProtagonistConfig, selectedCap: number | undefined): DamageModifier[] {
  // An explicit selection (including none) replaces both imported cap totals.
  // calculateJobCompletionBonuses has already evaluated the Class V condition.
  return [
    {
      amount: selectedCap ?? protagonist.masterBonusDamageCapPercent,
      stage: "damage-cap" as const,
      id: selectedCap === undefined ? "passive_damage_limit_up_plus" : "job-completion-damage-cap",
    },
    {
      amount: selectedCap === undefined ? protagonist.nonClassVDamageCapPercent : undefined,
      stage: "damage-cap" as const,
      id: "my_job_class_if:passive_damage_limit_up_plus",
      condition: "non-class-v" as const,
    },
    {
      amount: protagonist.nonClassVNormalAttackDamagePercent,
      stage: "normal-attack-damage" as const,
      id: "my_job_class_if:final_attack_rise_plus",
      condition: "non-class-v" as const,
    },
  ].flatMap(({ amount, stage, id, condition }) =>
    amount === undefined || amount === 0
      ? []
      : [
          {
            stage,
            amountPercent: amount,
            sourceType: "job-master-bonus" as const,
            sourceId: id,
            sourceName: condition ? "ジョブマスターボーナス（Class.V以外）" : "ジョブマスターボーナス",
            condition,
            verificationStatus: "下書き" as const,
          },
        ],
  );
}

function multiattackLimitBonuses(protagonist: CalculatorDeckProtagonistConfig): DeckJobMultiattackRateBonus[] {
  return PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS.flatMap((definition) => {
    const level = protagonist[definition.fieldKey] ?? 0;
    if (level === 0) return [];
    const amountPercent = PROTAGONIST_LIMIT_BONUS_VALUES.multiattack[level];
    return [
      {
        sourceType: "job-limit-bonus" as const,
        sourceName: `${definition.label} LB`,
        level,
        doubleAttackRatePercent: definition.kind === "double" ? amountPercent : 0,
        tripleAttackRatePercent: definition.kind === "triple" ? amountPercent : 0,
        verificationStatus: "下書き" as const,
      },
    ];
  });
}

function criticalLimitBonuses(protagonist: CalculatorDeckProtagonistConfig): DeckJobCriticalRateBonus[] {
  return PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS.flatMap((definition) => {
    const level = protagonist[definition.fieldKey] ?? 0;
    if (level === 0) return [];
    const amountPercent = PROTAGONIST_LIMIT_BONUS_VALUES.critical[level];
    return [
      {
        sourceId: definition.sourceId,
        sourceName: `${definition.label} LB`,
        level,
        triggerRatePercent: amountPercent,
        damageBonusPercent: amountPercent,
        verificationStatus:
          (definition.limitBonusId === "27" && (level === 1 || level === 3)) ||
          ((definition.limitBonusId === "38" || definition.limitBonusId === "99") && level === 3)
            ? ("検証済み" as const)
            : ("下書き" as const),
      },
    ];
  });
}

export function resolveJobBonuses({ config, selectedJob, completion }: DeckContext) {
  const jobVerificationStatus: "検証済み" | "下書き" =
    selectedJob?.verificationStatus === "検証済み" ? "検証済み" : "下書き";
  const multiattackRateBonuses: DeckJobMultiattackRateBonus[] =
    selectedJob === undefined
      ? []
      : [
          ...selectedJob.jobLevelMultiattackBonuses
            .filter((bonus) => bonus.level <= (config.protagonist.jobLevel ?? 0))
            .map((bonus) => ({
              ...bonus,
              sourceType: "job-level" as const,
              verificationStatus: jobVerificationStatus,
            })),
          ...selectedJob.masterLevelMultiattackBonuses
            .filter((bonus) => bonus.level <= (config.protagonist.masterLevel ?? 0))
            .map((bonus) => ({
              ...bonus,
              sourceType: "master-level" as const,
              verificationStatus: jobVerificationStatus,
            })),
          ...selectedJob.perfectionProofMultiattackBonuses
            .filter((bonus) => bonus.level <= (config.protagonist.perfectionProofLevel ?? 0))
            .map((bonus) => ({
              ...bonus,
              sourceType: "perfection-proof" as const,
              verificationStatus: jobVerificationStatus,
            })),
          ...multiattackLimitBonuses(config.protagonist),
        ];
  return {
    combatGrowth: combatGrowth(selectedJob,config.protagonist),
    multiattackRateBonuses,
    jobCompletionDebuffSuccessPercent: completion.totals.debuffSuccess,
    jobCompletionDebuffResistancePercent: completion.totals.debuffResistance,
    debuffSuccessLimitBonus: otherLimitBonusTotal(config.protagonist.otherLimitBonusLevels, "8", "92"),
    debuffResistanceLimitBonus: otherLimitBonusTotal(config.protagonist.otherLimitBonusLevels, "7", "104"),
    criticalRateBonuses: criticalLimitBonuses(config.protagonist),
    damageModifiers: [
      ...elementAttackLimitBonusModifiers(config.protagonist),
      ...damageCapLimitBonusModifiers(config.protagonist),
      ...masterDamageModifiers(config.protagonist,
        config.protagonist.completedJobIds === undefined ? undefined : completion.totals.damageCap ?? 0),
    ],
  };
}
