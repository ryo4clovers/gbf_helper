import type { DeckSummon } from "../types/summon.js";

export const TRIPLE_ZERO = "2040425000";

// Only this main aura guarantees all twelve wings at battle start.
export function tripleZeroMain(id: string | undefined, slot: string, uncapLevel?: number, level?: number) {
  return id === TRIPLE_ZERO && slot === "deck:main:1" &&
    (uncapLevel === undefined ? (level ?? 0) > 100 : uncapLevel === 4);
}

export function hasTwelveWings(summons: DeckSummon[], lost?: boolean, defeated?: readonly number[]) {
  return !lost && !defeated?.includes(0) && summons.some(s =>
    tripleZeroMain(s.masterId, `deck:${s.position}:${s.slot}`, s.uncapLevel, s.level));
}
