import { actionBonuses } from "@gbf/calculator/character/artifactActions.js";
import { artifactBattleEffects } from "@gbf/calculator/character/characterArtifact.js";
import { elementalSuperiorityPercent } from "@gbf/calculator/damage/common/baseDamageCalculator.js";
import { defensiveEnhancements, reactionEnhancements } from "@gbf/calculator/character/characterEnhancements.js";
import { characterElementReductions, characterLb } from "@gbf/calculator/character/characterLimitBonuses.js";
import { GRIMNIR, windSupport } from "@gbf/calculator/character/windSupport.js";
import { z } from "zod";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { incomingAttackPower, predictActorIncoming, rampartReduction, resolveWeaponDamageReductions } from "@gbf/calculator/damage/common/incomingDamageCalculator.js";
import { resolveProtagonistIncomingDamageBonuses } from "@gbf/calculator/protagonist/protagonistIncomingDamageBonuses.js";
import { calculateMemorialItemModifiers } from "@gbf/calculator/environment/memorialItemConfig.js";
import { chargeGain, resolveWeaponAttackSequence } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { calculateOtherWeaponSkills } from "@gbf/calculator/weapon/otherWeaponSkillCalculator.js";
import { oldSchoolHostility } from "@gbf/calculator/weapon/weaponEventRules.js";
import { matchesWeaponSkillTarget } from "@gbf/calculator/weapon/weaponSkillTarget.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { hasOath } from "./weaponBuffs.js";
import { applyStats } from "./statBuffs.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { observedProcChance } from "./weaponDebuffs.js";
import { debuffChance, type BattleMode } from "./battleDebuffs.js";

const rate = z.number().min(0).max(100);
export const reactionSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  target: z.enum(["auto", "hostility", "0", "1", "2", "3"]).optional(),
  dodge: z.record(z.enum(["0","1","2","3"]), rate).optional(),
  counterChance: rate.optional(), extraCut: rate.optional(), undauntableChance: rate.optional(),
  chiDefense: rate.optional(), testudoDefense: rate.optional(), testudoMaximum: z.number().min(0).max(1000).optional(),
  passiveAllies: z.boolean().optional(),
}).strict();
type Settings = z.infer<typeof reactionSettingsSchema>;

