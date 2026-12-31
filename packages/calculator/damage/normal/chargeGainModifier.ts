import { characterLb } from "../../character/characterLimitBonuses.js";
import { ILSA_ID } from "../../character/ilsaBattleState.js";
import { GRIMNIR } from "../../character/windSupport.js";
import type { DeckSnapshot } from "../../types/index.js";
import { resolveWeaponAttackSequence } from "./weaponAttackSequence.js";

/** Equipment, job and character bonuses only. Apply active effects at the instant of the gain. */
export function passiveChargeModifier(deck: DeckSnapshot, member?: DeckSnapshot["characters"][number]) {
  const element = member?.elementCode ?? deck.protagonist.elementCode;
  const weapon = resolveWeaponAttackSequence(deck, {}, element, !member).gainModifier;
  if (!member) return weapon;
  const penalty = member.masterId === ILSA_ID || member.masterId === GRIMNIR ? 35 : 0;
  return weapon + characterLb(member).gauge - penalty;
}
