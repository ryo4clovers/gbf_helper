import { applyMallet, canShield, crestReady, openingQuirk, quirkStateSchema, quirkStats, takeQuirkDamage } from "./quirkTriggers.js";
import { getQuirk } from "@gbf/calculator/character/quirkArtifact.js";
import { artifactConditionsSchema, incomingDispel, onKnockout, periodicDebuff, rescueActive, rescueSchema, rewardRules, rewardsSchema, settleRewards, strongestFront, type ArtifactConditions } from "./artifactTriggers.js";
import { calculateChainBurst } from "@gbf/calculator/damage/common/chainBurst.js";
import { consumeTaken, healingEchoesSchema, takenSchema } from "./characterAbility.js";
import { actionProgressFor, partyActionProgressSchema, recordTarget, type ActionProgress } from "@gbf/calculator/character/artifactActions.js";
import { finishSpending, loseHp, setCharge, turnSpendingSchema, type SpendingState } from "./turnSpending.js";
import { partyAbilityProgressSchema, recordAbilityDamage, type AbilityProgress } from "@gbf/calculator/character/abilityProgress.js";
import { artifactBattleEffects, artifactValue, chargeSpentSupplemental } from "@gbf/calculator/character/characterArtifact.js";
import { addSeconds, elapsedAtStart, validActionSeconds, validDuration, validDurations, type ActionSeconds } from "./battleTime.js";
import { chargeFromDamage, rollIncomingDamage, selectLowStrikeTarget } from "./lignoidAttack.js";
import { divineStampBookEnabled, receivesDivineStampBook } from "@gbf/calculator/character/characterIdentity.js";
import { advanceEnemyCt, enemyCtSchema } from "./enemyCt.js";
import { finishAssassin } from "./weaponAssassin.js";
import { addModeDamage, finishModePhase, initialModeBar, modeBarSchema, modeNames, type ModeBar } from "./enemyMode.js";
import { countActiveBuffs, expireAllyBuffs, updateOaths, mitigateHit } from "./weaponBuffs.js";
import { activeDebuffs, cleanseLatest, debuffAmount, debuffEffects, debuffName, debuffRoll, putDebuff, removableEnemyDebuff, type BattleMode, type EnemyDebuff } from "./battleDebuffs.js";
import { addWeaponStacks, bloodsipMultiplier, cursedHalberd, dodgeHeal, gemBarrier, percentRecovery, cappedRecovery, sunDrainCap } from "@gbf/calculator/weapon/weaponEventRules.js";
import { bodyDamageForMultiplier } from "./battleHitDamage.js";
import { calculateCrewSupportEffects } from "@gbf/calculator/environment/crewSupportConfig.js";
import { resolveFighterOriginIncoming } from "@gbf/calculator/protagonist/fighterOriginReactions.js";
import { fighterLoadoutFromDeck } from "@gbf/calculator/protagonist/protagonistAbilities.js";

// v2 separates shared ability modifiers from protagonist LB/completion totals.
export const BATTLE_SETUP_STORAGE_KEY = "gbf-helper-battle-setup-v2";

// Display stats must have been resolved before entering the battle.
export function battleSetupStatIssues(deck: { characters?: Payload[] }) {
  return (deck.characters ?? [])
    .filter((character: Payload) => character.position === "front")
    .flatMap((character: Payload) => {
      const missing = [
        ["hpOverride", "表示HP"],
        ["attackOverride", "表示ATK"],
      ]
        .filter(([key]) => !Number.isSafeInteger(character[key]) || character[key] <= 0)
        .map(([, label]) => label);
      return missing.length
        ? [
            `前衛${character.slot}（${character.nameHint ?? character.characterId}）の${missing.join("・")}が未入力です。編成画面のキャラ欄で自動算出または表示値の入力を行ってください。`,
          ]
        : [];
    });
}
export const SIMULATION_MODES = Object.freeze({
  normal: "normal",
  downside: "downside",
  upside: "upside",
});

function copy<T>(value: T): T {
  return structuredClone(value);
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function normalizedRate(value: number) {
  return Number.isFinite(value) ? clamp(value, 0, 100) : 0;
}

export function resolveDamageMultiplier(
  mode: string,
  minimum: number,
  maximum: number,
  step: number,
  randomSource = Math.random,
) {
  if (mode === SIMULATION_MODES.downside) return minimum;
  if (mode === SIMULATION_MODES.upside) return maximum;
  const count = Math.round((maximum - minimum) / step);
  return minimum + Math.floor(randomSource() * (count + 1)) * step;
}

export function resolveCritical(mode: string, ratePercent: number, randomSource = Math.random) {
  const rate = normalizedRate(ratePercent);
  if (mode === SIMULATION_MODES.downside) return rate >= 100;
  if (mode === SIMULATION_MODES.upside) return rate > 0;
  if (rate <= 0) return false;
  if (rate >= 100) return true;
  return randomSource() * 100 < rate;
}

export function resolveAttackCount(
  mode: string,
  doubleAttackRatePercent: number,
  tripleAttackRatePercent: number,
  randomSource = Math.random,
) {
  const doubleRate = normalizedRate(doubleAttackRatePercent);
  const tripleRate = normalizedRate(tripleAttackRatePercent);
  if (mode === SIMULATION_MODES.downside) {
    if (tripleRate >= 100) return 3;
    if (doubleRate >= 100) return 2;
    return 1;
  }
  if (mode === SIMULATION_MODES.upside) {
    if (tripleRate > 0) return 3;
    if (doubleRate > 0) return 2;
    return 1;
  }
  if (tripleRate > 0 && randomSource() * 100 < tripleRate) return 3;
  if (doubleRate > 0 && randomSource() * 100 < doubleRate) return 2;
  return 1;
}

export function resolveEnemyAttackDamage(
  mode: string,
  minimumDamage: number,
  maximumDamage: number,
  randomSource = Math.random,
) {
  const minimum = Math.max(0, Math.ceil(minimumDamage));
  const maximum = Math.max(minimum, Math.ceil(maximumDamage));
  if (mode === SIMULATION_MODES.downside) return maximum;
  if (mode === SIMULATION_MODES.upside) return minimum;
  return minimum + Math.floor(randomSource() * (maximum - minimum + 1));
}

function combatantFromDeck(
  entry: Payload,
  fallbackName: string,
  fallbackElement: string,
  initialCharge = 0,
  calculatedMaxHp?: number,
) {
  const maxHp = Math.max(
    1,
    Math.floor(
      calculatedMaxHp !== undefined && Number.isFinite(calculatedMaxHp) && calculatedMaxHp > 0
        ? calculatedMaxHp
        : (entry.hpOverride ?? 1),
    ),
  );
  return {
    id: entry.characterId ?? "protagonist",
    name: entry.nameHint ?? fallbackName,
    elementCode: entry.elementCode ?? fallbackElement,
    slot: entry.slot ?? 0,
    hp: maxHp,
    maxHp,
    charge: initialCharge,
    buffs: [],
    debuffs: [],
  };
}

type Payload = Record<string, any>;
type Combatant = Payload & SpendingState & { hp: number; charge: number };

export interface BattleState {
  schemaVersion: 1;
  turn: number;
  selectedPartyId: string;
  enemy: {
    name: string;
    elementCode: string;
    attacks: boolean;
    hp: number;
    maxHp: number;
    buffs: Payload[];
    bounty?: number;
    initialDebuffCount?: number;
    overdriveRemaining?: number;
    hasModeGauge?: boolean;
    modeBar?: ModeBar;
    debuffs: Payload[];
  };
  party: Combatant[];
  reserves?: Combatant[];
  rewardRules?: ReturnType<typeof rewardRules>;
  rewards?: ReturnType<typeof rewardsSchema.parse>;
  potionGauge?: number;
  items: Record<string, number>;
  summons: Payload[];
  events: Payload[];
  turnSummaries?: { turn: number; members: { label: string; gauge: number }[]; normalHits: number; burst?: number }[];
  nextEventId: number;
  actionState?: Payload;
  finishedAtSeconds?: number;
  finalActionProgress?: Record<string, ActionProgress>;
  finalAbilityProgress?: Record<string, AbilityProgress>;
  warnings?: string[];
  damageCompleteness?: string;
}

export function battleEnemyMaxHp(enemy: {name?: string; maxHp?: number}) {
  // オールド・木人の実測値（calculator-current-spec.md の焔の約定・CB検証）。
  return enemy.maxHp ?? (enemy.name === "オールド・木人" ? 1_000_000_000 : 1_000_000);
}

// Older calculator handoffs supplied a generic 1M even when the preset omitted HP.
export function migrateTrainingDummyHp(setup: Payload) {
  const enemy = setup.request?.enemy;
  if (enemy?.name === "オールド・木人" && enemy.maxHp == null && setup.enemyMaxHp === 1_000_000)
    setup.enemyMaxHp = battleEnemyMaxHp(enemy);
}

export function createInitialBattleState(setup: Payload, random = Math.random): BattleState {
  const deck = setup.request.deckConfig;
  const crewSupportEffects = calculateCrewSupportEffects(deck.protagonist.crewSupport);
  const protagonist = combatantFromDeck(
    deck.protagonist,
    deck.protagonist.jobNameHint ?? "主人公",
    deck.protagonist.elementCode,
    crewSupportEffects.battleStartChargeGaugePercent,
  );
  if (Number.isFinite(setup.protagonistMaxHp) && setup.protagonistMaxHp > 0) {
    protagonist.hp = protagonist.maxHp = Math.floor(setup.protagonistMaxHp);
  }
  const stamp = divineStampBookEnabled(deck.protagonist.memorialItems, setup.request.modifiers);
  const characters = deck.characters
    .filter((character: Payload) => character.position === "front")
    .sort((left: Payload, right: Payload) => left.slot - right.slot)
    .map((character: Payload) =>
      combatantFromDeck(
        character,
        `キャラクター${character.slot}`,
        deck.protagonist.elementCode,
        Math.min(100, crewSupportEffects.battleStartChargeGaugePercent + (stamp && receivesDivineStampBook(character.characterId) ? 10 : 0)),
        setup.characterMaxHp?.[character.slot],
      ),
    );
  const lantern = deck.characters.some((actor: Payload) => getQuirk(actor) === "lantern");
  for (const member of [protagonist, ...characters]) {
    const actor = deck.characters.find((c: Payload) => c.slot === member.slot);
    const af = actor && artifactBattleEffects(actor);
    if (af) member.af = af;
    const quirk = openingQuirk(af?.quirk, lantern, random);
    if (quirk) member.quirk = quirk;
    const shield = Math.max(setup.initialShields?.[member.slot] ?? 0, af?.barrier ?? 0);
    if (Number.isSafeInteger(shield) && shield > 0) member.shield = { amount: shield, expiresOnTurn: Number.MAX_SAFE_INTEGER };
    const initialHp = member.slot === 0 ? setup.protagonistInitialHp : setup.characterInitialHp?.[member.slot];
    if (Number.isSafeInteger(initialHp) && initialHp > 0) {
      if (setup.initialHpResolved) loseHp(member, member.maxHp - initialHp, "hpCost");
      else member.hp = Math.min(member.maxHp, initialHp);
    } else if (af?.delayedCap || af?.quirk === "gem") loseHp(member, Math.floor(member.maxHp * 20 / 100), "hpCost");
  }
  const rewards = rewardRules(deck.characters);
  const reserves: Combatant[] = deck.characters.filter((c: Payload) => c.position === "back")
    .sort((a: Payload, b: Payload) => a.slot - b.slot).map((actor: Payload) => ({
      ...combatantFromDeck(actor, "サブ" + (actor.slot - 3), deck.protagonist.elementCode,
        crewSupportEffects.battleStartChargeGaugePercent, setup.characterMaxHp?.[actor.slot]),
      hasStats: !!(actor.hpOverride && actor.attackOverride),
      af: artifactBattleEffects(actor), period: artifactValue(actor, "sub_member_periodic_random_debuff"),
    }));
  for (const member of reserves) {
    const quirk = openingQuirk(member.af?.quirk, lantern, random);
    if (quirk) member.quirk = quirk;
    if (member.af?.quirk === "gem") {
      loseHp(member, Math.floor(member.maxHp / 5), "hpCost");
      grantShield(member, 10000, Number.MAX_SAFE_INTEGER, 1);
    }
  }
  const enemyMaxHp = Math.max(1, Math.floor(setup.enemyMaxHp ?? battleEnemyMaxHp(setup.request.enemy)));
  const modeBar = initialModeBar(setup.request.enemy, setup.request.deckConfig.protagonist.jobCompletionOverdriveSuppression);
  const summons = [
    ...deck.summons
      .filter((summon: Payload) => summon.position === "main" || summon.position === "grid")
      .map((summon: Payload) => ({
        id: `deck:${summon.position}:${summon.slot}`,
        summonId: summon.summonId,
        name: summon.nameHint ?? summon.summonId,
        used: false,
      })),
    ...(setup.request.supportSummon
      ? [
          {
            id: "support",
            name: setup.request.supportSummon.nameHint ?? setup.request.supportSummon.summonId,
            summonId: setup.request.supportSummon.summonId,
            transcendenceStage: setup.request.supportSummon.transcendenceStage,
            uncapLevel: setup.request.supportSummon.uncapLevel,
            used: false,
          },
        ]
      : []),
  ];

  return {
    schemaVersion: 1,
    turn: 1,
    selectedPartyId: protagonist.id,
    ...(rewards ? { rewardRules: rewards } : {}),
    ...(reserves.some(m => m.af?.entry || m.period || m.af?.quirk) ? { reserves } : {}),
    enemy: {
      name: setup.request.enemy.name ?? "敵",
      elementCode: setup.request.enemy.elementCode,
      ...(setup.request.battleEffects?.enemyDebuffCount ? { initialDebuffCount: setup.request.battleEffects.enemyDebuffCount } : {}),
      attacks: setup.request.enemy.name === "ユーズド・木人",
      hp: enemyMaxHp,
      maxHp: enemyMaxHp,
      ...(modeBar ? { hasModeGauge: true, modeBar } : setup.request.enemy.hasModeGauge !== undefined
        ? { hasModeGauge: setup.request.enemy.hasModeGauge } : {}),
      buffs: [],
      debuffs: [],
    },
    party: [protagonist, ...characters],
    items: { curePotion: crewSupportEffects.curePotionCount },
    summons,
    events: [],
    nextEventId: 1,
  };
}

function appendEvent(state: BattleState, event: Payload) {
  state.events.unshift({ id: state.nextEventId, turn: state.turn, ...event });
  state.nextEventId += 1;
}

function applyRecovery(next: BattleState, target: Payload, amount: number, note: string, actor = target.name) {
  if (amount <= 0) return;
  target.hp += amount;
  appendEvent(next, { kind: "heal", actor, target: target.name, amount, note });
}

function dispelAll(next: BattleState) {
  const before = next.enemy.buffs.length;
  next.enemy.buffs = next.enemy.buffs.filter(buff => buff.removable === false);
  return before - next.enemy.buffs.length;
}

type Overdrive = { capacity?: number; party: number; mc: number; suppression?: Record<number, number>; modeCut?: Record<number, number> };

function finishPartySpending(next: BattleState, overdrive?: Overdrive) {
  let hits = 0;
  for (const member of next.party) {
    const lost = finishSpending(member);
    if (!member.af || member.hp <= 0 || next.enemy.hp <= 0) continue;
    const damage = lost * (member.af.hpLossMultiplier ?? 0);
    if (damage) {
      hits += applyPackets(next, [{ kind: "damage", actorPosition: member.slot, damage, plain: true,
        note: "AF・無属性ダメージ（HP減少 " + lost + " × " + member.af.hpLossMultiplier + "）" }], next.actionState, overdrive).hits;
    }
    const bonus = chargeSpentSupplemental(member.af.chargeSupplementalMax, member.chargeSpentLastTurn, next.enemy.maxHp);
    if (bonus) appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null,
      note: "AF・奥義ゲージ" + member.chargeSpentLastTurn + "%消費で翌ターン与ダメージ+" + bonus });
  }
  if (hits) settleMode(next, 0);
  return hits;
}

