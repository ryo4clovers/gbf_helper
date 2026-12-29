import { z } from "zod";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { lightningProc } from "@gbf/calculator/weapon/weaponEventRules.js";
import type { BattleActionState } from "./battleActionGenerator.js";

const slots = z.array(z.number().int().min(0).max(3)).max(4);
export const assassinSchema = z.object({
  once: slots, fullTurn: slots, hits: z.number().int().nonnegative(),
  level: z.number().int().min(0).max(2), doubleStrike: z.boolean(),
  counterUntil: z.record(z.string().regex(/^[0-3]$/), z.number().int().positive()),
  rest: z.boolean(),
}).strict();
export type AssassinState = z.infer<typeof assassinSchema>;

type Trigger = {
  wind: number[]; lightningLevel: number; skipped: number[]; observedHits?: number;
};

function grantLightning(buff: AssassinState, setup: Pick<Trigger, "wind" | "lightningLevel">, turn: number) {
  const proc = lightningProc(buff.level);
  buff.level = proc.nextStacks;
  buff.fullTurn = proc.target === "wind" ? [...setup.wind] : [0];
  buff.doubleStrike = proc.target === "wind" && setup.lightningLevel >= 240;
  if (setup.lightningLevel >= 220)
    for (const slot of buff.fullTurn) buff.counterUntil[slot] = turn + 3;
}

export function initialAssassin(lightningLevel: number, wind: number[], stacks = 0): AssassinState {
  const buff: AssassinState = { once: [], fullTurn: [], hits: 0, level: 0, doubleStrike: false, counterUntil: {}, rest: false };
  if (lightningLevel > 0) {
    buff.level = Math.min(2, stacks);
    grantLightning(buff, { lightningLevel, wind }, 1);
  }
  return buff;
}

export function prepareAssassin(deck: DeckSnapshot, state: BattleActionState, defeated: number[],
  observed?: { attacked?: boolean; targetHits?: number; skipAttackSlots?: number[]; stacks?: Record<string, number> }) {
  const events = deck.effectiveWeaponSkillEffects?.filter(e => e.kind === "weapon-event") ?? [];
  const temperance = events.some(e => e.sourceSkillId === "1831");
  const lightning = events.some(e => e.sourceSkillId === "1930");
  if (!temperance && !lightning) {
    delete state.assassin;
    return;
  }
  const wind = [{slot: 0, elementCode: deck.protagonist.elementCode}, ...deck.characters.filter(c => c.position === "front")]
    .filter(c => c.elementCode === "4" && !defeated.includes(c.slot)).map(c => c.slot);
  const lightningLevel = lightning ? deck.weapons.find(w => w.position === "main")?.level ?? 1 : 0;
  const buff = state.assassin ??= initialAssassin(
    state.turn === 1 && !defeated.includes(0) ? lightningLevel : 0, wind, observed?.stacks?.["1930"]);
  const skipped = temperance ? wind.filter(slot => observed?.skipAttackSlots?.includes(slot) ||
    (slot === 0 && (observed?.attacked === false || buff.rest))) : [];
  const setup: Trigger = { wind, skipped, observedHits: observed?.targetHits, lightningLevel };
  if (!temperance) buff.once = [];
  if (!lightning) {
    buff.fullTurn = [];
    buff.doubleStrike = false;
    buff.counterUntil = {};
  }
  return setup;
}

export function sharpSource(buff: AssassinState | undefined, slot: number, action = 1) {
  if (action === 1 && buff?.once.includes(slot)) return "1831";
  if (buff?.fullTurn.includes(slot)) return "1930";
}

export function consumeSharp(buff: AssassinState | undefined, slot: number) {
  if (buff) buff.once = buff.once.filter(s => s !== slot);
}

// Resolve after real hit packets, retaliation and end-of-turn HP costs. Never advance on an ability button.
export function finishAssassin(buff: AssassinState, setup: Trigger, turn: number, defeated: number[]) {
  const hits = setup.observedHits ?? buff.hits;
  buff.hits = 0;
  buff.once = setup.skipped.filter(s => !defeated.includes(s));
  buff.fullTurn = [];
  buff.doubleStrike = false;
  for (const [slot, until] of Object.entries(buff.counterUntil))
    if (until <= turn + 1 || defeated.includes(Number(slot))) delete buff.counterUntil[slot];
  if (setup.lightningLevel && !defeated.includes(0) && hits >= 40)
    grantLightning(buff, { ...setup, wind: setup.wind.filter(s => !defeated.includes(s)) }, turn + 1);
  return hits;
}
