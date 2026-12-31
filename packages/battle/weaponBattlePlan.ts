import { characterLb } from "@gbf/calculator/character/characterLimitBonuses.js";
import { startingArtifact } from "@gbf/calculator/character/characterArtifact.js";
import { characterHealingBonus } from "@gbf/calculator/character/characterEnhancements.js";
import { chargeGain } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import type { NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { weaponHealing, type HealingBonuses } from "@gbf/calculator/weapon/weaponRecovery.js";
import { matchesWeaponSkillTarget } from "@gbf/calculator/weapon/weaponSkillTarget.js";
import { prepareEnemyCt } from "./enemyCt.js";
import { sharpSource } from "./weaponAssassin.js";
import { crestByElement } from "./weaponBuffs.js";
import { addWeaponStacks, endRecovery, perseverance, mutinyIds, weaponStackLimits, type WeaponStacks } from "@gbf/calculator/weapon/weaponEventRules.js";
import type { BattleActionState } from "./battleActionGenerator.js";

type Observed = NormalAttackCalculationRequest["weaponSkillState"];

/** Death stacks belong to the party. Other tracked stacks belong to the protagonist. */
export function planWeaponBattle(deck: DeckSnapshot, state: BattleActionState, calculation: NormalAttackCalculationRequest,
  defeated: number[], characters: { characterSlot: number; buffCount?: number; artifactStartBuffs?: { attackUp: boolean; damageCapUp: boolean } }[], attackTurn: boolean, bonuses: HealingBonuses, jobCt = false) {
  const observed = calculation.weaponSkillState;
  const turn = state.turn;
  const effects = deck.effectiveWeaponSkillEffects?.filter(e => e.kind === "weapon-event") ?? [];
  const main = new Map(effects.filter(e => matchesWeaponSkillTarget(deck, e)).map(e => [e.sourceSkillId, e]));
  const death = effects.find(e => e.sourceSkillId === "1828");
  const mutiny = mutinyIds.find(id => main.has(id));
  const triple = ["1080", "1139"].find(id => main.has(id));
  const casts = state.weaponCasts;
  if (casts?.prayer && casts.prayer.expires <= turn) delete casts.prayer;
  if (casts?.counter && casts.counter.expires <= turn) delete casts.counter;
  const stacks: WeaponStacks = state.weaponStacks ?? {};
  for (const [id, stack] of Object.entries(stacks)) {
    if (!(id === "1828" ? death : main.has(id)) || (stack.expiresOnTurn ?? Infinity) <= turn) delete stacks[id];
  }
  // Explicit stacks seed the first request only. Reusing a setup must never refresh an expired buff.
  if (turn === 1 && !state.weaponStacks) {
    for (const [id, count] of Object.entries(observed?.stacks ?? {})) {
      if (count && Object.hasOwn(weaponStackLimits, id) && (id === "1828" ? death : main.has(id)))
        addWeaponStacks(stacks, id, count, 0);
    }
  }
  const losses = defeated.filter(slot => !state.defeatedPositions?.includes(slot)).length;
  if (death && losses) addWeaponStacks(stacks, "1828", losses, turn);
  const ct = prepareEnemyCt(calculation.enemy.name, state.enemyCt, main.has("2428") || jobCt ? observed : undefined);
  if (ct) state.enemyCt = ct;
  else delete state.enemyCt;
  if (main.has("2428") && attackTurn && !defeated.includes(0) && (state.enemyCt?.current ?? observed?.enemyCt) === 0)
    addWeaponStacks(stacks, "2428", 1, turn);
  if (Object.keys(stacks).length) state.weaponStacks = stacks;

  // Weapon triggers use the ordinary five-crest scale even when Wizard Origin holds more.
  const crest = () => {
    const count = observed?.crest ?? state.allyBuffs?.[0]?.[crestByElement[deck.protagonist.elementCode ?? ""]]?.count;
    return count === undefined ? undefined : Math.min(count, 5);
  };
  function forActor(position?: number, action?: number): Observed {
    const source = sharpSource(state.assassin, position ?? 0, action);
    const authority = main.has("3015") && turn < (casts?.authorityUntil ?? 0);
    if (position !== undefined) return stacks["1828"] || source || authority
      ? { ...(authority ? { authority } : {}), sharpSource: source, ...(stacks["1828"] ? { stacks: { "1828": stacks["1828"].count } } : {}) } : undefined;
    if (!source && !observed && !casts && !crest() && !Object.keys(stacks).length) return undefined;
    const live = { ...observed?.stacks };
    delete live["1114"]; // Managed once on the target for all attackers.
    for (const id of Object.keys(weaponStackLimits)) delete live[id];
    for (const [id, entry] of Object.entries(stacks)) live[id] = entry.count;
    // Phase belongs to single-action previews. Repeated rate/damage queries are not new events.
    if (main.has("611") && casts?.prayer) live["611"] = casts.prayer.count;
    return { ...observed, sharpSource: source, crest: crest(), phase: undefined, ability: undefined, stacks: live,
      martialLevel: deck.protagonist.job?.masterId === "430301" ? state.weaponCasts?.martialLevel : undefined,
      authority };
  }

  function planRecoveries(burn?: number) {
    const recoveries = [];
    const targets = [{ slot: 0, actor: deck.protagonist, buffs: observed?.buffCount ?? calculation.battleEffects?.buffCount },
      ...deck.characters.filter(c => c.position === "front").map(c => ({ slot: c.slot, actor: characterWeaponActor(c, deck),
        buffs: characters.find(a => a.characterSlot === c.slot)?.buffCount }))];
    for (const e of effects) {
      const id = e.sourceSkillId;
      const party = ["1662", "1755", "2354"].includes(id);
      if (party && (defeated.includes(0) || !main.has(id))) continue;
      for (const { slot, actor, buffs } of targets) {
        // Defer until after enemy hits, so spent barriers/veils cannot satisfy the threshold.
        const autoCount = id === "1829" && buffs === undefined;
        const recovery = autoCount ? { rate: perseverance.rate, cap: perseverance.cap, gauge: undefined }
          : endRecovery(id, buffs, crest(), burn);
        if (!recovery || defeated.includes(slot)) continue;
        if (party ? id === "2354" && actor.elementCode !== "1" : !matchesWeaponSkillTarget({ ...deck, protagonist: actor }, e)) continue;
        const mainCaster = party || slot === 0;
        const member = deck.characters.find(c => c.slot === slot);
        const profile = weaponHealing(mainCaster ? deck : { ...deck, protagonist: actor }, bonuses,
          recovery.rate, recovery.cap, mainCaster, mainCaster ? observed : undefined,
          characterHealingBonus(member));
        const start = autoCount && state.turn === 1 && startingArtifact(member);
        const artifact = start ? characters.find(c => c.characterSlot === slot)?.artifactStartBuffs : undefined;
        const startBuffCount = start && start.effectValue === "5個" ? 5 : Number(!!artifact?.attackUp) + Number(!!artifact?.damageCapUp);
        recoveries.push({ slot, id, name: e.sourceSkillName, requiresMain: party,
          gauge: recovery.gauge && chargeGain(recovery.gauge, characterLb(member).gauge),
          ...(autoCount ? { minimumBuffs: perseverance.minimumBuffs,
            additionalBuffs: (observed?.additionalBuffs?.[slot] ?? 0) + startBuffCount } : {}),
          healingPercent: profile.healingPercent, healingCap: profile.healingCap });
      }
    }
    return recoveries;
  }
  function tracking(burn?: number) {
    const recoveries = planRecoveries(burn);
    return mutiny || death || triple || main.has("2428") || recoveries.length
      ? { mutiny, death: !!death, triple, recoveries } : undefined;
  }
  const sun = effects.find(e => e.sourceSkillId === "1836");
  const drainTargets = sun ? [
    ...(main.has("1836") ? [0] : []),
    ...deck.characters.filter(c => c.position === "front" &&
      matchesWeaponSkillTarget({ ...deck, protagonist: characterWeaponActor(c, deck) }, sun)).map(c => c.slot),
  ] : [];
  return { forActor, stacks, tracking, triple, main, drainTargets };
}
