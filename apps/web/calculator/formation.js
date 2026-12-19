import { useSyncExternalStore } from "react";
import { DEFAULT_CALCULATOR_DECK } from "./calculator-default-deck.js";
import {
  createEquipmentUncapStages,
  maximumLevelForUncap,
  maximumSkillLevelForUncap,
} from "../../../packages/calculator/deck/equipment-uncap.js";
import { weaponAwakeningStatBonus } from "../../../packages/calculator/weapon/weapon-awakening-stats.js";
import {
  calculateEquipmentLevelStats,
  calculateEquipmentSelectionDefaultStats,
} from "../../../packages/calculator/deck/equipment-level-stats.js";
import { rebaseProtagonistForSummonChange } from "../../../packages/calculator/protagonist/summon-stat-contribution.js";
/** @type {Record<string, {name:string, className:string}>} */
export const elementMeta = {
  0: { name: "属性可変", className: "unknown" },
  1: { name: "火", className: "fire" },
  2: { name: "水", className: "water" },
  3: { name: "土", className: "earth" },
  4: { name: "風", className: "wind" },
  5: { name: "光", className: "light" },
  6: { name: "闇", className: "dark" },
};
/** @type {Record<string, string>} */
export const weaponKindSymbols = {
  1: "⚔",
  2: "⌁",
  3: "♜",
  4: "⌁",
  5: "✣",
  6: "⌖",
  7: "◈",
  8: "✧",
  9: "♩",
  10: "◒",
};
/** @type {Record<string, string>} */
export const rarityLabels = { 1: "N", 2: "R", 3: "SR", 4: "SSR" };
export const equipmentPlusBonus = { maximum: 99, attackPerMark: 5, hpPerMark: 1 };
export const characterPlusBonus = { maximum: 99, attackPerMark: 3, hpPerMark: 1 };

// React reads immutable snapshots. Each editor applies its change to a fresh copy,
// including any stat updates received since the dialog opened.
const listeners = new Set();
/** @typedef {import('@/payload').Payload} Payload */
/** @type {{deck: import('../../../packages/calculator/types/types.js').CalculatorDeckConfig, support: Payload|null, dialog: Payload|null, catalogs: (Record<string,Payload[]> & {job:import("../../../packages/calculator/catalog/jobCatalogView.js").SelectableJobCatalogEntry[]})|null, stats: Payload[], battleHp: Payload[], actions?: Payload, completed?: string[], completion?: {totals: Record<string, number>, inactiveConditionalEffects: Payload[]}, memorial?: Payload, crew?: Record<string,boolean>}} */
let snapshot = {
  deck: DEFAULT_CALCULATOR_DECK,
  support: null,
  catalogs: null,
  dialog: null,
  stats: [],
  battleHp: [],
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const currentFormation = () => snapshot;
export const useFormation = () => useSyncExternalStore(subscribe, currentFormation, currentFormation);
export function publish(patch) {
  snapshot = { ...snapshot, ...patch };
  for (const fn of listeners) fn();
}
export function readDeckConfig() {
  return structuredClone(snapshot.deck);
}
export function writeDeckConfig(config) {
  const next = structuredClone(config);
  next.characters.sort((a, b) => a.slot - b.slot);
  next.weapons.sort((a, b) => a.slot - b.slot);
  const order = { main: 0, grid: 1, sub: 2 };
  next.summons.sort((a, b) => order[a.position] - order[b.position] || a.slot - b.slot);
  publish({ deck: next });
}
export function editDeck(edit) {
  const config = readDeckConfig();
  edit(config);
  writeDeckConfig(config);
  snapshot.actions.calculate();
}
export function openEditor(kind, slot, position) {
  publish({ dialog: { kind, slot, position } });
}
export function closeEditor() {
  publish({ dialog: null });
}
export function editEquipment(target, patch) {
  editDeck((config) => {
    const { slot, position } = target;
    const previous = position ? config.summons.map((entry) => ({ ...entry })) : null;
    const item = position ? summonForSlot(config, position, slot) : weaponForSlot(config, slot);
    const master = position
      ? snapshot.actions.catalogSummon(item.summonId)
      : snapshot.actions.catalogWeapon(item.weaponId);
    if (patch.plusMark !== undefined) updateEquipmentPlusMark(item, patch.plusMark);
    Object.assign(item, patch);
    if (position) {
      if (patch.level !== undefined) applyCatalogSummonLevelStats(item, master);
      rebaseProtagonistForSummonChange(config, previous);
    } else {
      normalizeWeapon(item, master);
      applyCatalogWeaponLevelStats(item, master);
    }
  });
}
export function normalizeWeapon(weapon, master) {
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
    weapon.skillLevel = Math.min(
      weapon.skillLevel ?? master?.selectionDefaults?.skillLevel ?? skillMax,
      skillMax,
    );
  return { stages, max, skillMax };
}
function updateEquipmentPlusMark(equipment, nextPlusMark) {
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

export function weaponForSlot(config, slot) {
  if (slot === 1) return config.weapons.find((weapon) => weapon.position === "main");
  return config.weapons.find((weapon) => weapon.position === "grid" && weapon.slot === slot);
}

export function applyCatalogWeaponLevelStats(weapon, master) {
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

export function summonForSlot(config, position, slot) {
  return config.summons.find((summon) => summon.position === position && summon.slot === slot);
}

export function summonSlotLabel(position, slot) {
  if (position === "main") return "メイン召喚石";
  if (position === "sub") return `サブ加護 ${slot}`;
  return `召喚石 ${slot}`;
}

export function applyCatalogSummonLevelStats(summon, master) {
  if (!master?.levelStats || summon.level == null) return false;
  const point = master.levelStats.points.find((candidate) => candidate.level === summon.level);
  if (!point) return false;
  const stats = calculateEquipmentLevelStats(master.levelStats, summon.level, summon.plusMark ?? 0, {
    attack: equipmentPlusBonus.attackPerMark,
    hp: equipmentPlusBonus.hpPerMark,
  });
  summon.uncapLevel = point.uncapLevel;
  summon.attackOverride = stats.attack;
  summon.hpOverride = stats.hp;
  return true;
}
