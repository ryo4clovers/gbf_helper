import type { Payload } from "@gbf/ui/payload";
import type { CalculatorDeckConfig } from "@gbf/calculator/types/index.js";
import { updateScreen } from "../screen";
import {
  publish,
  readDeckConfig,
  writeDeckConfig,
  applyCatalogWeaponLevelStats,
  normalizeWeapon,
} from "../formation";
import { validateAbilitySelection } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { normalizeJobGrowthLevels } from "@gbf/calculator/protagonist/jobGrowthConfig.js";
import {
  jobCatalog,
  fallbackWeaponCatalog,
  catalogJob,
  catalogWeapon,
  catalogFallbackWeapon,
} from "./catalogs.js";

function characterForSlot(config: CalculatorDeckConfig, slot: number) {
  return config.characters.find((character: Payload) => character.slot === slot);
}

export function applyCharacterStats(response: Payload) {
  const config = readDeckConfig();
  for (const stats of response.characterStats ?? []) {
    const character = characterForSlot(config, stats.slot);
    if (!character || !character.displayedStatMode || character.displayedStatMode === "manual") continue;
    for (const key of ["hp", "attack"] as const) {
      if (stats[key] === undefined) delete character[`${key}Override`];
      else character[`${key}Override`] = stats[key];
    }
  }
  writeDeckConfig(config);
  publish({ stats: response.characterStats ?? [], battleHp: response.battleHp?.characters ?? [],
    supportAura: response.supportSummon?.auraSummary });
}

export function applyEquipmentRules(config: CalculatorDeckConfig) {
  const job = config.protagonist.jobId ? catalogJob(config.protagonist.jobId) : undefined;
  let mainWeapon = config.weapons.find((weapon: Payload) => weapon.position === "main");
  if (job && (!mainWeapon || mainWeapon.isJobFallback === true)) {
    const fallback = fallbackWeaponCatalog.find((weapon) => weapon.weaponKindCode === job.weaponKinds[0]?.code);
    if (fallback) {
      config.weapons = config.weapons.filter((weapon: Payload) => weapon.position !== "main" && weapon.slot !== 1);
      config.weapons.push({
        slot: 1,
        position: "main",
        weaponId: fallback.weaponId,
        isJobFallback: true,
        nameHint: fallback.name,
        level: fallback.level,
        uncapLevel: 0,
        plusMark: 0,
        attackOverride: fallback.attack,
        hpOverride: fallback.hp,
      });
      mainWeapon = config.weapons.find((weapon: Payload) => weapon.position === "main");
    }
  } else if (!config.protagonist.jobId && mainWeapon?.isJobFallback === true) {
    config.weapons = config.weapons.filter((weapon: Payload) => weapon !== mainWeapon);
    delete config.protagonist.elementCode;
    mainWeapon = undefined;
  }

  const master = mainWeapon
    ? mainWeapon.isJobFallback === true
      ? catalogFallbackWeapon(mainWeapon.weaponId)
      : catalogWeapon(mainWeapon.weaponId)
    : undefined;
  if (master?.elementCode) config.protagonist.elementCode = master.elementCode;
}

function renderMainWeaponCompatibility(config: CalculatorDeckConfig) {
  const job = config.protagonist.jobId ? catalogJob(config.protagonist.jobId) : undefined;
  const mainWeapon = config.weapons.find((weapon: Payload) => weapon.position === "main");
  const master = mainWeapon
    ? mainWeapon.isJobFallback === true
      ? catalogFallbackWeapon(mainWeapon.weaponId)
      : catalogWeapon(mainWeapon.weaponId)
    : undefined;
  if (!job || !mainWeapon || !master || job.weaponKinds.some((kind) => kind.code === master.weaponKindCode)) {
    updateScreen({ warning: "" });
    return;
  }
  const allowedNames = job.weaponKinds.map((kind) => kind.name).join(" / ");
  const selectedKindName =
    jobCatalog.flatMap((entry) => entry.weaponKinds).find((kind) => kind.code === master.weaponKindCode)?.name ??
    `武器種${master.weaponKindCode}`;
  updateScreen({
    warning: `⚠ ${job.name}の得意武器は${allowedNames}です。メイン武器「${master.name}」（${selectedKindName}）は装備できません。計算用設定は保持しています。`,
  });
}

export function applyCatalogWeaponLevelStatsToConfig(config: CalculatorDeckConfig) {
  for (const weapon of config.weapons) {
    if (weapon.isJobFallback === true) continue;
    const master = catalogWeapon(weapon.weaponId);
    normalizeWeapon(weapon, master);
    applyCatalogWeaponLevelStats(weapon, master);
  }
}

export function normalizeFormation() {
  try {
    const config = readDeckConfig();
    if (
      config.protagonist.hp2LimitBonusLevel === undefined &&
      config.protagonist.otherLimitBonusLevels?.["103"] !== undefined
    ) {
      config.protagonist.hp2LimitBonusLevel = config.protagonist.otherLimitBonusLevels["103"];
      delete config.protagonist.otherLimitBonusLevels["103"];
      if (Object.keys(config.protagonist.otherLimitBonusLevels).length === 0) {
        delete config.protagonist.otherLimitBonusLevels;
      }
    }
    applyEquipmentRules(config);
    applyCatalogWeaponLevelStatsToConfig(config);
    normalizeJobGrowthLevels(config.protagonist, catalogJob(config.protagonist.jobId));
    config.protagonist.abilityIds ??= [];
    validateAbilitySelection(config.protagonist, catalogJob(config.protagonist.jobId)?.abilities);
    writeDeckConfig(config);
    renderMainWeaponCompatibility(config);
    updateScreen({ error: false });
  } catch (error) {
    updateScreen({ message: error instanceof Error ? error.message : "編成を読み込めません", error: true });
  }
}
