import { weaponAwakeningOptions } from "../weapon/weaponAwakening.js";
import { weaponAwakeningStatBonus } from "../weapon/weapon-awakening-stats.js";
import { parseCalculatorDeckConfig } from "./calculatorDeckConfig.js";
import { applyCalculatorDeckEquipmentRules } from "./calculatorDeckEquipmentRules.js";
import { createSelectableJobCatalog } from "../catalog/jobCatalogView.js";
import { calculateJobCompletionBonuses } from "../protagonist/job-completion-bonus-config.js";
import { loadJobFallbackWeaponCatalog } from "../catalog/jobFallbackWeaponCatalog.js";
import { loadIncrementalSummonCatalog, resolveCatalogSummonAura } from "../summon/summonCatalog.js";
import {
  resolveEffectiveCharacterHpAuras,
  resolveEffectiveCharacterHpFlatAuras,
} from "../summon/summonAuraEffectResolver.js";
import { loadIncrementalWeaponCatalog } from "../weapon/weaponCatalog.js";
import { resolveEffectiveWeaponSkillEffects } from "../weapon/weaponEffectResolver.js";
import type { WeaponAwakeningIssueCode } from "../weapon/weaponAwakening.js";
import { resolveCharacterSkillBoosts } from "../character/characterSkillBoosts.js";
import { hasCharacterNormalAttackModel } from "../character/characterNormalAttack.js";
import { resolveCharacterModelId } from "../character/characterIdentity.js";
import { calculateCharacterDisplayedStats } from "../character/characterDisplayedStats.js";
import type {
  CalculatorDeckConfig,
  CalculatorDeckProtagonistConfig,
  DamageModifier,
  DeckJobCriticalRateBonus,
  DeckJobMultiattackRateBonus,
  DeckSnapshot,
  ResolvedSupportSummon,
  SummonMasterCatalogEntry,
  WeaponMasterCatalogEntry,
} from "../types/types.js";
import { calculateEquipmentLevelStats } from "./equipment-level-stats.js";
import {
  createEquipmentUncapStages,
  maximumLevelForUncap,
  maximumSkillLevelForUncap,
} from "./equipment-uncap.js";
import {
  calculateProtagonistDisplayedStats,
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_LIMIT_BONUS_VALUES,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "../protagonist/protagonist-displayed-stats.js";

function elementAttackLimitBonusModifiers(
  protagonist: CalculatorDeckProtagonistConfig,
): DamageModifier[] {
  return PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS
    .filter((definition) => definition.elementCode === protagonist.elementCode)
    .flatMap((definition) => {
      const level = protagonist[definition.fieldKey] ?? 0;
      return level === 0 ? [] : [{
        stage: "elemental-attack" as const,
        amountPercent: PROTAGONIST_LIMIT_BONUS_VALUES.elementAttack[level],
        sourceType: "job-limit-bonus" as const,
        sourceId: definition.sourceId,
        sourceName: definition.sourceName,
        elementCode: definition.elementCode,
        verificationStatus: definition.verificationStatus,
      }];
    });
}

function damageCapLimitBonusModifiers(protagonist: CalculatorDeckProtagonistConfig): DamageModifier[] {
  const levels = protagonist.otherLimitBonusLevels ?? {};
  return [
    { id: "36", values: [0, 3, 6, 10], stage: "damage-cap" as const },
    { id: "39", values: [0, 1, 3, 5], stage: "damage-cap" as const },
    { id: "118", values: [0, 1, 2, 3], stage: "normal-attack-damage-cap" as const },
  ].flatMap(({ id, values, stage }) => levels[id] ? [{
    stage, amountPercent: values[levels[id]], sourceType: "job-limit-bonus" as const,
    sourceId: `limit-bonus-${id}`, sourceName: `ダメージ上限LB ${id}`, verificationStatus: "下書き" as const,
  }] : []);
}

function masterDamageModifiers(protagonist: CalculatorDeckProtagonistConfig): DamageModifier[] {
  return [
    { amount: protagonist.masterBonusDamageCapPercent, stage: "damage-cap" as const, id: "passive_damage_limit_up_plus" },
    { amount: protagonist.nonClassVDamageCapPercent, stage: "damage-cap" as const, id: "my_job_class_if:passive_damage_limit_up_plus", condition: "non-class-v" as const },
    { amount: protagonist.nonClassVNormalAttackDamagePercent, stage: "normal-attack-damage" as const, id: "my_job_class_if:final_attack_rise_plus", condition: "non-class-v" as const },
  ].flatMap(({ amount, stage, id, condition }) => amount === undefined || amount === 0 ? [] : [{
    stage, amountPercent: amount, sourceType: "job-master-bonus" as const, sourceId: id,
    sourceName: condition ? "ジョブマスターボーナス（Class.V以外）" : "ジョブマスターボーナス",
    condition, verificationStatus: "下書き" as const,
  }]);
}

function multiattackLimitBonuses(
  protagonist: CalculatorDeckProtagonistConfig,
): DeckJobMultiattackRateBonus[] {
  return PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS.flatMap((definition) => {
    const level = protagonist[definition.fieldKey] ?? 0;
    if (level === 0) return [];
    const amountPercent = PROTAGONIST_LIMIT_BONUS_VALUES.multiattack[level];
    return [{
      sourceType: "job-limit-bonus" as const,
      sourceName: `${definition.label} LB`,
      level,
      doubleAttackRatePercent: definition.kind === "double" ? amountPercent : 0,
      tripleAttackRatePercent: definition.kind === "triple" ? amountPercent : 0,
      verificationStatus: "下書き" as const,
    }];
  });
}

function criticalLimitBonuses(
  protagonist: CalculatorDeckProtagonistConfig,
): DeckJobCriticalRateBonus[] {
  return PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS.flatMap((definition) => {
    const level = protagonist[definition.fieldKey] ?? 0;
    if (level === 0) return [];
    const amountPercent = PROTAGONIST_LIMIT_BONUS_VALUES.critical[level];
    return [{
      sourceId: definition.sourceId,
      sourceName: `${definition.label} LB`,
      level,
      triggerRatePercent: amountPercent,
      damageBonusPercent: amountPercent,
      verificationStatus:
        (definition.limitBonusId === "27" && (level === 1 || level === 3)) ||
        ((definition.limitBonusId === "38" || definition.limitBonusId === "99") && level === 3)
          ? "検証済み" as const
          : "下書き" as const,
    }];
  });
}

export type CalculatorDeckResolutionIssueCode =
  | WeaponAwakeningIssueCode
  | "protagonist-lb-components-unresolved"
  | "missing-stat-override"
  | "character-stats-unresolved"
  | "job-master-data-unresolved"
  | "main-weapon-incompatible-with-job"
  | "weapon-master-data-unresolved"
  | "weapon-skill-data-unresolved"
  | "unverified-weapon-skill"
  | "unverified-weapon-skill-effect"
  | "weapon-skill-partially-supported"
  | "weapon-level-exceeds-uncap"
  | "weapon-skill-level-exceeds-uncap"
  | "weapon-skill-level-unresolved"
  | "multiple-weapon-skill-boosts-assumed-additive"
  | "summon-aura-unresolved"
  | "character-passives-unresolved"
  | "character-passives-partially-supported";

export interface CalculatorDeckResolutionIssue {
  severity: "warning";
  code: CalculatorDeckResolutionIssueCode;
  path: string;
  message: string;
}

export interface CalculatorDeckResolution {
  characterStats: ReturnType<typeof calculateCharacterDisplayedStats>[];
  schemaVersion: 1;
  mode: "catalog-derived" | "catalog-with-overrides";
  deck: DeckSnapshot;
  issues: CalculatorDeckResolutionIssue[];
  protagonistAbilityCompletion: { damagePercent: number; capPercent: number; specified: boolean };
  protagonistNormalAttackChargeGain: { amountPerAttack: number; specified: boolean };
}

function calculateCatalogSummonStats(
  summon: CalculatorDeckConfig["summons"][number],
  master: SummonMasterCatalogEntry | undefined,
): { attack: number; hp: number } | undefined {
  if (master?.levelStats === undefined || summon.level === undefined) return undefined;
  const minimumLevel = master.levelStats.points[0]?.level;
  if (minimumLevel === undefined || summon.level < minimumLevel || summon.level > master.levelStats.maximumLevel) {
    return undefined;
  }
  return calculateEquipmentLevelStats(master.levelStats, summon.level, summon.plusMark ?? 0, {
    attack: 5,
    hp: 1,
  });
}

function jobGrowthStats(
  selectedJob: ReturnType<typeof createSelectableJobCatalog>["jobs"][number] | undefined,
  protagonist: CalculatorDeckConfig["protagonist"],
): { attack: number; hp: number } {
  if (selectedJob === undefined) return { attack: 0, hp: 0 };
  const active = [
    ...selectedJob.jobLevelBonuses.filter((bonus) => bonus.level <= (protagonist.jobLevel ?? 0)),
    ...selectedJob.masterLevelBonuses.filter((bonus) => bonus.level <= (protagonist.masterLevel ?? 0)),
    ...selectedJob.perfectionProofBonuses.filter(
      (bonus) => bonus.level <= (protagonist.perfectionProofLevel ?? 0),
    ),
  ];
  return active.reduce(
    (total, bonus) => ({ attack: total.attack + bonus.attack, hp: total.hp + bonus.hp }),
    { attack: 0, hp: 0 },
  );
}

function appendMissingStatIssues(
  issues: CalculatorDeckResolutionIssue[],
  path: string,
  attack: number | undefined,
  hp: number | undefined,
): void {
  if (attack === undefined) {
    issues.push({
      severity: "warning",
      code: "missing-stat-override",
      path: `${path}.attackOverride`,
      message: "Attack cannot be derived until master/stat calculation data is available.",
    });
  }
  if (hp === undefined) {
    issues.push({
      severity: "warning",
      code: "missing-stat-override",
      path: `${path}.hpOverride`,
      message: "HP cannot be derived until master/stat calculation data is available.",
    });
  }
}

function calculateCatalogWeaponStats(
  weapon: CalculatorDeckConfig["weapons"][number],
  master: WeaponMasterCatalogEntry | undefined,
): { attack: number; hp: number } | undefined {
  if (master?.levelStats === undefined || weapon.level === undefined) return undefined;
  const minimumLevel = master.levelStats.points[0]?.level;
  const uncapStages = createEquipmentUncapStages(master.uncaps, master.rarityCode, master.levelStats);
  const uncapMaximumLevel = weapon.uncapLevel === undefined
    ? undefined
    : maximumLevelForUncap(uncapStages, weapon.uncapLevel);
  if (minimumLevel === undefined || weapon.level < minimumLevel || weapon.level > master.levelStats.maximumLevel) {
    return undefined;
  }
  if (uncapMaximumLevel !== undefined && weapon.level > uncapMaximumLevel) return undefined;
  const stats = calculateEquipmentLevelStats(master.levelStats, weapon.level, weapon.plusMark ?? 0, {
    attack: 5,
    hp: 1,
  });
  const bonus = weaponAwakeningStatBonus(weapon, weaponAwakeningOptions(weapon.weaponId));
  return { attack: stats.attack + bonus.attack, hp: stats.hp + bonus.hp };
}

/**
 * Resolves the stable user-editable config without inventing unavailable master
 * data. Overrides become observed stats; unresolved mechanics are reported.
 */
export function resolveCalculatorDeckConfig(
  input: unknown,
  supportSummon?: ResolvedSupportSummon,
): CalculatorDeckResolution {
  const catalog = loadIncrementalWeaponCatalog();
  const fallbackWeaponCatalog = loadJobFallbackWeaponCatalog();
  const jobCatalog = createSelectableJobCatalog();
  const config: CalculatorDeckConfig = applyCalculatorDeckEquipmentRules(
    parseCalculatorDeckConfig(input),
    {
      jobs: jobCatalog,
      fallbackWeapons: fallbackWeaponCatalog,
      weapons: catalog,
    },
  );
  const summonCatalog = loadIncrementalSummonCatalog();
  const issues: CalculatorDeckResolutionIssue[] = [];
  const selectedJob = jobCatalog.jobs.find((job) => job.jobId === config.protagonist.jobId);
  // Missing completion data is unknown, never the UI's default of all jobs.
  const completion = calculateJobCompletionBonuses(config.protagonist.completedJobIds ?? [], jobCatalog.jobs, selectedJob);
  const resolvedWeaponStats = config.weapons.map((weapon) => {
    const master = catalog.weapons.get(weapon.weaponId);
    const fallbackMaster = weapon.isJobFallback
      ? fallbackWeaponCatalog.byWeaponId.get(weapon.weaponId)
      : undefined;
    const stats = calculateCatalogWeaponStats(weapon, master) ?? (
      weapon.attackOverride === undefined || weapon.hpOverride === undefined
        ? undefined
        : { attack: weapon.attackOverride, hp: weapon.hpOverride }
    );
    return { stats, weaponKindCode: master?.weaponKindCode ?? fallbackMaster?.weaponKindCode };
  });
  const resolvedSummonStats = config.summons.map((summon) => {
    const master = summonCatalog.summons.get(summon.summonId);
    return calculateCatalogSummonStats(summon, master) ?? (
      summon.attackOverride === undefined || summon.hpOverride === undefined
        ? undefined
        : { attack: summon.attackOverride, hp: summon.hpOverride }
    );
  });
  const contributingSummonIndexes = config.summons.flatMap((summon, index) =>
    summon.position === "main" || summon.position === "grid" ? [index] : []
  );
  const characterStats = config.characters.map(character => calculateCharacterDisplayedStats(character,
    resolvedWeaponStats, contributingSummonIndexes.map(index => resolvedSummonStats[index]),
    PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.reduce((sum, definition) =>
      sum + PROTAGONIST_LIMIT_BONUS_VALUES.hp[config.protagonist[definition.fieldKey] ?? 0], 0)));
  const canDeriveDisplayedStats =
    config.protagonist.rank !== undefined &&
    selectedJob !== undefined &&
    config.protagonist.masterBonusAttackPercent !== undefined &&
    config.protagonist.masterBonusHpPercent !== undefined &&
    config.protagonist.mainWeaponCompletionAttackContribution !== undefined &&
    resolvedWeaponStats.every((entry) => entry.stats !== undefined && entry.weaponKindCode !== undefined) &&
    contributingSummonIndexes.every((index) => resolvedSummonStats[index] !== undefined);
  const growthStats = jobGrowthStats(selectedJob, config.protagonist);
  const displayedStats = canDeriveDisplayedStats
    ? calculateProtagonistDisplayedStats({
        rank: config.protagonist.rank!,
        jobGrowthAttack: growthStats.attack,
        jobGrowthHp: growthStats.hp,
        attackLimitBonusLevel: config.protagonist.attackLimitBonusLevel,
        hpLimitBonusLevel: config.protagonist.hpLimitBonusLevel,
        hp2LimitBonusLevel: config.protagonist.hp2LimitBonusLevel
          ?? config.protagonist.otherLimitBonusLevels?.["103"],
        partyHpLimitBonusLevel: config.protagonist.partyHpLimitBonusLevel,
        partyHpLimitBonus2Level: config.protagonist.partyHpLimitBonus2Level,
        partyHpLimitBonus3Level: config.protagonist.partyHpLimitBonus3Level,
        proficiency1AttackLimitBonusLevel: config.protagonist.proficiency1AttackLimitBonusLevel,
        proficiency2AttackLimitBonusLevel: config.protagonist.proficiency2AttackLimitBonusLevel,
        proficiency1AttackLimitBonus2Level: config.protagonist.proficiency1AttackLimitBonus2Level,
        proficiency2AttackLimitBonus2Level: config.protagonist.proficiency2AttackLimitBonus2Level,
        proficiency1AttackLimitBonus3Level: config.protagonist.proficiency1AttackLimitBonus3Level,
        proficiency2AttackLimitBonus3Level: config.protagonist.proficiency2AttackLimitBonus3Level,
        proficiencyBothAttackLimitBonusLevel: config.protagonist.proficiencyBothAttackLimitBonusLevel,
        proficiencyBothAttackLimitBonus2Level: config.protagonist.proficiencyBothAttackLimitBonus2Level,
        completionAttackPercent: config.protagonist.masterBonusAttackPercent!,
        completionHpPercent: config.protagonist.masterBonusHpPercent!,
        mainWeaponCompletionAttack: config.protagonist.mainWeaponCompletionAttackContribution!,
        jobWeaponKindCodes: selectedJob!.weaponKinds.map((weaponKind) => weaponKind.code),
        weapons: resolvedWeaponStats.map((entry) => ({
          attack: entry.stats!.attack,
          hp: entry.stats!.hp,
          weaponKindCode: entry.weaponKindCode,
        })),
        summons: contributingSummonIndexes.map((index) => resolvedSummonStats[index]!),
      })
    : undefined;
  const jobVerificationStatus: "検証済み" | "下書き" =
    selectedJob?.verificationStatus === "検証済み" ? "検証済み" : "下書き";
  const hasDisplayedStatLimitBonus = (config.protagonist.attackLimitBonusLevel ?? 0) > 0
    || (config.protagonist.hpLimitBonusLevel ?? 0) > 0
    || (config.protagonist.hp2LimitBonusLevel
      ?? config.protagonist.otherLimitBonusLevels?.["103"]
      ?? 0) > 0
    || PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.some(
      ({ fieldKey }) => (config.protagonist[fieldKey] ?? 0) > 0,
    )
    || PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.some(
      ({ fieldKey }) => (config.protagonist[fieldKey] ?? 0) > 0,
    );
  if (displayedStats === undefined && hasDisplayedStatLimitBonus) {
    issues.push({
      severity: "warning",
      code: "protagonist-lb-components-unresolved",
      path: "protagonist",
      message: "LBを反映するにはRank・ジョブ・装備ステータス・コンプリートボーナスを設定してください。表示ATK/HPの直接入力にはLBを追加加算しません。",
    });
  }
  const multiattackRateBonuses: DeckJobMultiattackRateBonus[] = selectedJob === undefined
    ? []
    : [
        ...selectedJob.jobLevelMultiattackBonuses
          .filter((bonus) => bonus.level <= (config.protagonist.jobLevel ?? 0))
          .map((bonus) => ({ ...bonus, sourceType: "job-level" as const, verificationStatus: jobVerificationStatus })),
        ...selectedJob.masterLevelMultiattackBonuses
          .filter((bonus) => bonus.level <= (config.protagonist.masterLevel ?? 0))
          .map((bonus) => ({ ...bonus, sourceType: "master-level" as const, verificationStatus: jobVerificationStatus })),
        ...selectedJob.perfectionProofMultiattackBonuses
          .filter((bonus) => bonus.level <= (config.protagonist.perfectionProofLevel ?? 0))
          .map((bonus) => ({ ...bonus, sourceType: "perfection-proof" as const, verificationStatus: jobVerificationStatus })),
        ...multiattackLimitBonuses(config.protagonist),
      ];

  appendMissingStatIssues(
    issues,
    "protagonist",
    displayedStats?.attack ?? config.protagonist.attackOverride,
    displayedStats?.hp ?? config.protagonist.hpOverride,
  );
  if (config.protagonist.jobId !== undefined) {
    issues.push({
      severity: "warning",
      code: "job-master-data-unresolved",
      path: "protagonist.jobId",
      message: `ジョブ ${selectedJob?.name ?? config.protagonist.jobId} の得意武器と育成段階のATK・HP・防御・連続攻撃率は解決済みですが、上限・アビリティ等は未解決です。`,
    });
  }

  config.weapons.forEach((weapon, index) => {
    const master = catalog.weapons.get(weapon.weaponId);
    const calculatedStats = resolvedWeaponStats[index]?.stats;
    if (master?.uncaps && weapon.uncapLevel !== undefined && weapon.level !== undefined) {
      const uncapStages = createEquipmentUncapStages(master.uncaps, master.rarityCode, master.levelStats);
      const maximumLevel = maximumLevelForUncap(uncapStages, weapon.uncapLevel);
      if (maximumLevel !== undefined && weapon.level > maximumLevel) {
        issues.push({
          severity: "warning",
          code: "weapon-level-exceeds-uncap",
          path: `weapons.${index}.level`,
          message: `${master.name}のLv${weapon.level}は${weapon.uncapLevel}凸の上限Lv${maximumLevel}を超えています。`,
        });
      }
    }
    if (master && weapon.uncapLevel !== undefined && weapon.skillLevel !== undefined) {
      const maximumSkillLevel = maximumSkillLevelForUncap(
        weapon.uncapLevel,
        master.skillLevelCap?.maximum,
      );
      if (maximumSkillLevel !== undefined && weapon.skillLevel > maximumSkillLevel) {
        issues.push({
          severity: "warning",
          code: "weapon-skill-level-exceeds-uncap",
          path: `weapons.${index}.skillLevel`,
          message: `${master.name}のSLv${weapon.skillLevel}は${weapon.uncapLevel}凸の上限SLv${maximumSkillLevel}を超えるため、計算ではSLv${maximumSkillLevel}として扱います。`,
        });
      }
    }
    appendMissingStatIssues(
      issues,
      `weapons.${index}`,
      calculatedStats?.attack,
      calculatedStats?.hp,
    );
    const fallbackMaster = weapon.isJobFallback
      ? fallbackWeaponCatalog.byWeaponId.get(weapon.weaponId)
      : undefined;
    if (master === undefined && fallbackMaster === undefined) {
      issues.push({
        severity: "warning",
        code: "weapon-master-data-unresolved",
        path: `weapons.${index}.weaponId`,
        message: `Weapon ${weapon.weaponId} is not registered in the incremental catalog.`,
      });
      return;
    }
    master?.skillSlots.forEach((slot) => {
      const skill = catalog.skills.get(slot.skillId);
      if (skill === undefined) {
        issues.push({
          severity: "warning",
          code: "weapon-skill-data-unresolved",
          path: `weapons.${index}.weaponId`,
          message: `Weapon skill ${slot.skillId} is not registered in the incremental catalog.`,
        });
      } else {
        if (skill.verificationStatus !== "検証済み") {
          issues.push({
            severity: "warning",
            code: "unverified-weapon-skill",
            path: `weapons.${index}.weaponId`,
            message: `Weapon skill ${skill.skillId} (${skill.name}) is ${skill.verificationStatus}.`,
          });
        }
        if (
          skill.effects.some(
            (effect) =>
              effect.verificationStatus !== undefined &&
              effect.verificationStatus !== "検証済み" &&
              (effect.skillLevel === undefined || weapon.skillLevel === effect.skillLevel),
          )
        ) {
          issues.push({
            severity: "warning",
            code: "unverified-weapon-skill-effect",
            path: `weapons.${index}.weaponId`,
            message: `Weapon skill ${skill.skillId} (${skill.name}) has a provisional numeric effect at SLv${weapon.skillLevel ?? "unknown"}.`,
          });
        }
      }
      if (skill?.unsupportedEffects !== undefined) {
        issues.push({
          severity: "warning",
          code: "weapon-skill-partially-supported",
          path: `weapons.${index}.weaponId`,
          message: `Weapon skill ${skill.skillId} (${skill.name}) does not yet calculate: ${skill.unsupportedEffects.join(", ")}.`,
        });
      }
    });
  });

  const mainWeaponIndex = config.weapons.findIndex((weapon) => weapon.position === "main");
  const mainWeapon = config.weapons[mainWeaponIndex];
  if (selectedJob !== undefined && mainWeapon !== undefined) {
    const regularMaster = catalog.weapons.get(mainWeapon.weaponId);
    const fallbackMaster = mainWeapon.isJobFallback
      ? fallbackWeaponCatalog.byWeaponId.get(mainWeapon.weaponId)
      : undefined;
    const weaponKindCode = regularMaster?.weaponKindCode ?? fallbackMaster?.weaponKindCode;
    if (
      weaponKindCode !== undefined &&
      !selectedJob.weaponKinds.some((weaponKind) => weaponKind.code === weaponKindCode)
    ) {
      const allowedNames = selectedJob.weaponKinds.map((weaponKind) => weaponKind.name).join(" / ");
      const selectedKindName = jobCatalog.jobs
        .flatMap((job) => job.weaponKinds)
        .find((weaponKind) => weaponKind.code === weaponKindCode)?.name;
      issues.push({
        severity: "warning",
        code: "main-weapon-incompatible-with-job",
        path: `weapons.${mainWeaponIndex}.weaponId`,
        message: `${selectedJob.name}の得意武器は${allowedNames}です。メイン武器「${regularMaster?.name ?? fallbackMaster?.name ?? mainWeapon.nameHint ?? mainWeapon.weaponId}」${selectedKindName === undefined ? "" : `（${selectedKindName}）`}は装備できません。設定は自動削除していません。`,
      });
    }
  }
  config.summons.forEach((summon, index) => {
    const calculatedStats = resolvedSummonStats[index];
    appendMissingStatIssues(issues, `summons.${index}`, calculatedStats?.attack, calculatedStats?.hp);
    if (!summonCatalog.summons.has(summon.summonId)) {
      issues.push({
        severity: "warning",
        code: "summon-aura-unresolved",
        path: `summons.${index}.summonId`,
        message: `Summon ${summon.summonId} is identified, but its aura is not resolved yet.`,
      });
    }
  });
  config.characters.forEach((character, index) => {
    const modelId = resolveCharacterModelId(character.characterId);
    const stats = characterStats[index];
    appendMissingStatIssues(issues, `characters.${index}`, stats.attack, stats.hp);
    for (const message of stats.issues) issues.push({ severity: "warning", code: "character-stats-unresolved", path: `characters.${index}`, message });
    issues.push({
      severity: "warning",
      code: hasCharacterNormalAttackModel(modelId) ? "character-passives-partially-supported" : "character-passives-unresolved",
      path: `characters.${index}.characterId`,
      message: hasCharacterNormalAttackModel(modelId)
        ? "アビリティ未使用時の単発通常攻撃を下書き接続済み。未知の強化・アビリティ・奥義・行動の予測生成は未対応です。"
        : `Character ${character.characterId} is identified, but its passive effects are not resolved yet.`,
    });
  });

  const deck: DeckSnapshot = {
    schemaVersion: 1,
    name: config.name,
    protagonist: {
      elementCode: config.protagonist.elementCode,
      attack: displayedStats?.attack ?? config.protagonist.attackOverride,
      hp: displayedStats?.hp ?? config.protagonist.hpOverride,
      job:
        config.protagonist.jobId === undefined
          ? undefined
          : {
              masterId: config.protagonist.jobId,
              name: selectedJob?.name ?? config.protagonist.jobNameHint,
              classCode: selectedJob?.classTier === "ClassV" ? "5" : selectedJob?.classTier,
              weaponKindCodes: selectedJob?.weaponKinds.map((weaponKind) => weaponKind.code) ?? [],
              baseDoubleAttackRate:
                config.protagonist.baseDoubleAttackRate ?? selectedJob?.baseDoubleAttackRate,
              baseTripleAttackRate:
                config.protagonist.baseTripleAttackRate ?? selectedJob?.baseTripleAttackRate,
              jobCompletionDoubleAttackRate: config.protagonist.jobCompletionDoubleAttackRate,
              jobCompletionTripleAttackRate: config.protagonist.jobCompletionTripleAttackRate,
              multiattackRateBonuses,
              criticalRateBonuses: criticalLimitBonuses(config.protagonist),
              level: config.protagonist.jobLevel,
              masterLevel: config.protagonist.masterLevel,
              perfectionProofLevel: config.protagonist.perfectionProofLevel,
              damageModifiers: [...elementAttackLimitBonusModifiers(config.protagonist), ...damageCapLimitBonusModifiers(config.protagonist), ...masterDamageModifiers(config.protagonist)],
            },
    },
    weapons: config.weapons.map((weapon, index) => {
      const master = catalog.weapons.get(weapon.weaponId);
      const calculatedStats = resolvedWeaponStats[index]?.stats;
      const fallbackMaster = weapon.isJobFallback
        ? fallbackWeaponCatalog.byWeaponId.get(weapon.weaponId)
        : undefined;
      const skills =
        master?.skillSlots.flatMap((slot) => {
          const skill = catalog.skills.get(slot.skillId);
          if (skill === undefined) return [];
          return [
            {
              sourceKey: slot.sourceKey,
              id: skill.skillId,
              name: skill.name,
              description: skill.description,
              verificationStatus: skill.verificationStatus,
              source: skill.source,
              confirmedAt: skill.confirmedAt,
              effects: skill.effects,
            },
          ];
        }) ?? [];
      return {
        slot: weapon.slot,
        position: weapon.position,
        masterId: weapon.weaponId,
        isJobFallback: weapon.isJobFallback,
        name: master?.name ?? fallbackMaster?.name ?? weapon.nameHint,
        elementCode: master?.elementCode ?? fallbackMaster?.elementCode,
        weaponKindCode: master?.weaponKindCode ?? fallbackMaster?.weaponKindCode,
        rarityCode: master?.rarityCode ?? fallbackMaster?.rarityCode,
        seriesId: master?.seriesId,
        level: weapon.level,
        skillLevel: master === undefined || weapon.uncapLevel === undefined || weapon.skillLevel === undefined
          ? weapon.skillLevel
          : Math.min(
              weapon.skillLevel,
              maximumSkillLevelForUncap(weapon.uncapLevel, master?.skillLevelCap?.maximum)
                ?? weapon.skillLevel,
            ),
        uncapLevel: weapon.uncapLevel,
        plusMark: weapon.plusMark,
        awakening: weapon.awakening,
        attack: calculatedStats?.attack,
        hp: calculatedStats?.hp,
        skills,
      };
    }),
    summons: config.summons.map((summon, index) => {
      const master = summonCatalog.summons.get(summon.summonId);
      const calculatedStats = resolvedSummonStats[index];
      const resolvedAura =
        master === undefined ? undefined : resolveCatalogSummonAura(master, summon.uncapLevel, summon.level);
      return {
        slot: summon.slot,
        position: summon.position,
        masterId: summon.summonId,
        name: master?.name ?? summon.nameHint,
        elementCode: master?.elementCode,
        rarityCode: master?.rarityCode,
        level: summon.level,
        uncapLevel: summon.uncapLevel,
        plusMark: summon.plusMark,
        attack: calculatedStats?.attack,
        hp: calculatedStats?.hp,
        aura:
          master === undefined
            ? undefined
            : {
                name: master.auraName,
                description: resolvedAura?.auraDescription ?? master.auraDescription,
                effects: resolvedAura?.auraEffects ?? master.auraEffects,
                verificationStatus: resolvedAura?.verificationStatus ?? master.verificationStatus,
                source: resolvedAura?.source ?? master.source,
                confirmedAt: resolvedAura?.confirmedAt ?? master.confirmedAt,
              },
      };
    }),
    characters: config.characters.map((character, index) => ({
      awakening: character.awakening,
      perpetuityRing: character.perpetuityRing,
      elementCode: character.elementCode,
      limitBonuses: character.limitBonuses,
      artifact: character.artifact,
      mastery: character.mastery,
      slot: character.slot,
      position: character.position,
      masterId: resolveCharacterModelId(character.characterId),
      name: character.nameHint,
      level: character.level,
      uncapLevel: character.uncapLevel,
      plusMark: character.plusMark,
      attack: characterStats[index].attack,
      hp: characterStats[index].hp,
    })),
  };

  const effectResolution = resolveEffectiveWeaponSkillEffects(
    deck.weapons,
    deck.summons,
    supportSummon,
    resolveCharacterSkillBoosts(deck.characters),
  );
  deck.effectiveWeaponSkillEffects = effectResolution.effects;
  deck.effectiveCharacterHpAuras = resolveEffectiveCharacterHpAuras(
    deck.summons,
    deck.protagonist.elementCode,
    supportSummon,
  );
  deck.effectiveCharacterHpFlatAuras = resolveEffectiveCharacterHpFlatAuras(
    deck.summons,
    deck.protagonist.elementCode,
    supportSummon,
  );
  issues.push(
    ...effectResolution.issues.map((issue) => ({
      severity: "warning" as const,
      code: issue.code,
      path: issue.path,
      message: issue.message,
    })),
  );

  return {
    schemaVersion: 1,
    mode: displayedStats === undefined ? "catalog-with-overrides" : "catalog-derived",
    deck,
    characterStats,
    issues,
    protagonistAbilityCompletion: {
      damagePercent: completion.totals.abilityDamage ?? 0,
      capPercent: completion.totals.abilityDamageCap ?? 0,
      specified: config.protagonist.completedJobIds !== undefined,
    },
    protagonistNormalAttackChargeGain: {
      amountPerAttack: completion.totals.normalAttackChargeGain ?? 0,
      specified: config.protagonist.completedJobIds !== undefined,
    },
  };
}