function applyArtifactTurnEnd(next: BattleState, mode: BattleMode, random: () => number) {
  let dispeller: Payload | undefined;
  for (const member of next.party) {
    const af = member.af;
    if (member.hp <= 0) continue;
    const regen = Math.max(af?.regeneration ?? 0, rescueActive(member, "regen", next.turn) ? 1000 : 0);
    if (regen) applyRecovery(next, member, cappedRecovery(regen, regen, member.maxHp, member.hp), "AF・再生");
    if (rescueActive(member, "uplift", next.turn)) member.charge = Math.min(100, member.charge + 10);
    if (!af) continue;
    if (af.dispelChance > (dispeller?.af.dispelChance ?? 0)) dispeller = member;
    if (af.lowEnemyHeal && !member.afHealUsed && next.enemy.hp * 2 <= next.enemy.maxHp) {
      member.afHealUsed = true;
      applyRecovery(next, member, cappedRecovery(af.lowEnemyHeal, af.lowEnemyHeal, member.maxHp, member.hp), "AF・敵HP50%以下（1回）");
    }
    if (af.quirk === "gem" && canShield(member) && !member.quirk?.barrierUsed) {
      (member.quirk ??= {}).barrierUsed = true;
      grantShield(member, 10000, Number.MAX_SAFE_INTEGER, next.turn + 1);
      appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null, note: "幻麗の玉石・瀕死バリア10,000" });
    }
    if (crestReady(next, member)) {
      (member.quirk ??= {}).crestStart = next.turn + 1;
      appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null, note: "極彩の幻紋（5T）" });
    }
    if (af.quirk !== "gem" && af.barrier && next.turn % 5 === 0 && grantShield(member, af.barrier, Number.MAX_SAFE_INTEGER, next.turn + 1)) {
      appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null,
        note: "AF・バリア " + af.barrier });
    }
  }
  if (dispeller && next.enemy.buffs.some(buff => buff.removable !== false) &&
      debuffRoll(mode, dispeller.af.dispelChance, random)) {
    const count = dispelAll(next);
    appendEvent(next, { kind: "effect", actor: dispeller.name, target: next.enemy.name, amount: null,
      note: "AF・強化効果を" + count + "個解除" });
  }
}

function grantShield(member: Payload, amount: number, expiresOnTurn: number, turn: number) {
  if (turn < (member.shield?.expiresOnTurn ?? 0) && amount < member.shield.amount) return false;
  member.shield = { amount, expiresOnTurn };
  return true;
}

function applyDrain(next: BattleState, target: Payload, damage: number) {
  applyRecovery(next, target, cappedRecovery(damage, sunDrainCap, target.maxHp, target.hp), "教皇と太陽の祝福・吸収");
}

function counterHit(next: BattleState, generated: Payload, target: Payload, base: number, source: string, random: () => number) {
  const reaction = generated.incomingAttack;
  const result = (target.slot === 0 ? generated.protagonistCalculation : generated.counterCalculation)
    ?? generated.events.findLast((e: Payload) => e.kind === "normal" && e.actorPosition === target.slot)?.calculation;
  const gain = Math.min(reaction.gauge, 100 - target.charge);
  target.charge += gain;
  if (!result) {
    next.damageCompleteness = "partial";
    appendEvent(next, { kind: "unresolved", actor: target.name, target: next.enemy.name, amount: null,
      note: source + "・奥義ゲージ+" + gain + "（反撃ダメージ未加算）" });
    return;
  }
  // Only the target's own unsplit hit. No echoes or additional swings from the previous action.
  const multiplier = base + reaction.damageUp / 100;
  const critical = result.criticalBodyDamage;
  const criticalBonus = (critical && resolveCritical(reaction.mode, critical.effectiveWeaponSkillCriticalRatePercent, random)
    ? (critical.criticalDamageMultiplier - 1) * 100 : 0)
    + (result.guaranteedCriticalBodyDamageDistribution ? result.protagonistNormalAttackSupport.criticalDamageBonusPercent : 0);
  const taken = next.actionState?.artifactTaken?.percent ?? 0;
  const damage = bodyDamageForMultiplier(result, multiplier * resolveDamageMultiplier(reaction.mode, .95, 1.05, .001, random),
    criticalBonus, { attenuation: { ...result.bodyDamageAttenuation, randomTargetHitCount: 1,
      enemyDamageTakenAmplificationPercent: Math.max(result.bodyDamageAttenuation.enemyDamageTakenAmplificationPercent ?? 0, taken),
      postAttenuationPercent: result.bodyDamageAttenuation.postAttenuationPercent + (reaction.counterAmpAdjustment ?? 0) } });
  if (taken && next.actionState) consumeTaken(next.actionState, "damage", damage);
  if (damage && target.af?.actions && next.actionState) actionProgressFor(next.actionState, target.slot).hits++;
  next.enemy.hp = Math.max(0, next.enemy.hp - damage);
  appendEvent(next, { kind: "damage", actor: target.name, target: next.enemy.name, amount: damage,
    note: source + " ×" + Number(multiplier.toFixed(4)) + "・奥義ゲージ+" + gain + "（暫定）" });
  if (next.actionState?.gale && damage > 0) next.actionState.gale.hits++;
  if (next.actionState?.assassin && damage > 0) next.actionState.assassin.hits++;
  if (generated.drainSlots?.includes(target.slot)) applyDrain(next, target, damage);
}

