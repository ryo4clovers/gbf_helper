import type { Payload } from "@gbf/ui/payload";
import type { CalculatorDeckConfig } from "@gbf/calculator/types/index.js";
import { useSyncExternalStore } from "react";
import { DEFAULT_CALCULATOR_DECK } from "./calculatorDefaultDeck.js";
import {
  createEquipmentUncapStages,
  maximumLevelForUncap,
  maximumSkillLevelForUncap,
} from "@gbf/calculator/deck/equipmentUncap.js";
import { weaponAwakeningStatBonus } from "@gbf/calculator/weapon/weaponAwakeningStats.js";
import {
  calculateEquipmentLevelStats,
  calculateEquipmentSelectionDefaultStats,
} from "@gbf/calculator/deck/equipmentLevelStats.js";
import { rebaseProtagonistForSummonChange } from "@gbf/calculator/protagonist/summonStatContribution.js";
import { legacySummonStage, summonLevelCaps, supportSummonLevels } from "@gbf/calculator/summon/supportSummonLevels.js";
import type { SelectableSummonCatalogEntry } from "@gbf/calculator/summon/summonCatalogView.js";
import { catalogSummon } from "./state/catalogs.js";
export const elementMeta: Record<string, { name: string; className: string }> = {
  0: { name: "属性可変", className: "unknown" },
  1: { name: "火", className: "fire" },
  2: { name: "水", className: "water" },
  3: { name: "土", className: "earth" },
  4: { name: "風", className: "wind" },
  5: { name: "光", className: "light" },
  6: { name: "闇", className: "dark" },
  7: { name: "無属性", className: "unknown" },
};
export const rarityLabels: Record<string, string> = { 1: "N", 2: "R", 3: "SR", 4: "SSR" };
export const equipmentPlusBonus = { maximum: 99, attackPerMark: 5, hpPerMark: 1 };
export const characterPlusBonus = { maximum: 99, attackPerMark: 3, hpPerMark: 1 };

