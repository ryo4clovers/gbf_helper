import type { JobFallbackWeaponCatalogView } from "@gbf/calculator/catalog/jobFallbackWeaponCatalog.js";
import type { SelectableJobCatalogEntry } from "@gbf/calculator/catalog/jobCatalogView.js";
import type { SelectableCharacterCatalogEntry } from "@gbf/calculator/character/characterCatalogView.js";
import type { SelectableWeaponCatalogEntry } from "@gbf/calculator/weapon/weaponCatalogView.js";
import type { SelectableSummonCatalogEntry } from "@gbf/calculator/summon/summonCatalogView.js";

export let jobCatalog: SelectableJobCatalogEntry[] = [],
  characterCatalog: SelectableCharacterCatalogEntry[] = [],
  weaponCatalog: SelectableWeaponCatalogEntry[] = [],
  fallbackWeaponCatalog: JobFallbackWeaponCatalogView["weapons"] = [],
  summonCatalog: SelectableSummonCatalogEntry[] = [];

const CATALOG_LOAD_RETRY_DELAYS_MS = [0, 250, 750];

export function catalogJob(jobId?: string) {
  return jobCatalog.find((job) => job.jobId === jobId);
}

export function catalogCharacter(characterId: string) {
  return (
    characterCatalog.find((character) => character.characterId === characterId) ??
    characterCatalog.find((character) => character.masterId === characterId && (character.styleId ?? 1) === 1)
  );
}

export function catalogWeapon(weaponId: string) {
  return weaponCatalog.find((weapon) => weapon.weaponId === weaponId);
}

export function catalogFallbackWeapon(weaponId: string) {
  return fallbackWeaponCatalog.find((weapon) => weapon.weaponId === weaponId);
}

export function catalogSummon(summonId: string) {
  return summonCatalog.find((summon) => summon.summonId === summonId);
}

export async function loadCalculatorCatalogs() {
  let lastError;
  for (const delayMs of CATALOG_LOAD_RETRY_DELAYS_MS) {
    if (delayMs > 0) await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    try {
      const [jobResponse, characterResponse, weaponResponse, fallbackWeaponResponse, summonResponse] =
        await Promise.all([
          fetch("/api/catalog/jobs"),
          fetch("/api/catalog/characters"),
          fetch("/api/catalog/weapons"),
          fetch("/api/catalog/job-fallback-weapons"),
          fetch("/api/catalog/summons"),
        ]);
      if (
        !jobResponse.ok ||
        !characterResponse.ok ||
        !weaponResponse.ok ||
        !fallbackWeaponResponse.ok ||
        !summonResponse.ok
      ) {
        throw new Error("編成カタログを読み込めませんでした");
      }
      const [jobs, characters, weapons, fallbackWeapons, summons] = await Promise.all([
        jobResponse.json(),
        characterResponse.json(),
        weaponResponse.json(),
        fallbackWeaponResponse.json(),
        summonResponse.json(),
      ]);
      const catalogs = [
        jobs.jobs,
        characters.characters,
        weapons.weapons,
        fallbackWeapons.weapons,
        summons.summons,
      ];
      if (catalogs.some((catalog) => !Array.isArray(catalog) || catalog.length === 0)) {
        throw new Error("編成カタログが空です");
      }
      [jobCatalog, characterCatalog, weaponCatalog, fallbackWeaponCatalog, summonCatalog] = catalogs;
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("編成カタログを読み込めませんでした");
}