/** One incoming normal hit. Only a real dodge triggers the weapon heal. */
function avoidIncoming(next: BattleState, generated: Payload, target: Payload, random: () => number) {
  const r = generated.incomingAttack;
  const casts = target.slot === 0 ? next.actionState?.weaponCasts : undefined;
  const roll = (rate: number) => resolveCritical(r.mode, rate, random);
  const log = (note: string) => appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note });
  if (roll(debuffAmount(next.actionState?.weaponDebuffs ?? [], "accuracy"))) {
    log("復讐者の才賢・命中率DOWN");
    return true;
  }
  if (roll(debuffAmount(next.actionState?.weaponDebuffs ?? [], "storm"))) {
    log("暴威の嵐・攻撃ミス");
    return true;
  }
  const buffs = next.actionState?.allyBuffs?.[target.slot];
  if (buffs?.["1405_21"]) {
    delete buffs["1405_21"];
    log("羊姿玉質・完全回避を消費");
    return "complete";
  }
  if (buffs?.["1062_3"]) {
    if (--buffs["1062_3"].count === 0) delete buffs["1062_3"];
    log("寂寞無為・通常攻撃を回避");
    counterHit(next, generated, target, 2.5, "寂寞無為・回避カウンター", random);
    return true;
  }
  if (casts?.dodge) {
    casts.dodge = false;
    log("セイスヘイヴン・回避");
  } else if (casts?.protection) {
    casts.protection--;
    log("コンチネンタル・テーラー・被ダメージ無効");
    return true;
  } else if ((r.lbDodge && roll(r.lbDodge)) || roll(r.dodge)) {
    log("通常攻撃を回避");
  } else {
    const stance = r.stance && casts?.counter;
    const gem = !stance && r.gemBarrier && generated.events.some((e: Payload) =>
      e.kind === "normal" && e.actorPosition === 0 && roll(gemBarrier.chancePercent));
    if (!stance && !gem && r.earringDodge && roll(r.earringDodge)) {
      log("耳飾り・通常攻撃を回避");
      counterHit(next, generated, target, 1.5, "耳飾り・回避カウンター", random);
      return true;
    }
    if (!stance && !gem && !roll(r.chance)) return false;
    if (stance && --stance.count === 0) delete casts.counter;
    log((stance ? "修験の構え" : gem ? "七宝石の結界" : "見切・括目・不可侵・意志") + "・通常攻撃を回避");
    counterHit(next, generated, target, stance ? 1.5 : gem ? gemBarrier.counterMultiplier : 1, "回避カウンター", random);
  }
  if (r.dodgeHeal) applyRecovery(next, target, cappedRecovery(dodgeHeal, dodgeHeal, target.maxHp, target.hp), "深山遊狐");
  return true;
}

function applyWeaponRecoveries(next: BattleState, recoveries: Payload[]) {
  for (const entry of recoveries) {
    const member = next.party.find(m => m.slot === entry.slot);
    if (!member || member.hp <= 0 || (entry.requiresMain && next.party[0].hp <= 0)) continue;
    if (entry.minimumBuffs) {
      const count = countActiveBuffs(next.actionState ?? {}, member, next.turn) + entry.additionalBuffs;
      appendEvent(next, { kind: "effect", actor: entry.name, target: member.name, amount: null,
        note: "ターン末の強化効果 " + count + "個（" + (count >= entry.minimumBuffs ? "発動" : "条件未達") + "）" });
      if (count < entry.minimumBuffs) continue;
    }
    applyRecovery(next, member, percentRecovery(entry.healingPercent, entry.healingCap, member.maxHp, member.hp),
      "ターン終了時HP回復", entry.name);
    const gain = Math.min(100 - member.charge, entry.gauge ?? 0);
    if (gain) {
      member.charge += gain;
      appendEvent(next, { kind: "effect", actor: entry.name, target: member.name, amount: null,
        note: "ターン終了時奥義ゲージ+" + gain });
    }
  }
}

type TurnOptions = {
  actionSeconds?: ActionSeconds;
  enemyAttack?: Payload;
  consumeCharge?: boolean;
  random?: () => number;
  artifactConditions?: ArtifactConditions;
  fixedMode?: "normal" | "overdrive" | "break";
  rollEnemyAttack?: boolean;
  enemyPetrified?: boolean;
};

/** Apply ordered party packets atomically. Never execute later hits/effects after victory. */
export function applyGeneratedTurn(
  state: BattleState,
  generated: Payload,
  packets: Payload[],
  options: TurnOptions = {},
) {
  if (state.enemy.hp <= 0) return state;
  const { next } = beginGeneratedTurn(state, generated, packets, options);
  return finishGeneratedTurn(next, generated, [], options.random, options.artifactConditions);
}

function cleanseMember(member: Payload) {
  if (member.hp > 0) return cleanseLatest(member.debuffs, (d: Payload) => d.removable !== false);
}

function settleMode(next: BattleState, seconds: number) {
  const bar = next.enemy.modeBar;
  if (!bar || next.enemy.hp <= 0) return;
  const previous = bar.mode;
  finishModePhase(bar, seconds);
  if (previous !== bar.mode) appendEvent(next, {
    kind: "effect", actor: next.enemy.name, target: next.enemy.name, amount: null,
    note: modeNames[previous] + " → " + modeNames[bar.mode],
  });
}

function applyPackets(next: BattleState, packets: Payload[], progressOwner: Payload | undefined, overdrive?: Overdrive) {
  let seconds = 0;
  const initial = next.enemy.overdriveRemaining ?? overdrive?.capacity;
  let hits = 0;
  let drainDamage = 0;
  let castTotal = 0, castHits = 0;
  const chargeRolls: number[] = [];
  for (const [index, packet] of packets.entries()) {
    if (next.enemy.hp <= 0) break;
    if (packet.kind === "animation") {
      seconds = addSeconds(seconds, packet.seconds);
      continue;
    }
    const member =
      packet.actorPosition === 0
        ? next.party[0]
        : next.party.find((entry: Payload) => entry.slot === packet.actorPosition);
    if (!member || member.hp <= 0) throw new Error("行動者が前衛に存在しないか、戦闘不能です");
    if (packet.kind === "unresolved") {
      appendEvent(next, {
        kind: "unresolved",
        actor: member.name,
        target: next.enemy.name,
        amount: null,
        note: packet.note,
      });
    } else if (packet.kind === "effect") {
      if (packet.effect === "blood-oath-cost") {
        const amount = Math.floor(member.maxHp * packet.value / 100);
        if (member.hp <= amount) throw new Error("血の誓印に必要なHPが不足しています");
        loseHp(member, amount, "hpCost");
        appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount, note: packet.name });
        continue;
      }
      if (packet.effect === "justice-heal") {
        applyRecovery(next, member, percentRecovery(packet.healingPercent, packet.value, member.maxHp, member.hp), packet.name);
        continue;
      }
      if (packet.effect === "veil") member.veil = true;
      if (packet.effect === "party-clear") {
        for (const ally of next.party) cleanseMember(ally);
      }
      if (packet.effect === "retribution-amplify" && next.actionState) {
        next.actionState.weaponLevels.retribution = 0;
        if (!packet.immune) putDebuff(next.actionState.weaponDebuffs ??= [], "amplify", next.turn + 1, 0);
      }
      if (packet.effect === "party-charge") {
        for (const ally of next.party) if (ally.hp > 0) ally.charge = Math.min(100, ally.charge + (packet.gaugeBySlot?.[ally.slot] ?? packet.value));
      }
      if (packet.effect === "charge-ready") setCharge(member, packet.value, packet.chargeCost);
      if (packet.effect === "ability-used" && packet.value === 1 && member.af?.firstAbilityCost) {
        const amount = loseHp(member, Math.floor(member.hp * member.af.firstAbilityCost / 100), "hpCost");
        appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount,
          note: "AF・1アビ使用時に現在HPの" + member.af.firstAbilityCost + "%を消費" });
      }
      if (packet.effect === "fighter-full-heal") {
        const healed = member.maxHp - member.hp;
        member.hp = member.maxHp;
        member.debuffs = member.debuffs.filter((d: Payload) => d.removable === false);
        appendEvent(next, {
          kind: "heal",
          actor: member.name,
          target: member.name,
          amount: healed,
          note: packet.name,
        });
        continue;
      }
      if (packet.effect === "dispel-all") dispelAll(next);
      if (packet.effect === "party-shield") {
        for (const ally of next.party.filter((entry: Payload) => entry.hp > 0)) {
          grantShield(ally, packet.value, packet.expiresOnTurn, next.turn);
        }
      }
      if (packet.effect === "dispel") {
        const removable = next.enemy.buffs.findIndex((buff: Payload) => buff.removable !== false);
        if (removable >= 0) next.enemy.buffs.splice(removable, 1);
      }
      appendEvent(next, {
        kind: "effect",
        actor: member.name,
        target: member.name,
        amount: null,
        note: packet.name,
      });
    } else {
      let damage = packet.damage, note = packet.note;
      if (packet.kind === "chain-burst" && packet.modifiers) {
        const burst = calculateChainBurst(chargeRolls, packet.modifiers);
        if (!burst) continue;
        damage = burst.damage;
        note = burst.count + "チェイン・チェインバースト（暫定）";
      }
      const taken = !packet.plain && progressOwner && consumeTaken(progressOwner, packet.kind, damage);
      if (taken) {
        damage = packet.artifactDamage ?? Math.ceil(damage * (1 + taken / 100));
        note = (note ?? "") + "・AF被ダメージUP " + taken + "%";
      }
      const amount = Math.max(0, Math.floor(damage));
      if (packet.chargeParent) chargeRolls.push(amount);
      if (!Number.isFinite(amount)) throw new Error("ダメージが不正です");
      if (progressOwner && member.af?.actions && amount &&
        ["damage", "pursuit", "manual-ability", "automatic-ability", "charge-attack"].includes(packet.kind))
        actionProgressFor(progressOwner, member.slot).hits++;
      if (progressOwner && member.slot && amount && (packet.kind === "manual-ability" || packet.kind === "automatic-ability"))
        recordAbilityDamage(progressOwner, member.slot, amount);
      const bonus = overdrive && packet.kind !== "chain-burst" ? overdrive.party + (member.slot === 0 ? overdrive.mc : overdrive.modeCut?.[member.slot] ?? 0) : 0;
      const suppression = overdrive?.suppression?.[member.slot] ?? 0;
      if (next.enemy.modeBar) addModeDamage(next.enemy.modeBar, amount, member.slot, bonus, suppression);
      if (overdrive?.capacity && packet.kind !== "chain-burst" && next.enemy.hasModeGauge !== false) {
        const loss = Math.floor(amount * (100 + bonus + suppression) / 100);
        next.enemy.overdriveRemaining = Math.max(0, (next.enemy.overdriveRemaining ?? overdrive.capacity) - loss);
      }
      if (amount > 0) hits++;
      next.enemy.hp = clamp(next.enemy.hp - amount, 0, next.enemy.maxHp);
      appendEvent(next, {
        kind: packet.kind,
        actor: member.name,
        target: next.enemy.name,
        amount,
        note,
      });
      if (packet.kind === "manual-ability" && packet.castName) {
        castTotal += amount;
        castHits++;
        if (!next.enemy.hp || packets[index + 1]?.castName !== packet.castName) {
          appendEvent(next, { kind: "effect", actor: member.name, target: next.enemy.name, amount: null,
            note: packet.castName + " 本体" + castHits + "hit合計 " + castTotal.toLocaleString("ja-JP") });
          castTotal = castHits = 0;
        }
      }
      if (packet.drainAction !== undefined) {
        if (packet.kind !== "pursuit") drainDamage += amount;
        if (!next.enemy.hp || packets[index + 1]?.drainAction !== packet.drainAction) {
          applyDrain(next, member, drainDamage);
          drainDamage = 0;
        }
      }
    }
  }
  if (overdrive && initial !== undefined && next.enemy.overdriveRemaining !== undefined && initial > next.enemy.overdriveRemaining) {
    appendEvent(next, { kind: "effect", actor: "OD減少量（試算）", target: next.enemy.name, amount: initial - next.enemy.overdriveRemaining,
      note: "OD残量 " + next.enemy.overdriveRemaining + "（ダメージ換算）" });
  }
  return { hits, seconds };
}

