import { z } from "zod";
import { draw } from "@gbf/calculator/character/artifactActions.js";
import { artifactSummary } from "@gbf/calculator/character/characterArtifact.js";
import type { DeckCharacter } from "@gbf/calculator/types/index.js";
import { activeDebuffs, debuffName, debuffRoll, putDebuff, reserveDebuffs, type BattleMode, type EnemyDebuff } from "./battleDebuffs.js";
import type { BattleState } from "./battleState.js";
import { dispelAllyBuff, shortenAllyBuffs } from "./weaponBuffs.js";
import { dispellableStat } from "./statBuffs.js";

const percent = z.number().min(0).max(100);
export const artifactConditionsSchema = z.object({
  malletOutcome: z.number().int().min(0).max(9).optional(),
  crestPlain: z.number().int().nonnegative().max(99999999).optional(),
  turnDamage: z.number().int().nonnegative().max(99999999).optional(),
  dispel: z.union([z.literal(1), z.literal(2)]).optional(), // 1 = remove one, 2 = duration cut
  baseExp: z.number().int().nonnegative().max(99999999).optional(),
  baseDrop: percent.optional(),
  earringRate: percent.optional(),
}).strict();
export type ArtifactConditions = z.infer<typeof artifactConditionsSchema>;

export function rewardRules(characters: DeckCharacter[]) {
  let exp = 0, drop = 0, earring = 0;
  for (const actor of characters) {
    const { values } = artifactSummary(actor);
    exp = Math.max(exp, values.experience_gain_up ?? 0);
    drop = Math.max(drop, values.item_drop_rate_up ?? 0);
    earring = Math.max(earring, values.random_earring_drop ?? 0);
  }
  return exp || drop || earring ? { exp, drop, earring } : undefined;
}

const elements = ["火", "水", "土", "風", "光", "闇"] as const;
export const rewardsSchema = z.object({
  exp: z.number().int().nonnegative().optional(),
  drop: percent.optional(),
  earring: z.enum([...elements, "なし", "確率未指定"]).optional(),
}).strict();

// No loot table: show adjusted rates for a user-defined base, never invent a drop rate.
export function settleRewards(state: BattleState, conditions: ArtifactConditions, random: () => number) {
  const rules = state.rewardRules;
  if (!rules || state.enemy.hp > 0 || state.rewards) return;
  const result: z.infer<typeof rewardsSchema> = {};
  if (rules.exp && conditions.baseExp !== undefined)
    result.exp = Math.floor(conditions.baseExp * (100 + rules.exp) / 100);
  if (rules.drop && conditions.baseDrop !== undefined)
    result.drop = Math.min(100, conditions.baseDrop * (100 + rules.drop) / 100);
  if (rules.earring) {
    const chance = conditions.earringRate;
    result.earring = chance === undefined ? "確率未指定" :
      debuffRoll("normal", chance, random) ? elements[Math.floor(random() * elements.length)] : "なし";
  }
  state.rewards = result;
}

type Member = BattleState["party"][number];
export const rescueNames = { block: "ブロック20%", mitigation: "被ダメージ減少3000", regen: "再生1000", uplift: "高揚10%", veil: "弱体無効1回" };
type Rescue = keyof typeof rescueNames;
const pool = Object.keys(rescueNames) as Rescue[];
export const rescueSchema = z.record(z.enum(["block", "mitigation", "regen", "uplift"]), z.number().int().positive().max(105));
export function rescueActive(member: Member, key: Exclude<Rescue, "veil">, turn: number) {
  return (member.rescue?.[key] ?? 0) > turn;
}
export function onKnockout(state: BattleState, mode: BattleMode, random: () => number, nextTurn: number) {
  const notes: string[] = [];
  for (const member of state.party) {
    if (member.hp > 0 || !member.af?.knockout || member.knockoutUsed) continue;
    member.knockoutUsed = true;
    const selected = draw(pool, member.af.knockout, mode, random);
    for (const ally of state.party) {
      if (ally.hp <= 0) continue;
      for (const key of selected) {
        if (key === "veil") ally.veil = true;
        else (ally.rescue ??= {})[key] = nextTurn + (key === "mitigation" ? 2 : 3);
      }
    }
    notes.push(member.name + "戦闘不能・味方全体に" + selected.map(k => rescueNames[k]).join("／"));
  }
  return notes;
}

