import { z } from "zod";
import { activeStats, dispellableStat, statBuffCount, woodcutterEffects } from "./statBuffs.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { summerStrengthPercent, type BattleDamageEffects } from "@gbf/calculator/damage/common/battleDamageEffects.js";
import type { BattleActionState } from "./battleActionGenerator.js";

// ブラッド・オウス・マーカー (203651). Count partners by formation slot, not casts.
export const oathStatus = "6268_5";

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

// Status 1383 can occur twice on the same ally. Retain each source's own expiry.
const echoSchema = z.object({
  source: z.enum(["1040217400", "222341", "201861"]),
  expiresOnTurn: z.number().int().positive(),
  echoOrder: z.number().int().nonnegative(),
}).strict();
type Echo = z.infer<typeof echoSchema>;
const criticalSchema = z.object({
  source: z.enum(["1040217400", "225971"]),
  expiresOnTurn: z.number().int().positive(),
}).strict();
type Critical = z.infer<typeof criticalSchema>;
const strengthSchema = z.object({
  frame: z.enum(["single", "party"]),
  expiresOnTurn: z.number().int().positive(),
}).strict();
type Strength = z.infer<typeof strengthSchema>;
const criticalBonus = { "1040217400": 30, "225971": 20 };
export const allyBuffsSchema = z.record(z.string().regex(/^[0-5]$/), z.record(
  z.string().regex(/^\d+(?:_\d+)*$/), z.object({
    count: z.number().int().min(1).max(10),
    source: z.enum(["222341", "225971"]).optional(),
    echoOrder: z.number().int().positive().optional(),
    echoes: z.array(echoSchema).min(1).max(3).optional(),
    criticals: z.array(criticalSchema).min(1).max(2).optional(),
    strengths: z.array(strengthSchema).min(1).max(2).refine(entries =>
      entries.length === 1 || entries[0].frame !== entries[1].frame).optional(),
    expiresOnTurn: z.number().int().positive().optional(),
  }).strict(),
)).refine(rows => Object.entries(rows).every(([slot, buffs]) =>
  Object.entries(buffs).every(([status, buff]) => buff.count <= 5 || (slot === "0" && !!names[status]))));
type Buffs = z.infer<typeof allyBuffsSchema>;
type Owner = { allyBuffs?: Buffs; windField?: "5031"; statBuffs?: BattleActionState["statBuffs"] };

// Provisional rates from the Chinese wiki (2027-01-01). 50% is the cut, not its proc rate.
export const spartanRates = { cut: 15, cleanse: 25 } as const;
export const greatShieldRate = 15;

const switchTargets = ["4","1","2","3","6","5"];
export function favorableHitElement(element?: string) {
  return switchTargets[Number(element) - 1];
}
export function phalanxElement(buffs: Buffs[number] | undefined, turn: number) {
  return buffs && switchTargets.find(code => (buffs["1019_" + code + "_80"]?.expiresOnTurn ?? 0) > turn);
}

// Each icon lasts through the current enemy action. Reapplying the same source refreshes it.
export function grantPartyProtection(state: BattleActionState, deck: DeckSnapshot, defeated: number[],
  source: "cross" | "crossBlock" | "phalanx50" | "phalanx" | "phalanxPlus" | "athena" | "elemental") {
  const slots = [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)];
  for (const slot of slots) {
    if (defeated.includes(slot)) continue;
    const buffs = (state.allyBuffs ??= {})[slot] ??= {};
    if (source === "elemental") {
      const code = favorableHitElement(deck.protagonist.elementCode);
      if (!code) throw new Error("エレメンタル・ファランクスには主人公の属性が必要です");
      buffs["1019_" + code + "_80"] = { count: 1, expiresOnTurn: state.turn + 1 };
      continue;
    }
    const status = source.startsWith("cross") ? "1019_0_40" : source === "athena" ? "1019_0_30" : source === "phalanx50" ? "1019_0_50" : "1019_0_70";
    buffs[status] = { count: 1, expiresOnTurn: state.turn + 1 };
    if (source === "phalanxPlus") buffs["6083"] = { count: 1, expiresOnTurn: state.turn + 1 };
    if (source === "crossBlock" && !slot) buffs["6083_60"] = { count: 1, expiresOnTurn: state.turn + 1 };
  }
}