function receiveEnemyHit(next: BattleState, target: Combatant, attacked: Payload, reaction: Payload | undefined,
  gainModifier: number, random: () => number, apiReaction?: Payload) {
  const undauntable = target.slot === 0 && reaction?.undauntableChance &&
    resolveCritical(reaction.mode, reaction.undauntableChance, random);
  const cut = target.slot === 0 && reaction?.cut && resolveCritical(reaction.mode, cursedHalberd.chancePercent, random);
  const field = reaction && next.actionState?.windField;
  const enemyCrit = field && debuffRoll(reaction.mode, 10, random, true);
  const raw = Math.floor(attacked.damage * (enemyCrit ? 1.5 : 1)) + (field ? Math.min(1000, Math.ceil(target.maxHp / 100)) : 0);
  const buffs = reaction && next.actionState?.allyBuffs?.[target.slot];
  const reflect = buffs?.["1045"];
  const lbReflect = !reflect && raw > 0 && reaction?.lbReflect && resolveCritical(reaction.mode, reaction.lbReflect, random);
  const reflectPercent = reflect ? 50 : lbReflect ? 99 : 0;
  const fewDebuffs = Math.max(next.enemy.initialDebuffCount ?? 0, next.enemy.debuffs.length) <= 3;
  const { damage: blocked, cutPercent, blockPercent } = mitigateHit(undauntable ? Math.ceil(raw / 2) : raw,
    next.actionState?.allyBuffs?.[target.slot], next.turn,
    (reaction?.extraCut ?? 0) + (cut ? cursedHalberd.cutPercent : 0) + reflectPercent,
    Math.max(fewDebuffs ? target.af?.block ?? 0 : 0, rescueActive(target, "block", next.turn) ? 20 : 0));
  const mitigation = Math.min(blocked, Math.max(next.turn === 1 ? target.af?.mitigation ?? 0 : 0,
    rescueActive(target, "mitigation", next.turn) ? 3000 : 0));
  const incoming = Math.floor((blocked - mitigation) * (target.quirk?.stoneTurn === next.turn ? 2.2 : 1))
    + (blocked > 0 ? quirkStats(target.quirk, next.turn).taken : 0);
  if (reflectPercent && raw > 0) {
    if (reflect && --reflect.count === 0) delete buffs["1045"];
    const reflected = Math.floor(raw * reflectPercent / 100);
    next.enemy.hp = Math.max(0, next.enemy.hp - reflected);
    appendEvent(next, { kind: "damage", actor: target.name, target: next.enemy.name, amount: reflected, note: lbReflect ? "LB・反射（暫定）" : "寂寞無為・反射（暫定）" });
  }
  const absorbed =
    canShield(target) && next.turn < (target.shield?.expiresOnTurn ?? 0) ? Math.min(incoming, target.shield.amount) : 0;
  if (apiReaction?.barrier && absorbed !== apiReaction.barrier.absorbed)
    throw new Error("Web incoming damage disagrees with the API barrier absorption observation");
  if (absorbed) target.shield.amount -= absorbed;
  const amount = incoming - absorbed;
  const hpBefore = target.hp;
  const proc = takeQuirkDamage(next, target, amount, random);
  if (proc) appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: null, note: proc });
  if (apiReaction && target.hp !== apiReaction.hpAfter)
    throw new Error("Web incoming damage disagrees with the API HP observation");
  // Bishop T15: the charge update precedes KO and uses damage beyond remaining HP.
  const gain = !apiReaction && reaction && hpBefore > 0 && amount > 0 && next.enemy.name === "ユーズド・木人"
    ? Math.min(100 - target.charge, attacked.incomingChargeGain ?? chargeFromDamage(amount, target.maxHp, gainModifier)) : 0;
  target.charge += gain;
  appendEvent(next, {
    kind: "enemy-damage",
    actor: next.enemy.name,
    target: target.name,
    amount,
    note: `${attacked.note ?? ""}${enemyCrit ? "・フィールドクリティカル" : ""}${undauntable ? "・窮地への抗拒50%カット" : ""}${cut ? "・呪われし矜持30%カット" : ""}${cutPercent ? "・合計カット" + cutPercent + "%" : ""}${blockPercent ? "・ブロック" + blockPercent + "%" : ""}${mitigation ? "・AF被ダメージ減少 " + mitigation : ""}${absorbed ? `・バリア吸収 ${absorbed}` : ""}${gain ? "・被弾ゲージ+" + gain + "%" : ""}`,
  });
}

function applyLignoidSpecial(next: BattleState, reaction: Payload, mcDamage: Payload | undefined,
  overdrive: boolean, random: () => number) {
  const targets: Payload[] = reaction.specialTargets;
  const count = overdrive ? 10 : targets.length;
  const name = overdrive ? "下段攻撃 ×３" : "遠距離攻撃";
  const evaded = new Set<number>();
  const checkedLbDodge = new Set<number>();
  for (let i = 0; i < count && next.enemy.hp > 0; i++) {
    const living = next.party.filter(m => m.hp > 0).map(m => m.slot);
    if (!living.length) break;
    const slot = reaction.covered && living.includes(reaction.slot) ? reaction.slot
      : overdrive ? selectLowStrikeTarget(living, reaction.probabilities, reaction.slot, reaction.weighted, random)
      : targets[i].slot;
    const target = next.party.find(m => m.slot === slot);
    const profile = targets.find(p => p.slot === slot);
    if (!target || !profile || target.hp <= 0 || evaded.has(slot)) continue;
    if (target.af?.actions && next.actionState) recordTarget(next.actionState, slot, next.turn);
    const buffs = next.actionState?.allyBuffs?.[slot];
    if (buffs?.["1405_21"]) {
      delete buffs["1405_21"];
      evaded.add(slot);
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0,
        note: name + "・羊姿玉質の完全回避を消費" });
      continue;
    }
    const prediction = slot === 0 ? mcDamage : profile.incomingDamage;
    if (!prediction) {
      next.damageCompleteness = "partial";
      appendEvent(next, { kind: "unresolved", actor: next.enemy.name, target: target.name,
        amount: null, note: name + "・防御補正不明" });
      continue;
    }
    const label = name + "（" + (i + 1) + "/" + count + "）";
    // Roll the LB once per target and turn. Other sources still roll per hit.
    if (profile.lbDodge && !checkedLbDodge.has(slot)) {
      checkedLbDodge.add(slot);
      if (resolveCritical(reaction.mode, profile.lbDodge, random)) {
        evaded.add(slot);
        appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: label + "・LB回避" });
        continue;
      }
    }
    const dodge = profile.dodge ?? (slot === 0 ? reaction.protagonistDodge : 0);
    if (dodge && resolveCritical(reaction.mode, dodge, random)) {
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: label + "・回避" });
      continue;
    }
    const hit = rollIncomingDamage(prediction, overdrive ? 0.6 : 2, reaction.mode, random,
      profile.elements, target.hp === target.maxHp, slot === 0 && overdrive ? reaction.overdriveReductionPercent ?? 0 : 0, label);
    receiveEnemyHit(next, target, hit, { ...reaction, lbReflect: profile.lbReflect }, profile.gainModifier, random);
  }
}

