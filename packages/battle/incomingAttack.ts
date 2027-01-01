import { emblemMainSkill, gauntletStage, skofnungStage } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { chipCount, mechanicChips, mechanicActions, mechanicUnits } from "@gbf/calculator/protagonist/mechanic.js";
import { actionBonuses } from "@gbf/calculator/character/artifactActions.js";
import { artifactBattleEffects } from "@gbf/calculator/character/characterArtifact.js";
import { elementalSuperiorityPercent } from "@gbf/calculator/damage/common/baseDamageCalculator.js";
import { defensiveEnhancements, reactionEnhancements } from "@gbf/calculator/character/characterEnhancements.js";
import { characterElementReductions, characterLb } from "@gbf/calculator/character/characterLimitBonuses.js";
import { windSupport } from "@gbf/calculator/character/windSupport.js";
import { z } from "zod";
import { omenGoalSchema } from "./omen.js";
import { manaturaKeys } from "@gbf/calculator/protagonist/manatura.js";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { incomingAttackPower, predictActorIncoming, rampartReduction, resolveWeaponDamageReductions } from "@gbf/calculator/damage/common/incomingDamageCalculator.js";
import { jobOverdriveReduction, rareJobReaction, resolveProtagonistIncomingDamageBonuses } from "@gbf/calculator/protagonist/protagonistIncomingDamageBonuses.js";
import { calculateMemorialItemModifiers } from "@gbf/calculator/environment/memorialItemConfig.js";
import { chargeGain } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { calculateOtherWeaponSkills } from "@gbf/calculator/weapon/otherWeaponSkillCalculator.js";
import { oldSchoolHostility } from "@gbf/calculator/weapon/weaponEventRules.js";
import { matchesWeaponSkillTarget } from "@gbf/calculator/weapon/weaponSkillTarget.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { favorableHitElement, greatShieldRate, hasOath, phalanxElement, spartanRates } from "./weaponBuffs.js";
import { bountyInputs } from "./bounty.js";
import { activeStats, applyStats } from "./statBuffs.js";
import { chargeModifier } from "./partyCharge.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { observedProcChance } from "./weaponDebuffs.js";
import { chaosStage, debuffChance, debuffRoll, type BattleMode } from "./battleDebuffs.js";

