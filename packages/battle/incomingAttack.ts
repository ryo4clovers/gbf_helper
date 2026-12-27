import { GRIMNIR, windSupport } from "@gbf/calculator/character/windSupport.js";
import { z } from "zod";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { predictActorIncoming } from "@gbf/calculator/damage/common/incomingDamageCalculator.js";
import { chargeGain, resolveWeaponAttackSequence } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { calculateOtherWeaponSkills } from "@gbf/calculator/weapon/otherWeaponSkillCalculator.js";
import { oldSchoolHostility } from "@gbf/calculator/weapon/weaponEventRules.js";
import { matchesWeaponSkillTarget } from "@gbf/calculator/weapon/weaponSkillTarget.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { hasOath } from "./weaponBuffs.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { observedProcChance } from "./weaponDebuffs.js";
import { debuffChance, type BattleMode } from "./battleDebuffs.js";

const rate = z.number().min(0).max(100);
export const reactionSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  target: z.enum(["auto", "hostility", "0", "1", "2", "3"]).optional(),
  dodge: z.record(z.enum(["0","1","2","3"]), rate).optional(),
  counterChance: rate.optional(), extraCut: rate.optional(),
  passiveAllies: z.boolean().optional(),
}).strict();
type Settings = z.infer<typeof reactionSettingsSchema>;

// Slots are stable formation positions, even after a KO. Weights are in units of 1/100.
export function selectEnemyTarget(living: number[], hostility: number, mode: BattleMode,
  target: Settings["target"] = "auto", random = Math.random) {
  if (!living.length) return;
  const weights = living.map(slot => ({ slot, weight: 100 + (slot === 0 ? hostility : 0) }));
  const total = weights.reduce((sum, w) => sum + w.weight, 0);
  const weighted = target === "hostility" || (target === "auto" && mode === "normal");
  let slot = living[0];
  if (weighted && living.length > 1) {
    const roll = random();
    let cumulative = 0;
    for (const w of weights) {
      cumulative += w.weight;
      if (roll < cumulative / total) { slot = w.slot; break; }
    }
  } else if (target !== "auto" && target !== "hostility") {
    slot = Number(target);
    if (!living.includes(slot)) throw new Error("木人の攻撃先に生存中の前衛を指定してください");
  }
  return { slot, weighted, probabilities: weights.map(w => ({ slot: w.slot, percent: 100 * w.weight / total })) };
}

export function planIncomingAttack(deck: DeckSnapshot, state: BattleActionState, defeated: number[],
  characters: { characterSlot: number; currentHpPercent: number }[], main: ReadonlyMap<string, unknown>,
  mode: BattleMode, settings: Settings = {}, random: () => number, enemy: { attack?: number; elementCode: string },
  incomingChance: number | undefined, warnings: Set<string>, debuffedSlots: number[] = []) {
  if (settings.enabled === false || enemy.attack === 0) return;
  const front = deck.characters.filter(c => c.position === "front").sort((a,b) => a.slot - b.slot);
  const living = [0, ...front.map(c => c.slot)].filter(slot => !defeated.includes(slot));
  const feral = main.has("538") ? deck.weapons.find(w => w.position === "main") : undefined;
  const sample = feral?.feralObservation;
  const hostility = state.weaponStacks?.["538"] && sample && sample.skillLevel === feral?.skillLevel ? sample.hostility ?? 0 : 0;
  const selection = selectEnemyTarget(living, main.has("1053") ? oldSchoolHostility : hostility, mode, settings.target, random);
  if (!selection) return;
  const { slot } = selection;
  const ally = front.find(c => c.slot === slot);
  const actor = ally ? characterWeaponActor(ally) : deck.protagonist;
  const view = ally ? { ...deck, protagonist: actor,
    effectiveWeaponSkillEffects: deck.effectiveWeaponSkillEffects?.filter(e => !e.protagonistOnly) } : deck;
  const skills = calculateOtherWeaponSkills(view);
  const stance = !ally && main.has("1557") && !!state.weaponCasts?.counter;
  const gemBarrier = !ally && main.has("458");
  const cut = !ally && main.has("486");
  const dodgeHeal = actor.elementCode === "4" && view.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "1197" && matchesWeaponSkillTarget(view,e));
  const counterChance = !ally && main.has("579") ? settings.counterChance ?? observedProcChance(deck, "579") : undefined;
  if (!ally && main.has("579") && counterChance === undefined)
    warnings.add("血啜りの一閃は発動率未確認のため、指定時だけ実HP減少後に抽選します。");
  const clarity = skills.dodgeCounter;
  if (stance || gemBarrier || clarity || counterChance)
    warnings.add("反撃は単体通常攻撃1回が対象。優先順、倍率、減衰とゲージは暫定です。");
  if (ally) warnings.add("仲間の被ダメージは武器・召喚石の防御補正と属性軽減を適用。個別LB・常夏の装い以外のサポアビ等は未反映です。");
  const gain = resolveWeaponAttackSequence(deck, {}, actor.elementCode, !ally).gainModifier
    - (ally?.masterId === "3040456000" || ally?.masterId === GRIMNIR ? 35 : 0);
  const hp = characters.find(c => c.characterSlot === slot)?.currentHpPercent;
  return { ...selection, ...(feral ? { feral: true } : {}), mode, stance, gemBarrier, cut, dodgeHeal, counterChance,
    dodge: settings.dodge?.[String(slot) as "0"|"1"|"2"|"3"] ?? 0, extraCut: settings.extraCut ?? 0,
    gauge: chargeGain(5, gain), chance: clarity?.chance.effectivePercent ?? 0,
    damageUp: clarity?.damageUp.effectivePercent ?? 0,
    ...(incomingChance === undefined ? {} : { incomingChance: debuffChance(incomingChance, 0, skills.debuffResistance.effectivePercent) }),
    ...(ally ? { incomingDamage: predictActorIncoming(view, state.turn, hp ?? 100,
      { enemyAttack: enemy.attack ?? 10000, defensePercent: (hasOath(state, slot) ? -30 : 0)
        + (windSupport(deck, actor.elementCode, defeated, debuffedSlots.includes(slot))?.defense ?? 0), elementalDamageReductionPercents: [] }, enemy.elementCode) } : {}) };
}
