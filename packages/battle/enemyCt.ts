import { z } from "zod";
import { forgedWeapon } from "@gbf/calculator/protagonist/weaponAbilityActions.js";

const diamonds = z.number().int().min(0).max(99);
export const enemyCtSchema = z.object({ current: diamonds, max: diamonds, gravity: z.literal(true).optional() }).strict()
  .refine(ct => ct.current <= ct.max && (!ct.gravity || ct.max >= 2));
export type EnemyCt = z.infer<typeof enemyCtSchema>;

export function hasJobCtAction(p: { jobId?: string; abilityIds?: (string | null)[] }, mainWeaponId?: string) {
  if (p.jobId === "190201" || (["190001","190101","190301"].includes(p.jobId ?? "") && p.abilityIds?.includes("4512"))) {
    const weapon = forgedWeapon(mainWeaponId);
    if (weapon?.family === "romulus" && weapon.stage !== "replica") return true;
  }
  return ["130401", "150001", "150101", "150201", "150301", "150401", "210201", "210301", "260201", "260301", "170301", "170501", "410301", "440301", "460301", "470301"].includes(p.jobId ?? "") ||
    !!p.abilityIds?.some(id => id && [
      "1500", "1910", "4594", "200901", "200981", "201861", "202221", "202981", "203361", "203541",
      // Mosh Pit, Amicophos, Heel Time, Diligence and Safe Haven react to specials.
      "200681", "201741", "202511", "203041", "203621",
    ].includes(id));
}

// An enemy without a known CT bar is not evidence of an empty bar.
export function prepareEnemyCt(name: string | undefined, previous?: EnemyCt,
  observed?: { enemyCt?: number; enemyCtMax?: number }): EnemyCt | undefined {
  const base = observed?.enemyCtMax ?? (name === "ユーズド・木人" ? 3 : undefined);
  if (base === undefined) return;
  const gravity = previous?.gravity && base > 0 && base < 99;
  const max = base + (gravity ? 1 : 0);
  const current = observed?.enemyCt ?? Math.min(previous?.current ?? 0, max);
  if (current > max) throw new Error("攻撃開始時の敵CTは最大CT以下にしてください");
  return { current, max, ...(gravity ? { gravity: true as const } : {}) };
}

export function drainEnemyCt(ct: EnemyCt) {
  if (!ct.current) return false;
  ct.current--;
  return true;
}

// Being full at the start of the enemy action consumes CT. Filling the last
// diamond during that action leaves it full for the next player turn.
export function advanceEnemyCt(ct: EnemyCt, effects?: { enemyInBreak?: boolean; enemyPetrified?: boolean }, gravityActive = false) {
  if (!ct.max || effects?.enemyInBreak) return;
  if (ct.current === ct.max) {
    ct.current = 0;
    // Gravity's icon can expire mid-cycle. Only the next CT special resets the extended bar.
    if (ct.gravity && !gravityActive) {
      ct.max--;
      delete ct.gravity;
    }
  } else if (!effects?.enemyPetrified) ct.current++;
}
