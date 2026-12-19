import { resolveCatalogSummonAura } from "../../summon/summonCatalog.js";
import { resolveCharacterModelId } from "../../character/characterIdentity.js";
import type { DeckSnapshot } from "../../types/index.js";
import { maximumSkillLevelForUncap } from "../equipment-uncap.js";
import type { DeckContext } from "./catalog.js";
import type { DeckStatsResult } from "./stats.js";
import { resolveJobBonuses } from "./bonuses.js";

export function buildSnapshot(context: DeckContext, stats: DeckStatsResult): DeckSnapshot {
  const { config, catalog, fallbackWeaponCatalog, summonCatalog, selectedJob } = context;
  const { resolvedWeaponStats, resolvedSummonStats, characterStats, displayedStats } = stats;
  return {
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
              baseDoubleAttackRate: config.protagonist.baseDoubleAttackRate ?? selectedJob?.baseDoubleAttackRate,
              baseTripleAttackRate: config.protagonist.baseTripleAttackRate ?? selectedJob?.baseTripleAttackRate,
              jobCompletionDoubleAttackRate: config.protagonist.jobCompletionDoubleAttackRate,
              jobCompletionTripleAttackRate: config.protagonist.jobCompletionTripleAttackRate,
              ...resolveJobBonuses(context),
              level: config.protagonist.jobLevel,
              masterLevel: config.protagonist.masterLevel,
              perfectionProofLevel: config.protagonist.perfectionProofLevel,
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
        skillLevel:
          master === undefined || weapon.uncapLevel === undefined || weapon.skillLevel === undefined
            ? weapon.skillLevel
            : Math.min(
                weapon.skillLevel,
                maximumSkillLevelForUncap(weapon.uncapLevel, master?.skillLevelCap?.maximum) ?? weapon.skillLevel,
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
}
