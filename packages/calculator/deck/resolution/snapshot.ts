import { resolveCatalogSummonAura } from "../../summon/summonCatalog.js";
import { resolveCharacterModelId } from "../../character/characterIdentity.js";
import type { DeckSnapshot } from "../../types/index.js";
import { maximumSkillLevelForUncap } from "../equipmentUncap.js";
import { conflictsWithThirdSkillSelection, selectedWeaponSkillId } from "../../weapon/weaponCatalog.js";
import type { DeckContext } from "./catalog.js";
import type { DeckStatsResult } from "./stats.js";
import { resolveJobBonuses } from "./bonuses.js";

export function buildSnapshot(context: DeckContext, stats: DeckStatsResult): DeckSnapshot {
  const { config, catalog, fallbackWeaponCatalog, summonCatalog, selectedJob } = context;
  const { resolvedWeaponStats, resolvedSummonStats, characterStats, displayedStats } = stats;
  return {
    schemaVersion: 1,
    name: config.name,
    ...(config.battleAt ? { battleAt: config.battleAt } : {}),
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
              jobCompletionOverdriveSuppression: config.protagonist.jobCompletionOverdriveSuppression,
              ...resolveJobBonuses(context),
              level: config.protagonist.jobLevel,
              masterLevel: config.protagonist.masterLevel,
              perfectionProofLevel: config.protagonist.perfectionProofLevel,
              shieldCount: config.protagonist.shieldCount,
            },
    },
    weapons: config.weapons.map((weapon, index) => {
      const master = catalog.weapons.get(weapon.weaponId);
      const stage = context.weaponSkillStages.get(weapon.slot);
      const calculatedStats = resolvedWeaponStats[index]?.stats;
      const fallbackMaster = weapon.isJobFallback
        ? fallbackWeaponCatalog.byWeaponId.get(weapon.weaponId)
        : undefined;
      const skills = stage?.excludedSkillsReason ? [] :
        master?.skillSlots.flatMap((slot) => {
          if (slot.sourceKey === "skill1" && stage?.replacement !== undefined) {
            return stage.replacement ? [stage.replacement] : [];
          }
          const opusThird = slot.sourceKey === "skill3" ? stage?.opusThirdId : undefined;
          if (!opusThird && conflictsWithThirdSkillSelection(master.seriesId, slot, weapon.skill3Id)) return [];
          const skillId = slot.sourceKey === "skill2" && stage?.telumaId !== undefined
            ? stage.telumaId : opusThird ?? selectedWeaponSkillId(slot, weapon);
          if (skillId === null) return [];
          const skill = catalog.skills.get(skillId);
          if (skill === undefined) return [];
          if (skill.godshield && stage?.godshield !== undefined) {
            return stage.godshield ? [stage.godshield] : [];
          }
          if (skillId === "1275" && (!weapon.emblem || config.protagonist.jobId !== "300301")) return [];
          if (skillId === "2654") return stage?.godstrike ? [stage.godstrike] : [];
          if (skill.godstrike && stage?.godstrike !== undefined) {
            return stage.godstrike ? [stage.godstrike] : [];
          }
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
        ...(weapon.axAttackPercent ? { axAttackPercent: weapon.axAttackPercent } : {}),
        ...(weapon.axAbilityCapPercent ? { axAbilityCapPercent: weapon.axAbilityCapPercent } : {}),
        ...(weapon.emblem ? { emblem: weapon.emblem } : {}),
        ...(weapon.anklet ? { anklet: weapon.anklet } : {}),
        ...(weapon.feralObservation ? { feralObservation: weapon.feralObservation } : {}),
        ...(weapon.bountyObservation ? { bountyObservation: weapon.bountyObservation } : {}),
        ...(weapon.skillObservation ? { skillObservation: weapon.skillObservation } : {}),
        ...(weapon.multiattackObservation ? { multiattackObservation: weapon.multiattackObservation } : {}),
        ...(weapon.chargeDamageObservation ? { chargeDamageObservation: weapon.chargeDamageObservation } : {}),
        ...(weapon.exorcisionLevel !== undefined ? { exorcisionLevel: weapon.exorcisionLevel } : {}),
        isJobFallback: weapon.isJobFallback,
        name: master?.name ?? fallbackMaster?.name ?? weapon.nameHint,
        elementCode: master?.elementCode ?? fallbackMaster?.elementCode,
        weaponKindCode: master?.weaponKindCode ?? fallbackMaster?.weaponKindCode,
        rarityCode: master?.rarityCode ?? fallbackMaster?.rarityCode,
        seriesId: master?.seriesId,
        level: weapon.level,
        skillLevel: weapon.skillLevel === undefined || !master ? weapon.skillLevel : Math.min(
          weapon.skillLevel,
          maximumSkillLevelForUncap(weapon.uncapLevel, master.skillLevelCap?.maximum) ?? weapon.skillLevel,
          stage?.maximumSkillLevel ?? weapon.skillLevel,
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
        master === undefined ? undefined : resolveCatalogSummonAura(master, summon.uncapLevel, summon.level, summon.transcendenceStage);
      return {
        slot: summon.slot,
        position: summon.position,
        masterId: summon.summonId,
        name: master?.name ?? summon.nameHint,
        elementCode: master?.elementCode,
        rarityCode: master?.rarityCode,
        level: summon.level,
        uncapLevel: summon.uncapLevel,
        transcendenceStage: summon.transcendenceStage,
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
