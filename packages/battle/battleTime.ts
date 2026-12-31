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

// Wind trials, 2026-12-30. Time from a cast response to the next action response,
// rounded to hundredths. Bundled automatic effects have no separate observation.
const castMedians = new Map<string, number>([
  ["class4-spartan:fixed:1", 1.98], // ファランクスIII＋
  ["15", 1.93], // レイジIII
  ["41", 1.97], // 捨身の型II
  ["222311", 2.96], ["222331", 1.83], // 水着アニラ
  ["220161", 2.33], ["220181", 4.88], // グリームニル（バレンタイン）
  ["225941", 1.54], ["225971", 1.65], // ナルメア（リミテッド）
]);

const numericDefaults = { ability: 2.3, automaticAbility: 1, sa: 1, da: 1.5, ta: 2, charge: 4, enemy: 1, specialExtra: 2.56 };
export const defaultActionSeconds = { ...numericDefaults, useCastMedians: true };
export const actionKeys = Object.keys(numericDefaults) as (keyof typeof numericDefaults)[];
// Original sessions used one duration for all abilities and one for all enemy actions.
export type ActionSeconds = Pick<typeof numericDefaults, "ability" | "sa" | "da" | "ta" | "charge" | "enemy">
  & { automaticAbility?: number; specialExtra?: number; useCastMedians?: boolean };

export function castSeconds(timing: ActionSeconds, id?: string) {
  return (timing.useCastMedians && id ? castMedians.get(id) : undefined) ?? timing.ability;
}

export function validActionSeconds(values: unknown): values is ActionSeconds {
  if (!values || typeof values !== "object" || Array.isArray(values)) return false;
  const { useCastMedians } = values as ActionSeconds;
  if (useCastMedians !== undefined && typeof useCastMedians !== "boolean") return false;
  return actionKeys.every(key => {
    const seconds = (values as ActionSeconds)[key];
    if (seconds === undefined) return key === "automaticAbility" || key === "specialExtra";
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
