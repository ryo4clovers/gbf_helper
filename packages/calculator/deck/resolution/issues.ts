import type { WeaponAwakeningIssueCode } from "../../weapon/weaponAwakening.js";
import { hasCharacterNormalAttackModel } from "../../character/characterNormalAttack.js";
import { resolveCharacterModelId } from "../../character/characterIdentity.js";
import {
  createEquipmentUncapStages,
  maximumLevelForUncap,
  maximumSkillLevelForUncap,
} from "../equipment-uncap.js";
import {
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "../../protagonist/protagonist-displayed-stats.js";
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
    if (master && weapon.uncapLevel !== undefined && weapon.skillLevel !== undefined) {
      const maximumSkillLevel = maximumSkillLevelForUncap(weapon.uncapLevel, master.skillLevelCap?.maximum);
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