// Resolve actual HP and shields before requesting any turn-end damage rolls.
export function beginGeneratedTurn(
  state: BattleState,
  generated: Payload,
  packets: Payload[],
  options: TurnOptions = {},
) {
  const next = copy(state);
  if (next.enemy.hp <= 0) return { next, tookDamage: false };
  const warnings = [...(generated.warnings ?? [])];
  for (const slot of generated.artifactCleanses ?? []) {
    const member = next.party.find(m => m.slot === slot);
    if (!member) continue;
    const removed = cleanseMember(member);
    if (removed) appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null,
      note: "AF・攻撃開始時に" + (removed.name ?? "弱体効果") + "を解除" });
  }
  for (const member of next.party) {
    if (member.hp > 0 && generated.weaponDefense?.veil.includes(member.slot)) member.veil = true;
  }
  const endState = copy(generated.endState);
  // A new debuff is applied after all hits of its own cast. Only an older one can amplify those hits.
  const granted = generated.events?.some((event: Payload) => event.grantsArtifactTaken) && endState?.artifactTaken;
  if (granted) endState.artifactTaken = next.actionState?.artifactTaken;
  const { hits, seconds } = applyPackets(next, generated.mallet?.hit ? [...packets, generated.mallet.hit] : packets, endState, generated.overdrive);
  if (granted) endState.artifactTaken = granted;
  const partySeconds = options.actionSeconds ? seconds : generated.advancesTurn === false ? 0 : generated.secondsPerTurn ?? 15;
  const afterParty = options.actionSeconds ? addSeconds(generated.elapsedSeconds ?? 0, seconds) : generated.endState?.elapsedSeconds;
  if (next.enemy.hp === 0) {
    if (generated.mallet) {
      const caster = next.party.find(m => m.slot === generated.mallet.slot);
      if (caster) setCharge(caster, 0, caster.charge);
    }
    if (afterParty !== undefined) next.finishedAtSeconds = afterParty;
    // Keep only the counters for hits that landed, not the rest of the planned turn.
    if (endState?.actionProgress) {
      // A killing blow cancels the rest of the queued attacks and all turn-end draws.
      next.finalActionProgress = copy(next.actionState?.actionProgress ?? {});
      for (const [slot, progress] of Object.entries<ActionProgress>(endState.actionProgress))
        actionProgressFor({ actionProgress: next.finalActionProgress }, Number(slot)).hits = progress.hits;
    }
    if (endState?.abilityProgress) next.finalAbilityProgress = endState.abilityProgress;
  }
  const beforeIncoming = next.party[0].hp;
  let protagonistHit = false;
  if (next.enemy.hp > 0) {
    next.actionState = endState;
    if (afterParty !== undefined) next.actionState!.elapsedSeconds = afterParty;
    if (generated.mallet) {
      const actor = next.party.find(m => m.slot === generated.mallet.slot);
      if (actor?.af?.quirk === "mallet") {
        const note = applyMallet(next, actor, generated.mallet.outcome);
        appendEvent(next, { kind: "effect", actor: actor.name, target: actor.name, amount: null, note });
      }
    }
    for (const event of generated.events ?? []) {
      const member = next.party.find(m => m.slot === event.actorPosition);
      if (!member?.hp) continue;
      if (member.quirk?.sharpTurn === next.turn && ["normal", "charge-attack", "manual-ability"].includes(event.kind)
          && generated.mallet?.outcome !== 0) delete member.quirk.sharpTurn;
      if (member.af?.quirk !== "fang") continue;
      // Characters without a modeled charge attack have no gauge packet in the generator.
      if (event.kind === "normal" && !generated.events.some((e: Payload) =>
        e.actorPosition === member.slot && e.effect === "charge-ready")) member.charge = Math.min(100, member.charge + 20);
      if (event.kind !== "charge-attack") continue;
      const amount = loseHp(member, Math.floor(member.maxHp * 0.3), "hpCost");
      if (member.hp) (member.quirk ??= {}).fangTurn = next.turn + 1;
      appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount,
        note: "幻麗の犀牙・奥義でHP30%消費" + (member.hp ? "・次ターンTA率UP／追撃50%" : "・戦闘不能") });
    }
    // The enemy acts in the new mode, even when the party attacked during break.
    const wasBroken = next.enemy.modeBar?.mode === 3;
    settleMode(next, partySeconds);
    const broken = next.enemy.modeBar?.mode === 3;
    const beforeCt = generated.enemyCtBeforeAction;
    let special = false;
    if (generated.advancesTurn !== false && beforeCt && next.actionState?.enemyCt) {
      if (!options.fixedMode && wasBroken !== broken) {
        const ct = { ...beforeCt };
        advanceEnemyCt(ct, { enemyInBreak: broken, enemyPetrified: options.enemyPetrified });
        next.actionState.enemyCt = ct;
      }
      special = beforeCt.max > 0 && beforeCt.current === beforeCt.max && next.actionState.enemyCt.current === 0;
      if (special)
        appendEvent(next, { kind: "effect", actor: next.enemy.name, target: next.enemy.name, amount: null,
          note: generated.incomingAttack?.specialTargets && options.rollEnemyAttack
            ? "CT満タン・特殊技発動" : "CT満タン・特殊技発動（特殊技ダメージ未計算）" });
    }
    if (next.actionState?.gale) next.actionState.gale.hits += hits;
    if (next.actionState?.assassin) next.actionState.assassin.hits += hits;
    const tracking = generated.weaponBattle;
    if (tracking) {
      for (const [id, name] of [["1080", "逆鱗の槍術"], ["1139", "三矢一体"], ["2428", "懺禍魔爵の神性"]]) {
        const count = next.actionState?.weaponStacks?.[id]?.count;
        if (count && count !== state.actionState?.weaponStacks?.[id]?.count)
          appendEvent(next, { kind: "effect", actor: name, target: next.party[0].name, amount: null, note: "累積" + count });
      }
    }
    const apiReaction = generated.incomingReaction;
    const activeBarrier = next.turn < (next.party[0].shield?.expiresOnTurn ?? 0) ? next.party[0].shield.amount : 0;
    if (apiReaction) {
      if (apiReaction.hpBefore !== next.party[0].hp || apiReaction.maxHp !== next.party[0].maxHp)
        throw new Error("API incoming HP observation does not match the current protagonist state");
      if (apiReaction.barrier && apiReaction.barrier.before !== activeBarrier)
        throw new Error("API incoming barrier observation does not match the current barrier");
      if (activeBarrier > 0 && !apiReaction.barrier && !(next.enemy.attacks && options.enemyAttack))
        throw new Error(
          "API incoming reaction requires an explicit barrier snapshot or enemyAttack damage for an active barrier",
        );
    }
    let webIncomingApplied = false;
    const reaction = apiReaction ? undefined : generated.incomingAttack;
    const target = next.party.find(member => member.slot === (reaction?.slot ?? 0));
    const random = options.random ?? Math.random;
    const enemyActs = generated.advancesTurn !== false && next.enemy.attacks;
    const automatic = enemyActs && options.rollEnemyAttack && !options.enemyAttack && reaction;
    const mcDamage = automatic && (generated.protagonistCalculation ??
      generated.events.findLast((e: Payload) => e.kind === "normal" && e.actorPosition === 0)?.calculation)?.incomingDamage;
    const prediction = automatic && (reaction.slot ? reaction.incomingDamage : mcDamage);
    const od = next.enemy.hasModeGauge !== false &&
      (options.fixedMode ? options.fixedMode === "overdrive" : next.enemy.modeBar?.mode === 2);
    const attacked = enemyActs && target && target.hp > 0 && (options.enemyAttack ??
      (!special && prediction && rollIncomingDamage(prediction, 1, reaction.mode, random, reaction.elements,
        target.hp === target.maxHp, target.slot === 0 && od ? reaction.overdriveReductionPercent ?? 0 : 0)));
    if ((attacked || (automatic && !special)) && target?.af?.actions && target.hp > 0 && next.actionState)
      recordTarget(next.actionState, target.slot, next.turn);
    if (automatic && !special && target && target.hp > 0 && !prediction) {
      next.damageCompleteness = "partial";
      appendEvent(next, { kind: "unresolved", actor: next.enemy.name, target: target.name,
        amount: null, note: "通常攻撃・防御補正不明" });
    }
    if (automatic && special && reaction.specialTargets) {
      applyLignoidSpecial(next, reaction, mcDamage, od, random);
      protagonistHit = next.party[0].hp < beforeIncoming;
    }
    if (attacked && target.slot === 0 && reaction?.feral && next.actionState) {
      const count = addWeaponStacks(next.actionState.weaponStacks ??= {}, "538", 1, next.turn);
      appendEvent(next, { kind: "effect", actor: "半獣の咆哮", target: target.name, amount: count,
        note: "被ターゲット累積" + count + "回・次の5ターン（暫定）" });
    }
    if (attacked && reaction?.weighted && reaction.probabilities.length > 1) {
      const percent = reaction.probabilities.find((p: Payload) => p.slot === target.slot).percent;
      appendEvent(next, { kind: "effect", actor: next.enemy.name, target: target.name, amount: null,
        note: "敵対心で攻撃先を抽選（" + percent.toFixed(2) + "%）" });
    }
    if (attacked && reaction?.covered)
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: null, note: "寂寞無為・全体かばう" });
    const avoided = attacked && reaction && avoidIncoming(next, generated, target, random);
    if (attacked && !avoided) {
      const hpBefore = target.hp;
      receiveEnemyHit(next, target, attacked, reaction, reaction?.gainModifier ?? 0, random, apiReaction);
      if (target.slot === 0 && target.hp < hpBefore) protagonistHit = true;
      webIncomingApplied = true;
      const sharp = next.actionState?.assassin;
      if (target.hp > 0 && target.hp < hpBefore && sharp?.counterUntil[target.slot] > next.turn && reaction) {
        delete sharp.counterUntil[target.slot];
        counterHit(next, generated, target, 3, "稲妻の連撃・被ダメージカウンター", random);
      } else if (target.hp > 0 && target.hp < hpBefore && reaction?.earringCounter &&
          resolveCritical(reaction.mode, reaction.earringCounter, random)) {
        counterHit(next, generated, target, 1.5, "耳飾り・被ダメージカウンター", random);
      } else if (target.hp > 0 && target.hp < hpBefore && reaction?.counterChance &&
          resolveCritical(reaction.mode, reaction.counterChance, random))
        counterHit(next, generated, target, bloodsipMultiplier, "血啜りの一閃・被ダメージカウンター", random);
      if (target.slot === 0 && !apiReaction && tracking?.mutiny && target.hp > 0 && target.hp < hpBefore) {
        const count = addWeaponStacks(next.actionState!.weaponStacks ??= {}, tracking.mutiny, 1, next.turn);
        appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: null,
          note: "反逆の刃・累積" + count + "（3ターン）" });
      }
      if (target.slot === 0 && next.actionState?.fighterOrigin && !generated.incomingReaction) {
        const reaction = resolveFighterOriginIncoming({
          level: next.actionState.fighterOrigin.level,
          hpBefore,
          hpAfter: target.hp,
          maxHp: target.maxHp,
          chargeBefore: target.charge,
          // Only the modeled dummy has already granted charge in receiveEnemyHit.
          incomingChargeGain: generated.incomingAttack && next.enemy.name === "ユーズド・木人" ? 0 : attacked.incomingChargeGain,
          chargeGainModifier: generated.fighterChargeModifier,
        });
        target.charge = reaction.chargeAfterCounter;
        if (reaction.counterActions)
          appendEvent(next, {
            kind: "effect",
            actor: target.name,
            target: next.enemy.name,
            amount: null,
            note: `闘心Lv5カウンター1行動・ゲージ+${reaction.chargeAfterCounter - reaction.chargeAfterIncoming}（ダメージ未加算）`,
          });
        warnings.push(...reaction.warnings);
      }
    }
    const incoming = reaction?.incomingChance ?? generated.weaponDefense?.incoming;
    const member = target;
    if (attacked && avoided !== "complete" && member && member.hp > 0 && next.enemy.hp > 0 && incoming !== undefined &&
        debuffRoll(generated.mode, incoming, options.random ?? Math.random, true)) {
      const blocked = member.veil;
      if (blocked) delete member.veil;
      else {
        member.debuffs = member.debuffs.filter((d: Payload) => !d.training);
        member.debuffs.push({ name: "弱体（解除確認用）", training: true, expiresOnTurn: next.turn + 3 });
      }
      appendEvent(next, { kind: "effect", actor: next.enemy.name, target: member.name, amount: null,
        note: blocked ? "弱体無効を消費" : "弱体（解除確認用）を付与" });
    }
    // The API snapshot owns the reaction when supplied. Web damage/barrier handling
    // may run above, but must not add incoming/counter gauge a second time.
    if (generated.advancesTurn !== false && generated.incomingReaction && next.actionState?.fighterOrigin) {
      const target = next.party[0];
      const reaction = generated.incomingReaction;
      if (!options.enemyAttack)
        appendEvent(next, {
          kind: "enemy-damage",
          actor: next.enemy.name,
          target: target.name,
          amount: Math.max(0, target.hp - reaction.hpAfter),
          note: "APIのバリア後HP観測",
        });
      if (reaction.barrier && !webIncomingApplied && target.shield) target.shield.amount = reaction.barrier.after;
      if (!webIncomingApplied) loseHp(target, target.hp - reaction.hpAfter, "damageTaken");
      target.hp = reaction.hpAfter;
      target.charge = reaction.chargeAfterCounter;
      if (reaction.counterActions)
        appendEvent(next, {
          kind: "effect",
          actor: target.name,
          target: next.enemy.name,
          amount: null,
          note: `闘心Lv5カウンター1行動・ゲージ+${reaction.chargeAfterCounter - reaction.chargeAfterIncoming}（ダメージ未加算）`,
        });
    }
    if (special && enemyActs) for (const member of next.party) {
      if (!member.hp || member.af?.quirk !== "fang") continue;
      const q = member.quirk ??= {};
      q.stacks = Math.min(5, (q.stacks ?? 0) + 1);
      const removed = cleanseMember(member);
      applyRecovery(next, member, cappedRecovery(Math.floor(member.maxHp / 10), 2500, member.maxHp, member.hp), "幻麗の犀牙・特殊技後");
      appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null,
        note: "幻麗の犀牙・奥義性能UP（累積" + q.stacks + "）" + (removed ? "・弱体解除" : "") });
    }
    // Keep the attack-start debuff count through every hit, then rebuild the display at turn end.
    next.enemy.debuffs = [];
    // Enemy animation follows CT resolution. It cannot retroactively trigger a special.
    if (options.actionSeconds && (attacked || (automatic && special && reaction.specialTargets) || apiReaction)) {
      next.actionState!.elapsedSeconds = addSeconds(next.actionState!.elapsedSeconds, options.actionSeconds.enemy);
      if (next.enemy.modeBar?.mode === 3) settleMode(next, options.actionSeconds.enemy);
    }
    const ct = next.actionState?.enemyCt;
    if (ct && generated.advancesTurn !== false) {
      appendEvent(next, { kind: "effect", actor: next.enemy.name, target: next.enemy.name, amount: null,
        note: `敵行動後のCT ${ct.current}/${ct.max}` });
    }
  }
  next.warnings = warnings;
  return { next, tookDamage: protagonistHit || next.party[0].hp < beforeIncoming };
}

