export const ATHENA = "2040021000";

// Off-element grid Athena started at 9 remaining turns in the wind party.
export function athenaReady(slot: string, turn: number, ready: Record<string, number> = {}) {
  const first = slot.startsWith("deck:grid:") ? 10 : 1;
  const summoned = Object.values(ready).includes(turn + 9);
  return Math.max(ready[slot] ?? first, summoned ? turn + 1 : turn);
}
