import { z } from "zod";

const diamonds = z.number().int().min(0).max(99);
export const enemyCtSchema = z.object({ current: diamonds, max: diamonds }).strict()
  .refine(ct => ct.current <= ct.max);
export type EnemyCt = z.infer<typeof enemyCtSchema>;

// An enemy without a known CT bar is not evidence of an empty bar.
export function prepareEnemyCt(name: string | undefined, previous?: EnemyCt,
  observed?: { enemyCt?: number; enemyCtMax?: number }): EnemyCt | undefined {
  const max = observed?.enemyCtMax ?? (name === "ユーズド・木人" ? 3 : undefined);
  if (max === undefined) return;
  const current = observed?.enemyCt ?? Math.min(previous?.current ?? 0, max);
  if (current > max) throw new Error("攻撃開始時の敵CTは最大CT以下にしてください");
  return { current, max };
}

export function drainEnemyCt(ct: EnemyCt) {
  if (!ct.current) return false;
  ct.current--;
  return true;
}

// Being full at the start of the enemy action consumes CT. Filling the last
// diamond during that action leaves it full for the next player turn.
export function advanceEnemyCt(ct: EnemyCt, effects?: { enemyInBreak?: boolean; enemyPetrified?: boolean }) {
  if (!ct.max || effects?.enemyInBreak) return;
  if (ct.current === ct.max) ct.current = 0;
  else if (!effects?.enemyPetrified) ct.current++;
}