export function mitigateHit(raw: number, buffs: Buffs[number] | undefined, turn: number, otherCut: number, artifactBlock = 0, undauntable = false) {
  const active = (id: string) => (buffs?.[id]?.expiresOnTurn ?? 0) > turn;
  const phalanx = active("1019_0_70") ? 70 : active("1019_0_50") ? 50 : active("1019_0_40") ? 40 : 0;
  const cutPercent = Math.min(100, otherCut + (undauntable ? 50 : 0) + phalanx + (active("1019_0_30") ? 30 : 0) + (phalanxElement(buffs, turn) ? 80 : 0));
  const blockPercent = Math.max(active("6083_60") ? 60 : 0, active("6083") ? 30 : 0, artifactBlock);
  // Rounding for Undauntable and the order relative to block are provisional.
  const afterCut = raw * (100 - cutPercent);
  const damage = undauntable
    ? Math.floor(Math.ceil(afterCut / 100) * (100 - blockPercent) / 100)
    : Math.floor(afterCut * (100 - blockPercent) / 10000);
  return { damage: Math.max(0, damage), cutPercent, blockPercent };
}

// Status IDs from the Lv200 charge attack messages, 2026-12-27.
const windEcho = "1383", critical = "1279", keen = "6622";
function activeEchoes(buffs: Buffs[number] | undefined, turn: number): Echo[] {
  const status = buffs?.[windEcho];
  if (!status?.expiresOnTurn || status.expiresOnTurn <= turn) return [];
  if (status.echoes) return status.echoes.filter(e => e.expiresOnTurn > turn);
  // An older save contains a single effect, with no source recorded for the weapon.
  return [{ source: status.source === "222341" ? "222341" : "1040217400",
    expiresOnTurn: status.expiresOnTurn, echoOrder: status.echoOrder ?? 0 }];
}

export function grantEcho(buffs: Buffs[number], source: Echo["source"] | "225941", turn: number, turns: number) {
  const echoes = activeEchoes(buffs, turn);
  const echoOrder = 1 + Math.max(buffs["1410"]?.echoOrder ?? 0, ...echoes.map(e => e.echoOrder));
  const expiresOnTurn = turn + turns;
  if (source === "225941") {
    buffs["1410"] = { count: 1, echoOrder, expiresOnTurn };
    return;
  }
  const next = [{ source, echoOrder, expiresOnTurn }, ...echoes.filter(e => e.source !== source)];
  buffs[windEcho] = { count: 1, echoes: next, expiresOnTurn: Math.max(...next.map(e => e.expiresOnTurn)) };
}

function activeCriticals(buffs: Buffs[number] | undefined, turn: number): Critical[] {
  const status = buffs?.[critical];
  if (!status?.expiresOnTurn || status.expiresOnTurn <= turn) return [];
  if (status.criticals) return status.criticals.filter(c => c.expiresOnTurn > turn);
  // Older saves recorded only the winning source of 1279.
  return [{ source: status.source === "225971" ? "225971" : "1040217400", expiresOnTurn: status.expiresOnTurn }];
}

// Two 1279 entries but only one 6622 in the 2026-12-28 battle responses.
export function grantCriticalAndKeen(buffs: Buffs[number], source: Critical["source"], turn: number, turns: number) {
  const expiresOnTurn = turn + turns;
  const criticals = [{ source, expiresOnTurn }, ...activeCriticals(buffs, turn).filter(c => c.source !== source)];
  buffs[critical] = { count: 1, criticals, expiresOnTurn: Math.max(...criticals.map(c => c.expiresOnTurn)) };
  buffs[keen] = { count: 1, expiresOnTurn };
}

export function grantKeen(owner: Owner, slot: number, turn: number) {
  const buffs = (owner.allyBuffs ??= {})[slot] ??= {};
  buffs[keen] = { count: 1, expiresOnTurn: turn + 4 };
}

export function grantRhomphaia(owner: Owner, deck: DeckSnapshot, stage: number, turn: number, defeated: number[]) {
  const targets = [{ slot: 0, elementCode: deck.protagonist.elementCode }, ...deck.characters.filter(c => c.position === "front")];
  for (const target of targets) {
    if (target.elementCode !== "4" || defeated.includes(target.slot)) continue;
    const buffs = (owner.allyBuffs ??= {})[target.slot] ??= {};
    grantEcho(buffs, "1040217400", turn, 4);
    if (stage >= 4) grantCriticalAndKeen(buffs, "1040217400", turn, 4);
  }
}