// Removal and duration cuts share resistance and one-use guards.
export function incomingDispel(state: BattleState, member: Member, mode: BattleMode, random: () => number, cut = false) {
  const effect = cut ? "強化短縮" : "強化消去";
  if (!member.slot && state.actionState?.fighterOrigin?.abilities?.endless) return "無窮の蒼剣・" + effect + "を無効化";
  if (state.actionState?.statBuffs?.some((b: { slot: number; frame: string; expiresOnTurn: number }) =>
    (b.frame === "backing" || b.frame === "backingLead" || b.frame === "lapinBack" || b.frame === "resist" || b.frame === "highImmunity" || b.frame === "regiment" || b.frame === "cathedral") && b.slot === member.slot && b.expiresOnTurn > state.turn)) return effect + "を無効化";
  const buffs = state.actionState?.allyBuffs?.[member.slot];
  const id = Object.keys(buffs ?? {}).reverse().find(k => buffs[k].expiresOnTurn > state.turn);
  const rescue = pool.find(k => k !== "veil" && rescueActive(member, k, state.turn));
  const stats = state.actionState?.statBuffs;
  const guard = stats?.findIndex((b: { slot: number; frame: string }) => b.slot === member.slot && b.frame === "dispelGuard") ?? -1;
  if (guard >= 0) {
    stats.splice(guard, 1);
    return "ディスペルガードを消費";
  }
  const stat = stats?.findLastIndex((b: { slot: number; frame: string; expiresOnTurn: number }) =>
    b.slot === member.slot && dispellableStat(b, stats, state.turn) && b.expiresOnTurn > state.turn) ?? -1;
  if (!id && stat < 0 && !rescue && !member.veil && !member.shield?.amount && !(member.entryUntil > state.turn)) return;
  if (debuffRoll(mode, member.af?.dispelResistance ?? 0, random)) return "AF・" + effect + "を無効化";
  if (cut) {
    let changed = !!state.actionState && shortenAllyBuffs(state.actionState, member.slot, state.turn);
    const timed = (until?: number) => until !== undefined && until > state.turn + 1 && until < Number.MAX_SAFE_INTEGER;
    if (timed(member.shield?.expiresOnTurn)) { member.shield.expiresOnTurn--; changed = true; }
    if (timed(member.entryUntil)) { member.entryUntil--; changed = true; }
    for (const key of Object.keys(member.rescue ?? {})) {
      if (timed(member.rescue[key])) { member.rescue[key]--; changed = true; }
    }
    if (changed) return "検証用・消去可能な強化効果を1ターン短縮";
    return;
  }
  if (id) dispelAllyBuff(buffs, id, state.turn);
  else if (stat >= 0) stats.splice(stat, 1);
  else if (rescue) delete member.rescue[rescue];
  else if (member.veil) delete member.veil;
  else if (member.shield?.amount) delete member.shield;
  else delete member.entryUntil;
  return "検証用・強化効果を1つ消去";
}

export function periodicDebuff(state: BattleState, mode: BattleMode, immune: boolean, random: () => number) {
  const period = Math.min(...(state.reserves ?? []).map(m => m.period ?? Infinity));
  if (!state.actionState || !Number.isFinite(period) || state.turn % period) return;
  if (immune) return "サブAF・弱体無効";
  const seconds = state.actionState.elapsedSeconds ?? 0;
  const list = state.actionState.weaponDebuffs = activeDebuffs<EnemyDebuff>(state.actionState.weaponDebuffs ?? [], state.turn, seconds);
  const [kind] = draw(reserveDebuffs, 1, mode, random);
  const added = putDebuff(list, kind, state.turn, seconds);
  return debuffName(added) + "（累積・180秒、効果量は仮定）";
}

export function strongestFront(state: BattleState, key: "potion" | "turnChance") {
  return Math.max(0, ...state.party.map(m => m.hp > 0 ? m.af?.[key] ?? 0 : 0));
}
