import catalog from "../../../data/catalog/character-lb-layouts.v1.json";
import { lookupCharacterLbLayout } from "@gbf/calculator/character/characterLbSlots.js";
export type { CharacterLBLayout } from "@gbf/calculator/character/characterLbSlots.js";

export function characterLBLayout(masterId?: string) {
  return lookupCharacterLbLayout(catalog, masterId);
}
