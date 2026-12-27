import { z } from "zod";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import type { BattleActionState } from "./battleActionGenerator.js";

// ブラッド・オウス・マーカー (203651). Count partners by formation slot, not casts.
const oathStatus = "6268_5";

export function hasOath(state: Owner, slot: number) {
  return !!state.allyBuffs?.[slot]?.[oathStatus];
}

export function grantOath(state: Owner, deck: DeckSnapshot, slot: number, defeated: number[]) {
  const target = deck.characters.find(c => c.position === "front" && c.slot === slot);
  if (!target || defeated.includes(slot) || !target.elementCode || target.elementCode !== deck.protagonist.elementCode)
    throw new Error("血の誓印は主人公と同属性の生存中の前衛を指定してください");
  for (const position of [0, slot]) {
    const buffs = (state.allyBuffs ??= {})[position] ??= {};
    buffs[oathStatus] = { count: 1 };
  }
}

export function updateOaths(state: Owner, defeated: number[], turnEnd = false) {
  if (!state.allyBuffs) return false;
  const entries = Object.entries(state.allyBuffs);
  for (const [slot, buffs] of entries) {
    if (defeated.includes(0) || defeated.includes(Number(slot))) delete buffs[oathStatus];
  }
  if (!turnEnd || !hasOath(state, 0)) return false;
  const partners = entries.filter(([slot, buffs]) => slot !== "0" && buffs[oathStatus]);
  if (partners.length < 2) return false;
  for (const [, buffs] of entries) delete buffs[oathStatus];
  return true;
}

// status IDs from knowledge/abilities/free-slot-candidates.json (201861).
export const crestByElement: Record<string, string> = {
  "1": "65271", "2": "65281", "3": "65291", "4": "65301", "5": "65311", "6": "65321",
};
const names: Record<string, string> = {
  "65271": "業火", "65281": "玉水", "65291": "荒土", "65301": "狂風", "65311": "極光", "65321": "幽闇",
};
const crestSummons: Record<string, string> = {
  "2040338000": "1", "2040340000": "2", "2040342000": "3", "2040344000": "4", "2040350000": "5", "2040352000": "6",
};

export const allyBuffsSchema = z.record(z.string().regex(/^[0-3]$/), z.record(
  z.string().regex(/^\d+(?:_\d+)*$/), z.object({
    count: z.number().int().min(1).max(5),
    expiresOnTurn: z.number().int().positive().optional(),
  }).strict(),
));
type Buffs = z.infer<typeof allyBuffsSchema>;
type Owner = { allyBuffs?: Buffs };

export function grantCrest(owner: Owner, deck: DeckSnapshot, element: string, defeated: number[], matchingOnly = false) {
  const id = crestByElement[element];
  if (!id) return;
  const targets = [{ slot: 0, elementCode: deck.protagonist.elementCode }, ...deck.characters.filter(c => c.position === "front")];
  for (const actor of targets) {
    if (defeated.includes(actor.slot) || (matchingOnly && actor.elementCode !== element)) continue;
    const buffs = (owner.allyBuffs ??= {})[actor.slot] ??= {};
    buffs[id] = { count: Math.min(5, (buffs[id]?.count ?? 0) + 1) };
  }
  return names[id] + "の刻印";
}

export function prepareAllyBuffs(state: BattleActionState, deck: DeckSnapshot, defeated: number[]) {
  // Manual casts can run repeatedly on T1. Never grant the opening aura twice.
  if (state.turn === 1 && !state.allyBuffs) {
    const main = deck.summons.find(s => s.position === "main");
    if (main && (main.uncapLevel === 4 || (main.uncapLevel === undefined && (main.level ?? 0) > 100))
      && crestSummons[main.masterId]) {
      state.allyBuffs = {};
      grantCrest(state, deck, crestSummons[main.masterId], defeated, true);
    }
  }
  expireAllyBuffs(state, state.turn);
  updateOaths(state, defeated);
}

export function expireAllyBuffs(state: Owner, turn: number) {
  for (const buffs of Object.values(state.allyBuffs ?? {}))
    for (const [id, b] of Object.entries(buffs))
      if ((b.expiresOnTurn ?? Infinity) <= turn) delete buffs[id];
}

export function crestLabels(buffs: Buffs | undefined, slot: number) {
  return Object.entries(buffs?.[slot] ?? {}).flatMap(([id,b]) => names[id] ? [names[id] + "の刻印 " + b.count] : []);
}

// Count current effects, not uses, remaining charges, or the number of stacks.
// The client owns post-hit barrier HP and consumed defensive effects.
export function countActiveBuffs(state: Partial<BattleActionState>, member: Record<string, any>, turn: number) {
  const slot = member.slot;
  const active = new Set<string>();
  for (const [id,b] of Object.entries(state.allyBuffs?.[slot] ?? {}))
    if ((b.expiresOnTurn ?? Infinity) > turn) active.add(id);
  for (const b of member.buffs ?? []) {
    const id = b.status_id ?? b.status;
    if (id && b.kind !== "debuff" && (b.count ?? 1) > 0 && (b.expiresOnTurn ?? Infinity) > turn)
      active.add(String(id));
  }
  if (member.veil) active.add("1003");
  let count = member.shield?.amount > 0 && member.shield.expiresOnTurn > turn ? 1 : 0;
  const casts = state.weaponCasts;
  if (!slot) {
    if (casts?.dodge) active.add("1405_21");
    if (casts?.protection) active.add("10282");
    const fa = state.fighterOrigin?.abilities;
    count += [casts?.counter?.count && casts.counter.expires > turn, casts?.bladeSwap,
      (casts?.authorityUntil ?? 0) > turn, (fa?.fangCapExpiresOnTurn ?? 0) > turn,
      (fa?.woolExpiresOnTurn ?? 0) > turn, fa?.unlimitedPrepared, fa?.endless,
      state.weaponCharge?.darkAttackStacks, (state.weaponCharge?.criticalExpiresOnTurn ?? 0) > turn,
      (state.weaponCharge?.tripleAttackExpiresOnTurn ?? 0) > turn].filter(Boolean).length;
  }
  if (casts?.prayer && casts.prayer.expires > turn && (!slot || member.elementCode === "5")) count++;
  return count + active.size;
}
