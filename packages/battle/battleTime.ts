// Avoid floating-point residue at expiry boundaries when adding/subtracting fractional seconds.
export function addSeconds(seconds: number, offset: number) {
  return Math.round((seconds + offset) * 1e9) / 1e9;
}

export function validDuration(seconds: unknown): seconds is number {
  return typeof seconds === "number" && seconds > 0 && seconds <= 3600;
}

export function validDurations(values: unknown): values is number[] {
  return Array.isArray(values) && values.length <= 100 && values.every(validDuration);
}

// Editable estimates in seconds per animation, independent of hit count.
export const defaultActionSeconds = { ability: 1, sa: 1, da: 1.5, ta: 2, charge: 4, enemy: 1 };
export type ActionSeconds = typeof defaultActionSeconds;
export const actionKeys = Object.keys(defaultActionSeconds) as (keyof ActionSeconds)[];

export function validActionSeconds(values: unknown): values is ActionSeconds {
  if (!values || typeof values !== "object" || Array.isArray(values)) return false;
  return actionKeys.every(key => {
    const seconds = (values as ActionSeconds)[key];
    return Number.isFinite(seconds) && seconds >= 0 && seconds <= 60;
  });
}

export function turnSeconds(turn: number, base: number, durations?: number[]) {
  return durations?.[turn - 1] ?? base;
}

// Old saves only had a constant duration. Reconstruct their clock once, before any edits.
export function elapsedAtStart(state: { turn: number; elapsedSeconds?: number }, base: number) {
  return state.elapsedSeconds ?? addSeconds(0, (state.turn - 1) * base);
}
