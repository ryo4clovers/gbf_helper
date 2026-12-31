import catalog from "../../../data/catalog/character-full-auto.v1.json";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { windAbilities, type WindAbilityId } from "@gbf/calculator/character/windAbilities.js";

type Observed = { actionId?: string; iconType: string; fullAutoSettingFlag: boolean };
const entries: Record<string, Record<string, Observed>> = catalog.entries;
export const ilsaNames = ["ウォー・エターナル", "ウェイジズ・オブ・シン", "ディヴァ・サタニカ"];
export const autoOrder = ["強化", "弱体", "ダメージ"] as const;
export type AutoCategory = typeof autoOrder[number];
export type AutoSlot = {
  key: string;
  index: number;
  name: string;
  category?: AutoCategory;
  configurable: boolean;
  supported: boolean;
};
const categories: Record<string, AutoCategory> = { "1": "ダメージ", "3": "強化", "4": "弱体" };

export function characterAutoSlots(id: string, style = 1): AutoSlot[] {
  const model = resolveCharacterModelId(id) + (style === 2 ? ":2" : "");
  if (!Object.hasOwn(entries, model)) return [];
  return Object.entries(entries[model]).map(([number, row]) => {
    const index = Number(number) - 1;
    const wind = row.actionId && windAbilities[row.actionId as WindAbilityId];
    const name = model === "3040456000" ? ilsaNames[index]
      : wind && wind.owner === model && wind.number === index + 1 ? wind.name
      : model === "3040021000" && number === "3" ? windAbilities.espoir.name : undefined;
    return {
      key: model + "/" + number, index, name: name ?? number + "アビリティ",
      category: categories[row.iconType], configurable: row.fullAutoSettingFlag, supported: !!name,
    };
  });
}

// A preference belongs to an ability, not the current front-line position or the public master.
const prefix = "gbf-helper-full-auto-v1/";
const temporary = new Map<string, boolean>();
export function autoEnabled(slot: AutoSlot) {
  if (!slot.configurable) return false;
  if (temporary.has(slot.key)) return temporary.get(slot.key)!;
  try { return window.localStorage.getItem(prefix + slot.key) !== "off"; }
  catch { return true; }
}
export function setAutoEnabled(slot: AutoSlot, enabled: boolean) {
  if (!slot.configurable) return;
  try {
    if (enabled) window.localStorage.removeItem(prefix + slot.key);
    else window.localStorage.setItem(prefix + slot.key, "off");
    temporary.delete(slot.key);
  } catch {
    temporary.set(slot.key, enabled);
  }
  window.dispatchEvent(new window.Event("gbf-auto-change"));
}
export function subscribeAuto(listener: () => void) {
  window.addEventListener("gbf-auto-change", listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener("gbf-auto-change", listener);
    window.removeEventListener("storage", listener);
  };
}