export function finishGeneratedTurn(next: BattleState, generated: Payload, endPackets: Payload[] = [], random = Math.random, conditions: ArtifactConditions = {}) {
  const tracking = generated.weaponBattle;
  const extras = (generated.crestPackets ?? []).filter((p: Payload) => next.party.some(m => m.slot === p.actorPosition && m.hp > 0));
  const { hits: endHits, seconds: endSeconds } = applyPackets(next, [...endPackets, ...extras], next.actionState, generated.overdrive);
  for (const packet of extras) if (packet.plain) {
    const member = next.party.find(m => m.slot === packet.actorPosition)!;
    dispelAll(next);
    member.hp = 0;
    (member.quirk ??= {}).noRevive = true;
    appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null,
      note: "極彩の幻紋・敵の強化全解除・戦闘不能（復活不可）" });
  }
  if (endSeconds && next.actionState)
    next.actionState.elapsedSeconds = addSeconds(next.actionState.elapsedSeconds, endSeconds);
  if (endHits || endSeconds) settleMode(next, endSeconds);
  if (next.actionState?.assassin) next.actionState.assassin.hits += endHits;
  if (generated.advancesTurn !== false && next.enemy.hp > 0) {
    for (const loss of generated.turnEndHpDamage ?? []) {
      const member = next.party.find((entry: Payload) => entry.slot === loss.slot);
      if (!member || member.hp <= 0) continue;
      const damage = Math.floor(member.maxHp * loss.percent / 100);
      const absorbed = canShield(member) && next.turn < (member.shield?.expiresOnTurn ?? 0)
        ? Math.min(damage, member.shield.amount) : 0;
      if (absorbed) member.shield.amount -= absorbed;
      const amount = loseHp(member, damage - absorbed, "hpCost");
      appendEvent(next, {
        kind: "effect", actor: loss.name, target: member.name, amount,
        note: `ターン終了時HP消費${absorbed ? `・バリア吸収 ${absorbed}` : ""}`,
      });
    }
    // Turn damage is separate from weapon HP costs and direct enemy attacks.
    for (const member of next.party) {
      if (member.hp <= 0) continue;
      if (conditions.dispel) {
        const note = incomingDispel(next, member, generated.mode ?? "normal", random);
        if (note) appendEvent(next, { kind: "effect", actor: next.enemy.name, target: member.name, amount: null, note });
      }
      if (conditions.turnDamage) {
        const reduction = Math.min(100, member.af?.turnReduction ?? 0);
        const before = member.hp;
        const note = takeQuirkDamage(next, member, Math.floor(conditions.turnDamage * (100 - reduction) / 100), random);
        if (note) appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null, note });
        const amount = before - member.hp;
        appendEvent(next, { kind: "effect", actor: next.enemy.name, target: member.name, amount,
          note: "ターンダメージ" + (reduction ? "・AF軽減" + reduction + "%" : "") });
      }
    }
    if (tracking?.recoveries.length) applyWeaponRecoveries(next, tracking.recoveries);
    const artifactHits = finishPartySpending(next, generated.overdrive);
    const gale = next.actionState?.gale;
    if (gale) {
      if (next.enemy.hp > 0 && gale.hits + endHits + artifactHits >= 30 && gale.level < 10 && next.party.some(m => m.slot === gale.slot && m.hp > 0)) {
        gale.level++;
        appendEvent(next, { kind: "effect", actor: "グリームニル", target: "自分", amount: null, note: "30hit以上・颶風Lv" + gale.level });
      }
      gale.hits = 0;
    }
    if (next.actionState?.assassin) next.actionState.assassin.hits += artifactHits;
    if (next.enemy.hp > 0) applyArtifactTurnEnd(next, generated.mode ?? "normal", random);
    if (next.enemy.hp > 0 && generated.assassin && next.actionState?.assassin) {
      const buff = next.actionState.assassin;
      const hits = finishAssassin(buff, generated.assassin, next.turn, next.party.filter(m => m.hp <= 0).map(m => m.slot));
      for (const member of next.party) {
        if (buff.once.includes(member.slot)) appendEvent(next, { kind: "effect", actor: "隠者と節制の調和",
          target: member.name, amount: null, note: "翌ターン攻撃大幅UP 100%（1回）" });
      }
      if (generated.assassin.lightningLevel) appendEvent(next, { kind: "effect", actor: "稲妻の連撃",
        target: buff.doubleStrike || (buff.fullTurn.length && !buff.level) ? "風属性キャラ" : next.party[0].name,
        amount: null, note: hits + "hit・稲妻の連撃Lv" + buff.level + (buff.fullTurn.length ? "・翌ターン攻撃大幅UP 30%" : "")
          + (buff.doubleStrike ? "・主人公2回行動" : "") });
    }
    if (next.enemy.attacks && generated.weaponDefense?.clearEnemy) {
      const removed = cleanseLatest(next.actionState?.weaponDebuffs ?? [], removableEnemyDebuff);
      if (removed) appendEvent(next, { kind: "effect", actor: next.enemy.name, target: next.enemy.name,
        amount: null, note: debuffName(removed) + "を解除" });
    }
  }
  if (generated.damageCompleteness) next.damageCompleteness = generated.damageCompleteness;
  if (generated.advancesTurn !== false) {
    const mode = generated.mode ?? "normal";
    let step = 1;
    if (next.enemy.hp > 0) {
      const note = periodicDebuff(next, mode, !!generated.debuffImmune, random);
      if (note) appendEvent(next, { kind: "effect", actor: "サブAF", target: next.enemy.name, amount: null, note });
      if (next.party.some(m => m.quirk?.advanceTurn === next.turn)) step = Math.min(11, 101 - next.turn);
      else if (debuffRoll(mode, strongestFront(next, "turnChance"), random)) {
        step = Math.min(5, 101 - next.turn);
        appendEvent(next, { kind: "effect", actor: "AF", target: "経過ターン", amount: null, note: "ターン進行 " + next.turn + " → " + (next.turn + step) });
      }
      for (const note of onKnockout(next, mode, random, next.turn + step))
        appendEvent(next, { kind: "effect", actor: "AF", target: "味方全体", amount: null, note });
    }
    next.turn += step;
    if (step > 1 && next.actionState) next.actionState.turn = next.turn;
  }
  // Victory can interrupt the action before its effects and CT updates are committed.
  if (next.enemy.hp === 0 && next.actionState?.elapsedSeconds !== undefined)
    next.finishedAtSeconds ??= next.actionState.elapsedSeconds;
  if (next.actionState) {
    expireAllyBuffs(next.actionState, next.turn);
    const defeated = next.party.filter((member: Payload) => member.hp <= 0).map((member: Payload) => member.slot);
    const ilsa = next.party.find((member: Payload) => ["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id));
    if (updateOaths(next.actionState, defeated, generated.advancesTurn !== false && next.enemy.hp > 0)) {
      const protagonist = next.party[0];
      const amount = Math.floor(protagonist.hp / 2);
      protagonist.hp -= amount;
      appendEvent(next, { kind: "effect", actor: "血の誓印", target: protagonist.name, amount,
        note: "血の誓印を全解除・現在HPの50%の無属性ダメージ（暫定）" });
    }
    if (generated.weaponBattle?.death && next.enemy.hp > 0) {
      const deaths = defeated.filter((slot: number) => !next.actionState!.defeatedPositions?.includes(slot)).length;
      if (deaths) {
        const count = addWeaponStacks(next.actionState.weaponStacks ??= {}, "1828", deaths, next.turn);
        appendEvent(next, { turn: generated.turn, kind: "effect", actor: "恋人と死の終焉", target: "闇属性キャラ", amount: null, note: "攻防UP・累積" + count });
      }
    }
    const newDeaths = defeated.filter(
      (position: number) => position !== ilsa?.slot && !next.actionState?.defeatedPositions?.includes(position),
    );
    if (ilsa && ilsa.hp > 0 && next.actionState.ilsa && newDeaths.length) {
      next.actionState.ilsa.flowers = Math.min(3, next.actionState.ilsa.flowers + newDeaths.length);
      next.actionState.ilsa.readyOnTurn = [next.turn, next.turn, next.turn];
    }
    if (defeated.length || next.actionState.defeatedPositions) next.actionState.defeatedPositions = defeated;
    const casts = next.actionState.weaponCasts;
    if (generated.advancesTurn !== false && casts?.martialLevel && next.party[0].hp * 4 <= next.party[0].maxHp)
      casts.martialLevel = Math.max(0, casts.martialLevel - 5);
    const levels = next.actionState.weaponLevels;
    const seconds = next.finishedAtSeconds ?? next.actionState.elapsedSeconds ?? generated.nextElapsedSeconds ?? generated.elapsedSeconds ?? 0;
    if (next.enemy.hp > 0) {
      if (next.actionState.chocolateExpiresAt > seconds && next.actionState.chocolateStacks)
        next.enemy.debuffs.push({ name: `菓製猛虎 ${next.actionState.chocolateStacks}` });
      if (next.actionState.deathSentenceExpiresOnTurn > generated.turn) next.enemy.debuffs.push({ name: "刑死" });
    }
    if (next.enemy.bounty) next.enemy.debuffs.push({ name: "トレハンLv" + next.enemy.bounty });
    const taken = next.actionState.artifactTaken;
    if (taken && next.enemy.hp > 0) next.enemy.debuffs.push({
      name: "AF・被ダメージ+" + taken.percent + "%", remaining: taken.remaining + "回",
    });
    const list: EnemyDebuff[] | undefined = next.actionState.weaponDebuffs;
    if (list) {
      const live = activeDebuffs(list, next.turn, seconds);
      next.actionState.weaponDebuffs = live;
      if (levels && list.some(e => e.kind === "shock")) levels.thunderstruck = debuffAmount(live, "shock");
      for (const e of live) {
        const remaining = e.expiresAt !== undefined ? Math.ceil(e.expiresAt - seconds) + "秒" : (e.expiresOnTurn! - next.turn) + "T";
        const definition = debuffEffects[e.kind];
        next.enemy.debuffs.push({ name: debuffName(e), remaining, ...("status" in definition ? { status: definition.status } : {}) });
      }
    }
    for (const member of next.party) member.debuffs = activeDebuffs(member.debuffs, next.turn, seconds);
    const chance = generated.weaponDefense?.cleanse;
    const main = next.party[0];
    if (next.enemy.hp > 0 && generated.advancesTurn !== false && main.hp > 0 && chance !== undefined &&
        main.debuffs.some((d: Payload) => d.removable !== false) && debuffRoll(generated.mode, chance, random)) {
      const removed = cleanseMember(main);
      appendEvent(next, { kind: "effect", actor: "暁の結界", target: main.name, amount: null,
        note: (removed?.name ?? "弱体効果") + "を解除" });
    }
    if (levels?.burn) next.enemy.debuffs.push({ name: "火傷Lv" + levels.burn });
    if (levels?.thunderstruck && !list?.some(e => e.kind === "shock")) next.enemy.debuffs.push({ name: "感電Lv" + levels.thunderstruck });
    if (levels?.retribution) next.enemy.debuffs.push({ name: "天譴Lv" + levels.retribution });
    if (next.turn < (next.actionState.ilsa?.sinExpiresOnTurn ?? 0))
      next.enemy.debuffs.push({ name: "攻防25%DOWN" });
  }
  if (next.enemy.hp > 0 && generated.advancesTurn !== false) promoteReserves(next);
  settleRewards(next, conditions, random);
  return next;
}

// Only battles with reserve AF triggers opt into replacement. Never mutate the calculator deck.
function promoteReserves(state: BattleState) {
  const action = state.actionState;
  if (!action || !state.reserves?.length) return;
  for (const [index, fallen] of state.party.entries()) {
    if (fallen.hp || !fallen.slot || !state.reserves.length) continue;
    const replacement = state.reserves.shift()!;
    if (!replacement.hasStats)
      throw Error("交代するサブのHP・ATKを編成画面で設定してください");
    delete replacement.hasStats;
    const slot = fallen.slot;
    replacement.backSlot = replacement.slot;
    replacement.slot = slot;
    if (replacement.af?.entry) replacement.entryUntil = state.turn + 2;
    state.party[index] = replacement;
    if (state.selectedPartyId === fallen.id) state.selectedPartyId = replacement.id;
    action.defeatedPositions = action.defeatedPositions?.filter((p: number) => p !== slot);
    for (const map of [action.allyBuffs, action.actionProgress, action.abilityProgress, action.healingEchoes])
      if (map) delete map[slot];
    if (action.assassin?.counterUntil) delete action.assassin.counterUntil[slot];
    if (action.gale?.slot === slot) delete action.gale;
    if (["3040456000", "dark-ssr-ilsa-yukata"].includes(fallen.id)) delete action.ilsa;
    if (action.statBuffs) action.statBuffs = action.statBuffs.filter((buff: Payload) => buff.slot !== slot);
    appendEvent(state, { kind: "effect", actor: replacement.name, target: "前衛" + slot, amount: null,
      note: "サブから登場" + (replacement.af?.entry ? "・AF与ダメージ+" + replacement.af.entry + "%（2T）" : "") });
  }
}

// Explicit save/restore: setup identity prevents a snapshot from another deck being replayed.
export function serializeBattleSession(
  setup: Payload,
  state: BattleState,
  history: BattleState[],
  settings: Payload,
  mode: string,
) {
  return JSON.stringify({ schemaVersion: 1, setupKey: JSON.stringify(setup), state, history, settings, mode });
}
function migratedBattleSetupKey(setup: Payload) {
  if (
    !setup ||
    typeof setup !== "object" ||
    Array.isArray(setup) ||
    !setup.request?.deckConfig?.protagonist ||
    typeof setup.request.deckConfig.protagonist !== "object" ||
    Array.isArray(setup.request.deckConfig.protagonist)
  )
    throw new Error("保存した戦闘の編成形式が不正です");
  const migrated = copy(setup);
  migrateTrainingDummyHp(migrated);
  const protagonist = migrated.request.deckConfig.protagonist;
  const abilityIds = protagonist.abilityIds === undefined ? [] : protagonist.abilityIds;
  // Normalize only this migrated field's placement; other setup identity remains strict.
  delete protagonist.abilityIds;
  protagonist.abilityIds = abilityIds;
  return JSON.stringify(migrated);
}
export function restoreBattleSession(serialized: string | null, setup: Payload, initial: BattleState) {
  const value = JSON.parse(serialized ?? "null");
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    typeof value.setupKey !== "string" ||
    value.schemaVersion !== 1 ||
    migratedBattleSetupKey(JSON.parse(value.setupKey)) !== migratedBattleSetupKey(setup) ||
    !Array.isArray(value.history) ||
    !["normal", "downside", "upside"].includes(value.mode) ||
    !value.settings
  )
    throw new Error("保存した戦闘の編成・形式が一致しません");
  const settings = value.settings;
  const loadout = settings.fighterLoadout;
  const expectedLoadout = fighterLoadoutFromDeck(setup.request.deckConfig.protagonist);
  const matchesLoadout = (value: string[] | undefined) =>
    JSON.stringify([...(value ?? [])].sort()) === JSON.stringify([...(expectedLoadout ?? [])].sort());
  if (
    (settings.artifactConditions !== undefined && !artifactConditionsSchema.safeParse(settings.artifactConditions).success) ||
    !validDuration(settings.secondsPerTurn) ||
    (settings.actionSeconds !== undefined && !validActionSeconds(settings.actionSeconds)) ||
    (settings.turnDurations !== undefined && !validDurations(settings.turnDurations)) ||
    (settings.enemyInOverdrive !== undefined && typeof settings.enemyInOverdrive !== "boolean") ||
    (settings.enemyInBreak !== undefined && typeof settings.enemyInBreak !== "boolean") ||
    (settings.enemyInOverdrive && settings.enemyInBreak) ||
    !settings.characters ||
    (loadout &&
      (!Array.isArray(loadout) ||
        loadout.length > 3 ||
        new Set(loadout).size !== loadout.length ||
        loadout.some((id) => !["beast-fang", "ulfhedinn", "unlimited-boost"].includes(id))))
  )
    throw new Error("保存した戦闘設定が不正です");
  if (expectedLoadout !== undefined && !matchesLoadout(loadout))
    throw new Error("保存したアビリティ装備が編成と一致しません");
  for (const [slot, actor] of Object.entries<Payload>(settings.characters)) {
    if (!initial.party.some((p: Payload) => p.slot === Number(slot)))
      throw new Error("保存した前衛設定が不正です");
    if (
      actor.rates &&
      [actor.rates.doubleAttackRatePercent, actor.rates.tripleAttackRatePercent].some(
        (v) => !Number.isFinite(v) || v < 0 || v > 100,
      )
    ) {
      throw new Error("保存した連撃率が不正です");
    }
  }
  for (const s of [value.state, ...value.history]) {
    if (
      !s ||
      !Number.isInteger(s.turn) ||
      s.turn < 1 ||
      s.turn > 101 ||
      (s.enemy?.bounty !== undefined && (!Number.isInteger(s.enemy.bounty) || s.enemy.bounty < 0 || s.enemy.bounty > 10)) ||
      (s.potionGauge !== undefined && (!Number.isInteger(s.potionGauge) || s.potionGauge < 0 || s.potionGauge > 100)) ||
      (s.rewards !== undefined && (s.enemy?.hp !== 0 || !initial.rewardRules || !rewardsSchema.safeParse(s.rewards).success)) ||
      !Array.isArray(s.party) ||
      s.party.length !== initial.party.length ||
      !Array.isArray(s.events) ||
      (s.enemy?.modeBar !== undefined && (s.enemy.hasModeGauge !== true || !initial.enemy.modeBar || !modeBarSchema.safeParse(s.enemy.modeBar).success ||
        s.enemy.modeBar.suppression !== initial.enemy.modeBar.suppression)) ||
      (s.enemy?.hasModeGauge === true && initial.enemy.modeBar && !s.enemy.modeBar) ||
      (s.enemy?.hasModeGauge !== undefined && s.enemy.hasModeGauge !== initial.enemy.hasModeGauge) ||
      (s.actionState?.artifactTaken !== undefined && !takenSchema.safeParse(s.actionState.artifactTaken).success) ||
      (s.actionState?.healingEchoes !== undefined && !healingEchoesSchema.safeParse(s.actionState.healingEchoes).success) ||
      (s.finalActionProgress !== undefined && (s.enemy?.hp !== 0 || !partyActionProgressSchema.safeParse(s.finalActionProgress).success)) ||
      (s.actionState?.actionProgress !== undefined && !partyActionProgressSchema.safeParse(s.actionState.actionProgress).success) ||
      (s.finalAbilityProgress !== undefined && (s.enemy?.hp !== 0 || !partyAbilityProgressSchema.safeParse(s.finalAbilityProgress).success)) ||
      (s.actionState?.abilityProgress !== undefined && !partyAbilityProgressSchema.safeParse(s.actionState.abilityProgress).success) ||
      (s.actionState?.enemyCt !== undefined && !enemyCtSchema.safeParse(s.actionState.enemyCt).success) ||
      (s.actionState?.elapsedSeconds !== undefined && (!Number.isFinite(s.actionState.elapsedSeconds) ||
        s.actionState.elapsedSeconds < 0 || s.actionState.elapsedSeconds > 360000)) ||
      (s.finishedAtSeconds !== undefined && (s.enemy?.hp !== 0 || !Number.isFinite(s.finishedAtSeconds) ||
        s.finishedAtSeconds < 0 || s.finishedAtSeconds > 360000)) ||
      !Number.isSafeInteger(s.nextEventId) ||
      !Number.isFinite(s.enemy?.hp) ||
      s.enemy.hp < 0 ||
      s.enemy.hp > s.enemy.maxHp ||
      s.enemy.maxHp !== value.state.enemy.maxHp
    )
      throw new Error("保存した戦闘状態が不正です");
    if (s.actionState) s.actionState.elapsedSeconds ??= elapsedAtStart(s, settings.secondsPerTurn);
    if (
      expectedLoadout !== undefined &&
      s.actionState?.fighterOrigin?.abilities &&
      !matchesLoadout(s.actionState.fighterOrigin.abilities.loadout)
    )
      throw new Error("保存した戦闘状態のアビリティ装備が編成と一致しません");
    if (initial.rewardRules) s.rewardRules = initial.rewardRules;
    else delete s.rewardRules;
    const used = new Set<number>();
    if (initial.reserves) {
      const left = s.reserves?.length ?? initial.reserves.length;
      if (!Number.isInteger(left) || left < 0 || left > initial.reserves.length) throw Error("交代記録が不正です");
      const savedReserves = s.reserves;
      s.reserves = copy(initial.reserves.slice(initial.reserves.length - left));
      for (const member of s.reserves) {
        const saved = savedReserves?.find((m: Payload) => m.slot === member.slot);
        if (member.af?.quirk === "mallet" && saved?.quirk?.opening)
          member.quirk.opening = quirkStateSchema.parse(saved.quirk).opening;
      }
    } else delete s.reserves;
    s.party.forEach((p: Payload, i: number) => {
      const original = p.backSlot === undefined ? initial.party[i] : initial.reserves?.find(r => r.slot === p.backSlot);
      if (!original || (p.backSlot !== undefined && (!i || used.has(p.backSlot) || s.reserves.some((r: Payload) => r.slot === p.backSlot))) ||
          (p.entryUntil !== undefined && (!p.backSlot || !original.af?.entry || !Number.isInteger(p.entryUntil) || p.entryUntil > s.turn + 2)) ||
          (p.rescue !== undefined && !rescueSchema.safeParse(p.rescue).success) ||
          (p.knockoutUsed !== undefined && typeof p.knockoutUsed !== "boolean")) throw Error("保存した戦闘のAF状態が不正です");
      if (p.backSlot !== undefined) used.add(p.backSlot);
      if (p.quirk !== undefined) p.quirk = quirkStateSchema.parse(p.quirk);
      if (original.af) p.af = original.af;
      else delete p.af;
      if (
        (p.turnSpending !== undefined && !turnSpendingSchema.safeParse(p.turnSpending).success) ||
        (p.chargeSpentLastTurn !== undefined && (!Number.isSafeInteger(p.chargeSpentLastTurn) || p.chargeSpentLastTurn < 0)) ||
        p.id !== original.id ||
        p.slot !== initial.party[i].slot ||
        p.maxHp !== original.maxHp ||
        !Number.isFinite(p.hp) ||
        p.hp < 0 ||
        p.hp > p.maxHp ||
        !Number.isFinite(p.charge) ||
        p.charge < 0 ||
        p.charge > 100
      ) {
        throw new Error("保存した味方状態が不正です");
      }
    });
  }
  return copy(value);
}