// Older saves held one 1240. A matching expiry on another ally indicates a party cast.
function activeStrengths(owner: Owner, slot: number, turn: number): Strength[] {
  const status = owner.allyBuffs?.[slot]?.["1240"];
  if (!status?.expiresOnTurn || status.expiresOnTurn <= turn) return [];
  if (status.strengths) return status.strengths.filter(s => s.expiresOnTurn > turn);
  const party = Object.values(owner.allyBuffs ?? {}).some(list =>
    list["1240"] !== status && list["1240"]?.expiresOnTurn === status.expiresOnTurn);
  return [{ frame: party ? "party" : "single", expiresOnTurn: status.expiresOnTurn }];
}

export function grantSummerStrength(owner: Owner, slots: number[], frame: Strength["frame"], turn: number) {
  // Infer legacy frames before refreshing any of the party's expiry times.
  const previous = slots.map(slot => activeStrengths(owner, slot, turn));
  const buffs = owner.allyBuffs ??= {};
  slots.forEach((slot, i) => {
    const strengths = previous[i].filter(s => s.frame !== frame);
    strengths.push({ frame, expiresOnTurn: turn + 3 });
    const list = buffs[slot] ??= {};
    list["1240"] = { count: 1, strengths, expiresOnTurn: Math.max(...strengths.map(s => s.expiresOnTurn)) };
  });
}

export function grantGrimnir(owner: Owner, deck: DeckSnapshot, turn: number, defeated: number[]) {
  const targets = [{ slot: 0, elementCode: deck.protagonist.elementCode }, ...deck.characters.filter(c => c.position === "front")];
  for (const { slot, elementCode } of targets) {
    if (elementCode !== "4" || defeated.includes(slot)) continue;
    const buffs = (owner.allyBuffs ??= {})[slot] ??= {};
    // Distinct critical statuses, shared Keen. Shield HP is tracked by the combatant.
    for (const id of ["1279_4", keen]) buffs[id] = { count: 1, expiresOnTurn: turn + 4 };
  }
}

export function rhomphaiaEffects(owner: Owner, slot: number, turn: number, maxHp: number | undefined,
  current: BattleDamageEffects = {}): BattleDamageEffects {
  const active = (id: string) => (owner.allyBuffs?.[slot]?.[id]?.expiresOnTurn ?? 0) > turn;
  const effects: BattleDamageEffects = {};
  const list = owner.allyBuffs?.[slot];
  const echoes = activeEchoes(list, turn);
  const anila = echoes.find(e => e.source === "222341");
  const triad = echoes.find(e => e.source === "201861");
  const weapon = echoes.find(e => e.source === "1040217400");
  if (anila) effects.anilaEcho = true;
  if (active("1410")) effects.narmayaEcho = true;
  const narmayaOrder = effects.narmayaEcho ? list?.["1410"].echoOrder ?? 0 : undefined;
  if (anila && narmayaOrder !== undefined && anila.echoOrder > narmayaOrder) effects.anilaEchoFirst = true;
  if (triad || weapon) {
    const echo = triad ?? weapon!;
    const amount = triad ? 20 : 15;
    effects.abilityNormalPursuitPercent = Math.max(amount, current.abilityNormalPursuitPercent ?? 0);
    const newer = [anila?.echoOrder, narmayaOrder].filter(order => order !== undefined && order > echo.echoOrder);
    if (effects.abilityNormalPursuitPercent === amount && newer.length) effects.abilityEchoIndex = newer.length;
  }
  if (active("7122")) effects.piercingSight = true;
  for (const strength of activeStrengths(owner, slot, turn)) {
    if (strength.frame === "party") effects.summerPartyStrength = true;
    else effects.summerStrength = true;
  }
  if (active("6724")) effects.fallingMist = true;
  if (owner.windField) {
    effects.lastStorm = true;
    effects.enemySupplementalDamage = (current.enemySupplementalDamage ?? 0)
      + Math.min(30000, Math.ceil((maxHp ?? 3000000) / 100));
  }
  const bonus = activeCriticals(list, turn).reduce((sum, c) => sum + criticalBonus[c.source], 0)
    + Number(active("1279_4")) * 30
    + activeStats(owner, slot, turn).filter(b => b.frame === "arcane" || b.frame === "gloryVow").length * 20
    + (activeStats(owner, slot, turn).find(b => b.frame === "rationCritical")?.amount ?? 0);
  if (bonus) effects.criticalDamageBonusPercent = (current.criticalDamageBonusPercent ?? 0) + bonus;
  if (active(keen)) effects.criticalSupplementalDamage = Math.max(current.criticalSupplementalDamage ?? 0,
    maxHp === undefined ? 50_000 : Math.min(50_000, Math.ceil(maxHp / 100)));
  return effects;
}

