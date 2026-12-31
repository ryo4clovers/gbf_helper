import type { DeckSnapshot } from "../types/index.js";

export function panaceaPair(main?: string, second?: string) {
  if (main === "5" && second === "5") return "healing";
  if (main === "3" && second === "3") return "purging";
  if ((main === "5" && second === "3") || (main === "3" && second === "5")) return "aiding";
}

export function panaceaAura(deck: DeckSnapshot) {
  if (deck.protagonist.job?.masterId !== "120401") return;
  const main = deck.weapons.find(w => w.position === "main");
  const second = deck.weapons.find(w => w.slot === 2 && w.position === "grid");
  if (!second || second.elementCode !== deck.protagonist.elementCode) return;
  return panaceaPair(main?.weaponKindCode, second.weaponKindCode);
}
