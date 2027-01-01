import { blackCharm } from "@gbf/calculator/protagonist/mystic.js";
import { maneuvers } from "@gbf/calculator/protagonist/mechanic.js";
import type { Payload } from "@gbf/ui/payload";
import { boutSkills, equippedWeaponAction, jobAbilityName, jobCategories } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { autoOrder, characterAutoSlots, type AutoSlot } from "../shared/fullAuto.js";
import { battleAbility, type AbilityContext } from "./abilities.js";



export const boutAutoSlots: AutoSlot[] = boutSkills.map(({ id, name }, index) => ({
  key: "job/" + id, name, index, supported: true, configurable: id !== "bout-2",
  category: id === "bout-3" ? "強化" : id === "bout-4" ? "弱体" : id === "bout-1" ? "ダメージ" : undefined,
}));

export function memberAutoSlots(member: Payload, context: AbilityContext): AutoSlot[] {
  if (member.slot) {
    const master = context.autoCharacters?.[member.id];
    return characterAutoSlots(master?.masterId ?? member.id, master?.styleId);
  }
  const { deck, protagonistAbilities } = context;
  const main = deck.weapons.find((w: Payload) => w.position === "main");
  return protagonistAbilities.flatMap((a, index) => {
    if (!a.id && !a.engineId) return [];
    const weapon = a.id && equippedWeaponAction(a.id, deck.protagonist, main);
    const id = weapon?.actionId ?? a.engineId ?? a.id;
    const maneuver = id === "ex1-mechanic:fixed:2" ? maneuvers[context.mechanicAction ?? "attack"] : undefined;
    const category = maneuver?.category ?? jobCategories[id];
    const supported = !!(weapon || a.engineId) && (!!category || !!weapon?.healing || ["6200","6205","203891","200461","202701","7500","202511","1143","1148","202411","201051","977","ex1-assassin:fixed:1","ex2-tormentor:fixed:1","ex1-ninja:fixed:1","ex2-magic-warrior:fixed:1","202471","202801","202631","203651","200681","202691","200621","7242","613","201751","200161","200141"].includes(id));
    const name = maneuver ? maneuver.name + "マニューバ" : jobAbilityName(id, a.name, deck.protagonist.masterLevel, deck.protagonist.jobLevel);
    return [{ key: "job/" + id, name, index, category, configurable: supported && !!category, supported }];
  });
}

// Visit each slot once per turn. Recheck the current member, gauges and shared cooldowns
// at the moment of use, even if this ability was unavailable before the first cast.
export function fullAutoOrder(party: Payload[], context: AbilityContext, inBout = false) {
  const slots = party.flatMap(member => (inBout ? (member.slot ? [] : boutAutoSlots) : memberAutoSlots(member, context))
    .filter(a => a.supported && a.configurable && a.category)
    .map(a => ({ ...a, position: member.slot, actorId: member.id })));
  return slots.sort((a, b) => autoOrder.indexOf(a.category!) - autoOrder.indexOf(b.category!)
    || a.position - b.position || a.index - b.index);
}

export function autoAction(state: Payload, context: AbilityContext, slot: ReturnType<typeof fullAutoOrder>[number]) {
  const member = state.party.find((m: Payload) => m.slot === slot.position && m.id === slot.actorId);
  if (!member || !slot.supported || !slot.category || !slot.configurable) return;
  if (!!state.actionState?.weaponCasts?.bout !== slot.key.startsWith("job/bout-")) return;
  const { action } = battleAbility(state, member, slot.index, context);
  // Full auto starts these stances but leaves cancellation to the player.
  if (action?.abilityId === blackCharm && context.deck.protagonist.masterLevel >= 30 &&
    state.actionState?.weaponCasts?.mystic?.active) return;
  if (action?.abilityId === "200041" && state.actionState?.statBuffs?.some((b: Payload) =>
    !b.slot && b.frame === "colmillos" && b.expiresOnTurn > state.turn)) return;
  if (action?.abilityId === "222341" || action?.abilityId === "203651") return;
  return action;
}
