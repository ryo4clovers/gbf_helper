import { CHARACTER_STAT_PROFILES } from "@gbf/calculator/character/characterDisplayedStats.js";
import type { Payload } from "@gbf/ui/payload";
import { readDeckConfig, writeDeckConfig, applyCatalogWeaponLevelStats, setSupportSummon } from "../formation";
import { reconcileAbilitySelection } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "@gbf/calculator/protagonist/protagonistDisplayedStats.js";
import { createEquipmentUncapStages, maximumSkillLevelForUncap } from "@gbf/calculator/deck/equipmentUncap.js";
import { rebaseProtagonistForSummonChange } from "@gbf/calculator/protagonist/summonStatContribution.js";
import { normalizeJobGrowthLevels } from "@gbf/calculator/protagonist/jobGrowthConfig.js";
import { normalizeFormation } from "./equipment.js";
import { setPersistenceStatus } from "../services/persistence.js";

export function createSelectionActions(calculate: () => void) {
  function selectJob(job: import("@gbf/calculator/catalog/jobCatalogView.js").SelectableJobCatalogEntry) {
    const config = readDeckConfig();
    if (config.protagonist.jobId !== job.jobId) {
      delete config.protagonist.attackLimitBonusLevel;
      delete config.protagonist.hpLimitBonusLevel;
      delete config.protagonist.hp2LimitBonusLevel;
      for (const { fieldKey } of PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS) {
        delete config.protagonist[fieldKey];
      }
      for (const { fieldKey } of PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS) {
        delete config.protagonist[fieldKey];
      }
      for (const { fieldKey } of PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS) {
        delete config.protagonist[fieldKey];
      }
      for (const { fieldKey } of PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS) {
        delete config.protagonist[fieldKey];
      }
      for (const { fieldKey } of PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS) {
        delete config.protagonist[fieldKey];
      }
      delete config.protagonist.otherLimitBonusLevels;
      delete config.protagonist.jobLevel;
      delete config.protagonist.masterLevel;
      delete config.protagonist.perfectionProofLevel;
      delete config.protagonist.baseDoubleAttackRate;
      delete config.protagonist.baseTripleAttackRate;
    }
    config.protagonist.jobId = job.jobId;
    config.protagonist.jobNameHint = job.name;
    normalizeJobGrowthLevels(config.protagonist, job);
    const reconciled = reconcileAbilitySelection(config.protagonist, job.abilities);
    config.protagonist.abilityIds = reconciled.selected;
    if (reconciled.removed.length) setPersistenceStatus("ジョブ変更で装備できなくなったアビリティを外しました");
    writeDeckConfig(config);
    normalizeFormation();

    void calculate();
  }

  function selectCharacter(master: Payload, editingCharacterSlot: number) {
    if (editingCharacterSlot == null) return;
    const config = readDeckConfig();
    config.characters = config.characters.filter((character) => character.slot !== editingCharacterSlot);
    config.characters.push({
      slot: editingCharacterSlot,
      position: editingCharacterSlot <= 3 ? "front" : "back",
      characterId: master.characterId,
      nameHint: master.name,
      elementCode: master.elementCode,
      level: 80,
      displayedStatMode:
        Object.hasOwn(CHARACTER_STAT_PROFILES, master.masterId) && !master.styleId
          ? "auto"
          : "manual",
      plusMark: 0,
    });
    writeDeckConfig(config);

    void calculate();
  }

  function removeSelectedCharacter(editingCharacterSlot: number) {
    if (editingCharacterSlot == null) return;
    const config = readDeckConfig();
    config.characters = config.characters.filter((character) => character.slot !== editingCharacterSlot);
    writeDeckConfig(config);

    void calculate();
  }

  function selectWeapon(master: Payload, editingWeaponSlot: number) {
    if (editingWeaponSlot == null) return;
    const config = readDeckConfig();
    config.weapons = config.weapons.filter((weapon) =>
      editingWeaponSlot === 1
        ? weapon.position !== "main" && weapon.slot !== 1
        : weapon.slot !== editingWeaponSlot,
    );
    const uncapStages = createEquipmentUncapStages(master.uncaps, master.rarityCode, master.levelStats);
    const uncapLevel = master.selectionDefaults?.uncapLevel ?? uncapStages.at(-1)?.uncapLevel;
    const maximumSkillLevel = maximumSkillLevelForUncap(uncapLevel, master.skillLevelCap?.maximum);
    config.weapons.push({
      slot: editingWeaponSlot,
      position: editingWeaponSlot === 1 ? "main" : "grid",
      weaponId: master.weaponId,
      nameHint: master.name,
      level: master.levelStats?.maximumLevel ?? master.selectionDefaults?.level,
      uncapLevel,
      skillLevel: master.skills.length
        ? Math.min(master.selectionDefaults?.skillLevel ?? maximumSkillLevel ?? 15, maximumSkillLevel ?? 99)
        : undefined,
      plusMark: 0,
      attackOverride: master.selectionDefaults?.attack,
      hpOverride: master.selectionDefaults?.hp,
    });
    applyCatalogWeaponLevelStats(config.weapons.at(-1)!, master);
    writeDeckConfig(config);
    normalizeFormation();

    void calculate();
  }

  function removeSelectedWeapon(editingWeaponSlot: number) {
    if (editingWeaponSlot == null) return;
    const config = readDeckConfig();
    config.weapons = config.weapons.filter((weapon) =>
      editingWeaponSlot === 1 ? weapon.position !== "main" : weapon.slot !== editingWeaponSlot,
    );
    writeDeckConfig(config);
    normalizeFormation();

    void calculate();
  }

  function selectSummon(
    master: Payload,
    editingSummonSlot: { slot: number; position: "support" | "grid" | "sub" | "main" },
  ) {
    if (editingSummonSlot == null) return;
    if (editingSummonSlot.position === "support") {
      if (!master.supportSelectable) return;
      setSupportSummon({ summonId: master.summonId, nameHint: master.name });

      void calculate();
      return;
    }
    const { position, slot } = editingSummonSlot;
    const config = readDeckConfig();
    const previousSummons = [...config.summons];
    config.summons = config.summons.filter((summon) =>
      position === "main" ? summon.position !== "main" : summon.position !== position || summon.slot !== slot,
    );
    config.summons.push({
      slot,
      position,
      summonId: master.summonId,
      nameHint: master.name,
      level: master.selectionDefaults?.level,
      uncapLevel: master.selectionDefaults?.uncapLevel,
      ...(master.selectionDefaults?.uncapLevel === 6 ? { transcendenceStage: 5 } : {}),
      plusMark: master.selectionDefaults?.plusMark ?? 0,
      attackOverride: master.selectionDefaults?.attack,
      hpOverride: master.selectionDefaults?.hp,
    });
    rebaseProtagonistForSummonChange(config, previousSummons);
    writeDeckConfig(config);

    void calculate();
  }

  function removeSelectedSummon(editingSummonSlot: {
    slot: number;
    position: "support" | "grid" | "sub" | "main";
  }) {
    if (editingSummonSlot == null) return;
    if (editingSummonSlot.position === "support") {
      setSupportSummon();

      void calculate();
      return;
    }
    const { position, slot } = editingSummonSlot;
    if (position === "main") return;
    const config = readDeckConfig();
    const previousSummons = [...config.summons];
    config.summons = config.summons.filter((summon) => summon.position !== position || summon.slot !== slot);
    rebaseProtagonistForSummonChange(config, previousSummons);
    writeDeckConfig(config);

    void calculate();
  }

  return {
    job: selectJob,
    weapon: (item: Payload, { slot }: { slot: number }) =>
      item ? selectWeapon(item, slot) : removeSelectedWeapon(slot),
    character: (item: Payload, { slot }: { slot: number }) =>
      item ? selectCharacter(item, slot) : removeSelectedCharacter(slot),
    summon: (item: Payload, target: { slot: number; position: "support" | "grid" | "main" | "sub" }) =>
      item ? selectSummon(item, target) : removeSelectedSummon(target),
  };
}