export function rhomphaiaStatuses(owner: Owner, slot: number, turn: number, hpPercent?: number) {
  const list = owner.allyBuffs?.[slot];
  const labels: Record<string, string> = {
    [keen]: "会心・クリティカル時に敵最大HPの1%加算（最大5万）", "1279_4": "天佑神助晄・クリティカル（確率100%・倍率30%）",
    "1044": "確定TA", "1410": "弱点追撃100%", "7122": "慧眼", "6724": "高霞・攻撃大幅UP 50%",
    "1075": "全体かばう", "1062_3": "カウンター2.5倍 残り" + list?.["1062_3"]?.count + "回",
    "1045": "反射50% 残り" + list?.["1045"]?.count + "回",
    "1019_0_70": "全属性カット70%", "1019_0_50": "全属性カット50%", "1019_0_30": "全属性カット30%", "6083": "ブロック30%",
    "1019_0_40": "全属性カット40%", "6083_60": "ブロック60%",
  };
  const code = phalanxElement(list, turn);
  if (code) labels["1019_" + code + "_80"] = "被ダメージを" + "火水土風光闇"[Number(code)-1] + "属性に変換・同属性カット80%";
  const echoLabels = activeEchoes(list, turn).map(e => {
    const name = e.source === "222341" ? "弱点追撃30%" : e.source === "201861" ? "シークレットトライアド・追撃20%" : "風追撃15%";
    return { status: windEcho, label: name + " あと" + (e.expiresOnTurn - turn) + "T" };
  });
  const criticalLabels = activeCriticals(list, turn).map(c => {
    const name = c.source === "225971" ? "花風・薄紅舞" : "ロムフェーヤ奥義";
    return { status: critical, label: name + "・確定クリティカル倍率" + criticalBonus[c.source] + "% あと" + (c.expiresOnTurn - turn) + "T" };
  });
  const strengthLabels = activeStrengths(owner, slot, turn).map(s => {
    const frame = s.frame === "party" ? "全体" : "自己";
    const amount = hpPercent === undefined ? "10～20" : Number(summerStrengthPercent(hpPercent).toFixed(2));
    return { status: "1240", label: `ストレングス（${frame}）・攻撃${amount}%UP あと${s.expiresOnTurn - turn}T` };
  });
  return echoLabels.concat(criticalLabels, strengthLabels, Object.entries(labels).flatMap(([id, name]) => {
    const turns = (owner.allyBuffs?.[slot]?.[id]?.expiresOnTurn ?? 0) - turn;
    return turns > 0 ? [{ status: id, label: name + " あと" + turns + "T" }] : [];
  }));
}

export function checkCrestLimit(owner: Owner | undefined, deck: DeckSnapshot) {
  const hero = deck.protagonist;
  const allowed = hero.job?.masterId === "130501" && (hero.job.level ?? 0) >= 30 ? crestByElement[hero.elementCode ?? ""] : undefined;
  for (const [status, buff] of Object.entries(owner?.allyBuffs?.[0] ?? {}))
    if (buff.count > 5 && status !== allowed) throw new Error("主人公の刻印がジョブ・属性ごとの上限を超えています");
}

export function grantCrest(owner: Owner, deck: DeckSnapshot, element: string, defeated: number[], matchingOnly = false) {
  const id = crestByElement[element];
  if (!id) return;
  const targets = [{ slot: 0, elementCode: deck.protagonist.elementCode }, ...deck.characters.filter(c => c.position === "front")];
  for (const actor of targets) {
    if (defeated.includes(actor.slot) || (matchingOnly && actor.elementCode !== element)) continue;
    const buffs = (owner.allyBuffs ??= {})[actor.slot] ??= {};
    const wizard = actor.slot === 0 && deck.protagonist.job?.masterId === "130501" && (deck.protagonist.job.level ?? 0) >= 30
      && actor.elementCode === element;
    buffs[id] = { count: Math.min(wizard ? 10 : 5, (buffs[id]?.count ?? 0) + 1) };
  }
  return names[id] + "の刻印";
}

