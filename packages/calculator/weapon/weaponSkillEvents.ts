import { weaponHealing, type HealingBonuses } from "./weaponRecovery.js";
import { lightningProc, sharpPercent, sharpChargeCap, bloodsipMultiplier, oldSchoolHostility, cappedWeaponStacks, cursedHalberd, dodgeHeal, endRecovery, gemBarrier, mutinyDuration, cappedRecovery, sunDrainCap } from "./weaponEventRules.js";
import { z } from "zod";
import type { DeckSnapshot, EffectiveWeaponSkillEffect } from "../types/index.js";
import type { NormalAttackCalculationRequest } from "../damage/normal/normalAttackCalculationRequest.js";

const count = z.number().int().nonnegative();
const percent = z.number().finite().min(0).max(100);

/** One observed action only. Previous stacks are live stacks, not lifetime counts. */
export const weaponSkillStateSchema = z.object({
  phase: z.enum(["turn-start", "charge", "ability", "attack-start", "normal", "incoming", "dodge", "turn-end"]).optional(),
  stacks: z.record(count).optional(),
  ability: z.enum(["damage", "healing", "dispel", "blade-swap", "ascetic-stance", "mantra", "tailoring", "safe-haven", "first"]).optional(),
  reusable: z.boolean().optional(), attacked: z.boolean().optional(), tookDamage: z.boolean().optional(),
  incomingDamage: count.optional(), counterUsed: z.boolean().optional(), procObserved: z.boolean().optional(),
  additionalBuffs: z.record(z.string().regex(/^[0-3]$/), count.max(999)).optional(),
  debuffs: count.optional(), buffCount: count.optional(), crest: count.max(5).optional(),
  foes: count.positive().optional(), enemyCt: count.optional(), enemyCtMax: count.max(99).optional(), burn: count.max(10).optional(),
  thunderstruck: count.max(10).optional(), retribution: count.max(10).optional(),
  skipAttackSlots: z.array(count.max(3)).max(4).optional(),
  sharpSource: z.enum(["1831","1930"]).optional(),
  dealtDamage: count.optional(), targetHits: count.optional(), fullMoon: z.boolean().optional(), multistrike: z.boolean().optional(),
  oathmarked: z.boolean().optional(), attackCount: count.min(1).max(3).optional(),
  charge: percent.optional(), maxHp: count.positive().optional(), currentHp: count.optional(),
  healingType: z.boolean().optional(),
  martialLevel: count.max(10).optional(), fervor: z.literal(true).optional(), authority: z.boolean().optional(),
  overdriveCapacity: count.positive().max(1e12).optional(),
  jitteMultiplierPercent: count.min(1).max(10000).optional(),
  fanMultiplierPercent: count.min(1).max(10000).optional(),
  fanCapPerHit: count.min(1).max(10000000).optional(),
  healingCapPercent: z.number().finite().nonnegative().optional(),
}).strict().refine(s => s.currentHp === undefined || (s.maxHp !== undefined && s.currentHp <= s.maxHp),
  "現在HPを指定する場合は現在HP以上の最大HPが必要です");

type Event = { skillId: string; slot: number; name: string; verificationStatus: "下書き";
  values: Record<string, number | string | boolean> };
type Parsed = NormalAttackCalculationRequest & { modifiers: NonNullable<NormalAttackCalculationRequest["modifiers"]> };