// React reads immutable snapshots. Each editor applies its change to a fresh copy,
// including any stat updates received since the dialog opened.
const listeners = new Set<() => void>();
export type Formation = {
  deck: CalculatorDeckConfig;
  support: Payload | null;
  supportAura?: string;
  dialog: Payload | null;
  catalogs:
    | (Record<string, Payload[]> & {
        job: import("@gbf/calculator/catalog/jobCatalogView.js").SelectableJobCatalogEntry[];
        character: import("@gbf/calculator/character/characterCatalogView.js").SelectableCharacterCatalogEntry[];
      })
    | null;
  stats: Payload[];
  battleHp: Payload[];
  actions?: Payload;
  completed?: string[];
  completion?: { totals: Record<string, number>; inactiveConditionalEffects: Payload[] };
  memorial?: CalculatorDeckConfig["protagonist"]["memorialItems"];
  crew?: CalculatorDeckConfig["protagonist"]["crewSupport"];
  characterBonuses?: CalculatorDeckConfig["protagonist"]["characterBonuses"];
};
let snapshot: Formation = {
  deck: DEFAULT_CALCULATOR_DECK,
  support: null,
  catalogs: null,
  dialog: null,
  stats: [],
  battleHp: [],
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const currentFormation = () => snapshot;
export const useFormation = () => useSyncExternalStore(subscribe, currentFormation, currentFormation);
export function publish(patch: Partial<Formation>) {
  snapshot = { ...snapshot, ...patch };
  for (const fn of listeners) fn();
}
export function readDeckConfig() {
  return structuredClone(snapshot.deck);
}
export function writeDeckConfig(config: CalculatorDeckConfig) {
  const next = structuredClone(config);
  next.characters.sort((a, b) => a.slot - b.slot);
  next.weapons.sort((a, b) => a.slot - b.slot);
  const order = { main: 0, grid: 1, sub: 2 };
  next.summons.sort((a, b) => order[a.position] - order[b.position] || a.slot - b.slot);
  publish({ deck: next });
}
export function editDeck(edit: (config: Formation["deck"]) => void) {
  const config = readDeckConfig();
  edit(config);
  writeDeckConfig(config);
  snapshot.actions!.calculate();
}
export function openEditor(kind: string, slot?: number, position?: string) {
  publish({ dialog: { kind, slot, position } });
}
export function closeEditor() {
  publish({ dialog: null });
}
export function setSupportSummon(choice?: Payload) {
  const master = choice && catalogSummon(choice.summonId);
  const support = choice && master ? { summonId: choice.summonId, nameHint: choice.nameHint, ...supportSummonLevels(master, choice) } : choice ?? null;
  publish({ support, supportAura: undefined });
}
export function editEquipment(target: Payload | null, patch: Payload) {
  if (!target) return;
  if (target.position === "support") {
    if (!snapshot.support) return;
    setSupportSummon({ ...snapshot.support, ...patch });
    snapshot.actions!.calculate();
    return;
  }
  editDeck((config) => {
    const { slot, position } = target;
    const previous = position ? config.summons.map((entry) => ({ ...entry })) : null;
    const item = position ? summonForSlot(config, position, slot) : weaponForSlot(config, slot);
    if (!item) return;
    const master =
      "summonId" in item
        ? snapshot.actions!.catalogSummon(item.summonId)
        : snapshot.actions!.catalogWeapon(item.weaponId);
    if (patch.plusMark !== undefined) updateEquipmentPlusMark(item, patch.plusMark);
    Object.assign(item, patch);
    if (position) {
      if (patch.level !== undefined) applyCatalogSummonLevelStats(item, master);
      rebaseProtagonistForSummonChange(config, previous!);
    } else {
      normalizeWeapon(item, master);
      applyCatalogWeaponLevelStats(item, master);
    }
  });
}
export function normalizeWeapon(weapon: Payload, master?: Payload) {
  const stages = createEquipmentUncapStages(master?.uncaps, master?.rarityCode, master?.levelStats);
  const requested = weapon.uncapLevel ?? master?.selectionDefaults?.uncapLevel;
  const uncap = stages.find((stage) => stage.uncapLevel === requested) ?? stages.at(-1);
  if (uncap) weapon.uncapLevel = uncap.uncapLevel;
  const max = maximumLevelForUncap(stages, uncap?.uncapLevel) ?? master?.levelStats?.maximumLevel;
  if (max != null && (master?.levelStats || weapon.level != null))
    weapon.level = Math.min(weapon.level ?? max, max);
  const skillMax =
    maximumSkillLevelForUncap(uncap?.uncapLevel ?? requested, master?.skillLevelCap?.maximum) ??
    master?.skillLevelCap?.maximum ??
    20;
  if (master?.skills?.length || weapon.skillLevel != null)
    weapon.skillLevel = Math.min(weapon.skillLevel ?? master?.selectionDefaults?.skillLevel ?? skillMax, skillMax);
  return { stages, max, skillMax };
}
function updateEquipmentPlusMark(equipment: Payload, nextPlusMark: number) {
  const previousPlusMark = equipment.plusMark ?? 0;
  const difference = nextPlusMark - previousPlusMark;
  equipment.plusMark = nextPlusMark;
  if (equipment.attackOverride != null) {
    equipment.attackOverride += difference * equipmentPlusBonus.attackPerMark;
  }
  if (equipment.hpOverride != null) {
    equipment.hpOverride += difference * equipmentPlusBonus.hpPerMark;
  }
}

export function weaponForSlot(config: CalculatorDeckConfig, slot: number) {
  if (slot === 1) return config.weapons.find((weapon) => weapon.position === "main");
  return config.weapons.find((weapon) => weapon.position === "grid" && weapon.slot === slot);
}

export function applyCatalogWeaponLevelStats(weapon: Payload, master?: Payload) {
  if (!master || weapon.level == null) return false;
  const plusBonus = { attack: equipmentPlusBonus.attackPerMark, hp: equipmentPlusBonus.hpPerMark };
  let stats;
  if (master.levelStats) {
    const minimumLevel = master.levelStats.points[0]?.level;
    if (minimumLevel == null || weapon.level < minimumLevel || weapon.level > master.levelStats.maximumLevel)
      return false;
    stats = calculateEquipmentLevelStats(master.levelStats, weapon.level, weapon.plusMark ?? 0, plusBonus);
  } else {
    stats = calculateEquipmentSelectionDefaultStats(
      master.selectionDefaults,
      weapon.level,
      weapon.plusMark ?? 0,
      plusBonus,
    );
    if (!stats) return false;
  }
  const bonus = weaponAwakeningStatBonus(weapon, master.awakening);
  weapon.attackOverride = stats.attack + bonus.attack;
  weapon.hpOverride = stats.hp + bonus.hp;
  return true;
}

export function summonForSlot(config: CalculatorDeckConfig, position: string, slot: number) {
  return config.summons.find((summon) => summon.position === position && summon.slot === slot);
}

export function summonSlotLabel(position: string, slot: number) {
  if (position === "main") return "メイン召喚石";
  if (position === "sub") return `サブ加護 ${slot}`;
  return `召喚石 ${slot}`;
}

export function applyCatalogSummonLevelStats(summon: Payload, master?: SelectableSummonCatalogEntry) {
  if (!master?.levelStats || summon.level == null) return false;
  const uncap = summon.uncapLevel ?? summonLevelCaps(master).findIndex(max => max >= summon.level);
  if (uncap == null || uncap < 0 || summon.level < 1 || summon.level > master.levelStats.maximumLevel) return false;
  const stats = calculateEquipmentLevelStats(master.levelStats, summon.level, summon.plusMark ?? 0, {
    attack: equipmentPlusBonus.attackPerMark,
    hp: equipmentPlusBonus.hpPerMark,
  });
  summon.uncapLevel = uncap;
  if (uncap === 6) summon.transcendenceStage ??= legacySummonStage(summon.level);
  else delete summon.transcendenceStage;
  summon.attackOverride = stats.attack;
  summon.hpOverride = stats.hp;
  return true;
}
