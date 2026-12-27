// Order is oldest to newest. The IDs are weapon skills, not invented game status IDs.
export const debuffKinds = ["defense", "resistance", "accuracy", "stackResistance", "amplify", "shock"] as const;
export type DebuffKind = typeof debuffKinds[number];
export type EnemyDebuff = { kind: DebuffKind; count: number; expiresAt?: number; expiresOnTurn?: number };
export type BattleMode = "normal" | "downside" | "upside";

export const debuffEffects = {
  defense: { skill: "1114", amount: 10, max: 3, seconds: 180, name: "防御" },
  resistance: { skill: "2590", amount: 20, max: 1, seconds: 180, name: "弱体耐性" },
  accuracy: { skill: "2590", amount: 50, max: 1, turns: 3, name: "命中率" },
  stackResistance: { skill: "3017", amount: 10, max: 3, seconds: 180, name: "弱体耐性" },
  amplify: { skill: "3019", amount: 20, max: 1, turns: 1, name: "被ダメージ" },
  shock: { skill: "3017", amount: 1, max: 10, seconds: 180, name: "感電" },
} as const;

export function debuffChance(base: number, bonus: number, resistance: number, reduction = 0) {
  // Resistance may become negative. Clamp only after applying it to the full accuracy.
  return Math.max(0, Math.min(100, (base + bonus) * (100 - resistance + reduction) / 100));
}

export function debuffRoll(mode: BattleMode, chance: number, random: () => number, hostile = false) {
  if (chance <= 0 || chance >= 100) return chance >= 100;
  if (mode === "normal") return random() < chance / 100;
  return hostile ? mode === "downside" : mode === "upside";
}

export function activeDebuffs<T extends { expiresAt?: number; expiresOnTurn?: number }>(list: T[], turn: number, seconds: number) {
  return list.filter(e => turn < (e.expiresOnTurn ?? Infinity) && seconds < (e.expiresAt ?? Infinity));
}

export function cleanseLatest<T>(list: T[], removable: (effect: T) => boolean) {
  for (let i = list.length - 1; i >= 0; i--) {
    if (removable(list[i])) return list.splice(i, 1)[0];
  }
}

export function removableEnemyDebuff(e: EnemyDebuff) {
  return e.kind !== "amplify" && e.kind !== "shock";
}

export function debuffAmount(list: EnemyDebuff[], kind: DebuffKind) {
  return (list.find(e => e.kind === kind)?.count ?? 0) * debuffEffects[kind].amount;
}

export function debuffName(e: EnemyDebuff) {
  const def = debuffEffects[e.kind];
  if (e.kind === "shock") return "感電Lv" + e.count;
  return def.name + def.amount * e.count + (e.kind === "amplify" ? "%UP" : "%DOWN");
}

// Called only on success. Refresh the same frame, including at the stack cap.
// The turn-end amplification starts after the triggering hits, on the following turn.
export function putDebuff(list: EnemyDebuff[], kind: DebuffKind, turn: number, seconds: number, increase = 1) {
  const def = debuffEffects[kind];
  const index = list.findIndex(e => e.kind === kind);
  const old = list[index];
  if (old && kind === "amplify" && turn < (old.expiresOnTurn ?? 0)) return old;
  const count = Math.min(def.max, (old?.count ?? 0) + increase);
  const next = { kind, count, ...("seconds" in def ? { expiresAt: seconds + def.seconds } : { expiresOnTurn: turn + def.turns }) };
  if (old) list.splice(index, 1);
  list.push(next);
  return next;
}
