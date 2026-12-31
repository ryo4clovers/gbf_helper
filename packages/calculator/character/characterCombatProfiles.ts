import type { DeckSnapshot } from "../types/index.js";

// Only these characters have a normal-attack model. Display stat availability is independent.
export const CHARACTER_COMBAT_PROFILES: Record<string, { weaponKinds: string[]; characterType: string; race?: string; isPrimal?: boolean; source: string }> = {
  "3040288000": { characterType: "特殊", race: "ドラフ", weaponKinds: ["3", "7"], source: "https://gbf.wiki/Anila_(Summer)" },
  "3040261000": { characterType: "特殊", race: "星晶獣", weaponKinds: ["3", "5"], isPrimal: true, source: "https://gbf.wiki/Grimnir_(Valentine)" },
  "3040335000": { characterType: "攻撃", race: "ドラフ", weaponKinds: ["10"], source: "https://gbf.wiki/Narmaya_(Grand)" },
  "3040456000": { characterType: "攻撃", race: "エルーン", weaponKinds: ["6", "8"], source: "https://gbf.wiki/Ilsa_(Yukata)" },
  "3040512000": { characterType: "攻撃", weaponKinds: ["4"], source: "https://gbf.wiki/Cidala_(Valentine)" },
  "3040611000": { characterType: "攻撃", race: "星晶獣", isPrimal: true, weaponKinds: ["4"], source: "https://gbf.wiki/Sariel" },
};

export function mariachiHarp(deck?: DeckSnapshot) {
  if (deck?.protagonist.job?.masterId !== "180401") return false;
  const main = deck.weapons.find(w => w.position === "main");
  const second = deck.weapons.find(w => w.position === "grid" && w.slot === 2);
  return main?.weaponKindCode === "9" && second?.weaponKindCode === "9" &&
    !!main.elementCode && main.elementCode === second.elementCode;
}

export function characterWeaponTraits(masterId: string, deck?: DeckSnapshot) {
  const profile = CHARACTER_COMBAT_PROFILES[masterId];
  const kinds = profile?.weaponKinds ?? [];
  const weaponKinds = mariachiHarp(deck) && !kinds.includes("9") ? [...kinds, "9"] : kinds;
  return { characterType: profile?.characterType, race: profile?.race, weaponKinds, isPrimal: profile?.isPrimal ?? false };
}
