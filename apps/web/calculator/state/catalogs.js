
export let jobCatalog = [],
  characterCatalog = [],
  weaponCatalog = [],
  fallbackWeaponCatalog = [],
  summonCatalog = [];

const CATALOG_LOAD_RETRY_DELAYS_MS = [0, 250, 750];

export function catalogJob(jobId) {
  return jobCatalog.find((job) => job.jobId === jobId);
}

export function catalogCharacter(characterId) {
  return (
    characterCatalog.find((character) => character.characterId === characterId) ??
    characterCatalog.find((character) => character.masterId === characterId && (character.styleId ?? 1) === 1)
  );
}

export function catalogWeapon(weaponId) {
  return weaponCatalog.find((weapon) => weapon.weaponId === weaponId);
}

export function catalogFallbackWeapon(weaponId) {
  return fallbackWeaponCatalog.find((weapon) => weapon.weaponId === weaponId);
}

export function catalogSummon(summonId) {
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