export function openingCrestElement(id: string, uncap?: number, level?: number) {
  return uncap === 4 || (uncap === undefined && (level ?? 0) > 100) ? crestSummons[id] : undefined;
}

export function prepareAllyBuffs(state: BattleActionState, deck: DeckSnapshot, defeated: number[]) {
  // Manual casts can run repeatedly on T1. Never grant the opening aura twice.
  if (state.turn === 1 && !state.allyBuffs) {
    const main = deck.summons.find(s => s.position === "main");
    const element = main && openingCrestElement(main.masterId, main.uncapLevel, main.level);
    if (element) {
      state.allyBuffs = {};
      grantCrest(state, deck, element, defeated, true);
    }
  }
  expireAllyBuffs(state, state.turn);
  updateOaths(state, defeated);
}

// A status icon can hold multiple independently timed buffs. A stack or a charge still counts as one.
function timedFrames(buff: Buffs[number][string]) {
  return buff.echoes ?? buff.criticals ?? buff.strengths;
}

function pruneFrames(buffs: Buffs[number], id: string, turn: number, dispel: boolean) {
  const buff = buffs[id];
  const frames = timedFrames(buff);
  if (!frames) {
    if (dispel || (buff.expiresOnTurn ?? Infinity) <= turn) delete buffs[id];
    return;
  }
  for (let i = frames.length - 1; i >= 0; i--) {
    if (frames[i].expiresOnTurn <= turn) frames.splice(i, 1);
  }
  // Provisional dispel priority within an icon: newest first. Strength saves append new casts.
  if (dispel) {
    if (buff.strengths) frames.pop();
    else frames.shift();
  }
  if (!frames.length) delete buffs[id];
  else buff.expiresOnTurn = Math.max(...frames.map(frame => frame.expiresOnTurn));
}

export function dispelAllyBuff(buffs: Buffs[number], id: string, turn: number) {
  pruneFrames(buffs, id, turn, true);
}

// These statuses can still be extended on their last turn. A one-turn buff cannot.
const multiTurnStatuses = new Set([keen, windEcho, critical, "1240", "1279_4", "1410", "7122", "1062_3", "1045"]);

// Preserve each source's expiry on icons containing several pursuit or critical frames.
export function extendPartyBuffs(state: Owner, turn: number) {
  for (const row of state.statBuffs ?? []) {
    if (row.expiresOnTurn > turn && row.expiresOnTurn < Number.MAX_SAFE_INTEGER && !row.singleTurn &&
        !["defensePenalty","attackPenalty","selfBlind","shorted","outperformLoss","madHealth","abyssDown","trineDown","syringeDown","noMulti","hypePlus"].includes(row.frame))
      row.expiresOnTurn++;
  }
  for (const buffs of Object.values(state.allyBuffs ?? {})) {
    for (const [id, buff] of Object.entries(buffs)) {
      if (!buff.expiresOnTurn || buff.expiresOnTurn <= turn || buff.expiresOnTurn === Number.MAX_SAFE_INTEGER) continue;
      const frames = timedFrames(buff);
      if (frames?.length) {
        for (const f of frames) if (f.expiresOnTurn > turn) f.expiresOnTurn++;
        buff.expiresOnTurn = Math.max(...frames.map(f => f.expiresOnTurn));
      } else if (buff.expiresOnTurn > turn + 1 || multiTurnStatuses.has(id)) buff.expiresOnTurn++;
    }
  }
}

// Duration cuts affect every timed, removable frame. Leave one-turn effects
// in place for the remaining end-of-turn reactions and normal expiry.
export function shortenAllyBuffs(state: Owner, slot: number, turn: number) {
  let changed = false;
  function shorten(row: { expiresOnTurn?: number }) {
    if (row.expiresOnTurn && row.expiresOnTurn > turn + 1 && row.expiresOnTurn < Number.MAX_SAFE_INTEGER) {
      row.expiresOnTurn--;
      changed = true;
    }
  }
  for (const row of state.statBuffs ?? [])
    if (row.slot === slot && dispellableStat(row, state.statBuffs!, turn)) shorten(row);
  for (const buff of Object.values(state.allyBuffs?.[slot] ?? {})) {
    const frames = timedFrames(buff);
    if (frames?.length) {
      for (const frame of frames) shorten(frame);
      buff.expiresOnTurn = Math.max(...frames.map(f => f.expiresOnTurn));
    } else shorten(buff);
  }
  return changed;
}