const rate = z.number().min(0).max(100);
export const reactionSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  enemyDA: rate.optional(), enemyTA: rate.optional(),
  ...bountyInputs.shape,
  mailBreakChance: rate.optional(),
  jobReactionChance: rate.optional(),
  songChance: rate.optional(),
  resistancePerShield: rate.optional(),
  dancerDodge: rate.optional(), dancerDA: rate.optional(),
  guardSlots: z.array(z.number().int().min(0).max(5)).max(4).optional(),
  target: z.enum(["auto", "hostility", "0", "1", "2", "3", "4", "5"]).optional(),
  dodge: z.record(z.enum(["0","1","2","3","4","5"]), rate).optional(),
  counterChance: rate.optional(), extraCut: rate.optional(), undauntableChance: rate.optional(), spartanCleanse: rate.optional(), greatShieldChance: rate.optional(),
  manatura: z.enum(manaturaKeys).optional(),
  mechanicChips: z.array(z.enum(mechanicChips)).max(4).optional(),
  mechanicAction: z.enum(mechanicActions).optional(), mechanicUnit: z.enum(mechanicUnits).optional(),
  energyManeuver: z.boolean().optional(), tankChips: z.number().int().min(0).max(2).optional(),
  omenRequirement: z.number().int().min(1).max(9999999999).optional(),
  omenGoal: omenGoalSchema.optional(),
  omenType: z.enum(["stance","incanted"]).optional(),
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
  mode: BattleMode, settings: Settings = {}, random: () => number, enemy: { name?: string; attack?: number; elementCode: string; hasModeGauge?: boolean },
  incomingChance: number | undefined, warnings: Set<string>, debuffedSlots: number[] = [],
  config: {
    protagonist: Parameters<typeof resolveProtagonistIncomingDamageBonuses>[0];
    modifiers: Parameters<typeof resolveProtagonistIncomingDamageBonuses>[2];
    completion: { dodgePercent: number; overdriveReductionPercent: number };
  }, fullCt = false, quirkDefense: (slot: number) => number = () => 0, enemyDebuffCount = 0) {
  if (settings.enabled === false || enemy.attack === 0) return;
  const front = deck.characters.filter(c => c.position === "front").sort((a,b) => a.slot - b.slot);
  const living = [0, ...front.map(c => c.slot)].filter(slot => !defeated.includes(slot) && (!state.weaponCasts?.bout || !slot));
  const feral = main.has("538") ? deck.weapons.find(w => w.position === "main") : undefined;
  const sample = feral?.feralObservation;
  const hostility = state.weaponStacks?.["538"] && sample && sample.skillLevel === feral?.skillLevel ? sample.hostility ?? 0 : 0;
  const valor = living.includes(0) && config.protagonist.jobId === "470301" && state.weaponCasts?.valor?.turn === state.turn;
  const nobless = living.includes(0) && activeStats(state, 0, state.turn).some(b => b.frame === "nobless");
  const enmity = living.includes(0) && activeStats(state, 0, state.turn).some(b => b.frame === "enmityCover");
  const cover = state.weaponCasts?.bout || valor || nobless || enmity ? 0 : living.find(s => (state.allyBuffs?.[s]?.["1075"]?.expiresOnTurn ?? 0) > state.turn);
  const buffs = living.includes(0) ? activeStats(state, 0, state.turn) : [];
  const mainId = deck.weapons.find(w => w.position === "main")?.masterId;
  const skofnung = skofnungStage(config.protagonist.jobId, mainId);
  const xiphos = emblemMainSkill(config.protagonist.jobId, mainId) === "xiphos";
  const activeCover = buffs.some(b => b.frame === "substitute");
  const swordCover = (xiphos || (skofnung && skofnung !== "replica")) && living.includes(0) && living.length > 1 &&
    cover === undefined && !activeCover && debuffRoll(mode, 30, random);
  const substitute = activeCover || swordCover;
  if (skofnung) warnings.add("スコフニュングはドライブバースト系で防御20%UP（3T）、SSR以上は単体対象に30%でかばうと仮定します。");
  const devoted = living.find(slot => activeStats(state, slot, state.turn).some(b => b.frame === "devotion"));
  const protector = cover ?? (substitute || buffs.some(b => b.frame === "kenbun" || b.frame === "fullHostility" || b.frame === "commando") ? 0 : devoted);
  const relic = config.protagonist.jobId === "450301";
  const safe = buffs.find(b => b.frame === "cavalrySafe")?.amount;
  const mount = buffs.find(b => b.frame === "mounted")?.amount ?? 0;
  const kind = mount && deck.weapons.find(w => w.position === "main")?.weaponKindCode;
  const mountedHostility = mount * (kind === "3" ? 100 : kind === "6" ? -20 : 0);
  if (mount) warnings.add("人馬一体の敵対心はLvごとに槍＋10、銃−2と仮定します。");
  const energized = !!state.weaponCasts?.bladeEnergy && ["230201","230301"].includes(config.protagonist.jobId ?? "");
  const gloryBlock = energized && config.protagonist.jobId === "230301";
  const blade = energized && !buffs.some(b => b.frame === "colmillos")
    ? deck.weapons.find(w => w.position === "main")?.masterId : undefined;
  const bladeDefense = blade === "1040016100" ? "ushumgal" : blade === "1040908800" ? "tanzanite" : undefined;
  if (bladeDefense) warnings.add("剣気不足時は防御効果なしと仮定。ウシュムガルは通常攻撃に1回反撃、タンザナイトブレイドは被弾後の次の単体攻撃から幻影を適用します（暫定）。");
  const pledge = config.protagonist.jobId === "470301" ? buffs.find(b => b.frame === "pledge")?.amount ?? 0 : 0;
  if (pledge) warnings.add("護りの宣誓の敵対心は基準100に対しLvごとに＋20（最大＋100）を暫定使用します。");
  const jobHostility = (energized ? 100 : 0) + (state.weaponCasts?.mana?.key === "rapture" ? 10 : 0) + mountedHostility + (buffs.some(b => b.frame === "mechanicHate" || b.frame === "hostility" || b.frame === "diligence") ? 200 : 0) - (buffs.some(b => b.frame === "vanishing" || b.frame === "sneak") ? 100 : 0)
    + (buffs.some(b => b.frame === "cavalryTarget" || b.frame === "guardian" || b.frame === "stanceEnd") ? 500 : 0)
    + (relic ? 100 : 0) + Math.min(5, pledge) * 20;
  // Into Hiding is innate from Infamy 0. Only filter single-target attacks, not party-wide specials.
  const hidden = living.length > 1 && (config.protagonist.jobId === "170401" || buffs.some(b => b.frame === "hidden"));
  const eligible = hidden ? living.filter(slot => slot !== 0) : living;
  const selection = protector === undefined
    ? selectEnemyTarget(eligible, safe ? -safe : Math.max(-90, (main.has("1053") ? oldSchoolHostility : hostility) + jobHostility), mode, hidden && settings.target === "0" ? "auto" : settings.target, random,
      Object.fromEntries(front.map(member => [member.slot, characterLb(member).hostility +
        (activeStats(state, member.slot, state.turn).some(b => b.frame === "diversion" || b.frame === "successor") ? 30 : 0)])))
    : { slot: protector, weighted: false, probabilities: [{ slot: protector, percent: 100 }] };
  if (!selection) return;
  if (selection.slot === 0 && cover === undefined && buffs.some(b => b.frame === "zealCover")) {
    const ally = characters.filter(c => living.includes(c.characterSlot))
      .sort((a,b) => b.currentHpPercent - a.currentHpPercent)[0];
    if (ally) Object.assign(selection, { slot: ally.characterSlot, weighted: false, probabilities: [{ slot: ally.characterSlot, percent: 100 }] });
  }
  const spartan = config.protagonist.jobId === "110301";
  const greatShield = ["110001","110101","110201"].includes(config.protagonist.jobId ?? "");
  const passive = rareJobReaction(config.protagonist.jobId);
  const chance = settings.jobReactionChance ?? passive?.defaultChance;
  const jobReaction = passive && chance ? { name: passive.name, counter: passive.counter, chance } : undefined;
  if (passive && settings.jobReactionChance === undefined)
    warnings.add(chance ? passive.name + "の発動率は" + chance + "%を暫定使用します。" :
      passive.name + "は発動率未確認のため、指定時のみ抽選します。");
  if (jobReaction?.counter) warnings.add("逆襲は通常攻撃の初撃を回避し、1倍で1回反撃と仮定。");
  const greatShieldChance = greatShield ? settings.greatShieldChance ?? greatShieldRate : undefined;
  if (greatShield && settings.greatShieldChance === undefined)
    warnings.add("大盾の発動率は" + greatShieldRate + "%を暫定使用。敵の1行動内では同じ判定を使います。");
  const undauntableChance = spartan ? settings.undauntableChance ?? spartanRates.cut : undefined;
  if (spartan && settings.undauntableChance === undefined)
    warnings.add(`窮地への抗拒の50%カットは発動率${spartanRates.cut}%を暫定使用。敵の1行動内では同じ判定を使います。`);
  if (undauntableChance) warnings.add("窮地への抗拒は他のカットに50ポイント加算（合計最大100%）し、ブロックとは乗算する仮定です。");
  // LB 59 grants 1/2/3%. A scenario may override the combined chance, including with zero.
  const serene = config.protagonist.jobId === "280201"
    ? activeStats(state,0,state.turn).find(b => b.frame === "sereneDance")?.amount ?? 0 : 0;
  const gauntlet = gauntletStage(config.protagonist.jobId, mainId);
  if (gauntlet) warnings.add("鬼神の籠手は完全回避率5%（10%説あり）、他の回避を含めて敵1行動につきゲージ＋5%を1回と仮定します。");
  const protagonistDodge = settings.dodge?.["0"] ??
    Math.min(100, serene * (settings.dancerDodge ?? 0) + 5 * chipCount(state.weaponCasts?.companion, "agility") + config.completion.dodgePercent + (config.protagonist.otherLimitBonusLevels?.["59"] ?? 0) +
      (config.protagonist.jobId === "240301" ? Math.min(15, 1.5 * (state.turn - 1)) : 0) +
      (config.protagonist.jobId === "440301" ? Math.min(20, 2 * enemyDebuffCount) : 0));
  const { slot } = selection;
  const ally = front.find(c => c.slot === slot);
  const targetLb = characterLb(ally);

  const commander = !slot && config.protagonist.jobId === "470301" && (config.protagonist.masterLevel ?? 0) >= 20 &&
    settings.guardSlots?.includes(0);
  const weapon = deck.weapons.find(w => w.position === "main");
  const saint = emblemMainSkill(config.protagonist.jobId, weapon?.masterId) === "pilgrimage" ? weapon?.emblem : undefined;
  const songEmblem = emblemMainSkill(config.protagonist.jobId, weapon?.masterId) === "chanteuse" && weapon?.emblem === "英勇";
  const moshBoost = emblemMainSkill(config.protagonist.jobId, weapon?.masterId) === "helmholtz" &&
    weapon?.emblem === "天聖" && (state.weaponCasts?.moshUntil ?? 0) > state.turn ? 50 : 0;
  const saintResistance = !slot && saint === "英勇" ? 25 : 0;
  const shieldResistance = commander ? Math.min(100, (config.protagonist.shieldCount ?? 0) * (settings.resistancePerShield ?? 0)) : 0;
  if (commander && incomingChance !== undefined)
    warnings.add("シールドコマンダーはガード中のみ弱体耐性＋" + shieldResistance + "%（所持盾数×指定値・暫定）。");
  const songResistance = (slot ? 0 : (songEmblem ? 15 : 0) + 10 * chipCount(state.weaponCasts?.companion, "tough")) + activeStats(state, slot, state.turn)
    .reduce((sum, row) => sum + (row.frame === "stanceEnd" ? -100 : row.frame === "bout" || row.frame === "lapinBack" || row.frame === "enthusiasm" ? 100 : row.frame === "arcane" || row.frame === "stance" ? 50 : ["lava","phalanxResistance","higanResist","extinction","madResistance","asceticDefense","highImmunity","syringeResist","resist","pilfer", "conclusionResist", "cavalryResistance"].includes(row.frame) ? row.amount : 0), 0);
  const monkLevel = slot === 0 && config.protagonist.jobId === "430301" && (config.protagonist.masterLevel ?? 0) >= 20
    ? state.weaponCasts?.martialLevel ?? 0 : 0;
  const actor = ally ? characterWeaponActor(ally, deck) : deck.protagonist;
  const view = ally ? { ...deck, protagonist: actor,
    effectiveWeaponSkillEffects: deck.effectiveWeaponSkillEffects?.filter(e => !e.protagonistOnly) } : deck;
  const skills = calculateOtherWeaponSkills(view);
  const counter = state.weaponCasts?.counter;
  const stance = !ally && !!counter && counter.expires > state.turn && counter.rank !== "belt" && counter.rank !== "wrestler" && counter.rank !== "sumo" && counter.rank !== "sword" && (counter.rank !== undefined || main.has("1557"));
  const gemBarrier = !ally && main.has("458");
  const cut = main.has("486"); // Applied per hit to the protagonist only, including party-wide attacks.
  const dodgeHeal = actor.elementCode === "4" && view.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "1197" && matchesWeaponSkillTarget(view,e));
  const counterChance = !ally && main.has("579") ? settings.counterChance ?? observedProcChance(deck, "579") : undefined;
  if (!ally && main.has("579") && counterChance === undefined)
    warnings.add("血啜りの一閃は発動率未確認のため、指定時だけ実HP減少後に抽選します。");
  const clarity = skills.dodgeCounter;
  const { earringDodge, earringCounter, resistance } = reactionEnhancements(ally);
  if (stance || gemBarrier || clarity || counterChance || earringDodge || earringCounter)
    warnings.add("回避カウンターは単体通常攻撃が対象。優先順、倍率、減衰とゲージは暫定です。");
  if (ally || fullCt) warnings.add("仲間の被ダメージは武器・召喚石・大事なもの・覚醒・指輪・耳飾り・AFと対応する防御・属性軽減LBを反映。重複時の端数処理は暫定です。");
  function defender(position: number) {
    const member = front.find(c => c.slot === position);
    const element = member?.elementCode ?? deck.protagonist.elementCode;
    const lb = characterLb(member);
    const gainModifier = chargeModifier(deck, state, member) + moshBoost;
    const scoped = member ? { ...deck, protagonist: characterWeaponActor(member, deck),
      effectiveWeaponSkillEffects: deck.effectiveWeaponSkillEffects?.filter(e => !e.protagonistOnly) } : deck;
    const memorialItems = config.protagonist.memorialItems;
    // Keep the actor's DEF (including garrison) from the ordinary prediction. Only
    // affinity and elemental cuts depend on the element rolled for each hit.
    const hp = characters.find(c => c.characterSlot === position)?.currentHpPercent;
    const enhancements = defensiveEnhancements(member, hp);
    const overrideDodge = settings.dodge?.[String(position) as "1"|"2"|"3"|"4"|"5"];
    const dodges = activeStats(state, position, state.turn);
    const mornings = (dodges.find(b => b.frame === "velocityDodge")?.amount ?? 0) + (dodges.find(b => b.frame === "mornings")?.amount ?? 0)
      + (dodges.find(b => b.frame === "jamming")?.amount ?? 0) + (dodges.some(b => b.frame === "guerrilla") ? 50 : 0);
    const dodge = member ? overrideDodge ?? Math.min(100, enhancements.dodge + mornings) : Math.min(100, protagonistDodge + mornings +
      activeStats(state, 0, state.turn).reduce((n, b) => n + (b.frame === "hiding" || b.frame === "primalDodge" || b.frame === "step" ? b.amount : 0), 0));
    const profile = { slot: position, gainModifier, dodge,
      gauge: chargeGain(5, gainModifier) + lb.counterGauge,
      damageUp: (position === slot ? clarity : calculateOtherWeaponSkills(scoped).dodgeCounter)?.damageUp.effectivePercent ?? 0,
      ...(lb.dodge && overrideDodge === undefined ? { lbDodge: lb.dodge } : {}),
      ...(lb.reflect ? { lbReflect: lb.reflect } : {}),
      ...(lb.counterAmp || lb.normalAmp ? { counterAmpAdjustment: lb.counterAmp - lb.normalAmp } : {}),
    };
    function reductions(hit: string) {
      const superior = elementalSuperiorityPercent(element, hit) > 0;
      return [...(superior && dodges.some(b => b.frame === "velocityGuard") ? [20] : []), ...characterElementReductions(deck, defeated, hit, member), ...enhancements.reductions(hit, superior)];
    }
    const convert = dodges.some(b => b.frame === "cathedral" || b.frame === "swordIce");
    const forced = phalanxElement(state.allyBuffs?.[position], state.turn)
      ?? (convert ? favorableHitElement(deck.protagonist.elementCode) : undefined);
    const elements = forced || (enemy.name === "ユーズド・木人" && enemy.elementCode === "7")
      ? Array.from("火水土風光闇", (name, i) => {
        const elementCode = String(i + 1);
        const bonuses = !member
          ? resolveProtagonistIncomingDamageBonuses(config.protagonist, elementCode, config.modifiers) : undefined;
        const items = calculateMemorialItemModifiers(memorialItems, element ?? "", elementCode);
        return { name, elementCode, enemyAttack: incomingAttackPower({ ...enemy, attack: enemy.attack ?? 10000, elementCode }, element),
          elementalDamageReductionPercents: [
            ...(bonuses?.elementalDamageReductionPercents ?? []),
            ...items.incomingElementalDamageReductionPercents,
            ...reductions(elementCode),
            ...resolveWeaponDamageReductions(scoped, elementCode),
          ] };
      }) : undefined;
    const target = elements ? { ...profile, elements: forced ? [elements[Number(forced) - 1]] : elements } : profile;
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
  const od = jobOverdriveReduction(config.protagonist.jobId);
  if (od.warning && enemy.hasModeGauge !== false) warnings.add(od.warning);
  return { ...selection, gloryBlock, bladeDefense,
    ...(state.weaponCasts?.talismanCutTurn === state.turn ? { talismanCutElement: favorableHitElement(deck.protagonist.elementCode) } : {}),
    guardSlots: settings.guardSlots, enemyDA: settings.enemyDA, enemyTA: settings.enemyTA, ...(enmity ? { enmity: true, enmityElement: favorableHitElement(deck.protagonist.elementCode) } : {}), ...(nobless ? { nobless: true } : {}), ...(cover !== undefined ? { covered: true } : {}), ...(feral ? { feral: true } : {}), mode, stance, gemBarrier, cut, dodgeHeal, counterChance,
    earringDodge, earringCounter,
    ...(gauntlet ? { gauntlet: true, gauntletDodge: settings.dodge?.["0"] === undefined ? 5 : 0 } : {}),
    protagonistDodge, jobReaction, undauntableChance, greatShieldChance, overdriveReductionPercent: config.completion.overdriveReductionPercent + od.percent,
    ...(substitute ? { substitute: true, aegis: spartan || config.protagonist.jobId === "110201" } : {}),
    extraCut: settings.extraCut ?? 0,
    ...(saint === "魔獄" ? { holyGuard: true } : {}),
    chance: clarity?.chance.effectivePercent ?? 0,
    ...(incomingChance === undefined ? {} : { incomingChance: debuffChance(incomingChance, 0,
      skills.debuffResistance.effectivePercent + targetLb.resistance + resistance + songResistance + saintResistance + shieldResistance + monkLevel * 2, 5 * chaosStage(state.weaponCasts?.chaosUntil, state.elapsedSeconds ?? 0)) }),
    ...profile, ...(specialTargets ? { specialTargets } : {}) };
}