export function resolveWeaponEvents(deck: DeckSnapshot, req: Parsed, element: string | undefined, bonuses: HealingBonuses) {
  const state = req.weaponSkillState ?? {};
  const events: Event[] = [];
  const main = !req.attacker;
  const hp = state.currentHp === undefined ? (main ? req.protagonistCurrentHpPercent : req.attacker?.currentHpPercent) ?? 100
    : state.currentHp * 100 / state.maxHp!;
  const turn = req.turn ?? 1;
  const { phase, ability } = state;
  const ta = phase === "normal" && state.attackCount === 3;
  const end = phase === "turn-end";
  const cast = phase === "ability";
  const effects = deck.effectiveWeaponSkillEffects ?? [];
  const modifiers = req.modifiers;
  // 武芸 is a job passive. The main-hand skill changes only the number of hits.
  const martial = main && deck.protagonist.job?.masterId === "430301" ? state.martialLevel ?? 0 : 0;
  if (martial) {
    req.battleEffects ??= {};
    req.battleEffects.normalBuffPercent = (req.battleEffects.normalBuffPercent ?? 0) + martial * 10;
    if ((deck.protagonist.job?.masterLevel ?? 0) >= 20)
      req.battleEffects.defenseBuffPercent = (req.battleEffects.defenseBuffPercent ?? 0) + martial * 3;
    modifiers.damageCapPercent = (modifiers.damageCapPercent ?? 0) + martial;
    modifiers.abilityDamagePercent = (modifiers.abilityDamagePercent ?? 0) + martial * 10;
    modifiers.abilityDamageCapPercent = (modifiers.abilityDamageCapPercent ?? 0) + martial * 2;
  }
  // A preview may specify a previous proc. A turn-end event grants next turn's buff.
  const source = state.sharpSource ?? (main && turn === 1 && !end ? "1930" : undefined);
  if (source && element === "4" && effects.some(e => e.kind === "weapon-event" && e.sourceSkillId === source)) {
    deck.weaponAssassinPercent = sharpPercent[source];
    deck.weaponAssassinSource = source;
  }
  const heal = (rate: number, cap: number) => weaponHealing(deck, bonuses, rate, cap, main, state);
  const gauge = (gain: number) => ({ chargeGain: Math.min(gain, 100 - (state.charge ?? 0)) });
  for (const e of effects.filter(e => e.kind === "weapon-event")) {
    if ((!main && e.protagonistOnly) || (e.elementCode && e.elementCode !== element)) continue;
    const id = e.sourceSkillId;
    const n = state.stacks?.[id] ?? 0;
    const add = (values: Event["values"]) => events.push({ skillId: id, slot: e.sourceWeaponSlot,
      name: e.sourceSkillName, verificationStatus: "下書き", values });
    const damage = (hits: number, multiplier: number, cap: number, target = "single") =>
      add({ hits, multiplier, approximateCapPerHit: cap, target });
    const apply = (kind: EffectiveWeaponSkillEffect["kind"], amount: number) => {
      if (amount) effects.push({ ...e, kind, effectiveAmountPercent: amount, baseAmountPercent: amount });
    };
    const attack = (amount: number) => apply("normal-attack-up", amount);
    const elemental = (amount: number) => { if (amount) modifiers.elementAttackPercent = (modifiers.elementAttackPercent ?? 0) + amount; };
    const recovery = end && hp > 0 && endRecovery(id, state.buffCount ?? req.battleEffects?.buffCount, state.crest, state.burn);
    if (recovery) {
      if (id === "1755") add({ hits: 1, ...(state.jitteMultiplierPercent ? { multiplier: state.jitteMultiplierPercent / 100 } : {}),
        approximateCapPerHit: 630000, target: "all", partyChargeGain: recovery.gauge! });
      else add({ ...heal(recovery.rate, recovery.cap),
        ...(id === "1662" ? { hits: 1, multiplier: 4, approximateCapPerHit: 635000, target: "all", healTarget: "party" } : {}),
        ...(id === "2354" ? { ...gauge(recovery.gauge!), target: "fire" } : {}) });
    }
    switch (id) {
      case "321": case "826":
        if (e.skillLevel !== undefined) add({ overdriveReductionPercent: e.effectiveAmountPercent });
        break;
      case "538": {
        const weapon = deck.weapons.find(w => w.slot === e.sourceWeaponSlot);
        const value = weapon?.feralObservation;
        if (n && value && value.skillLevel === weapon?.skillLevel) {
          const da = value.da !== undefined && value.cap !== undefined ? Math.min(n * value.da, value.cap) : undefined;
          if (da !== undefined) apply("double-attack-rate-up", da);
          add({ stacks: n, ...(da === undefined ? {} : { doubleAttackRatePercent: da }),
            ...(value.hostility === undefined ? {} : { hostility: value.hostility }) });
        }
        break;
      }
      case "859": case "2882": {
        const weapon = deck.weapons.find(w => w.slot === e.sourceWeaponSlot);
        const value = weapon?.bountyObservation;
        if (value?.skillId !== id || value.skillLevel !== weapon?.skillLevel || value.level !== req.battleEffects?.enemyBountyLevel) break;
        const kind = id === "859" ? "double-attack-rate-up" : value.frame;
        if (kind) {
          apply(kind, value.amountPercent);
          add({ bounty: value.level, kind, amountPercent: value.amountPercent });
        }
        break;
      }
      case "1275": {
        const emblem = deck.weapons.find(w => w.slot === e.sourceWeaponSlot)?.emblem;
        if (emblem === "英勇") {
          apply("ability-damage-up", 50);
          apply("ability-damage-cap-up", 20);
          add({ emblem, abilitySupplemental: Math.min(50000, Math.ceil((req.enemy.maxHp ?? 1000000) / 20)) });
        } else if (emblem === "天聖") add({ emblem, diptychReadyOnTurn: 1 });
        else if (emblem === "魔獄" && phase === "charge") damage(1, 5, 630000);
        break;
      }
      case "2654": {
        const type = deck.weapons.find(w => w.slot === e.sourceWeaponSlot)?.anklet;
        if (type === "神技" || type === "神奥") add({ anklet: type, separateSupplemental: type === "神技" ? 30000 : 300000 });
        break;
      }
      case "37":
        if (state.healingType ?? (main && bonuses.healingType)) add({ healingEffectivenessPercent: e.effectiveAmountPercent });
        break;
      case "475": case "476": case "478": case "479":
        attack(cappedWeaponStacks(id, n) * e.effectiveAmountPercent);
        if (phase === "incoming" && state.tookDamage) add({ nextStacks: cappedWeaponStacks(id, n + 1), turns: mutinyDuration });
        break;
      case "458":
        if (phase === "normal") add({ ...gemBarrier });
        break;
      case "486":
        if (phase === "incoming") add({ ...cursedHalberd,
          ...(state.incomingDamage === undefined ? {} : { damageIfTriggered: Math.floor(state.incomingDamage * (100 - cursedHalberd.cutPercent) / 100) }) });
        break;
      case "497":
        if (phase === "turn-start" && state.procObserved && state.debuffs) add({ remainingDebuffs: state.debuffs - 1 });
        break;
      case "537":
        if (turn === 1 && phase === "turn-start") add({ veilCharges: 1 });
        break;
      case "579":
        if (phase === "incoming" && state.procObserved && state.tookDamage && !state.counterUsed) add({ counterMultiplier: bloodsipMultiplier, counters: 1 });
        break;
      case "611":
        elemental(Math.min(n, 5) * 10);
        if (cast && ability === "healing") add({ nextStacks: Math.min(n + 1, 5), turns: 7, target: "party" });
        break;
      case "1009":
        if (cast && ability === "damage" && state.reusable !== undefined) add({ casts: state.reusable ? 2 : 1 });
        break;
      case "1053": add({ hostility: oldSchoolHostility }); break;
      case "1060":
        if (state.foes) attack(Math.max(0, 3 - state.foes) * 5);
        break;
      case "1080":
        attack(cappedWeaponStacks(id, n) * 8);
        if (ta) add({ nextStacks: cappedWeaponStacks(id, n + 1) });
        break;
      case "1114":
        if (n) {
          req.battleEffects ??= {};
          req.battleEffects.enemyDefenseDownPercent = Math.min(50, (req.battleEffects.enemyDefenseDownPercent ?? 0) + Math.min(n, 3) * 10);
        }
        if (phase === "normal") add({ chancePercent: 10, nextDefenseDownIfLanded: Math.min(n + 1, 3) * 10, seconds: 180 });
        break;
      case "1139":
        if (n) {
          req.battleEffects ??= {};
          const amount = Math.min(10000 * cappedWeaponStacks(id, n), Math.ceil((req.enemy.maxHp ?? Infinity) * .02));
          req.battleEffects.enemySupplementalDamage = (req.battleEffects.enemySupplementalDamage ?? 0) + amount;
        }
        if (ta) add({ nextStacks: cappedWeaponStacks(id, n + 1) });
        break;
      case "1197":
        if (phase === "dodge") add({ recovery: cappedRecovery(dodgeHeal, dodgeHeal, state.maxHp ?? dodgeHeal, state.currentHp) });
        break;
      case "1276":
        if (cast && ability === "blade-swap") add({ ...gauge(30), chargeDamagePercent: 30, chargeCapPercent: 15, uses: 1 });
        break;
      case "1557":
        if (cast && ability === "ascetic-stance") add({ counters: 5, counterMultiplier: 1.5, turns: 3 });
        break;
      case "1558": {
        if (cast && ability === "mantra") damage(state.fervor ? 10 : 6, 2, 180000, "random");
        break;
      }
      case "1663": if (end && hp >= 80) damage(4, 1, 135000); break;
      case "1820": if (end && state.tookDamage === false) damage(4, .8, 85000, "random"); break;
      case "1827": if (cast && (ability === "dispel" || ability === "safe-haven")) add(heal(10, 3000)); break;
      case "1828":
        apply("weapon-defense-up", cappedWeaponStacks(id, n) * 15);
        if (n) deck.weaponUniqueAttackPercent = cappedWeaponStacks(id, n) * 15;
        break;
      case "1830": if (end && turn % 3 === 0) damage(1, 3, 400000, "all"); break;
      case "1831": if (end && state.attacked === false) add({ assassinPercent: sharpPercent["1831"], uses: 1, turns: 1, normalCap: 1160000, chargeCapIncrease: sharpChargeCap }); break;
      case "1834":
        if (state.fullMoon) {
          deck.weaponPerpetuityPercent = 50;
          modifiers.damageCapPercent = (modifiers.damageCapPercent ?? 0) + 30;
        }
        break;
      case "1836":
        if (state.multistrike && phase === "normal" && hp > 0) add({ drainCap: sunDrainCap,
          ...(state.dealtDamage === undefined || state.currentHp === undefined ? {} :
            { recovery: cappedRecovery(state.dealtDamage, sunDrainCap, state.maxHp!, state.currentHp) }) });
        break;
      case "1930":
        if ((phase === "turn-start" && turn === 1) || (end && (state.targetHits ?? 0) >= 40))
          add(lightningProc(n));
        break;
      case "2353":
        if (phase === "normal" && hp >= 50) {
          damage(6, 1, 140000);
          add({ burnIncrease: 1, ...(state.burn === undefined ? {} : { nextBurnIfLanded: Math.min(10, state.burn + 1) }) });
        }
        break;
      case "2428": {
        const stacks = cappedWeaponStacks(id, n + Number(phase === "attack-start" && state.enemyCt === 0));
        if (stacks) {
          elemental(10 * stacks);
          modifiers.chargeDamagePercent = (modifiers.chargeDamagePercent ?? 0) + 10 * stacks;
          modifiers.chargeDamageCapPercent = (modifiers.chargeDamageCapPercent ?? 0) + 5 * stacks;
          add({ stacks, chargeDamagePercent: 10 * stacks, chargeCapPercent: 5 * stacks });
        }
        break;
      }
      case "2588": if (ta && (state.oathmarked ?? req.battleEffects?.bloodOath)) damage(1, 2, 470000); break;
      case "2589": if (cast && ability === "tailoring") add({ cooldown: 7 }); break;
      case "2590":
        if (cast && ability === "safe-haven") add({ target: "all", debuffResistanceDownPercent: 20,
          debuffResistanceDownSeconds: 180, accuracyDownPercent: 50, accuracyDownTurns: 3 });
        break;
      case "2949":
        if (end && state.tookDamage === false) add({ hits: 2, dispel: 1,
          ...(state.fanMultiplierPercent && state.fanCapPerHit
            ? { multiplier: state.fanMultiplierPercent / 100, approximateCapPerHit: state.fanCapPerHit } : {}) });
        break;
      case "3015":
        if (cast && ability === "first") {
          damage(4, 2, 420000, "all");
          add({ thunderstruckIncrease: 2, abilitySupplementalCap: 30000, abilityEchoPercent: 10, turns: 3 });
        }
        break;
      case "3017":
        if (phase === "normal") {
          damage(4, 2, 170000, "all");
          add({ thunderstruckIncrease: 1, nextDebuffResistanceDownIfLanded: Math.min(3, n + 1) * 10, seconds: 180 });
        }
        if (phase === "attack-start" && state.thunderstruck === 10) add({ actions: 2 });
        break;
      case "3019":
        if (phase === "normal" && state.retribution !== undefined && (state.thunderstruck === 10 ||
          (main && state.thunderstruck === 9 && effects.some(e => e.sourceSkillId === "3017"))))
          add({ nextRetribution: Math.min(10, state.retribution + 1) });
        if (end && state.retribution === 10) {
          damage(3, 4, 635000);
          add({ nextRetribution: 0, damageTakenUpPercent: 20, turns: 1 });
        }
        break;
    }
  }
  return events;
}
