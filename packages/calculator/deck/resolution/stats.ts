import { weaponAwakeningOptions } from "../../weapon/weaponAwakening.js";
import { weaponAwakeningStatBonus } from "../../weapon/weaponAwakeningStats.js";
import { createSelectableJobCatalog } from "../../catalog/jobCatalogView.js";
import { calculateCharacterDisplayedStats } from "../../character/characterDisplayedStats.js";
import { catalogBonusId } from "../../character/characterCatalogView.js";
import type {
  CalculatorDeckConfig,
  SummonMasterCatalogEntry,
  WeaponMasterCatalogEntry,
} from "../../types/index.js";
import { calculateEquipmentLevelStats } from "../equipmentLevelStats.js";
import { createEquipmentUncapStages, maximumLevelForUncap } from "../equipmentUncap.js";
import {
  calculateProtagonistDisplayedStats,
  PROTAGONIST_LIMIT_BONUS_VALUES,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
} from "../../protagonist/protagonistDisplayedStats.js";
import type { DeckContext } from "./catalog.js";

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
  return active.reduce((total, bonus) => ({ attack: total.attack + bonus.attack, hp: total.hp + bonus.hp }), {
    attack: 0,
    hp: 0,
  });
}

function calculateCatalogWeaponStats(
  weapon: CalculatorDeckConfig["weapons"][number],
  master: WeaponMasterCatalogEntry | undefined,
): { attack: number; hp: number } | undefined {
  if (master?.levelStats === undefined || weapon.level === undefined) return undefined;
  const minimumLevel = master.levelStats.points[0]?.level;
  const uncapStages = createEquipmentUncapStages(master.uncaps, master.rarityCode, master.levelStats);
  const uncapMaximumLevel =
    weapon.uncapLevel === undefined ? undefined : maximumLevelForUncap(uncapStages, weapon.uncapLevel);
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

export function resolveDeckStats(context: DeckContext) {
  const { config, catalog, fallbackWeaponCatalog, summonCatalog, selectedJob } = context;
  const resolvedWeaponStats = config.weapons.map((weapon) => {
    const master = catalog.weapons.get(weapon.weaponId);
    const fallbackMaster = weapon.isJobFallback
      ? fallbackWeaponCatalog.byWeaponId.get(weapon.weaponId)
      : undefined;
    const stats =
      calculateCatalogWeaponStats(weapon, master) ??
      (weapon.attackOverride === undefined || weapon.hpOverride === undefined
        ? undefined
        : { attack: weapon.attackOverride, hp: weapon.hpOverride });
    return { stats, weaponKindCode: master?.weaponKindCode ?? fallbackMaster?.weaponKindCode };
  });
  const resolvedSummonStats = config.summons.map((summon) => {
    const master = summonCatalog.summons.get(summon.summonId);
    return (
      calculateCatalogSummonStats(summon, master) ??
      (summon.attackOverride === undefined || summon.hpOverride === undefined
        ? undefined
        : { attack: summon.attackOverride, hp: summon.hpOverride })
    );
  });
  const contributingSummonIndexes = config.summons.flatMap((summon, index) =>
    summon.position === "main" || summon.position === "grid" ? [index] : [],
  );
  const characterStats = config.characters.map((character) =>
    calculateCharacterDisplayedStats(
      character,
      resolvedWeaponStats,
      contributingSummonIndexes.map((index) => resolvedSummonStats[index]),
      PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.reduce(
        (sum, definition) => sum + PROTAGONIST_LIMIT_BONUS_VALUES.hp[config.protagonist[definition.fieldKey] ?? 0],
        0,
      ),
      config.protagonist.characterBonuses,
      config.protagonist.characterBonuses && catalogBonusId(character.characterId),
    ),
  );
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
        hp2LimitBonusLevel:
          config.protagonist.hp2LimitBonusLevel ?? config.protagonist.otherLimitBonusLevels?.["103"],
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
  return { resolvedWeaponStats, resolvedSummonStats, characterStats, displayedStats };
}

export type DeckStatsResult = ReturnType<typeof resolveDeckStats>;
