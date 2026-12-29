import { z } from "zod";
import { addSeconds } from "./battleTime.js";

// Estimated from Old and Used Lignoid battle responses, 2026-12-28.
// Keep the unrounded damage total. The reported gauge is rounded only for display.
const lignoid = { normal: 7_800_000, overdrive: 7_150_000, breakSeconds: 60 };
export const modeBarSchema = z.object({
  mode: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  points: z.number().finite().nonnegative(),
  remainingSeconds: z.number().finite().min(0).max(lignoid.breakSeconds),
  suppression: z.number().finite().min(0).max(100),
}).strict().refine(b => b.mode === 3
  ? b.points === 0 && b.remainingSeconds > 0
  : b.remainingSeconds === 0 && b.points <= (b.mode === 1 ? lignoid.normal : lignoid.overdrive));

export type ModeBar = z.infer<typeof modeBarSchema>;
export const modeNames = { 1: "通常", 2: "オーバードライブ", 3: "ブレイク" };

export function initialModeBar(enemy: { name?: string; hasModeGauge?: boolean }, suppression = 0): ModeBar | undefined {
  const name = enemy.name?.normalize("NFKC").trim();
  if (enemy.hasModeGauge === false || (name !== "オールド・木人" && name !== "ユーズド・木人")) return;
  return { mode: 1, points: 0, remainingSeconds: 0, suppression };
}

export function modePercent(bar: ModeBar) {
  if (bar.mode === 3) return 0;
  return bar.mode === 1 ? Math.ceil(bar.points * 100 / lignoid.normal)
    : Math.floor(bar.points * 100 / lignoid.overdrive);
}

// The whole attack phase uses the same mode, even if the threshold was crossed mid-TA.
export function addModeDamage(bar: ModeBar, amount: number, slot: number, reduction = 0, allySuppression = 0) {
  if (bar.mode === 3) return;
  const suppression = slot === 0 ? bar.suppression : allySuppression;
  // Accumulate in hundredths to keep integer percentage modifiers exact across hits.
  const points = Math.round(bar.points * 100);
  if (bar.mode === 1) {
    bar.points = Math.min(lignoid.normal, (points + amount * (100 - suppression)) / 100);
  } else {
    bar.points = Math.max(0, (points - amount * (100 + suppression + reduction)) / 100);
  }
}

export function finishModePhase(bar: ModeBar, seconds: number) {
  if (bar.mode === 1 && bar.points >= lignoid.normal) {
    bar.mode = 2;
    bar.points = lignoid.overdrive;
  } else if (bar.mode === 2 && bar.points <= 0) {
    bar.mode = 3;
    bar.remainingSeconds = lignoid.breakSeconds;
  } else if (bar.mode === 3 && seconds > 0) {
    bar.remainingSeconds = Math.max(0, addSeconds(bar.remainingSeconds, -seconds));
    if (bar.remainingSeconds === 0) bar.mode = 1;
  }
}
