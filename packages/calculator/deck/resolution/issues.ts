import type { WeaponAwakeningIssueCode } from "../../weapon/weaponAwakening.js";
import { hasCharacterNormalAttackModel } from "../../character/characterNormalAttack.js";
import { resolveCharacterModelId } from "../../character/characterIdentity.js";
import {
  createEquipmentUncapStages,
  maximumLevelForUncap,
  maximumSkillLevelForUncap,
} from "../equipmentUncap.js";
import {
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "../../protagonist/protagonistDisplayedStats.js";
import { conflictsWithThirdSkillSelection, selectedWeaponSkillId } from "../../weapon/weaponCatalog.js";
import type { DeckContext } from "./catalog.js";
import type { DeckStatsResult } from "./stats.js";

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
  | "exorcism-level-assumed"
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

export function collectIssues(context: DeckContext, stats: DeckStatsResult): CalculatorDeckResolutionIssue[] {
  const { config, catalog, fallbackWeaponCatalog, jobCatalog, summonCatalog, selectedJob } = context;
  const { resolvedWeaponStats, resolvedSummonStats, characterStats, displayedStats } = stats;
  const issues: CalculatorDeckResolutionIssue[] = [];
  const hasDisplayedStatLimitBonus =
    (config.protagonist.attackLimitBonusLevel ?? 0) > 0 ||
    (config.protagonist.hpLimitBonusLevel ?? 0) > 0 ||
    (config.protagonist.hp2LimitBonusLevel ?? config.protagonist.otherLimitBonusLevels?.["103"] ?? 0) > 0 ||
    PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.some(({ fieldKey }) => (config.protagonist[fieldKey] ?? 0) > 0) ||
    PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.some(
      ({ fieldKey }) => (config.protagonist[fieldKey] ?? 0) > 0,
    );
  if (displayedStats === undefined && hasDisplayedStatLimitBonus) {
    issues.push({
      severity: "warning",
      code: "protagonist-lb-components-unresolved",
      path: "protagonist",
      message:
        "LBを反映するにはRank・ジョブ・装備ステータス・コンプリートボーナスを設定してください。表示ATK/HPの直接入力にはLBを追加加算しません。",
    });
  }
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
    const stage = context.weaponSkillStages.get(weapon.slot);
    if (master && weapon.skillLevel !== undefined) {
      const maximumSkillLevel = maximumSkillLevelForUncap(weapon.uncapLevel, master.skillLevelCap?.maximum);
      if (stage?.maximumSkillLevel && weapon.skillLevel > stage.maximumSkillLevel && (maximumSkillLevel ?? 25) > stage.maximumSkillLevel) {
        issues.push({ severity: "warning", code: "weapon-skill-level-exceeds-uncap", path: `weapons.${index}.skillLevel`,
          message: "終末の神器の超越最終段階に到達できない武器Lvのため、SLv20を上限とします。" });
      }
      if (maximumSkillLevel !== undefined && weapon.skillLevel > maximumSkillLevel) {
        issues.push({
          severity: "warning",
          code: "weapon-skill-level-exceeds-uncap",
          path: `weapons.${index}.skillLevel`,
          message: `${master.name}のSLv${weapon.skillLevel}は${weapon.uncapLevel}凸の上限SLv${maximumSkillLevel}を超えるため、計算ではSLv${maximumSkillLevel}として扱います。`,
        });
      }
    }
    appendMissingStatIssues(issues, `weapons.${index}`, calculatedStats?.attack, calculatedStats?.hp);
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
    if (stage?.excludedSkillsReason) {
      issues.push({ severity: "warning", code: "weapon-skill-data-unresolved",
        path: `weapons.${index}.weaponId`, message: stage.excludedSkillsReason });
      return;
    }
    master?.skillSlots.forEach((slot) => {
      if (slot.minimumWeaponLevel !== undefined && (weapon.level ?? 1) < slot.minimumWeaponLevel) return;
      if (slot.sourceKey === "skill2" && stage?.telumaWarning) {
        issues.push({ severity: "warning", code: "weapon-skill-data-unresolved",
          path: `weapons.${index}.skill2Id`, message: stage.telumaWarning });
        return;
      }
      if (slot.sourceKey === "skill3" && stage?.godstrikeWarning) {
        issues.push({ severity: "warning", code: "weapon-skill-data-unresolved",
          path: `weapons.${index}.skill3Id`, message: stage.godstrikeWarning });
        return;
      }
      if (slot.sourceKey === "skill1" && stage?.warning) {
        issues.push({ severity: "warning", code: "weapon-skill-data-unresolved",
          path: `weapons.${index}.weaponId`, message: stage.warning });
        return;
      }
      if (slot.skillId === "1275" || slot.skillId === "2654") {
        const emblem = slot.skillId === "1275";
        const imported = emblem ? weapon.skill2Id : weapon.skill3Id;
        const selected = emblem ? weapon.emblem : weapon.anklet;
        if (!selected) {
          if (imported && imported !== slot.skillId) issues.push({ severity: "warning", code: "weapon-skill-data-unresolved",
            path: `weapons.${index}.${slot.sourceKey}Id`, message: `選択済みスキル（${imported}）は未照合です。武器設定で種類を指定してください。` });
          return;
        }
      }
      const opusThird = slot.sourceKey === "skill3" ? stage?.opusThirdId : undefined;
      if (!opusThird && conflictsWithThirdSkillSelection(master.seriesId, slot, weapon.skill3Id)) {
        issues.push({
          severity: "warning",
          code: "weapon-skill-data-unresolved",
          path: `weapons.${index}.skill3Id`,
          message: `${slot.skillId === "1810" ? "オメガ武器" : "終末の神器"}の第3スキル（${weapon.skill3Id}）は登録構成と異なるため計算から除外しました。`,
        });
        return;
      }
      const skillId = slot.sourceKey === "skill2" && stage?.telumaId
        ? stage.telumaId : opusThird ?? selectedWeaponSkillId(slot, weapon);
      if (skillId === null && slot.sourceKey === "skill1") {
        issues.push({ severity: "warning", code: "weapon-skill-data-unresolved", path: `weapons.${index}.skill1Id`,
          message: `オメガ武器の第1スキル（${weapon.skill1Id}）が登録例と異なるためプレナムを除外しました。` });
        return;
      }
      if (skillId === null) {
        issues.push({ severity: "warning", code: "weapon-skill-data-unresolved", path: `weapons.${index}.skill2Id`,
          message: `終末の神器の第2スキル（${weapon.skill2Id}）は未対応のため計算から除外しました。` });
        return;
      }
      const skill = catalog.skills.get(skillId);
      if (skill?.godstrike && stage?.godstrike === null) return;
      if (skill?.godshield && stage?.godshield !== undefined) return;
      if (skill === undefined) {
        issues.push({
          severity: "warning",
          code: "weapon-skill-data-unresolved",
          path: `weapons.${index}.weaponId`,
          message: `Weapon skill ${skillId} is not registered in the incremental catalog.`,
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
      const mainLevel = skill?.unsupportedMainWeaponMinLevel;
      if (skill?.unsupportedEffects !== undefined && (skill.unsupportedMinLevel === undefined ||
          (weapon.level !== undefined && weapon.level >= skill.unsupportedMinLevel)) && (mainLevel === undefined ||
          (weapon.position === "main" && weapon.level !== undefined && weapon.level >= mainLevel))) {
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
    for (const message of stats.issues)
      issues.push({
        severity: "warning",
        code: "character-stats-unresolved",
        path: `characters.${index}`,
        message,
      });
    issues.push({
      severity: "warning",
      code: hasCharacterNormalAttackModel(modelId)
        ? "character-passives-partially-supported"
        : "character-passives-unresolved",
      path: `characters.${index}.characterId`,
      message: hasCharacterNormalAttackModel(modelId)
        ? "アビリティ未使用時の単発通常攻撃を下書き接続済み。未知の強化・アビリティ・奥義・行動の予測生成は未対応です。"
        : `Character ${character.characterId} is identified, but its passive effects are not resolved yet.`,
    });
  });
  return issues;
}
