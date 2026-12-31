import { z } from "zod";
import { addSeconds } from "./battleTime.js";

// Estimated from Old and Used Lignoid battle responses, 2026-12-28.
// Keep the unrounded damage total. The reported gauge is rounded only for display.
const lignoid = { normal: 7_800_000, overdrive: 7_150_000, breakSeconds: 60 };
export const modeBarSchema = z.object({
  mode: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  points: z.number().finite().nonnegative(),
  remainingSeconds: z.number().finite().min(0).max(lignoid.breakSeconds * 3),
  extended: z.literal(true).optional(),
  damageExtended: z.literal(true).optional(),
  breakKeep: z.literal(true).optional(),
  suppression: z.number().finite().min(0).max(100),
}).strict().refine(b => b.mode === 3
  ? b.points === 0 && b.remainingSeconds > 0 && b.remainingSeconds <= (b.extended && b.breakKeep ? 180 : 120)
  : !b.extended && !b.damageExtended && !b.breakKeep && b.remainingSeconds === 0 &&
    b.points <= (b.mode === 1 ? lignoid.normal : lignoid.overdrive));

export type ModeBar = z.infer<typeof modeBarSchema>;
export const modeNames = { 1: "通常", 2: "オーバードライブ", 3: "ブレイク" };

// Break Keep has its own slot. Lignoids have no measured damage threshold for leaving Break.
export function extendBreak(bar: ModeBar, seconds: number, kind: "extend-break" | "sedative" | "break-keep") {
  if (bar.mode !== 3) return;
  const key = kind === "break-keep" ? "breakKeep" : "extended";
  const previous = bar.remainingSeconds;
  const damageAdded = kind === "sedative" && !bar.damageExtended;
  if (damageAdded) bar.damageExtended = true;
  if (!bar[key]) {
    bar[key] = true;
    const limit = bar.extended && bar.breakKeep ? 180 : 120;
    bar.remainingSeconds = Math.min(limit, addSeconds(previous, seconds));
  }
  const added = addSeconds(bar.remainingSeconds, -previous);
  return added ? "残り時間＋" + added + "秒" : damageAdded ? "解除必要ダメージ増加のみ" : "付与済み・延長なし";
}

export function breakStatuses(bar?: ModeBar) {
  const statuses: { name: string; status: string }[] = [];
  if (bar?.mode !== 3) return statuses;
  for (const keep of [false, true]) {
    const source = keep ? "ブレイクキープ・" : "";
    if (keep ? bar.breakKeep : bar.extended) statuses.push({ status: "1055", name: source + "ブレイク時間延長" });
    if (keep ? bar.breakKeep : bar.damageExtended) statuses.push({ status: "1056", name: source + "解除必要ダメージ増加（閾値未確認）" });
  }
  return statuses;
}

export function initialModeBar(enemy: { name?: string; hasModeGauge?: boolean }, suppression = 0): ModeBar | undefined {
  const name = enemy.name?.normalize("NFKC").trim();
  if (enemy.hasModeGauge === false || (name !== "オールド・木人" && name !== "ユーズド・木人")) return;
  return { mode: 1, points: 0, remainingSeconds: 0, suppression };
}

export function raiseNormalGauge(bar: ModeBar, percent: number) {
  if (bar.mode === 1) bar.points = Math.min(lignoid.normal, bar.points + lignoid.normal * percent / 100);
}

export function modePercent(bar: ModeBar) {
  if (bar.mode === 3) return 0;
  return bar.mode === 1 ? Math.ceil(bar.points * 100 / lignoid.normal)
    : Math.floor(bar.points * 100 / lignoid.overdrive);
}

// The whole attack phase uses the same mode, even if the threshold was crossed mid-TA.
export function addModeDamage(bar: ModeBar, amount: number, slot: number, reduction = 0, allySuppression = 0) {
  if (bar.mode === 3) return;
  const suppression = Math.min(100, (slot === 0 ? bar.suppression : 0) + allySuppression);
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
    if (bar.remainingSeconds === 0) {
      bar.mode = 1;
      delete bar.extended;
      delete bar.damageExtended;
      delete bar.breakKeep;
    }
  }
}
