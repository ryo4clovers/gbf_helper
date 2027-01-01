export const ATHENA = "2040021000";
export const THE_SUN = "2040321000";
export { TRIPLE_ZERO, tripleZeroMain } from "@gbf/calculator/summon/tripleZero.js";

// The Sun's call covers formation positions, not the first N fire allies.
export function sunPositions(uncapLevel?: number, level?: number) {
  return (uncapLevel !== undefined ? uncapLevel >= 4 : (level ?? 0) > 100) ? 3 : 2;
}

// The legacy turn+9 entry also locks other summons on the call turn.
// For Triple Zero its presence permanently marks the first call as spent.
export function summonReady(slot: string, turn: number, ready: Record<string, number> = {},
  sunCount = 0, fireMain = false) {
  const initialWait = sunCount ? Math.max(0, (sunCount === 3 ? 3 : 5) - (fireMain ? 3 : 0)) : 9;
  const first = slot.startsWith("deck:grid:") ? 1 + initialWait : 1;
  const summoned = Object.values(ready).includes(turn + 9);
  return Math.max(ready[slot] ?? first, summoned ? turn + 1 : turn);
}