export function applyAttack(
  state: BattleState,
  packets: Payload[],
  options: { enemyAttack?: Payload; consumeCharge?: boolean; secondsPerTurn?: number } = {},
) {
  const next = copy(state);
  const totalDamage = packets.reduce(
    (sum: number, packet: Payload) => sum + Math.max(0, Math.floor(packet.damage)),
    0,
  );
  next.enemy.hp = clamp(next.enemy.hp - totalDamage, 0, next.enemy.maxHp);
  if (next.enemy.modeBar) {
    addModeDamage(next.enemy.modeBar, totalDamage, 0);
    settleMode(next, options.secondsPerTurn ?? 15);
  }
  const protagonist = next.party[0];
  if (options.consumeCharge) setCharge(protagonist, 0, protagonist.charge);
  else protagonist.charge = clamp(protagonist.charge + 10, 0, 100);
  for (const packet of packets) {
    appendEvent(next, {
      kind: packet.kind,
      actor: protagonist.name,
      target: next.enemy.name,
      amount: Math.max(0, Math.floor(packet.damage)),
      note: packet.note,
    });
  }
  if (next.enemy.hp > 0 && next.enemy.attacks && options.enemyAttack) {
    const target = next.party.find((member: Payload) => member.hp > 0);
    if (target) {
      const damage = Math.max(0, Math.floor(options.enemyAttack.damage));
      loseHp(target, damage, "damageTaken");
      appendEvent(next, {
        kind: "enemy-damage",
        actor: next.enemy.name,
        target: target.name,
        amount: damage,
        note: options.enemyAttack.note,
      });
    }
  }
  finishPartySpending(next);
  next.turn += 1;
  return next;
}