// Slots are stable formation positions, even after a KO. Weights are in units of 1/100.
export function selectEnemyTarget(living: number[], hostility: number, mode: BattleMode,
  target: Settings["target"] = "auto", random = Math.random, allyHostility: Record<number, number> = {}) {
  if (!living.length) return;
  const weights = living.map(slot => ({ slot, weight: slot === 0 ? 100 + hostility : Math.max(10, 100 + 10 * (allyHostility[slot] ?? 0)) }));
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
  mode: BattleMode, settings: Settings = {}, random: () => number, enemy: { name?: string; attack?: number; elementCode: string },
  incomingChance: number | undefined, warnings: Set<string>, debuffedSlots: number[] = [],
  config: {
    protagonist: Parameters<typeof resolveProtagonistIncomingDamageBonuses>[0];
    modifiers: Parameters<typeof resolveProtagonistIncomingDamageBonuses>[2];
    completion: { dodgePercent: number; overdriveReductionPercent: number };
  }, fullCt = false, quirkDefense: (slot: number) => number = () => 0) {
  if (settings.enabled === false || enemy.attack === 0) return;
  const front = deck.characters.filter(c => c.position === "front").sort((a,b) => a.slot - b.slot);
  const living = [0, ...front.map(c => c.slot)].filter(slot => !defeated.includes(slot));
  const feral = main.has("538") ? deck.weapons.find(w => w.position === "main") : undefined;
  const sample = feral?.feralObservation;
  const hostility = state.weaponStacks?.["538"] && sample && sample.skillLevel === feral?.skillLevel ? sample.hostility ?? 0 : 0;
  const cover = living.find(s => (state.allyBuffs?.[s]?.["1075"]?.expiresOnTurn ?? 0) > state.turn);
  const selection = cover === undefined
    ? selectEnemyTarget(living, main.has("1053") ? oldSchoolHostility : hostility, mode, settings.target, random,
      Object.fromEntries(front.map(member => [member.slot, characterLb(member).hostility])))
    : { slot: cover, weighted: false, probabilities: [{ slot: cover, percent: 100 }] };
  if (!selection) return;
  const spartan = config.protagonist.jobId === "110301";
  const undauntableChance = spartan ? settings.undauntableChance : undefined;
  if (spartan && undauntableChance === undefined)
    warnings.add("スパルタの窮地への抗拒は発動率未確認のため、発動率を指定した場合のみ50%カットを抽選します。");
  // LB 59 grants 1/2/3%. A scenario may override the combined chance, including with zero.
  const protagonistDodge = settings.dodge?.["0"] ??
    config.completion.dodgePercent + (config.protagonist.otherLimitBonusLevels?.["59"] ?? 0);
  const { slot } = selection;
  const ally = front.find(c => c.slot === slot);
  const targetLb = characterLb(ally);
  const actor = ally ? characterWeaponActor(ally) : deck.protagonist;
  const view = ally ? { ...deck, protagonist: actor,
    effectiveWeaponSkillEffects: deck.effectiveWeaponSkillEffects?.filter(e => !e.protagonistOnly) } : deck;
  const skills = calculateOtherWeaponSkills(view);
  const stance = !ally && main.has("1557") && !!state.weaponCasts?.counter;
  const gemBarrier = !ally && main.has("458");
  const cut = main.has("486"); // Applied per hit to the protagonist only, including party-wide attacks.
  const dodgeHeal = actor.elementCode === "4" && view.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "1197" && matchesWeaponSkillTarget(view,e));
  const counterChance = !ally && main.has("579") ? settings.counterChance ?? observedProcChance(deck, "579") : undefined;
  if (!ally && main.has("579") && counterChance === undefined)
    warnings.add("血啜りの一閃は発動率未確認のため、指定時だけ実HP減少後に抽選します。");
  const clarity = skills.dodgeCounter;
  const { earringDodge, earringCounter, resistance } = reactionEnhancements(ally);
  if (stance || gemBarrier || clarity || counterChance || earringDodge || earringCounter)
    warnings.add("反撃は単体通常攻撃1回が対象。優先順、倍率、減衰とゲージは暫定です。");
  if (ally || fullCt) warnings.add("仲間の被ダメージは武器・召喚石・大事なもの・覚醒・指輪・耳飾り・AFと対応する防御・属性軽減LBを反映。重複時の端数処理は暫定です。");
  function defender(position: number) {
    const member = front.find(c => c.slot === position);
    const element = member?.elementCode ?? deck.protagonist.elementCode;
    const lb = characterLb(member);
    const gainModifier = resolveWeaponAttackSequence(deck, {}, element, !member).gainModifier + lb.gauge
      - (member?.masterId === "3040456000" || member?.masterId === GRIMNIR ? 35 : 0);
    const scoped = member ? { ...deck, protagonist: characterWeaponActor(member),
      effectiveWeaponSkillEffects: deck.effectiveWeaponSkillEffects?.filter(e => !e.protagonistOnly) } : deck;
    const memorialItems = config.protagonist.memorialItems;
    // Keep the actor's DEF (including garrison) from the ordinary prediction. Only
    // affinity and elemental cuts depend on the element rolled for each hit.
    const hp = characters.find(c => c.characterSlot === position)?.currentHpPercent;
    const enhancements = defensiveEnhancements(member, hp);
    const overrideDodge = settings.dodge?.[String(position) as "1"|"2"|"3"];
    const dodge = member ? overrideDodge ?? enhancements.dodge : protagonistDodge;
    const profile = { slot: position, gainModifier, dodge,
      ...(lb.dodge && overrideDodge === undefined ? { lbDodge: lb.dodge } : {}),
      ...(lb.reflect ? { lbReflect: lb.reflect } : {}),
      ...(lb.counterAmp || lb.normalAmp ? { counterAmpAdjustment: lb.counterAmp - lb.normalAmp } : {}),
    };
    function reductions(hit: string) {
      const superior = elementalSuperiorityPercent(element, hit) > 0;
      return [...characterElementReductions(deck, defeated, hit, member), ...enhancements.reductions(hit, superior)];
    }
    const elements = enemy.name === "ユーズド・木人" && enemy.elementCode === "7"
      ? Array.from("火水土風光闇", (name, i) => {
        const elementCode = String(i + 1);
        const bonuses = !member
          ? resolveProtagonistIncomingDamageBonuses(config.protagonist, elementCode, config.modifiers) : undefined;
        const items = calculateMemorialItemModifiers(memorialItems, element ?? "", elementCode);
        return { name, enemyAttack: incomingAttackPower({ ...enemy, attack: enemy.attack ?? 10000, elementCode }, element),
          elementalDamageReductionPercents: [
            ...(bonuses?.elementalDamageReductionPercents ?? []),
            ...items.incomingElementalDamageReductionPercents,
            ...reductions(elementCode),
            ...resolveWeaponDamageReductions(scoped, elementCode),
          ] };
      }) : undefined;
    const target = elements ? { ...profile, elements } : profile;
    if (!member) return target;
    const memorial = memorialItems && calculateMemorialItemModifiers(memorialItems, element ?? "", enemy.elementCode);
    const stats = applyStats(state, position, state.turn);
    const progress = state.actionProgress?.[position];
    const artifactDefense = progress?.stacks ? actionBonuses(artifactBattleEffects(member)?.actions ?? {}, progress).defense : 0;
    const defensePercent = enhancements.defense + lb.defense + artifactDefense + quirkDefense(position)
      + (stats?.defenseBuffPercent ?? 0) - (stats?.defensePenaltyPercent ?? 0)
      + (hasOath(state, position) ? -30 : 0) + (memorial?.defensePercent ?? 0)
      + (windSupport(deck, element, defeated, debuffedSlots.includes(position))?.defense ?? 0);
    return { ...target, incomingDamage: predictActorIncoming(scoped, state.turn, hp ?? 100, {
      enemyAttack: incomingAttackPower({ ...enemy, attack: enemy.attack ?? 10000 }, element), defensePercent,
      rampartReductionPercent: rampartReduction(deck, defeated),
      elementalDamageReductionPercents: [...(memorial?.incomingElementalDamageReductionPercents ?? []),
        ...reductions(enemy.elementCode)],
    }, enemy.elementCode) };
  }
  // Damage rolls may put the enemy into or out of break after the API has generated the party actions.
  const specialTargets = fullCt && enemy.name === "ユーズド・木人" ? living.map(defender) : undefined;
  const profile = specialTargets?.find(p => p.slot === slot) ?? defender(slot);
  return { ...selection, ...(cover !== undefined ? { covered: true } : {}), ...(feral ? { feral: true } : {}), mode, stance, gemBarrier, cut, dodgeHeal, counterChance,
    earringDodge, earringCounter,
    protagonistDodge, undauntableChance, overdriveReductionPercent: config.completion.overdriveReductionPercent,
    extraCut: settings.extraCut ?? 0,
    gauge: chargeGain(5, profile.gainModifier) + targetLb.counterGauge, chance: clarity?.chance.effectivePercent ?? 0,
    damageUp: clarity?.damageUp.effectivePercent ?? 0,
    ...(incomingChance === undefined ? {} : { incomingChance: debuffChance(incomingChance, 0, skills.debuffResistance.effectivePercent + targetLb.resistance + resistance) }),
    ...profile, ...(specialTargets ? { specialTargets } : {}) };
}
