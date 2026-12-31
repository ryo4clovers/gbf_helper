import { passiveChargeModifier } from "@gbf/calculator/damage/normal/chargeGainModifier.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { drumGaugeBoost, jobGaugeBoost } from "./statBuffs.js";

type Member = DeckSnapshot["characters"][number];

function modifiers(deck: DeckSnapshot, calculate: (member?: Member) => number) {
  const values: Record<number, number> = { 0: calculate() };
  for (const member of deck.characters) {
    if (member.position === "front") values[member.slot] = calculate(member);
  }
  return values;
}

export function passiveChargeModifiers(deck: DeckSnapshot) {
  return modifiers(deck, member => passiveChargeModifier(deck, member));
}

export function chargeModifier(deck: DeckSnapshot, state: BattleActionState, member?: Member) {
  return passiveChargeModifier(deck, member) + (member ? drumGaugeBoost(state, member.slot, state.turn) : jobGaugeBoost(state, state.turn));
}

// Alchemist's 10% grant gives 7% to Valentine Grimnir at −35%.
export function boostedCharge(amount: number, modifier: number) {
  return Math.ceil(amount * Math.max(0, 100 + modifier) / 100);
}

export function partyChargeGains(deck: DeckSnapshot, state: BattleActionState, amount: number) {
  return modifiers(deck, member => boostedCharge(amount, chargeModifier(deck, state, member)));
}