export function applyItem(state: BattleState, item: Payload, targetSlot?: number) {
  if (item.inventoryKey && (state.items?.[item.inventoryKey] ?? 0) <= 0) return state;
  const next = copy(state);
  let targets = next.party;
  if (item.scope !== "all") {
    const target = targetSlot === undefined
      ? next.party.find(member => member.id === next.selectedPartyId) ?? next.party[0]
      : next.party.find(member => member.slot === targetSlot);
    if (!target || (item.inventoryKey === "curePotion" && (target.hp <= 0 || target.hp >= target.maxHp))) return state;
    targets = [target];
  }
  if (item.inventoryKey) next.items[item.inventoryKey] -= 1;
  if (item.inventoryKey === "curePotion" || item.potion === "all" || item.inventoryKey === "allPotion") {
    const bonus = strongestFront(next, "potion");
    if (bonus) {
      const before = next.potionGauge ?? 0;
      next.potionGauge = Math.min(100, before + bonus);
      appendEvent(next, { kind: "effect", actor: item.name, target: "味方全体", amount: null,
        note: "AF・FCゲージ+" + (next.potionGauge - before) + "%（AF分累計 " + next.potionGauge + "%）" });
    }
  }
  let recovered = 0;
  for (const target of targets) {
    if (target.quirk?.noRevive) continue;
    const before = target.hp;
    target.hp = item.fullHeal
      ? target.maxHp
      : clamp(target.hp + Math.ceil((target.maxHp * item.healPercent) / 100), 0, target.maxHp);
    if (item.fullCharge) target.charge = 100;
    recovered += target.hp - before;
  }
  appendEvent(next, {
    kind: "heal",
    actor: item.name,
    target: item.scope === "all" ? "味方全体" : targets[0].name,
    amount: recovered,
    note: item.note,
  });
  return next;
}

export function applySummon(state: BattleState, summonId: string) {
  const next = copy(state);
  const summon = next.summons.find((candidate: Payload) => candidate.id === summonId);
  if (!summon || summon.used) return state;
  summon.used = true;
  appendEvent(next, {
    kind: "summon",
    actor: summon.name,
    target: next.enemy.name,
    amount: null,
    note: "召喚効果・ダメージは未実装",
  });
  return next;
}

export function applyAbility(state: BattleState, partyId: string, abilityNumber: number) {
  const next = copy(state);
  const member = next.party.find((candidate: Payload) => candidate.id === partyId);
  if (!member) return state;
  appendEvent(next, {
    kind: "ability",
    actor: member.name,
    target: next.enemy.name,
    amount: null,
    note: `アビリティ${abilityNumber}の効果・ダメージは未実装`,
  });
  return next;
}

export function selectPartyMember(state: BattleState, partyId: string) {
  if (!state.party.some((member: Payload) => member.id === partyId)) return state;
  return { ...state, selectedPartyId: partyId };
}

export function appendSystemEvent(state: BattleState, note: string) {
  const next = copy(state);
  appendEvent(next, { kind: "system", actor: "SYSTEM", target: "—", amount: null, note });
  return next;
}
