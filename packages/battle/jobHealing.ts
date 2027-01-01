import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { characterHealingBonus } from "@gbf/calculator/character/characterEnhancements.js";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { weaponHealing, type HealingBonuses } from "@gbf/calculator/weapon/weaponRecovery.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { activeStats } from "./statBuffs.js";
import { emblemMainSkill, forgedWeapon } from "@gbf/calculator/protagonist/weaponAbilityActions.js";

export function healAllWeapon(deck: DeckSnapshot) {
  const id = deck.weapons.find(w => w.position === "main")?.masterId;
  const job = deck.protagonist.job?.masterId;
  if (emblemMainSkill(job, id) === "pilgrimage") return "pilgrimage";
  const weapon = forgedWeapon(id);
  if (weapon?.family === "nirvana" && ["120001","120101","120201","120301"].includes(job ?? ""))
    return weapon.stage === "replica" ? "replica" : "nirvana";
}

export function periodicBase(frame: string, amount: number) {
  if (frame === "broomRegen") return { healingPercent: 5, healingCap: 150, name: "黒猫の極み・再生" };
  if (frame === "songRegen") return { healingPercent: amount, healingCap: 300, name: "英雄武器・再生" };
  if (frame === "refresh") return { healingPercent: amount, healingCap: amount === 10 ? 400 : amount === 5 ? 300 : 150, name: "ミンストレルソング・再生" };
  if (frame === "enthusiasm") return { healingPercent: 10, healingCap: 1000, name: "インスージアズム・再生" };
  if (frame === "revitalise") return { healingPercent: amount === 700 ? 5 : 10, healingCap: amount, name: "活性" };
}

export function recoveryBuffs(state: Pick<BattleActionState, "statBuffs">, slot: number, turn: number) {
  const stats = activeStats(state, slot, turn);
  const amount = (frame: string) => stats.find(b => b.frame === frame)?.amount ?? 0;
  const both = amount("ripHealing") + amount("mornings") + amount("nirvanaHealing");
  return { amount: both + amount("overture"), cap: both + amount("overtureCap") };
}

// Periodic healing and drain use the recipient's stats, even when the MC applied the buff.
// Resolve only the bonuses here. Dispel, missing HP and charge are evaluated after enemy actions.
export function periodicHealing(deck: DeckSnapshot, bonuses: HealingBonuses, state: BattleActionState) {
  const profiles: Record<string, ReturnType<typeof weaponHealing>> = {};
  for (const {frame, amount, slot, expiresOnTurn} of state.statBuffs ?? []) {
    const base = frame === "jobDrain" ? { healingPercent: 5, healingCap: amount } : periodicBase(frame, amount);
    if (expiresOnTurn <= state.turn || !base) continue;
    const ally = slot ? deck.characters.find(c => c.slot === slot) : undefined;
    if (slot && !ally) continue;
    const { healingPercent: percent, healingCap: cap } = base;
    const key = frame + ":" + slot;
    const buff = recoveryBuffs(state, slot, state.turn);
    const rate = { percent, flat: 0, additiveCrest: true, roundBuffedCap: frame === "refresh" };
    const target = ally ? { ...deck, protagonist: characterWeaponActor(ally, deck) } : deck;
    const bonus = characterHealingBonus(ally);
    profiles[key] = weaponHealing(target, bonuses, rate, cap, !slot, undefined, bonus);
    if (buff.amount || buff.cap) {
      profiles[key + ":boosted"] = weaponHealing(target, {
        ...bonuses, temporaryAmountPercent: buff.amount, stackableCapPercent: buff.cap,
      }, rate, cap, !slot, undefined, bonus);
    }
  }
  return Object.keys(profiles).length ? { periodicHealing: profiles } : {};
}

// Resolve caster bonuses before the trigger. Recipient-specific limits and missing HP
// depend on earlier packets and are applied only when battleState processes the heal.
export function jobHealing(deck: DeckSnapshot, bonuses: HealingBonuses, state: BattleActionState,
  rate: Parameters<typeof weaponHealing>[2], cap: number, healAll = false) {
  const buff = recoveryBuffs(state, 0, state.turn);
  const weapon = healAll && healAllWeapon(deck);
  if (weapon === "pilgrimage") bonuses = { ...bonuses, capPercent: bonuses.capPercent + 20, amountPercent: bonuses.amountPercent + 20 };
  else if (weapon) cap += 500;
  return weaponHealing(deck, {
    ...bonuses,
    temporaryAmountPercent: buff.amount,
    stackableCapPercent: buff.cap,
  }, typeof rate === "number" ? { percent: rate, flat: 0, additiveCrest: true } : rate, cap, true);
}
