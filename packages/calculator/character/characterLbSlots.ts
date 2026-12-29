import { extraLbKey } from "./characterLbEffects.js";
import type { CharacterLimitBonuses, DeckCharacter } from "../types/character.js";

export type CharacterLbSlot = { name: string; icon: number; small?: boolean; values?: number[] };
export type CharacterLBLayout = (CharacterLbSlot | null)[];
export type CharacterLbCatalog = {
  types: Record<string, CharacterLbSlot>;
  layouts: Record<string, (number | string)[]>;
};

export function lookupCharacterLbLayout(catalog: CharacterLbCatalog, masterId?: string): CharacterLBLayout | undefined {
  if (!masterId || !Object.hasOwn(catalog.layouts, masterId)) return;
  return catalog.layouts[masterId].map(key => key === 0 ? null
    : key === "capSmall" ? { ...catalog.types[key], small: true } : catalog.types[key]);
}

// Keep each roll separate. The same label can occur several times on one board.
const fields = {
  防御力: "defenseLevels", 弱体耐性: "debuffResistanceLevel", オーバードライブ抑制: "overdriveSuppressionLevel",
  奥義ゲージ上昇量: "chargeGaugeLevel", 奥義ダメージ: "chargeDamageLevel",
  奥義ダメージ上限: "chargeCapLevel", アビリティダメージ: "abilityDamageLevel",
  アビリティダメージ上限: "abilityCapLevels", クリティカル確率: "criticalLevels",
  渾身: "staminaLevel", 背水: "enmityLevel", 対オーバードライブ時攻撃: "overdriveAttackLevel",
  ダブルアタック確率: "doubleAttackLevels", トリプルアタック確率: "tripleAttackLevels",
} as const satisfies Record<string, keyof CharacterLimitBonuses>;

export function elementalLbKind(name: string) {
  if (/^[火水土風光闇]?属性攻撃力$/.test(name)) return "attack";
  if (/^[火水土風光闇]属性軽減$/.test(name)) return "reduction";
}

export function characterLbField(name: string) {
  return Object.hasOwn(fields, name) ? fields[name as keyof typeof fields] : undefined;
}

export function flatLbTotal(layout: CharacterLBLayout, stars: number[], name: string) {
  return layout.reduce((sum, slot, i) => sum + (slot?.name === name ? slot.values?.[stars[i]] ?? 0 : 0), 0);
}

// Editors and imports both preserve duplicate nodes in board order.
export function orderedLbStars(layout: CharacterLBLayout, read: (name: string, occurrence: number, slot: CharacterLbSlot) => number) {
  const counts = new Map<string, number>();
  return layout.map(slot => {
    if (!slot) return 0;
    const index = counts.get(slot.name) ?? 0;
    counts.set(slot.name, index + 1);
    return read(slot.name, index, slot);
  });
}

export function initialLbStars(layout: CharacterLBLayout, lb: CharacterLimitBonuses) {
  if (lb.slotLevels) return layout.map((slot, i) => slot ? lb.slotLevels?.[i] ?? 0 : 0);
  let attackIndex = 0;
  return orderedLbStars(layout, (name, index, slot) => {
    const extra = extraLbKey(name, slot.small);
    if (extra) return lb.extraLevels?.[extra]?.[slot.small ? 0 : index] ?? 0;
    const kind = elementalLbKind(name);
    if (kind) {
      if (lb.elementalLevels) return lb.elementalLevels[name]?.[index] ?? 0;
      if (kind === "attack") return lb.elementAttackLevels?.[attackIndex++] ?? 0;
      return name === "土属性軽減" && index === 0 ? lb.earthReductionLevel ?? 0 : 0;
    }
    const field = characterLbField(name);
    if (!field) return 0;
    const value = field === "tripleAttackLevels" ? lb.tripleAttackLevels ?? lb.tripleAttackLevel : lb[field];
    return Array.isArray(value) ? value[index] ?? 0 : index === 0 ? value ?? 0 : 0;
  });
}

// Only project into the calculation snapshot. Saving a formation must not cache
// derived values, or a later edit to the same star could apply the bonus twice.
export function resolveCharacterLbSlots(layout: CharacterLBLayout | undefined, lb?: CharacterLimitBonuses): DeckCharacter["limitBonuses"] {
  const stars = lb?.slotLevels;
  if (!layout || !stars) return lb;
  const resolved: NonNullable<DeckCharacter["limitBonuses"]> = { ...lb };
  // Explicit totals can come from an older save with no per-slot allocation.
  resolved.attackFlatBonus ??= flatLbTotal(layout, stars, "攻撃力");
  resolved.hpFlatBonus ??= flatLbTotal(layout, stars, "HP");
  const elementalLevels: Record<string, number[]> = {};
  const extraLevels: NonNullable<CharacterLimitBonuses["extraLevels"]> = {};
  const groups = new Map<NonNullable<ReturnType<typeof characterLbField>>, number[]>();
  for (const [index, slot] of layout.entries()) {
    if (!slot) continue;
    const key = extraLbKey(slot.name, slot.small);
    if (key) {
      (extraLevels[key] ??= []).push(stars[index] ?? 0);
      continue;
    }
    if (elementalLbKind(slot.name)) {
      (elementalLevels[slot.name] ??= []).push(stars[index] ?? 0);
      continue;
    }
    const field = characterLbField(slot.name);
    if (!field) continue;
    const levels = groups.get(field) ?? [];
    levels.push(stars[index] ?? 0);
    groups.set(field, levels);
  }
  if (Object.keys(extraLevels).length) resolved.extraLevels = extraLevels;
  else delete resolved.extraLevels;
  if (Object.keys(elementalLevels).length) resolved.elementalLevels = elementalLevels;
  for (const [field, levels] of groups) {
    if (field === "defenseLevels" || field === "abilityCapLevels" || field === "criticalLevels"
        || field === "doubleAttackLevels" || field === "tripleAttackLevels") {
      resolved[field] = levels;
      if (field === "tripleAttackLevels") resolved.tripleAttackLevel = levels[0];
    } else {
      resolved[field] = levels[0];
      if (levels.length > 1) (resolved.repeatedLevels ??= {})[field] = levels;
    }
  }
  return resolved;
}
