import { loadIncrementalWeaponCatalog } from "./weaponCatalog.js";
import { loadWeaponAwakeningOptions, type weaponAwakeningOptions } from "./weaponAwakening.js";

export interface SelectableWeaponCatalogEntry {
  weaponId: string;
  imageUrl: string;
  name: string;
  nameEn?: string;
  elementCode: string;
  weaponKindCode: string;
  rarityCode: string;
  seriesId?: string;
  awakening?: ReturnType<typeof weaponAwakeningOptions>;
  selectionDefaults?: {
    level?: number;
    uncapLevel?: number;
    skillLevel?: number;
    attack?: number;
    hp?: number;
  };
  levelStats?: {
    maximumLevel: number;
    points: Array<{ level: number; attack: number; hp: number }>;
  };
  uncaps?: {
    minimum: number;
    base: number;
    maximum: number;
    reduced: number;
    verificationStatus: "検証済み" | "下書き";
    source: string;
  };
  skillLevelCap?: {
    maximum: number;
    verificationStatus: "検証済み" | "下書き";
    source: string;
  };
  verificationStatus: "検証済み" | "下書き";
  skills: Array<{
    skillId?: string;
    name: string;
    description: string;
    verificationStatus: "検証済み" | "下書き";
  }>;
}

export interface SelectableWeaponCatalog {
  schemaVersion: 1;
  weapons: SelectableWeaponCatalogEntry[];
}

/** Browser-safe view model. It contains master data only, never inventory data. */
export function createSelectableWeaponCatalog(): SelectableWeaponCatalog {
  const catalog = loadIncrementalWeaponCatalog();
  const awakenings = loadWeaponAwakeningOptions();
  const weapons = [...catalog.weapons.values()]
    .map((weapon): SelectableWeaponCatalogEntry => ({
      weaponId: weapon.weaponId,
      imageUrl: `/images/weapon/${weapon.weaponId}.jpg`,
      name: weapon.name,
      ...(weapon.nameEn ? { nameEn: weapon.nameEn } : {}),
      elementCode: weapon.elementCode,
      weaponKindCode: weapon.weaponKindCode,
      rarityCode: weapon.rarityCode,
      seriesId: weapon.seriesId,
      ...(awakenings.has(weapon.weaponId) ? { awakening: awakenings.get(weapon.weaponId) } : {}),
      selectionDefaults: weapon.selectionDefaults,
      levelStats: weapon.levelStats,
      uncaps: weapon.uncaps,
      skillLevelCap: weapon.skillLevelCap,
      verificationStatus: weapon.verificationStatus,
      skills: [...weapon.skillSlots.flatMap(slot => slot.upgrade ? [slot, slot.upgrade] : [slot]).flatMap((slot) => {
        const skill = catalog.skills.get(slot.skillId);
        return skill === undefined
          ? []
          : [
              {
                skillId: skill.skillId,
                name: "level" in slot ? skill.name + "（Lv" + slot.level + "で変化）" : skill.name,
                description: skill.description,
                verificationStatus: skill.verificationStatus,
              },
            ];
      }), ...(weapon.listedSkills ?? []).map((skill) => ({
        name: skill.name,
        description: skill.description,
        verificationStatus: "下書き" as const,
      }))],
    }))
    .sort((left, right) => left.name.localeCompare(right.name, "ja"));
  return { schemaVersion: 1, weapons };
}
