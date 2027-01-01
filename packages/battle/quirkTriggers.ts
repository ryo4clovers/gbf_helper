import { z } from "zod";
import type { BattleState } from "./battleState.js";
import { crestByElement, oathStatus } from "./weaponBuffs.js";
import { loseHp, setCharge } from "./turnSpending.js";
import { dispellableStat } from "./statBuffs.js";

type Member = BattleState["party"][number];
const turn = z.number().int().min(1).max(101).optional();
const roll = z.number().int().min(-90).max(90);
export const quirkStateSchema = z.object({
  opening: z.object({ attack: roll, defense: roll, multi: roll }).strict().optional(),
  cursed: z.boolean().optional(), lantern: z.boolean().optional(),
  sharpTurn: turn, stoneTurn: turn, advanceTurn: turn, fangTurn: turn, crestStart: turn,
  stacks: z.number().int().min(0).max(5).optional(),
  guts: z.boolean().optional(), barrierUsed: z.boolean().optional(), noRevive: z.boolean().optional(),
}).strict();
type QuirkState = z.infer<typeof quirkStateSchema>;
export const quirkPartySchema = z.record(z.string().regex(/^[0-5]$/), quirkStateSchema);
export const crestIds = Object.values(crestByElement);

// Provisional magnitudes and roll distribution. See calculator-current-spec.md.
export function openingQuirk(key: string | undefined, lantern: boolean, random: () => number): QuirkState | undefined {
  if (!key && !lantern) return;
  function signedRoll() {
    const n = (Math.floor(random() * 18) - 9) * 10;
    return n >= 0 ? n + 10 : n;
  }
  return {
    ...(lantern ? { lantern: true } : {}),
    ...(key === "gem" ? { guts: true } : {}),
    ...(key === "mallet" ? { opening: { attack: signedRoll(), defense: signedRoll(), multi: signedRoll() } } : {}),
  };
}

export function quirkStats(q: QuirkState | undefined, turn: number) {
  const lantern = q?.lantern && turn <= 5;
  const penalty = (lantern ? 20 : 0) + (q?.cursed ? 20 : 0);
  return {
    attack: (q?.opening?.attack ?? 0) - penalty,
    defense: Math.max(-90, (q?.opening?.defense ?? 0) - penalty),
    multi: (q?.opening?.multi ?? 0) - (q?.cursed ? 20 : 0),
    taken: lantern ? 1000 : 0,
  };
}

export function canShield(member: Member) {
  return member.af?.quirk !== "gem" || member.hp * 4 <= member.maxHp;
}

export function takeQuirkDamage(state: BattleState, member: Member, amount: number, random: () => number) {
  if (amount <= 0 || member.hp <= 0) return;
  if (member.quirk?.guts && amount >= member.hp) {
    member.quirk.guts = false;
    loseHp(member, member.hp - 1, "damageTaken");
    return "幻麗の玉石・ガッツ";
  }
  loseHp(member, amount, "damageTaken");
  if (member.af?.quirk !== "crest" || !member.hp || !state.actionState) return;
  const buffs = (state.actionState.allyBuffs ??= {})[member.slot] ??= {};
  const available = crestIds.filter(id => (buffs[id]?.count ?? 0) < 5);
  if (!available.length) return;
  const id = available[Math.floor(random() * available.length)];
  buffs[id] = { count: (buffs[id]?.count ?? 0) + 1 };
  return "幻麗の紋章・" + "火水土風光闇"[crestIds.indexOf(id)] + "の刻印 " + buffs[id].count;
}

export function crestReady(state: BattleState, member: Member) {
  return member.af?.quirk === "crest" && !member.quirk?.crestStart &&
    crestIds.every(id => state.actionState?.allyBuffs?.[member.slot]?.[id]?.count === 5);
}

export const malletEffects = ["攻撃大幅UP（1回）", "自属性ダメージ", "トレハン+3", "ターン進行+10",
  "敵味方の強化解除", "石化（1T）", "味方全体の攻防・連撃率DOWN", "アビリティ即時使用可能", "味方全体が奥義即時発動可能", "効果なし"];

export function applyMallet(state: BattleState, member: Member, outcome: number) {
  const action = state.actionState!;
  setCharge(member, 0, member.charge);
  const q = member.quirk ??= {};
  switch (outcome) {
    case 0: q.sharpTurn = state.turn; break;
    case 2: state.enemy.bounty = Math.min(10, (state.enemy.bounty ?? 0) + 3); break;
    case 3: q.advanceTurn = state.turn; break;
    case 4:
      state.enemy.buffs = state.enemy.buffs.filter(b => b.removable === false);
      for (const slot of Object.keys(action.allyBuffs ?? {})) {
        const buffs = action.allyBuffs[slot];
        for (const id of Object.keys(buffs)) if (!crestIds.includes(id) && id !== oathStatus) delete buffs[id];
      }
      if (action.statBuffs) action.statBuffs = action.statBuffs.filter((b: { frame: string; slot: number; expiresOnTurn: number }) =>
        !dispellableStat(b, action.statBuffs, state.turn));
      delete action.healingEchoes;
      for (const ally of state.party) {
        delete ally.shield;
        delete ally.veil;
        delete ally.entryUntil;
        delete ally.rescue;
        if (ally.quirk) { delete ally.quirk.sharpTurn; delete ally.quirk.fangTurn; }
      }
      break;
    case 5: q.stoneTurn = state.turn; break;
    case 6:
      for (const ally of state.party) if (ally.hp) (ally.quirk ??= {}).cursed = true;
      break;
    case 7:
      delete action.windReady;
      if (action.weaponCasts) action.weaponCasts.readyOnTurn = {};
      if (action.ilsa) action.ilsa.readyOnTurn.fill(state.turn);
      if (action.fighterOrigin?.abilities) action.fighterOrigin.abilities.readyOnTurn.fill(state.turn);
      break;
    case 8:
      for (const ally of state.party) if (ally.hp) ally.charge = 100;
      break;
  }
  return "幻麗の小槌・全ゲージ消費・" + malletEffects[outcome];
}