export function expireAllyBuffs(state: Owner, turn: number) {
  if (state.statBuffs) state.statBuffs = state.statBuffs.filter(b => b.expiresOnTurn > turn);
  for (const buffs of Object.values(state.allyBuffs ?? {}))
    for (const id of Object.keys(buffs)) pruneFrames(buffs, id, turn, false);
}

export function crestStatus(status: string, count: number) {
  return { status, label: names[status] + "の刻印 " + count };
}

export function crestStatuses(buffs: Buffs | undefined, slot: number) {
  return Object.entries(buffs?.[slot] ?? {}).flatMap(([id,b]) =>
    names[id] ? [crestStatus(id, b.count)] : []);
}

// Count current effects, not uses, remaining charges, or the number of stacks.
// The client owns post-hit barrier HP and consumed defensive effects.
export function countActiveBuffs(state: Partial<BattleActionState>, member: Record<string, any>, turn: number) {
  const slot = member.slot;
  const active = new Set<string>();
  let extraFrames = 0;
  for (const [id,b] of Object.entries(state.allyBuffs?.[slot] ?? {})) {
    if ((b.expiresOnTurn ?? Infinity) <= turn) continue;
    const count = timedFrames(b)?.filter(frame => frame.expiresOnTurn > turn).length ?? 1;
    if (!count) continue;
    active.add(id);
    extraFrames += count - 1;
  }
  for (const b of member.buffs ?? []) {
    const id = b.status_id ?? b.status;
    if (id && b.kind !== "debuff" && (b.count ?? 1) > 0 && (b.expiresOnTurn ?? Infinity) > turn)
      active.add(String(id));
  }
  if (state.gale && state.gale.slot === slot && state.gale.level > 0) active.add("6796" + state.gale.level);
  if (state.healingEchoes?.[slot]) active.add("artifact-healing-echo");
  if (member.entryUntil > turn) active.add("artifact-entry");
  for (const [key, until] of Object.entries<number>(member.rescue ?? {})) {
    if (until > turn) active.add("artifact-rescue-" + key);
  }
  if (member.veil) active.add("1003");
  let count = member.shield?.amount > 0 && member.shield.expiresOnTurn > turn ? 1 : 0;
  const casts = state.weaponCasts;
  if (!slot) {
    if ((casts?.song?.expires ?? 0) > turn) count += woodcutterEffects.length;
    if (casts?.cells || (casts?.arrows ?? member.openingArrows)) count++;
    if (casts?.autoRevive) count++;
    if (casts?.therapy) count++;
    if (casts?.dodge) active.add("1405_21");
    if (casts?.burstCharge) { active.add("6082"); active.add("1476"); }
    if (casts?.protection) active.add("10282");
    const fa = state.fighterOrigin?.abilities;
    if (state.fighterOrigin?.toughness) count += 3;
    if ((fa?.weaponBurstExpiresOnTurn ?? 0) > turn) count += 3; // 攻撃、上限、貫撃
    count += [casts?.counter?.count && casts.counter.expires > turn, casts?.bladeSwap,
      (casts?.authorityUntil ?? 0) > turn, (fa?.fangCapExpiresOnTurn ?? 0) > turn,
      (casts?.woolUntil ?? fa?.woolExpiresOnTurn ?? 0) > turn, fa?.unlimitedPrepared, fa?.endless,
      state.weaponCharge?.darkAttackStacks, (state.weaponCharge?.criticalExpiresOnTurn ?? 0) > turn,
      (state.weaponCharge?.tripleAttackExpiresOnTurn ?? 0) > turn].filter(Boolean).length;
  }
  if (casts?.prayer && casts.prayer.expires > turn && (!slot || member.elementCode === "5")) count++;
  return count + active.size + extraFrames + activeStats(state, slot, turn).reduce((n, b) => n + statBuffCount(b.frame), 0);
}
