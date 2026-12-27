import { createSelectableCharacterCatalog } from "@gbf/calculator/character/characterCatalogView.js";
import { createSelectableJobCatalog } from "@gbf/calculator/catalog/jobCatalogView.js";
import { createJobFallbackWeaponCatalogView } from "@gbf/calculator/catalog/jobFallbackWeaponCatalog.js";
import { createSelectableWeaponCatalog } from "@gbf/calculator/weapon/weaponCatalogView.js";
import { createSelectableSummonCatalog } from "@gbf/calculator/summon/summonCatalogView.js";
import { createCalculatorCatalogProgressView } from "@gbf/calculator/catalog/calculatorCatalogProgress.js";

import { createWeaponSkillDirectory } from "@gbf/calculator/catalog/weaponSkillDirectory.js";

export const catalog = new Map<string, () => unknown>([
  ["/api/catalog/weapon-skills", createWeaponSkillDirectory],
  ["/api/catalog/weapons", createSelectableWeaponCatalog],
  ["/api/catalog/characters", createSelectableCharacterCatalog],
  ["/api/catalog/jobs", createSelectableJobCatalog],
  ["/api/catalog/job-fallback-weapons", createJobFallbackWeaponCatalogView],
  ["/api/catalog/summons", createSelectableSummonCatalog],
  ["/api/catalog-progress", createCalculatorCatalogProgressView],
]);
