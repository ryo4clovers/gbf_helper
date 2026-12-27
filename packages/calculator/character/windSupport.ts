import type { DeckSnapshot } from "../types/index.js";

export const ANILA = "3040288000";
export const GRIMNIR = "3040261000";
export const NARMAYA = "3040335000";
export const windActors = { [ANILA]: "anila", [GRIMNIR]: "grimnir", [NARMAYA]: "narmaya" } as const;
export type WindActor = typeof windActors[keyof typeof windActors];

export function windSupport(deck: DeckSnapshot, element: string | undefined, defeated: number[] = [], debuffed = false) {
  if (element !== "4") return;
  const present = (id: string) => deck.characters.some(c => c.masterId === id && c.position === "front"
    && (c.level ?? 0) >= 80 && !defeated.includes(c.slot));
  const anila = present(ANILA), narmaya = present(NARMAYA);
  if (!anila && !narmaya) return;
  // 38380 / 38381 and 38840. Each recipient switches between attack and defense independently.
  return {
    tripleEcho: anila ? 10 : 0, attack: anila && !debuffed ? 10 : 0, defense: anila && debuffed ? 30 : 0,
    criticalEcho: narmaya ? 10 : 0, criticalCap: narmaya ? 3 : 0,
  };
}
