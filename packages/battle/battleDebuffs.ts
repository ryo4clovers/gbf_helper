// Order is oldest to newest. Sources use weapon skill IDs or character action IDs.
export const elementDefenseKinds = ["fireDefense", "waterDefense", "earthDefense", "windDefense", "lightDefense", "darkDefense"] as const;
export const reserveDebuffs = ["afAttack", "afDefense", "afResistance", "afMulti"] as const;
export const debuffKinds = [...reserveDebuffs, "defense", "resistance", "accuracy", "stackResistance", "amplify", "shock",
  ...elementDefenseKinds, "tempestAttack", "tempestDA", "tempestTA", "storm",
  "mistAttack", "mistDefense", "rainAttack", "armorDefense"] as const;
export type DebuffKind = typeof debuffKinds[number];
export type EnemyDebuff = { kind: DebuffKind; count: number; expiresAt?: number; expiresOnTurn?: number };
export type BattleMode = "normal" | "downside" | "upside";

export const debuffEffects = {
  // Provisional magnitudes. 180s per stack group, refreshed on a second application.
  afAttack: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・攻撃" },
  afDefense: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・防御" },
  afResistance: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・弱体耐性" },
  afMulti: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・DA/TA率" },
  // Free-slot action IDs. The same 1010/1020 icon occurs in both stacking frames.
  mistAttack: { skill: "1600", status: "1010", amount: 25, baseAccuracy: 80, max: 1, seconds: 180, name: "攻撃（両面）" },
  mistDefense: { skill: "1600", status: "1020", amount: 25, baseAccuracy: 80, max: 1, seconds: 180, name: "防御（両面）" },
  rainAttack: { skill: "4122", status: "1010", amount: 25, max: 1, seconds: 180, name: "攻撃（片面）" },
  armorDefense: { skill: "1000", status: "1020", amount: 20, baseAccuracy: 80, max: 1, seconds: 180, name: "防御（片面）" },
  defense: { skill: "1114", amount: 10, max: 3, seconds: 180, name: "防御" },
  resistance: { skill: "2590", amount: 20, max: 1, seconds: 180, name: "弱体耐性" },
  accuracy: { skill: "2590", amount: 50, max: 1, turns: 3, name: "命中率" },
  stackResistance: { skill: "3017", amount: 10, max: 3, seconds: 180, name: "弱体耐性" },
  amplify: { skill: "3019", amount: 20, max: 1, turns: 1, name: "被ダメージ" },
  shock: { skill: "3017", amount: 1, max: 10, seconds: 180, name: "感電" },
  // 森羅万象＋, base accuracy before resistance. GameWith 219299 (2026-12-28).
  fireDefense: { skill: "222311", status: "1021", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "火属性防御" },
  waterDefense: { skill: "222311", status: "1022", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "水属性防御" },
  earthDefense: { skill: "222311", status: "1023", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "土属性防御" },
  windDefense: { skill: "222311", status: "1024", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "風属性防御" },
  lightDefense: { skill: "222311", status: "1025", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "光属性防御" },
  darkDefense: { skill: "222311", status: "1026", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "闇属性防御" },
  // 220181: full status keys from ability_detail and turn 5 battle response (2026-12-28).
  tempestAttack: { skill: "220181", status: "1010_15", amount: 25, baseAccuracy: 200, max: 1, turns: 5, name: "攻撃" },
  tempestDA: { skill: "220181", status: "1106_15", amount: 100, baseAccuracy: 200, max: 1, turns: 5, name: "DA率" },
  tempestTA: { skill: "220181", status: "1107_15", amount: 100, baseAccuracy: 200, max: 1, turns: 5, name: "TA率" },
  storm: { skill: "220181", status: "66942_5", amount: 30, baseAccuracy: 150, max: 1, turns: 5, name: "暴威の嵐" },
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
  if (e.kind === "storm") return def.name;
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
