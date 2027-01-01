import { applyMallet, canShield, crestReady, openingQuirk, quirkStateSchema, quirkStats, takeQuirkDamage } from "./quirkTriggers.js";
import { periodicBase, recoveryBuffs } from "./jobHealing.js";
import { activeStats, braveSoulPercent, spearHpBonus } from "./statBuffs.js";
import { omenAmount } from "./omen.js";
import { tripleZeroMain } from "./summonCalls.js";
import { exchangeMembers, hasRevive, reviveAlly, rotateAfterTurn, swapAbilities, type Rotation } from "./partyRotation.js";
import { getQuirk } from "@gbf/calculator/character/quirkArtifact.js";
import { artifactConditionsSchema, incomingDispel, onKnockout, periodicDebuff, rescueActive, rescueSchema, rewardRules, rewardsSchema, settleRewards, strongestFront, type ArtifactConditions } from "./artifactTriggers.js";
import { calculateChainBurst } from "@gbf/calculator/damage/common/chainBurst.js";
import { consumeTaken, consumeTakenHits, takenSource, healingEchoesSchema, takenSchema } from "./characterAbility.js";
import { draw, actionProgressFor, partyActionProgressSchema, recordTarget, type ActionProgress } from "@gbf/calculator/character/artifactActions.js";
import { protagonistChargeLimit, finishSpending, loseHp, setCharge, turnSpendingSchema, type SpendingState } from "./turnSpending.js";
import { partyAbilityProgressSchema, recordAbilityDamage, type AbilityProgress } from "@gbf/calculator/character/abilityProgress.js";
import { artifactBattleEffects, artifactValue, chargeSpentSupplemental } from "@gbf/calculator/character/characterArtifact.js";
import { addSeconds, elapsedAtStart, validActionSeconds, validDuration, validDurations, type ActionSeconds } from "./battleTime.js";
import { chargeFromDamage, rollIncomingDamage, selectLowStrikeTarget } from "./lignoidAttack.js";
import { divineStampBookEnabled, receivesDivineStampBook } from "@gbf/calculator/character/characterIdentity.js";
import { advanceEnemyCt, drainEnemyCt, enemyCtSchema } from "./enemyCt.js";
import { automaticAbilityPackets } from "./abilityPackets.js";
import { finishAssassin } from "./weaponAssassin.js";
import { addModeDamage, breakStatuses, extendBreak, raiseNormalGauge, finishModePhase, initialModeBar, modeBarSchema, modeNames, type ModeBar } from "./enemyMode.js";
import { emblemMainSkill, jobCategories, weaponAbilityActions } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { boostedCharge } from "./partyCharge.js";
import { splitSavedHoplites, grantSyringePotion, advanceJobBuffs, drumGaugeBoost, jobGaugeBoost, augmentMagia, endCombatBuffs, gainDance, gainDancerStack, lumberjackBuffs, shorted } from "./statBuffs.js";
import { countActiveBuffs, expireAllyBuffs, updateOaths, mitigateHit } from "./weaponBuffs.js";
import { activeDebuffs, chaosStage, charmChance, cleanseLatest, debuffAmount, debuffName, debuffRoll, enemyMultiattackRates, enemyDebuffDisplay, putDebuff, removableEnemyDebuff, resolveEnemyDebuffs, type BattleMode, type EnemyDebuff } from "./battleDebuffs.js";
import { addWeaponStacks, bloodsipMultiplier, cursedHalberd, dodgeHeal, gemBarrier, percentRecovery, cappedRecovery, sunDrainCap } from "@gbf/calculator/weapon/weaponEventRules.js";
import { bodyDamageForMultiplier } from "./battleHitDamage.js";
import { calculateCrewSupportEffects } from "@gbf/calculator/environment/crewSupportConfig.js";
import { chargeGain } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { risingHeartGain } from "@gbf/calculator/protagonist/fighterOriginReactions.js";
import { fighterLoadoutFromDeck, validateOriginLevels } from "@gbf/calculator/protagonist/protagonistAbilities.js";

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

function isInRedHp(member: Combatant) {
  return member.hp > 0 && member.hp * 4 < member.maxHp;
}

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
  rotation?: Rotation;
  rewardRules?: ReturnType<typeof rewardRules>;
  rewards?: ReturnType<typeof rewardsSchema.parse>;
  potionGauge?: number;
  alchemist?: true;
  doctorMasterLevel?: number;
  doctorChargeModifiers?: Record<number, number>;
  syringe?: true;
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
  if (deck.protagonist.jobId === "440301") Object.assign(protagonist, { openingArrows: 3 });
  if (deck.protagonist.jobId === "160301" && deck.protagonist.abilityIds?.includes("202511"))
    Object.assign(protagonist, { debuffs: [{ status: "1111", name: "ヒール・タイム・アビリティ封印（回復不可）", removable: false, shortenable: false }] });
  if (protagonistChargeLimit(deck.protagonist.jobId) === 200) Object.assign(protagonist, { chargeLimit: 200 });
  if (Number.isFinite(setup.protagonistMaxHp) && setup.protagonistMaxHp > 0) {
    protagonist.hp = protagonist.maxHp = Math.floor(setup.protagonistMaxHp);
  }
  if (deck.protagonist.jobId === "280201") Object.assign(protagonist, { salsaBaseHp: protagonist.maxHp });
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
  const revive = hasRevive(deck.protagonist) && deck.characters.some((c: Payload) => c.position === "back");
  const rotation = revive || deck.protagonist.abilityIds?.some((id: string) => swapAbilities.some(a => a === id));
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
  const main = deck.weapons?.find((w: Payload) => w.position === "main");
  const syringe = emblemMainSkill(deck.protagonist.jobId, main?.weaponId) === "syringe";
  if (syringe && main.emblem === "天聖")
    for (const member of [protagonist,...characters]) member.veil = true;
  const enemyMaxHp = Math.max(1, Math.floor(setup.enemyMaxHp ?? battleEnemyMaxHp(setup.request.enemy)));
  const modeBar = initialModeBar(setup.request.enemy, setup.request.deckConfig.protagonist.jobCompletionOverdriveSuppression);
  const summons = [
    ...deck.summons
      .filter((summon: Payload) => summon.position === "main" || summon.position === "grid")
      .map((summon: Payload) => ({
        id: `deck:${summon.position}:${summon.slot}`,
        summonId: summon.summonId,
        level: summon.level,
        uncapLevel: summon.uncapLevel,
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
    ...(rotation ? { rotation: { ...(revive ? { fallen: [] } : {}), front: [0,...characters.map((m: Combatant) => m.slot)] }, reserves } :
        reserves.some(m => m.af?.entry || m.period || m.af?.quirk) ? { reserves } : {}),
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
    ...(deck.protagonist.jobId === "200201" ? { alchemist: true as const } : {}),
    ...(deck.protagonist.jobId === "200301" ? { doctorMasterLevel: deck.protagonist.masterLevel ?? 0 } : {}),
    ...(deck.protagonist.jobId === "200301" && setup.doctorChargeModifiers ? { doctorChargeModifiers: setup.doctorChargeModifiers } : {}),
    ...(syringe ? { syringe: true as const } : {}),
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

function dispelOne(next: BattleState) {
  const removable = next.enemy.buffs.findIndex((buff: Payload) => buff.removable !== false);
  if (removable >= 0) next.enemy.buffs.splice(removable, 1);
  if (removable >= 0 && next.actionState?.weaponCasts?.ranger) next.actionState.weaponCasts.ranger.reset = true;
  return removable >= 0;
}

// The initial cast checks the pre-cast debuffs. Counters use the live enemy state.
function spiralTracker(next: BattleState, owner: Payload | undefined) {
  return next.actionState?.weaponDebuffs?.some((b: EnemyDebuff) =>
    b.kind === "spiral" && (b.expiresOnTurn ?? 0) > next.turn) ? owner?.weaponCasts : undefined;
}

function countSpiralHit(next: BattleState, casts: { spiralHits?: number }) {
  if (next.enemy.hp <= 0) return;
  casts.spiralHits = (casts.spiralHits ?? 0) + 1;
  if (casts.spiralHits < 80) return;
  casts.spiralHits -= 80;
  const plain = Math.min(next.enemy.hp, 2000000);
  next.enemy.hp -= plain;
  dispelOne(next);
  appendEvent(next, { kind: "damage", actor: next.party[0].name, target: next.enemy.name,
    amount: plain, note: "螺旋創・80hit／強化を1つ無効化" });
}

function dispelAll(next: BattleState) {
  const before = next.enemy.buffs.length;
  next.enemy.buffs = next.enemy.buffs.filter(buff => buff.removable === false);
  if (before > next.enemy.buffs.length && next.actionState?.weaponCasts?.ranger) next.actionState.weaponCasts.ranger.reset = true;
  return before - next.enemy.buffs.length;
}

type Overdrive = { capacity?: number; party: number; mc: number; suppression?: Record<number, number>; modeCut?: Record<number, number> };

function finishPartySpending(next: BattleState, overdrive?: Overdrive, toughnessEnabled = false) {
  let hits = 0;
  for (const member of next.party) {
    const lost = finishSpending(member);
    const fighter = member.slot === 0 && next.actionState?.fighterOrigin;
    if (toughnessEnabled && fighter && member.hp > 0 && lost * 10 >= member.maxHp && (fighter.toughness ?? 0) < 5) {
      fighter.toughness = (fighter.toughness ?? 0) + 1;
      appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null,
        note: "アンリヴァルド・タフネス・累積" + fighter.toughness + "（攻防各10%・上限2%ずつ、暫定）" });
    }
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
    if (rescueActive(member, "uplift", next.turn)) member.charge = Math.min(member.chargeLimit ?? 100, member.charge + 10);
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
  if (member.shield?.leaf && member.shield.amount > 0) return false;
  if (turn < (member.shield?.expiresOnTurn ?? 0) && amount < member.shield.amount) return false;
  member.shield = { amount, expiresOnTurn, ...(expiresOnTurn === turn + 1 ? { singleTurn: true } : {}) };
  return true;
}

function recipientHealing(state: BattleState, generated: Payload, frame: string, slot: number) {
  const profiles = generated.periodicHealing;
  if (!profiles) return;
  const buff = recoveryBuffs(state.actionState ?? {}, slot, state.turn);
  return profiles[frame + ":" + slot + (buff.amount || buff.cap ? ":boosted" : "")];
}

function applyDrain(next: BattleState, target: Payload, damage: number, generated: Payload) {
  const job = next.actionState?.statBuffs?.find((b: Payload) => b.frame === "jobDrain" &&
    b.slot === target.slot && b.expiresOnTurn > next.turn);
  if (job && !generated.drainSlots?.includes(target.slot)) {
    const profile = recipientHealing(next, generated, "jobDrain", target.slot);
    const cap = (profile?.healingCap ?? job.amount) + healCapBonus(next, target.slot);
    const drag = generated.vanguardDrain && !target.slot && job.amount === 800;
    const value = cappedRecovery(damage * (drag ? 10 : 5) / 100, cap, target.maxHp, target.hp);
    const name = drag ? "重騎兵の賦性・吸収" : job.amount === 500 ? "ブラッドソード・吸収" : job.amount === 800 ? "水鳥の歌詠・吸収" : "吸収";
    applyRecovery(next, target, value, name + "（上限" + cap + "）");
    return;
  }
  applyRecovery(next, target, cappedRecovery(damage, sunDrainCap, target.maxHp, target.hp), "教皇と太陽の祝福・吸収");
}

function counterSource(generated: Payload, slot: number) {
  const attack = generated.incomingAttack;
  const profile = attack.specialTargets?.find((p: Payload) => p.slot === slot);
  if (attack.slot === slot || !profile) return generated;
  return { ...generated, counterCalculation: generated.specialCounters?.[slot], incomingAttack: {
    ...attack, ...profile, gauge: profile.gauge ?? chargeGain(5, profile.gainModifier),
    damageUp: profile.damageUp ?? 0, counterAmpAdjustment: profile.counterAmpAdjustment ?? 0,
  } };
}

function counterMadVitality(next: BattleState, generated: Payload, target: Payload, hits: number, random: () => number) {
  const state = next.actionState;
  const mad = state?.statBuffs?.find((b: Payload) => b.frame === "madCounter" && b.slot === target.slot && b.expiresOnTurn > next.turn);
  if (!state || !mad || !hits || !target.hp || !next.enemy.hp) return false;
  const source = counterSource(generated, target.slot);
  for (let n = 0; n < hits && mad.amount && next.enemy.hp; n++) {
    counterHit(next, source, target, 3, "マッドバイタリティ・反撃", random);
    mad.amount--;
  }
  if (!mad.amount) state.statBuffs = state.statBuffs?.filter((b: Payload) => b !== mad);
  return true;
}

function hasDiligence(state: BattleState) {
  return state.actionState?.statBuffs?.some((b: Payload) => b.frame === "diligence" && b.expiresOnTurn > state.turn);
}

function canCounterDamage(state: BattleState) {
  const counter = state.actionState?.weaponCasts?.counter;
  return counter && counter.expires > state.turn && counter.count > 0 && counter.rank !== 1 && counter.rank !== 2 && counter.rank !== "gauntlet";
}

// Dodge-only stances never retaliate against a special attack. Tank counters
// are resolved after the whole attack, once per damaging hit up to the stock.
function counterDamage(next: BattleState, generated: Payload, hits: number, random: () => number) {
  const hero = next.party[0];
  if (!hits || !hero.hp || !next.enemy.hp) return;
  const feast = next.actionState?.statBuffs?.find((b: Payload) => b.frame === "feast" && b.expiresOnTurn > next.turn);
  const casts = next.actionState?.weaponCasts;
  let count: number, multiplier: number, name: string;
  if (feast) {
    count = feast.amount === 5 ? 5 : Math.min(5, hits);
    multiplier = 2;
    name = "饗宴幻惑";
  } else if (generated.heelSpecial) {
    count = 1;
    multiplier = 1;
    name = "ヒール・タイム";
  } else if (!canCounterDamage(next) && hasDiligence(next)) {
    count = 1;
    multiplier = 4;
    name = "孜孜忽忽";
  } else {
    if (!canCounterDamage(next)) return;
    const stance = casts.counter;
    const rank = stance.rank;
    count = rank === "sumo" ? stance.count : Math.min(hits, stance.count);
    name = rank === "sword" ? "斬釘截鉄" : rank === "kengo" ? "大鷲返し" : rank === "sumo" ? "不知火の構え"
      : rank === "belt" ? "勇猛果断" : rank === "wrestler" ? "ナイフハンド・ストライク" : "修験の構え";
    multiplier = rank === "sword" ? 2 : rank === "kengo" ? 5 : rank === "sumo" || rank === "belt" || rank === "wrestler" ? 3.5 : 1.5;
    stance.count -= count;
    if (!stance.count) delete casts.counter;
  }
  const source = counterSource(generated, 0);
  for (let n = 0; n < count && next.enemy.hp > 0; n++)
    counterHit(next, source, hero, multiplier, name + (generated.heelSpecial ? "・反撃" : "・被ダメージカウンター"), random);
}

function fighterCounter(next: BattleState, generated: Payload, gauge: number, random: () => number) {
  const incomingAttack = { ...generated.incomingAttack, mode: generated.fighterMode, gauge,
    damageUp: generated.incomingAttack?.damageUp ?? 0 };
  counterHit(next, { ...generated, incomingAttack }, next.party[0], 1, "闘心Lv5カウンター1行動", random);
}

function counterHit(next: BattleState, generated: Payload, target: Payload, base: number, source: string, random: () => number) {
  const reaction = generated.incomingAttack;
  const result = (target.slot === 0 ? generated.protagonistCalculation : generated.counterCalculation)
    ?? generated.events.findLast((e: Payload) => e.kind === "normal" && e.actorPosition === target.slot)?.calculation;
  const gain = shorted(next.actionState, target.slot, next.turn) ? 0 : Math.min(reaction.gauge, (target.chargeLimit ?? 100) - target.charge);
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
  const diligence = target.slot === 0 && hasDiligence(next);
  const insight = target.slot === 0 && next.actionState?.statBuffs?.some((b: Payload) => b.frame === "insight");
  const taken = next.actionState?.artifactTaken?.percent ?? 0;
  const damage = bodyDamageForMultiplier(result, multiplier * resolveDamageMultiplier(reaction.mode, .95, 1.05, .001, random),
    criticalBonus, { attenuation: { ...result.bodyDamageAttenuation, randomTargetHitCount: 1,
      enemyDamageTakenAmplificationPercent: Math.max(result.bodyDamageAttenuation.enemyDamageTakenAmplificationPercent ?? 0, taken),
      postAttenuationPercent: result.bodyDamageAttenuation.postAttenuationPercent + (reaction.counterAmpAdjustment ?? 0) + (diligence ? 50 : 0) + (insight ? 150 : 0) } });
  if (taken && next.actionState) consumeTaken(next.actionState, "damage", damage);
  if (damage && target.af?.actions && next.actionState) actionProgressFor(next.actionState, target.slot).hits++;
  next.enemy.hp = Math.max(0, next.enemy.hp - damage);
  appendEvent(next, { kind: "damage", actor: target.name, target: next.enemy.name, amount: damage,
    note: source + " ×" + Number(multiplier.toFixed(4)) + "・奥義ゲージ+" + gain + "（暫定）" });
  const spiral = spiralTracker(next, next.actionState);
  if (damage > 0 && spiral) countSpiralHit(next, spiral);
  if (next.actionState?.gale && damage > 0) next.actionState.gale.hits++;
  if (damage && next.actionState?.weaponCasts?.nordenHits !== undefined)
    next.actionState.weaponCasts.nordenHits = Math.min(40, next.actionState.weaponCasts.nordenHits + 1);
  if (next.actionState?.assassin && damage > 0) next.actionState.assassin.hits++;
  if (generated.drainSlots?.includes(target.slot) || generated.activeDrainSlots?.includes(target.slot))
    applyDrain(next, target, damage, generated);
}

function reducedMaxHp(base: number, stacks: number) {
  return Math.max(1, base - Math.floor(base * stacks / 10));
}

function jobDodge(next: BattleState, slot: number) {
  const stats = next.actionState?.statBuffs;
  const once = stats?.findIndex((b: Payload) => b.slot === slot && b.frame === "dodgeOnce") ?? -1;
  if (once >= 0 && !stats.some((b: Payload) => b.frame === "dodgeAll" && b.slot === slot && b.expiresOnTurn > next.turn)) {
    stats.splice(once, 1);
    return true;
  }
  return slot === 0 && next.actionState?.statBuffs?.some((b: Payload) =>
    b.frame === "dodgeAll" && b.slot === slot && b.expiresOnTurn > next.turn);
}

function blockTailoring(state: BattleState, slot: number) {
  if (!slot) {
    const casts = state.actionState?.weaponCasts;
    if (!casts?.protection) return false;
    casts.protection--;
    return true;
  }
  const rows = state.actionState?.statBuffs;
  const index = rows?.findIndex((b: Payload) => b.slot === slot && b.frame === "tailoring") ?? -1;
  if (index < 0) return false;
  if (--rows[index].amount === 0) rows.splice(index,1);
  return true;
}

const accuracySources = [
  ["singularAccuracy","シンギュラー・ショット"], ["diseaseAccuracy","病魔"], ["sealAccuracy","陰陽の才覚"],
  ["blackSand","ブラックサンド"], ["targetAccuracy","タイム・オン・ターゲット"], ["chaosAccuracy","フレイム・オブ・カオス"],
  ["burstAccuracy","バースト・リフレイン"], ["thousandAccuracy","サウザンドアロー"],
  ["accuracy","復讐者の才賢"], ["sliceAccuracy","サウザンド・スライス"],
] as const;

function accuracyDown(live: EnemyDebuff[]) {
  let rate = 0;
  let source = "";
  for (const [kind, name] of accuracySources) {
    const value = debuffAmount(live, kind);
    if (value > rate) { rate = value; source = name; }
  }
  return { rate, source };
}

function consumeMirror(next: BattleState, slot: number, partyWide = false) {
  const rows = next.actionState?.statBuffs;
  if (!rows) return false;
  const index = rows.findIndex((b: Payload) => b.slot === slot && b.frame === "mirror" && b.expiresOnTurn > next.turn);
  if (index < 0) return false;
  if (partyWide || rows[index].amount <= 1) rows.splice(index, 1);
  else rows[index].amount--;
  return true;
}

/** One incoming normal hit. Only a real dodge triggers the weapon heal. */
function avoidIncoming(next: BattleState, generated: Payload, target: Payload, random: () => number, firstHit: boolean, bladeCounter: boolean) {
  const r = generated.incomingAttack;
  const casts = target.slot === 0 ? next.actionState?.weaponCasts : undefined;
  const roll = (rate: number) => resolveCritical(r.mode, rate, random);
  const log = (note: string) => appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note });
  if (!target.slot && firstHit && r.gauntletDodge && roll(r.gauntletDodge)) {
    log("鬼神の籠手・完全回避");
    return "complete";
  }
  if (jobDodge(next, target.slot)) {
    log(generated.onDodge?.abilityId === "chaff" ? "チャフリリース・完全回避" : generated.lightweight ? "ライトウェイト・完全回避" : generated.danceOnDodge ? "アトラクト・ステップ・完全回避" : "完全回避");
    return "complete";
  }
  const live = activeDebuffs<EnemyDebuff>(next.actionState?.weaponDebuffs ?? [], next.turn, next.actionState?.elapsedSeconds ?? 0);
  if (roll(Math.max(debuffAmount(live, "syringeBlind"), debuffAmount(live, "heelBlind"), debuffAmount(live, "singularBlind"), debuffAmount(live, "chaosBlind"), debuffAmount(live, "blind"), debuffAmount(live, "randomBlind"), debuffAmount(live, "arrowBlind")))) {
    log("暗闇・通常攻撃ミス");
    return true;
  }
  const accuracy = accuracyDown(live);
  if (roll(accuracy.rate)) {
    log(accuracy.source + "・命中率DOWN");
    return true;
  }
  if (roll(debuffAmount(next.actionState?.weaponDebuffs ?? [], "storm"))) {
    log("暴威の嵐・攻撃ミス");
    return true;
  }
  if (consumeMirror(next, target.slot)) {
    log("幻影・通常攻撃を回避");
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
  const passive = r.jobReaction;
  if (firstHit && !target.slot && passive && roll(passive.chance)) {
    if (!passive.counter) {
      log(passive.name + "・完全回避");
      return "complete";
    }
    log(passive.name + "・通常攻撃を回避");
    counterHit(next, generated, target, 1, passive.name + "・回避カウンター", random);
    return "dodge";
  }
  if ((casts?.infamy ?? 0) >= 1 && roll(20)) {
    log("闇の名声・完全回避");
    return "complete";
  }
  if (casts?.dodge) {
    casts.dodge = false;
    log("セイスヘイヴン・回避");
    return "complete";
  } else if (blockTailoring(next, target.slot)) {

    log("コンチネンタル・テーラー・被ダメージ無効");
    return true;
  } else if ((r.lbDodge && roll(r.lbDodge)) || roll(r.dodge)) {
    log("通常攻撃を回避");
  } else {
    const stance = r.stance && casts?.counter;
    if (!stance && bladeCounter && casts?.bladeEnergy >= 4) {
      casts.bladeEnergy -= 4;
      log("ウシュムガル・通常攻撃を回避、剣気4消費");
      counterHit(next, generated, target, 3, "ウシュムガル・回避カウンター", random);
      return "blade";
    }
    const feast = !target.slot && next.actionState?.statBuffs?.find((b:Payload) => b.frame === "feast" && b.expiresOnTurn > next.turn);
    if (feast) {
      for (let n = 0; n < feast.amount && next.enemy.hp; n++) counterHit(next, generated, target, 2, "饗宴幻惑・回避カウンター", random);
      if (feast.amount === 5) next.actionState!.statBuffs = next.actionState!.statBuffs.filter((b: Payload) => b !== feast);
      return "dodge";
    }
    if (!target.slot && !stance && next.actionState?.statBuffs?.some((b: Payload) => b.frame === "insight") && roll(30)) {
      counterHit(next, generated, target, 2, "達眼・回避カウンター", random);
      if (!shorted(next.actionState, 0, next.turn)) target.charge = Math.min(target.chargeLimit ?? 100, target.charge + 10);
      return "dodge";
    }
    const gem = !stance && r.gemBarrier && generated.events.some((e: Payload) =>
      e.kind === "normal" && e.actorPosition === 0 && roll(gemBarrier.chancePercent));
    if (!stance && !gem && r.earringDodge && roll(r.earringDodge)) {
      log("耳飾り・通常攻撃を回避");
      counterHit(next, generated, target, 1.5, "耳飾り・回避カウンター", random);
      return true;
    }
    if (!stance && !gem && !roll(r.chance)) return false;
    if (stance && --stance.count === 0) delete casts.counter;
    const label = stance ? (stance.rank === "gauntlet" ? "鬼神の籠手" : stance.rank === "kengo" ? "大鷲返し" : stance.rank === 2 ? "カウンターII" : stance.rank === 1 ? "カウンター" : "修験の構え")
      : gem ? "七宝石の結界" : "見切・括目・不可侵・意志";
    const multiplier = stance ? (stance.rank === "gauntlet" ? 1 : stance.rank === "kengo" ? 5 : stance.rank === 2 ? 3.5 : stance.rank === 1 ? 2 : 1.5)
      : gem ? gemBarrier.counterMultiplier : 1;
    log(label + "・通常攻撃を回避");
    counterHit(next, generated, target, multiplier, "回避カウンター", random);
  }
  if (r.dodgeHeal) applyRecovery(next, target, cappedRecovery(dodgeHeal, dodgeHeal, target.maxHp, target.hp), "深山遊狐");
  return "dodge";
}

function applyReactionSkill(next: BattleState, generated: Payload, skill: Payload, random: () => number, elapsed: number) {
  const state = next.actionState;
  const reserve = (skill?.abilityId === "king" || skill?.abilityId === "kingExtra") && next.rotation?.away;
  if (!skill || !state || (!reserve && next.party[0].hp <= 0) || !next.enemy.hp) return;
  const packets = automaticAbilityPackets(skill, generated.mode, random, state.artifactTaken?.percent);
  if (reserve) for (const packet of packets) Object.assign(packet, { fromReserve: true });
  const { hits } = applyPackets(next, packets, state, generated.overdrive);
  state.protagonistHitCount = (state.protagonistHitCount ?? 0) + hits;
  if (state.gale) state.gale.hits += hits;
  if (state.weaponCasts?.danceHits !== undefined) state.weaponCasts.danceHits += hits;
  if (state.assassin) state.assassin.hits += hits;
  if (skill.abilityId === "valor" && next.enemy.hp && !generated.debuffImmune)
    state.artifactTaken = { source: "valor", percent: 30, remaining: 20 };
  if (skill.abilityId === "songSpecial" && next.enemy.hp) {
    const { chance, specialEnhanced } = generated.woodcutter;
    if (debuffRoll(generated.mode, chance, random)) putDebuff(state.weaponDebuffs ??= [], "blind", next.turn, elapsed);
    if (specialEnhanced && debuffRoll(generated.mode, chance, random)) putDebuff(state.weaponDebuffs ??= [], "arrowFear", next.turn + 1, elapsed);
  }
  if (skill.abilityId !== "chaff" || !next.enemy.hp) return;
  const effects = [];
  if (debuffRoll(generated.mode, skill.chance, random)) {
    putDebuff(state.weaponDebuffs ??= [], "blind", next.turn, elapsed);
    effects.push("暗闇");
  }
  if (skill.plus && state.enemyCt?.current && debuffRoll(generated.mode, skill.chance, random) && drainEnemyCt(state.enemyCt))
    effects.push("スロウ成功");
  if (skill.plus) effects.push("ディスペル");
  if (effects.length) applyPackets(next, [{ kind: "effect", actorPosition: 0,
    name: skill.name + "・" + effects.join("・"), effect: skill.plus ? "dispel" : undefined }], state);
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
    const gain = shorted(next.actionState,member.slot,next.turn) ? 0 : Math.min((member.chargeLimit ?? 100) - member.charge, entry.gauge ?? 0);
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

function saltRecovery(state: BattleState, heal: Payload) {
  const hero = state.party[0];
  if (!hero.hp) return;
  applyJobRecovery(state, hero, heal, "邪気祓塩");
  cleanseMember(hero);
}

function finishBout(state: BattleState, step: number, heal: Payload) {
  const casts = state.actionState?.weaponCasts;
  const bout = casts?.bout;
  const hero = state.party[0];
  if (!bout && !casts?.champ) return;
  saltRecovery(state, heal);
  if (!bout) return;
  delete bout.undying;
  if (hero.hp && bout.level < 5 && state.turn + step < bout.expires) return;
  delete casts.bout;
  const stats = state.actionState!.statBuffs ??= [];
  const i = stats.findIndex((b: Payload) => b.frame === "bout");
  if (i >= 0) stats.splice(i, 1);
  if (hero.hp && bout.level === 5) {
    casts.champ = true;
    stats.push({ frame: "champ", amount: 1, slot: 0, status: "", expiresOnTurn: Number.MAX_SAFE_INTEGER });
  } else hero.hp = 0;
  appendEvent(state, { kind: "effect", actor: hero.name, target: hero.name, amount: null,
    note: casts.champ ? "優勢Lv5・白星" : "取組終了・優勢Lv" + bout.level + "で戦闘不能" });
}

function cleanseMember(member: Payload) {
  if (member.hp > 0) return cleanseLatest(member.debuffs, (d: Payload) => d.removable !== false);
}

function healCapBonus(state: BattleState, slot: number) {
  const has = (frame: string) => state.actionState?.statBuffs?.some((b: Payload) =>
    b.frame === frame && b.slot === slot && b.expiresOnTurn > state.turn);
  return (has("pneuma") ? 500 : 0) + (has("nutrients") ? 1000 : 0);
}

function applyJobRecovery(state: BattleState, member: Payload, heal: Payload, name: string) {
  const amount = percentRecovery(heal.healingPercent, heal.healingCap + healCapBonus(state, member.slot),
    member.maxHp, member.hp, heal.healingFlat);
  applyRecovery(state, member, amount, name, state.party[0].name);
}

function shortenDebuffs(member: Payload, turn: number, turns: number) {
  if (member.hp <= 0) return;
  for (const debuff of member.debuffs) {
    if (debuff.shortenable === false || !(debuff.expiresOnTurn > turn + 1)) continue;
    debuff.expiresOnTurn = Math.max(turn + 1, debuff.expiresOnTurn - turns);
  }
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

function applyPackets(next: BattleState, packets: Payload[], progressOwner: Payload | undefined, overdrive?: Overdrive, drains: Payload = {}, attackPhase = false) {
  // On the very first action the passive lock exists only in the generated state.
  const gaugeLocked = (slot: number) => (!slot && !!progressOwner?.weaponCasts?.wizardBurst) || shorted(next.actionState, slot, next.turn);
  let seconds = 0;
  const initial = next.enemy.overdriveRemaining ?? overdrive?.capacity;
  let hits = 0;
  let drainDamage = 0;
  let castTotal = 0, castHits = 0;
  const spiral = spiralTracker(next, progressOwner);
  const ranger = progressOwner?.weaponCasts?.ranger;
  let marked = ranger && next.actionState?.weaponDebuffs?.some((b: EnemyDebuff) => b.kind === "azureMark" && (b.expiresOnTurn ?? 0) > next.turn);
  const chargeRolls: number[] = [];
  let echoBase = 0;
  let pendingEcho: Payload | undefined;
  for (let cursor = 0; pendingEcho || cursor < packets.length;) {
    const packet: Payload = pendingEcho ?? packets[cursor++];
    pendingEcho = undefined;
    if (next.enemy.hp <= 0) break;
    if (packet.kind === "animation") {
      seconds = addSeconds(seconds, packet.seconds);
      continue;
    }
    const member =
      packet.actorPosition === 0
        ? next.party[0]
        : next.party.find((entry: Payload) => entry.slot === packet.actorPosition);
    if (!member || (member.hp <= 0 && !(packet.fromReserve && packet.actorPosition === 0 && next.rotation?.away))) throw new Error("行動者が前衛に存在しないか、戦闘不能です");
    if (packet.kind === "unresolved") {
      appendEvent(next, {
        kind: "unresolved",
        actor: member.name,
        target: next.enemy.name,
        amount: null,
        note: packet.note,
      });
    } else if (packet.kind === "effect") {
      const bar = next.enemy.modeBar;
      if (packet.effect === "charge-extra-hits") {
        hits += packet.value;
        if (progressOwner) consumeTakenHits(progressOwner, packet.value);
        appendEvent(next, { kind: "effect", actor: member.name, target: next.enemy.name, amount: null, note: packet.name });
        continue;
      }
      if (packet.effect === "syringe" && progressOwner) {
        const list = progressOwner.weaponDebuffs ??= [];
        const elapsed = progressOwner.elapsedSeconds ?? 0;
        const poisoned = activeDebuffs<EnemyDebuff>(list, next.turn, elapsed).some(d =>
          d.kind === "syringePoison" || d.kind === "poison" || d.kind === "hazePoison" || d.kind === "targetPoison");
        const parent = chargeRolls.at(-1);
        if (poisoned && parent) pendingEcho = { kind: "pursuit", actorPosition: 0, derivedEcho: true,
          damage: Math.floor(parent / 5), note: "黒白分明・毒状態の敵に20%追加" };
        const added = packet.ailment && putDebuff(list, packet.ailment, next.turn, elapsed);
        if (added?.kind === "syringeStun") added.expiresOnTurn = next.turn + packet.value;
        appendEvent(next, { kind: "effect", actor: member.name, target: next.enemy.name, amount: null,
          note: "黒白分明・" + (added ? debuffName(added) : "弱体付与失敗") });
        continue;
      }
      if (packet.effect === "raise-mode" && bar) raiseNormalGauge(bar, packet.value);
      if (packet.effect === "extend-break" || packet.effect === "break-keep" || packet.effect === "sedative") {
        const result = bar && extendBreak(bar, packet.value, packet.effect);
        if (result) appendEvent(next, { kind: "effect", actor: member.name, target: next.enemy.name,
          amount: null, note: packet.name + "・" + result });
        continue;
      }
      if (packet.effect === "reduce-mode" && bar?.mode === 2)
        bar.points -= Math.min(packet.value || Infinity, Math.floor(bar.points * .2));
      if (packet.effect === "blood-oath-cost") {
        const amount = Math.floor(member.maxHp * packet.value / 100);
        if (member.hp <= amount) throw new Error("血の誓印に必要なHPが不足しています");
        loseHp(member, amount, "hpCost");
        appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount, note: packet.name });
        continue;
      }
      if (packet.effect === "bounty" && packet.value > 0)
        next.enemy.bounty = Math.min(10, (next.enemy.bounty ?? 0) + packet.value);
      if (packet.effect === "create-potion") next.items.curePotion += packet.value;
      if (packet.effect === "tempest-cost") {
        const amount = Math.floor(member.maxHp * (packet.value === 40 ? 40 : 25) / 100);
        if (member.hp <= amount) throw new Error("風雲之志のHPが不足しています");
        loseHp(member, amount, "hpCost");
      }
      if (packet.effect === "spend-potion") {
        if (next.items.curePotion < 1) throw new Error("キュアポーションが不足しています");
        next.items.curePotion--;
      }
      if (packet.effect === "revive") {
        const ally = reviveAlly(next, packet.value, packet.healingPercent ?? 25);
        appendEvent(next, { kind: "heal", actor: member.name, target: ally.name, amount: ally.hp, note: "リヴァイヴ・復活" });
        continue;
      }
      if (packet.effect === "party-heal" || packet.effect === "self-heal") {
        for (const ally of packet.effect === "self-heal" ? [member] : next.party) {
          const amount = percentRecovery(packet.healingPercent, packet.value + healCapBonus(next, ally.slot), ally.maxHp, ally.hp, packet.healingFlat);
          applyRecovery(next, ally, amount, packet.name, member.name);
        }
        continue;
      }
      if (packet.effect === "justice-heal") {
        applyRecovery(next, member, percentRecovery(packet.healingPercent, packet.value, member.maxHp, member.hp), packet.name);
        continue;
      }
      if (packet.effect === "veil") member.veil = true;
      if (packet.effect === "seal-penalty") {
        const status = "102" + packet.value;
        member.debuffs = member.debuffs.filter((d: Payload) => d.status !== status);
        member.debuffs.push({ name: "火水土風光闇"[packet.value - 1] + "属性防御30%DOWN", status,
          sealElement: String(packet.value), expiresOnTurn: next.turn + 3 });
      }
      if (packet.effect === "abyss-down") {
        for (const ally of next.party) {
          if (ally.hp <= 0) continue;
          ally.debuffs = ally.debuffs.filter((d: Payload) => d.status !== "1406");
          ally.debuffs.push({ name: "奥義ゲージ上昇量" + packet.value + "%DOWN", status: "1406", expiresOnTurn: next.turn + 3 });
        }
      }
      if (packet.effect === "overheat") {
        member.debuffs = member.debuffs.filter((d: Payload) => d.status !== "1083");
        member.debuffs.push({ name: "オーバーヒート・最大HPの" + packet.value + "%減少", status: "1083",
          overheatPercent: packet.value, expiresOnTurn: next.turn + 1 });
      }
      if (packet.effect === "self-clear" || packet.effect === "fighter-full-heal") {
        member.debuffs = member.debuffs.filter((d: Payload) => d.removable === false);
      }
      if (packet.effect === "salsa" && member.salsaBaseHp) {
        member.maxHp = reducedMaxHp(member.salsaBaseHp, packet.value);
        member.hp = Math.min(member.hp, member.maxHp);
      }
      if (packet.effect === "target-charge" && !gaugeLocked(member.slot)) member.charge = Math.min(member.chargeLimit ?? 100, member.charge + packet.value);
      if (packet.effect === "salt") saltRecovery(next, packet.heal);
      if ((packet.effect === "boutCharge" || packet.effect === "suppression") && progressOwner?.weaponCasts?.bout) {
        const bout = progressOwner.weaponCasts.bout;
        if (packet.effect === "boutCharge") {
          bout.level = Math.min(5, bout.level + 1);
          bout.undying = true;
        }
        if ((progressOwner.artifactTaken?.percent ?? 0) <= 30)
          progressOwner.artifactTaken = { source: "練気圧倒", percent: 30, remaining: 6, expiresOnTurn: next.turn + 1 };
      }
      let effectNote = packet.name;
      if (packet.effect === "cleanse-one" && !cleanseMember(member)) effectNote += "（解除対象なし）";
      if (packet.effect === "molon-cost") {
        for (const ally of next.party) if (ally.hp > 0) {
          const cost = loseHp(ally, Math.floor(ally.hp * .4), "hpCost");
          appendEvent(next, { kind: "effect", actor: member.name, target: ally.name, amount: null, note: "モローン・ラベ・HP " + cost + "消費" });
        }
      }
      if (packet.effect === "party-restore") {
        for (const ally of next.party) if (ally.hp > 0) {
          ally.debuffs = ally.debuffs.filter((d: Payload) => d.removable === false);
          applyRecovery(next, ally, Math.min(packet.value || Infinity, ally.maxHp - ally.hp), packet.name, member.name);
        }
      }
      if (packet.effect === "party-veil") {
        for (const ally of next.party) if (ally.hp > 0) ally.veil = true;
      }
      if (packet.effect === "party-clear") {
        for (const ally of next.party) cleanseMember(ally);
      }
      if (packet.effect === "party-debuff-shorten") {
        for (const ally of next.party) shortenDebuffs(ally, next.turn, packet.value);
      }
      if (packet.effect === "retribution-amplify" && next.actionState) {
        next.actionState.weaponLevels.retribution = 0;
        if (!packet.immune) putDebuff(next.actionState.weaponDebuffs ??= [], "amplify", next.turn + 1, 0);
      }
      if (packet.effect === "fated-chain" && next.potionGauge) next.potionGauge = 0;
      if (packet.effect === "fated-chain") hits += applyPackets(next,[{kind:"damage", actorPosition:0,damage:packet.value,
        plain:true,note:"フェイタルチェイン・属性固定ダメージ"}],progressOwner,overdrive).hits;
      if (packet.effect === "agastia") {
        for (let i = 1; i <= 5 && next.enemy.hp; i++)
          hits += applyPackets(next, [{ kind:"damage", actorPosition:0, plain:true,
            damage:Math.min(999999, Math.floor(next.enemy.hp / 10)), note:"帝骸結晶・無属性 " + i + "/5hit" }], progressOwner, overdrive).hits;
        for (let i = 0; i < 5 && next.enemy.hp; i++) if (!dispelOne(next)) break;
      }
      if (packet.effect === "leiomano") hits += applyPackets(next, [{ kind:"damage", actorPosition:0,
        damage:Math.min(1000000, Math.floor(next.enemy.hp / 20)), plain:true, note:"レイオマノ・無属性" }], progressOwner, overdrive).hits;
      if (packet.effect === "mechanic-bomb") hits += applyPackets(next, [{ kind:"damage", actorPosition:0, damage:packet.value,
        plain:true, note:"ボムマニューバ・無属性" }], progressOwner, overdrive).hits;
      if (packet.effect === "rupies") hits += applyPackets(next, [{ kind:"damage", actorPosition:0, damage:packet.value,
        plain:true, note:"ルピフリップ・無属性" }], progressOwner, overdrive).hits;
      if (packet.effect === "mad-hp") {
        const ally = next.party.find(m => m.slot === packet.value);
        const reduction = progressOwner?.statBuffs?.find((b:Payload) => b.frame === "madHealth" && b.slot === packet.value);
        if (!ally || !reduction) throw new Error("マッドバイタリティの対象が不正です");
        ally.madBaseHp ??= ally.maxHp;
        ally.maxHp = reducedMaxHp(ally.madBaseHp, reduction.amount / 10);
        ally.hp = Math.min(ally.hp,ally.maxHp);
      }
      if (packet.effect === "chivalry") {
        hits += applyPackets(next, [{ kind: "damage", actorPosition: 0, damage: packet.value,
          plain: true, note: "義侠の神髄・無属性" }], progressOwner, overdrive).hits;
        // Full drain reached the same cap for every ally, even at 7,693 max HP.
        for (const ally of next.party) {
          const cap = packet.healingCap + healCapBonus(next, ally.slot);
          applyRecovery(next, ally, cappedRecovery(cap, cap, ally.maxHp, ally.hp), "義侠の神髄", next.party[0].name);
        }
      }
      if (packet.effect === "spend-allies") {
        for (const ally of next.party) if (ally.slot && ally.hp > 0) setCharge(ally, ally.charge - packet.value, packet.value);
      }
      if (packet.effect === "party-charge") {
        for (const ally of next.party) if (ally.hp > 0 && !gaugeLocked(ally.slot)) ally.charge = Math.min(ally.chargeLimit ?? 100, ally.charge + (packet.gaugeBySlot?.[ally.slot] ?? packet.value));
      }
      if (packet.effect === "charge-ready") {
        if (packet.hpCost) {
          if (packet.hpCost > Math.floor(member.hp / 2)) throw new Error("他心陣のHP消費量が現在HPの上限を超えています");
          loseHp(member, packet.hpCost, "hpCost");
        }
        if (packet.value <= member.charge || !gaugeLocked(member.slot)) setCharge(member, packet.value, packet.chargeCost);
      }
      if (packet.effect === "ability-used" && packet.value === 1 && member.af?.firstAbilityCost) {
        const amount = loseHp(member, Math.floor(member.hp * member.af.firstAbilityCost / 100), "hpCost");
        appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount,
          note: "AF・1アビ使用時に現在HPの" + member.af.firstAbilityCost + "%を消費" });
      }
      if (packet.effect === "fighter-full-heal") {
        const healed = member.maxHp - member.hp;
        member.hp = member.maxHp;
        appendEvent(next, {
          kind: "heal",
          actor: member.name,
          target: member.name,
          amount: healed,
          note: packet.name,
        });
        continue;
      }
      if (packet.effect === "prowess-taken" && progressOwner && (progressOwner.artifactTaken?.percent ?? 0) <= 30)
        progressOwner.artifactTaken = { source:"昇華されし戦技",percent:30,remaining:6,expiresOnTurn:next.turn+1 };
      if (packet.effect === "mana-taken" && progressOwner)
        progressOwner.artifactTaken = { source:"ダーク・ラプチャー",percent:30,remaining:6,expiresOnTurn:next.turn+1 };
      if (packet.effect === "manatura") {
        if (packet.manaKey === "yggdrasil")
          for (const ally of next.party) if (ally.slot && ally.hp) grantShield(ally,2000,next.turn+4,next.turn);
        if (packet.manaKey === "wilnas" && packet.value >= 5) dispelOne(next);
        if (packet.manaKey === "luwoh") for (const ally of next.party) if (ally.hp) {
          applyRecovery(next,ally,Math.min(ally.maxHp-ally.hp,packet.enhanced ? 1500 : 1000),packet.name);
          cleanseMember(ally);
        }
      }
      if (packet.effect === "azure-mark" && ranger && progressOwner?.weaponDebuffs?.some((e: EnemyDebuff) => e.kind === "azureMark")) {
        if (!marked) ranger.criticals = 0;
        marked = true;
      }
      if (packet.effect === "dispel-all" && dispelAll(next) && ranger) ranger.reset = true;
      if (packet.effect === "leaf-shield" && canShield(member))
        member.shield = { amount: 4000, leaf: true, expiresOnTurn: Number.MAX_SAFE_INTEGER };
      if (packet.effect === "self-shield" && !grantShield(member, packet.value, packet.expiresOnTurn ?? Number.MAX_SAFE_INTEGER, next.turn))
        effectNote += "（既存バリア" + member.shield.amount + "を維持）";
      if (packet.effect === "extend-shields") {
        for (const ally of next.party) {
          const shield = ally.shield;
          if (ally.hp && shield?.amount && !shield.singleTurn && shield.expiresOnTurn > next.turn &&
              shield.expiresOnTurn < Number.MAX_SAFE_INTEGER) shield.expiresOnTurn++;
        }
      }
      if (packet.effect === "party-shield") {
        for (const ally of next.party.filter((entry: Payload) => entry.hp > 0)) {
          grantShield(ally, packet.value, packet.expiresOnTurn, next.turn);
        }
      }
      if (packet.effect === "dispel" && dispelOne(next) && ranger) ranger.reset = true;
      appendEvent(next, {
        kind: "effect",
        actor: member.name,
        target: member.name,
        amount: null,
        note: effectNote,
      });
    } else {
      let damage = packet.damage, note = packet.note;
      if (packet.kind === "chain-burst" && packet.modifiers) {
        const burst = calculateChainBurst(chargeRolls, packet.modifiers);
        if (!burst) continue;
        damage = burst.damage;
        note = burst.count + "チェイン・チェインバースト（暫定）";
      }
      const source = takenSource(progressOwner?.artifactTaken);
      const taken = !packet.plain && !packet.derivedEcho && progressOwner && consumeTaken(progressOwner, packet.kind, damage);
      if (taken) {
        damage = packet.artifactDamage ?? Math.ceil(damage * (1 + taken / 100));
        note = (note ?? "") + "・" + source + "被ダメージUP " + taken + "%";
      }
      if (ranger && damage > 0 && !packet.plain) {
        if (packet.kind === "manual-ability" || packet.kind === "automatic-ability" || packet.abilityEcho) {
          if (++ranger.hits >= 20) {
            ranger.hits = 0;
            ranger.standby = Math.max(1,ranger.standby - 1);
          }
        }
        if (marked && packet.critical) {
          ranger.criticals = Math.min(40,ranger.criticals + 1);
          if ((packet.elementCode ?? member.elementCode) === ranger.element) {
            damage = Math.ceil(damage * 1.2);
            note = (note ?? "") + "・蒼箭傷20%UP";
          }
        }
      }
      const asleep = progressOwner?.weaponDebuffs?.some((b: EnemyDebuff) => (b.kind === "sleep" || b.kind === "syringeSleep") && b.expiresOnTurn! > next.turn);
      const stone = progressOwner?.weaponDebuffs?.some((b: EnemyDebuff) => b.kind === "stone" && b.expiresAt! > (progressOwner.elapsedSeconds ?? 0));
      if ((stone || asleep) && damage > 0 && !packet.plain && !packet.derivedEcho) {
        damage = Math.ceil(damage * (stone ? 220 : 125) / 100);
        note = (note ?? "") + (stone ? "・石化120%UP" : "・睡眠25%UP");
      }
      const amount = Math.max(0, Math.floor(damage));
      // Use final damage (including Azure Arrowmark) once, without inheriting the parent's critical.
      if (packet.echoPercent) {
        echoBase += amount;
        if (packet.echoName) {
          pendingEcho = {
            kind: "pursuit", abilityEcho: true, derivedEcho: true, actorPosition: member.slot,
            fromReserve: packet.fromReserve, damage: Math.floor(echoBase * packet.echoPercent / 100),
            note: packet.echoName + "・自属性冴手" + packet.echoPercent + "%",
          };
          echoBase = 0;
        }
      } else echoBase = 0;
      if (packet.chargeParent) chargeRolls.push(amount);
      const bout = progressOwner?.weaponCasts?.bout;
      if (bout && !member.slot && amount > 0 && packet.kind !== "chain-burst") {
        bout.damage += amount;
        bout.level = Math.min(5, bout.level + Math.floor(bout.damage / 20000000));
        bout.damage %= 20000000;
      }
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
      if (progressOwner && amount > 0 && asleep && !packet.derivedEcho)
        progressOwner.weaponDebuffs = progressOwner.weaponDebuffs.filter((b: EnemyDebuff) => b.kind !== "syringeSleep");
      if (progressOwner && amount > 0 && asleep && (!attackPhase || packet.kind === "manual-ability" || packet.kind === "automatic-ability"))
        progressOwner.weaponDebuffs = progressOwner.weaponDebuffs.filter((b:EnemyDebuff) => b.kind !== "sleep");
      if (amount > 0) hits++;
      if (amount > 0 && progressOwner?.weaponCasts?.nordenHits !== undefined)
        progressOwner.weaponCasts.nordenHits = Math.min(40, progressOwner.weaponCasts.nordenHits + 1);
      next.enemy.hp = clamp(next.enemy.hp - amount, 0, next.enemy.maxHp);
      appendEvent(next, {
        kind: packet.kind,
        actor: member.name,
        target: next.enemy.name,
        amount,
        note,
      });
      if (amount > 0 && spiral) countSpiralHit(next, spiral);
      if (packet.kind === "manual-ability" && packet.castName) {
        castTotal += amount;
        castHits++;
        if (!next.enemy.hp || packets[cursor]?.castName !== packet.castName) {
          appendEvent(next, { kind: "effect", actor: member.name, target: next.enemy.name, amount: null,
            note: packet.castName + " 本体" + castHits + "hit合計 " + castTotal.toLocaleString("ja-JP") });
          castTotal = castHits = 0;
        }
      }
      if (packet.drainAction !== undefined) {
        if (packet.kind !== "pursuit") drainDamage += amount;
        if (!next.enemy.hp || packets[cursor]?.drainAction !== packet.drainAction) {
          applyDrain(next, member, drainDamage, drains);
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
  gainModifier: number, random: () => number, rollJobCut: () => boolean, apiReaction?: Payload) {
  const stats = next.actionState?.statBuffs;
  if (!attacked.plain && next.actionState?.weaponCasts?.nullifyElementTurn === next.turn) {
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "イノーミティー・属性ダメージ無効" });
    return;
  }
  const immunity = stats?.find((b: Payload) => (b.frame === "immuneDamage" || b.frame === "drachenschild") && b.slot === target.slot && b.expiresOnTurn > next.turn);
  if (attacked.damage > 0 && immunity) {
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: (immunity.frame === "drachenschild" ? "ドラッフェン・シルト" : "ハイ・イミューニティ") + "・被ダメージ無効" });
    return;
  }
  const duty = stats?.findIndex((b: Payload) => b.frame === "duty" && b.slot === target.slot && b.expiresOnTurn > next.turn) ?? -1;
  if (duty >= 0 && attacked.damage > 0) {
    if (--stats[duty].amount === 0) stats.splice(duty, 1);
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "ホースマンズデューティ・被ダメージ無効" });
    return;
  }
  const protect = stats?.findIndex((buff: Payload) => buff.frame === "centurion" && buff.slot === target.slot && buff.expiresOnTurn > next.turn) ?? -1;
  if (protect >= 0 && attacked.damage > 0) {
    const indefinite = stats[protect].expiresOnTurn === Number.MAX_SAFE_INTEGER;
    stats.splice(protect, 1);
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: indefinite ? "被ダメージ無効（1回）" : "センチュリオン・被ダメージ無効" });
    return;
  }
  const casts = next.actionState?.weaponCasts;
  if (target.slot === 0 && casts?.cells >= 2 && attacked.damage > 0 && !attacked.plain) {
    casts.cells--;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "レリック・キラー・被ダメージ無効、セル−1" });
    return;
  }
  const jobCut = target.slot === 0 && !attacked.plain && rollJobCut();
  const greatShield = jobCut && !!reaction?.greatShieldChance;
  const undauntable = jobCut && !!reaction?.undauntableChance;
  const cut = target.slot === 0 && !attacked.plain && reaction?.cut && resolveCritical(reaction.mode, cursedHalberd.chancePercent, random);
  const field = reaction && next.actionState?.windField;
  const enemyCrit = field && debuffRoll(reaction.mode, 10, random, true);
  const element = attacked.elementCode ?? next.enemy.elementCode;
  const mountedCut = target.slot === 0 && reaction?.enmity && reaction.enmityElement === element && !attacked.plain;
  const cathedral = !attacked.plain && stats?.find((b: Payload) => b.slot === target.slot && b.frame === "cathedral");
  const ice = !attacked.plain && stats?.some((b:Payload) => b.frame === "swordIce" && b.slot === target.slot && b.expiresOnTurn > next.turn);
  const armored = !attacked.plain && stats?.some((b:Payload) => b.frame === "mechanicGuard" && b.slot === target.slot && b.expiresOnTurn > next.turn)
    && debuffRoll(reaction?.mode ?? "normal", 50, random);
  const guard = !attacked.plain && stats?.some((b:Payload) => b.frame === "swordGuard" && b.slot === target.slot && b.expiresOnTurn > next.turn)
    && debuffRoll(reaction?.mode ?? "normal", 50, random);
  const guarding = !attacked.plain && reaction?.guardSlots?.includes(target.slot);
  const holyGuard = !attacked.plain && reaction?.holyGuard && activeDebuffs<EnemyDebuff>(next.actionState?.weaponDebuffs ?? [],
    next.turn, next.actionState?.elapsedSeconds ?? 0).some(d => d.kind === "holySpike");
  const raw = Math.floor(attacked.damage / (guarding ? 10 : 1) * (holyGuard ? .9 : 1) * (ice ? .8 : 1) * (armored ? .5 : guard ? .7 : 1) * (cathedral ? .8 : 1) * (mountedCut ? .2 : 1) * (enemyCrit ? 1.5 : 1)) + (field ? Math.min(1000, Math.ceil(target.maxHp / 100)) : 0);
  const buffs = reaction && next.actionState?.allyBuffs?.[target.slot];
  const reflect = !attacked.plain && buffs?.["1045"];
  const jobReflect = !reflect && !attacked.plain && stats?.find((b:Payload) => b.slot === target.slot && b.frame === "reflect" && b.expiresOnTurn > next.turn);
  if (jobReflect && --jobReflect.amount <= 0) stats.splice(stats.indexOf(jobReflect), 1);
  const lbReflect = !attacked.plain && !reflect && !jobReflect && raw > 0 && reaction?.lbReflect && resolveCritical(reaction.mode, reaction.lbReflect, random);
  const reflectPercent = reflect ? 50 : jobReflect ? 25 : lbReflect ? 99 : 0;
  const linen = !attacked.plain && stats?.find((b: Payload) =>
    b.frame === "linen" + element && b.slot === target.slot && b.expiresOnTurn > next.turn);
  const talismanCut = !attacked.plain && reaction?.talismanCutElement && reaction.talismanCutElement === element ? 30 : 0;
  const gloryBlock = target.slot === 0 && !attacked.plain && reaction?.gloryBlock && casts?.bladeEnergy > 0 &&
    resolveCritical(reaction.mode, 30, random);
  const fewDebuffs = Math.max(next.enemy.initialDebuffCount ?? 0, next.enemy.debuffs.length) <= 3;
  const { damage: blocked, cutPercent, blockPercent } = attacked.plain
    ? { damage: raw, cutPercent: 0, blockPercent: 0 }
    : mitigateHit(raw,
    next.actionState?.allyBuffs?.[target.slot], next.turn,
    (reaction?.extraCut ?? 0) + (greatShield ? 50 : 0) + (linen?.amount ?? 0) + talismanCut + (target.slot === 0 && reaction?.aegis ? 50 : 0) + (cut ? cursedHalberd.cutPercent : 0) + reflectPercent,
    Math.max(gloryBlock ? 20 : 0, fewDebuffs ? target.af?.block ?? 0 : 0, rescueActive(target, "block", next.turn) ? 20 : 0,
      stats?.find((b: Payload) => b.frame === "block" && b.slot === target.slot && b.expiresOnTurn > next.turn)?.amount ?? 0), undauntable);
  const mitigation = Math.min(blocked, Math.max(next.turn === 1 ? target.af?.mitigation ?? 0 : 0,
    stats?.some((b:Payload) => ((b.frame === "sacred" && !attacked.plain) || b.frame === "xenoglossia" || b.frame === "equilibrium") && b.slot === target.slot && b.expiresOnTurn > next.turn) ? 10000 : 0,
    stats?.some((b:Payload) => b.frame === "harmonyGuard" && b.slot === target.slot && b.expiresOnTurn > next.turn) ? 4000 : 0,
    stats?.some((b:Payload) => b.frame === "gloryGuard" && b.slot === target.slot && b.expiresOnTurn > next.turn) ? 3000 : 0,
    next.actionState?.weaponCasts?.ravdosTurn === next.turn && target.elementCode === next.party[0].elementCode ? 2000 : 0,
    stats?.some((b:Payload) => b.frame === "enthusiasm" && b.slot === target.slot && b.expiresOnTurn > next.turn) ? 2000 : 0,
    rescueActive(target, "mitigation", next.turn) ? 3000 : 0));
  const valor = target.slot === 0 && casts?.valor?.turn === next.turn ? casts.valor : undefined;
  const paladin = target.slot === 0 && casts?.paladin !== undefined;
  // Paladin: shield absorption precedes the cap. Flat DMG Mitigation comes last.
  const capped = paladin && !attacked.plain;
  const limit = valor ? 5000 : Infinity;
  const incoming = Math.min(limit, Math.floor((blocked - (capped ? 0 : mitigation)) * (target.quirk?.stoneTurn === next.turn ? 2.2 : 1))
    + (blocked > 0 ? quirkStats(target.quirk, next.turn).taken : 0));
  if (reflectPercent && raw > 0) {
    if (reflect && --reflect.count === 0) delete buffs["1045"];
    const reflected = Math.min(jobReflect ? 99999 : Infinity, Math.floor(raw * reflectPercent / 100));
    next.enemy.hp = Math.max(0, next.enemy.hp - reflected);
    appendEvent(next, { kind: "damage", actor: target.name, target: next.enemy.name, amount: reflected, note: jobReflect ? "リフレクション" : lbReflect ? "LB・反射（暫定）" : "寂寞無為・反射（暫定）" });
  }
  const absorbed =
    canShield(target) && next.turn < (target.shield?.expiresOnTurn ?? 0) ? Math.min(incoming, target.shield.amount) : 0;
  if (apiReaction?.barrier && absorbed !== apiReaction.barrier.absorbed)
    throw new Error("Web incoming damage disagrees with the API barrier absorption observation");
  if (absorbed) target.shield.amount -= absorbed;
  const afterShield = incoming - absorbed;
  const mitigated = capped ? Math.min(10000, afterShield, mitigation) : mitigation;
  let amount = capped ? Math.min(10000, afterShield) - mitigated : afterShield;
  if (!target.slot && casts?.readyOnTurn["203301"] && amount * 4 >= target.maxHp) {
    delete casts.readyOnTurn["203301"];
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: null, note: "大ダメージ・ハイパーヴェロシティ即時使用可能" });
  }
  const hpBefore = target.hp;
  if (amount >= hpBefore && stats?.some((b: Payload) => b.frame === "commando" && b.slot === target.slot && b.expiresOnTurn > next.turn)) amount = hpBefore - 1;
  const endure = stats?.findIndex((b: Payload) => b.frame === "endure" && b.slot === target.slot) ?? -1;
  const feedback = stats?.findIndex((b: Payload) => b.frame === "feedback" && b.slot === target.slot && b.amount === 3) ?? -1;
  if (feedback >= 0 && hpBefore * 4 >= target.maxHp && amount >= hpBefore) {
    stats.splice(feedback, 1);
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "魂の解放3個消費・ガッツ" });
  }
  const swordGuts = stats?.findIndex((b: Payload) => b.frame === "swordGuts" && b.slot === target.slot && b.expiresOnTurn > next.turn) ?? -1;
  if (swordGuts >= 0 && amount >= hpBefore && hpBefore * 4 >= target.maxHp) {
    stats.splice(swordGuts, 1);
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "斬釘截鉄・ガッツ" });
  }
  const guts = stats?.findIndex((b: Payload) => (b.frame === "fortitudeOnce" || b.frame === "tempestGuts") && b.slot === target.slot) ?? -1;
  if (guts >= 0 && amount >= hpBefore && hpBefore > 1) {
    const source = stats.splice(guts, 1)[0].frame === "tempestGuts" ? "風雲之志" : "モローン・ラベ";
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: source + "・ガッツ" });
  }
  const falseFinish = stats?.findIndex((b: Payload) => (b.frame === "falseFinish" || b.frame === "xiphosGuts" || b.frame === "johnGuts") && b.slot === target.slot) ?? -1;
  if (falseFinish >= 0 && amount >= hpBefore && hpBefore > 1) {
    const frame = stats.splice(falseFinish, 1)[0].frame;
    const source = frame === "xiphosGuts" ? "精兵の賦性" : frame === "johnGuts" ? "ジョン・ドゥ・英勇" : "受けの美学";
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: source + "・ガッツを消費" });
  }
  if (endure >= 0 && amount >= hpBefore) {
    stats.splice(endure, 1);
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "回生の極意・不死身を消費" });
  }
  const bout = !target.slot && next.actionState?.weaponCasts?.bout;
  if (bout?.undying && amount >= hpBefore) {
    delete bout.undying;
    amount = hpBefore - 1;
  }
  if (bout && amount * 4 >= target.maxHp) bout.level = Math.max(0, bout.level - 1);
  const boogeyman = target.slot === 0 ? next.actionState?.weaponCasts : undefined;
  if (boogeyman?.infamy !== undefined && !boogeyman.requiemSpent && amount >= hpBefore) {
    boogeyman.requiemSpent = true;
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "復讐の鎮魂歌・不死身を消費" });
  }
  if (paladin && casts?.paladin && amount >= hpBefore) {
    casts.paladin = false;
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "聖騎士の誇り・不死身を消費" });
  }
  if (valor?.undying && amount >= hpBefore) {
    valor.undying = false;
    amount = hpBefore - 1;
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "シールド・オブ・ヴァラー・不死身を消費" });
  }
  if (valor && amount > 0 && valor.counters > 0) valor.counters--;
  if (!target.slot && amount > 0) {
    const command = stats?.find((b:Payload) => b.frame === "command");
    if (command && --command.amount <= 0) stats.splice(stats.indexOf(command), 1);
  }
  if (amount > 0 && target.slot === 0 && next.actionState?.statBuffs)
    next.actionState.statBuffs = next.actionState.statBuffs.filter((b:Payload) => b.frame !== "spirit" && b.frame !== "highTension" && b.frame !== "samurai" && b.frame !== "kenZen");
  const proc = takeQuirkDamage(next, target, amount, random);
  if (proc) appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: null, note: proc });
  if (apiReaction && target.hp !== apiReaction.hpAfter)
    throw new Error("Web incoming damage disagrees with the API HP observation");
  if (amount > 0 && target.slot === 0 && casts?.einherjar) {
    delete casts.einherjar;
    next.actionState!.statBuffs = next.actionState!.statBuffs?.filter((b:Payload) => b.frame !== "einherjar");
  }
  // Bishop T15: the charge update precedes KO and uses damage beyond remaining HP.
  const fighter = !target.slot && next.actionState?.fighterOrigin;
  const gain = shorted(next.actionState, target.slot, next.turn) ? 0 : !apiReaction && hpBefore > target.hp && fighter
    ? Math.min(100 - target.charge, attacked.incomingChargeGain ?? risingHeartGain(hpBefore - target.hp, target.maxHp, gainModifier))
    : !apiReaction && reaction && hpBefore > 0 && amount > 0 && next.enemy.name === "ユーズド・木人"
    ? Math.min((target.chargeLimit ?? 100) - target.charge, attacked.incomingChargeGain ?? chargeFromDamage(amount, target.maxHp, gainModifier)) : 0;
  target.charge += gain;
  appendEvent(next, {
    kind: "enemy-damage",
    actor: next.enemy.name,
    target: target.name,
    amount,
    note: `${attacked.note ?? ""}${mountedCut ? "・アトラクト・エンミティ80%軽減" : ""}${holyGuard ? "・聖者の極み10%軽減" : ""}${enemyCrit ? "・フィールドクリティカル" : ""}${gloryBlock ? "・栄光の象徴" : ""}${greatShield ? "・大盾50%カット" : ""}${undauntable ? "・窮地への抗拒50%カット" : ""}${cut ? "・呪われし矜持30%カット" : ""}${cutPercent ? "・合計カット" + cutPercent + "%" : ""}${blockPercent ? "・ブロック" + blockPercent + "%" : ""}${capped && afterShield > 10000 ? "・盾の守護で上限10,000" : ""}${mitigated ? "・被ダメージ減少 " + mitigated : ""}${absorbed ? `・バリア吸収 ${absorbed}` : ""}${gain ? "・被弾ゲージ+" + gain + "%" : ""}`,
  });
  if (!target.slot && target.hp > 0 && amount > 0 && !attacked.plain &&
      reaction?.bladeDefense === "tanzanite" && casts?.bladeEnergy >= 3) {
    casts.bladeEnergy -= 3;
    const rows = next.actionState!.statBuffs ??= [];
    if (!rows.some((b: Payload) => !b.slot && b.frame === "mirror" && b.expiresOnTurn > next.turn))
      rows.push({ slot: 0, frame: "mirror", status: "1313", amount: 1, expiresOnTurn: Number.MAX_SAFE_INTEGER });
    appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0,
      note: "タンザナイトブレイド・剣気3消費、幻影1回" });
  }
  if (amount > 0 && target.hp > 0 && !attacked.plain && stats?.some((b:Payload) =>
      b.slot === target.slot && b.frame === "absorption" && b.expiresOnTurn > next.turn)) {
    applyRecovery(next, target, cappedRecovery(Math.floor(amount * .3), amount, target.maxHp, target.hp), "アブソーブ");
  }
}

function sealPenalty(state: BattleState, target: Combatant) {
  const elements = target.debuffs?.filter((d: Payload) => d.sealElement && d.expiresOnTurn > state.turn)
    .map((d: Payload) => d.sealElement);
  return elements?.length ? { enemyElement: state.enemy.elementCode, elements } : undefined;
}

function applyLignoidSpecial(next: BattleState, reaction: Payload, mcDamage: Payload | undefined,
  overdrive: boolean, random: () => number, chaff: boolean, rollJobCut: () => boolean) {
  let mcDodged = false;
  let targeted = false;
  let hits = 0;
  const allyHits = new Map<number, number>();
  const targets: Payload[] = reaction.specialTargets;
  const live = activeDebuffs<EnemyDebuff>(next.actionState?.weaponDebuffs ?? [], next.turn, next.actionState?.elapsedSeconds ?? 0);
  const specialDown = Math.max(debuffAmount(live,"chaosSpecial"), debuffAmount(live,"reitoSpecial")) + debuffAmount(live,"wyrmSpecial") + debuffAmount(live,"spiralSpecial");
  const factor = 1 - specialDown / 100 +
    chaosStage(next.actionState?.weaponCasts?.chaosUntil, next.actionState?.elapsedSeconds ?? 0) * .1;
  const count = overdrive ? 10 : targets.length;
  const name = overdrive ? "下段攻撃 ×３" : "遠距離攻撃";
  // One accuracy roll for the entire special. A miss still targets the party, but consumes no dodge.
  const accuracy = accuracyDown(live);
  const missed = debuffRoll(reaction.mode, accuracy.rate, random);
  if (missed) appendEvent(next, { kind:"effect", actor:next.enemy.name, target:"前衛", amount:0,
    note:name + "・" + accuracy.source + "・命中率DOWNでミス" });
  const evaded = new Set<number>();
  const checkedLbDodge = new Set<number>();
  let checkedJobDodge = false;
  let checkedGauntlet = false;
  for (let i = 0; i < count && next.enemy.hp > 0; i++) {
    const living = next.party.filter(m => m.hp > 0 && (!next.actionState?.weaponCasts?.bout || !m.slot)).map(m => m.slot);
    if (!living.length) break;
    const slot = reaction.covered && living.includes(reaction.slot) ? reaction.slot
      : overdrive ? selectLowStrikeTarget(living, reaction.probabilities, reaction.slot, reaction.weighted, random)
      : targets[i].slot;
    const target = next.party.find(m => m.slot === slot);
    const profile = targets.find(p => p.slot === slot);
    if (!slot) targeted = true;
    if (!target || !profile || target.hp <= 0 || evaded.has(slot)) continue;
    if (target.af?.actions && next.actionState) recordTarget(next.actionState, slot, next.turn);
    if (missed) continue;
    if (jobDodge(next, slot)) {
      if (!slot) mcDodged = true;
      evaded.add(slot);
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0,
        note: name + (chaff ? "・チャフリリースで完全回避" : "・完全回避") });
      continue;
    }
    const buffs = next.actionState?.allyBuffs?.[slot];
    if (buffs?.["1405_21"]) {
      delete buffs["1405_21"];
      evaded.add(slot);
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0,
        note: name + "・羊姿玉質の完全回避を消費" });
      continue;
    }
    const passive = reaction.jobReaction;
    if (!slot && !checkedJobDodge && passive && !passive.counter) {
      checkedJobDodge = true;
      if (resolveCritical(reaction.mode, passive.chance, random)) {
        evaded.add(slot);
        appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0,
          note: passive.name + "・特殊技を完全回避" });
        continue;
      }
    }
    const casts = !slot ? next.actionState?.weaponCasts : undefined;
    if (casts?.dodge || ((casts?.infamy ?? 0) >= 1 && resolveCritical(reaction.mode,20,random))) {
      evaded.add(slot);
      const source = casts.dodge ? "セイスヘイヴン" : "闇の名声";
      casts.dodge = false;
      appendEvent(next, { kind:"effect", actor: target.name, target: target.name, amount: 0, note: source + "・特殊技を完全回避" });
      continue;
    }
    if (blockTailoring(next,slot)) {
      appendEvent(next, { kind:"effect", actor: target.name, target: target.name, amount: 0, note: "コンチネンタル・テーラー・被ダメージ無効" });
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
    const tryGauntlet = !slot && !checkedGauntlet && reaction.gauntletDodge;
    if (tryGauntlet) checkedGauntlet = true;
    if (tryGauntlet && resolveCritical(reaction.mode, reaction.gauntletDodge, random)) {
      mcDodged = true;
      evaded.add(slot);
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: "鬼神の籠手・完全回避" });
      continue;
    }
    const dodge = profile.dodge ?? (slot === 0 ? reaction.protagonistDodge : 0);
    if (dodge && resolveCritical(reaction.mode, dodge, random)) {
      if (slot === 0) mcDodged = true;
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: label + "・回避" });
      continue;
    }
    if (consumeMirror(next, slot, !overdrive)) {
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: overdrive ? 0 : null,
        note: label + (overdrive ? "・幻影で1回無効" : "・全体攻撃で幻影消去") });
      // Low Strike picks a fresh target for each hit. An image never evades later hits.
      if (overdrive) continue;
    }
    const hit = rollIncomingDamage(prediction, (overdrive ? 0.6 : 2) * factor, reaction.mode, random,
      profile.elements, target.hp === target.maxHp, slot === 0 && overdrive ? reaction.overdriveReductionPercent ?? 0 : 0, label, sealPenalty(next, target));
    const hp = target.hp;
    receiveEnemyHit(next, target, hit, { ...reaction, lbReflect: profile.lbReflect }, profile.gainModifier, random, rollJobCut);
    if (slot && target.hp < hp) allyHits.set(slot, (allyHits.get(slot) ?? 0) + 1);
    if (!slot && target.hp < hp) hits++;
  }
  return { dodged: mcDodged || evaded.has(0), targeted, hits, allyHits };
}

// Resolve temporary effects after incoming dispels, before the turn expires.
function grantEndCharge(next: BattleState, generated: Payload, ally: Combatant, base: number) {
  const boost = ally.slot ? drumGaugeBoost(next.actionState, ally.slot, next.turn) : jobGaugeBoost(next.actionState, next.turn);
  const amount = boostedCharge(base, (generated.endChargeModifiers?.[ally.slot] ?? 0) + boost);
  const gain = Math.min(amount, (ally.chargeLimit ?? 100) - ally.charge);
  ally.charge += gain;
  return gain;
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
  if (generated.spartanCleansed) {
    const removed = cleanseMember(next.party[0]);
    if (removed) appendEvent(next, { kind: "effect", actor: "窮地への抗拒", target: next.party[0].name, amount: null,
      note: "攻撃開始時に" + (removed.name ?? "弱体効果") + "を解除" });
  }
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
  const { hits, seconds } = applyPackets(next, generated.mallet?.hit ? [...packets, generated.mallet.hit] : packets, endState, generated.overdrive, generated, !!generated.advancesTurn);
  if (granted) endState.artifactTaken = granted;
  if (generated.mechanicUnit === "shield") {
    for (const ally of next.party) if (ally.hp > 0) grantShield(ally, 1000, Number.MAX_SAFE_INTEGER, next.turn);
  }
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
    // Count only resolved party packets. Enemy retaliation and end-of-turn reactions are too late.
    const omenCasts = next.actionState?.weaponCasts;
    const omen = omenCasts?.omen;
    if (omenCasts && omen && omenCasts.interruptedTurn !== next.turn) {
      switch (omen.goal) {
        case "hits": omen.progress += hits; break;
        case "damage": omen.progress += Math.max(0, state.enemy.hp - next.enemy.hp); break;
        case "chargeAttacks": omen.progress += generated.chargeAttackActions ?? 0; break;
        case "tripleAttacks": omen.progress += generated.tripleAttackActions ?? 0; break;
        case "abilities": break; // Counted at cast time, including non-damaging abilities.
      }
      if (omen.progress >= omen.required) {
        omenCasts.interruptedTurn = next.turn;
        omenCasts.yashiori = Math.min(8, (omenCasts.yashiori ?? 0) + 2);
        appendEvent(next,{kind:"effect",actor:next.party[0].name,target:next.enemy.name,amount:null,
          note:"予兆解除・" + omenAmount(omen.goal, omen.progress + "/" + omen.required) + "・八塩折Lv" + omenCasts.yashiori});
      }
    }
    const interrupted = generated.advancesTurn !== false && omenCasts?.interruptedTurn === next.turn;
    if (generated.advancesTurn !== false && omenCasts) delete omenCasts.omen;
    const random = options.random ?? Math.random;
    if (generated.forestBath) for (const ally of next.party) {
      if (ally.hp) applyJobRecovery(next, ally, generated.forestBath, "森林浴");
    }
    if (generated.festival && next.party[0].hp > 0) {
      const hero = next.party[0];
      const gain = shorted(next.actionState,0,next.turn) ? 0 : Math.min((hero.chargeLimit ?? 100) - hero.charge, generated.festival.gauge);
      hero.charge += gain;
      appendEvent(next,{kind:"effect",actor:"祭囃子",target:"味方全体",amount:null,
        note:"主人公ゲージ+" + gain + "%・熱気" + generated.festival.turns + "T"});
    }
    if (generated.kengoGauge) {
      for (const ally of next.party) if (ally.hp && !shorted(next.actionState,ally.slot,next.turn))
        ally.charge = Math.min(ally.chargeLimit ?? 100,ally.charge + (generated.kengoGauge[ally.slot] ?? 0));
      appendEvent(next,{kind:"effect",actor:"不動智神",target:"味方全体",amount:null,note:"チェインバースト・奥義ゲージ10%UP"});
    }
    if (generated.talismanGauge) {
      for (const ally of next.party) {
        if (ally.hp && !shorted(next.actionState, ally.slot, next.turn))
          ally.charge = Math.min(ally.chargeLimit ?? 100, ally.charge + (generated.talismanGauge[ally.slot] ?? 0));
      }
      appendEvent(next, { kind: "effect", actor: "霊符の陣", target: "味方全体", amount: null,
        note: "チェインバースト・奥義ゲージUP" + (next.actionState?.weaponCasts?.talismanCutTurn === next.turn ? "・有利属性30%カット" : "") });
    }
    if (generated.abrupt && next.rotation?.away && next.actionState) {
      const shots = automaticAbilityPackets(generated.abrupt, generated.mode, random, next.actionState.artifactTaken?.percent);
      applyPackets(next, shots, next.actionState, generated.overdrive);
    }
    if (generated.astraps && next.party[0].hp > 0 && next.actionState) {
      applyReactionSkill(next, generated, generated.astraps, random, afterParty ?? 0);
      for (const kind of ["astrapsAttack","astrapsDefense"] as const) {
        if (debuffRoll(generated.mode, generated.astraps.chance, random))
          putDebuff(next.actionState.weaponDebuffs ??= [], kind, next.turn, afterParty ?? 0);
      }
      if (!shorted(next.actionState, 0, next.turn)) next.party[0].charge = Math.min(100, next.party[0].charge + generated.astraps.gain);
    }
    if (next.actionState?.weaponCasts?.bloodRage) {
      const hero = next.party[0];
      const casts = next.actionState.weaponCasts;
      for (const e of generated.events) {
        if (e.actorPosition || e.kind !== "charge-attack" || hero.hp * 4 <= hero.maxHp) continue;
        const cost = loseHp(hero, Math.floor(hero.hp / 4), "hpCost");
        casts.bloodSharp = true;
        appendEvent(next, { kind: "effect", actor: hero.name, target: hero.name, amount: null,
          note: "狂戦の血・HP" + cost + "消費／攻撃大幅UP1回" });
      }
      if (hero.hp * 4 <= hero.maxHp) delete casts.bloodRage;
    }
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
      if (event.kind === "normal" && !shorted(next.actionState, member.slot, next.turn) && !generated.events.some((e: Payload) =>
        e.actorPosition === member.slot && e.effect === "charge-ready")) member.charge = Math.min(member.chargeLimit ?? 100, member.charge + 20);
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

    const live = activeDebuffs<EnemyDebuff>(next.actionState?.weaponDebuffs ?? [], next.turn, afterParty ?? 0);
    const stunned = debuffAmount(live, "dischargeStun") > 0;
    const petrified = debuffAmount(live, "stone") > 0;
    const paralyzed = stunned || petrified || !!debuffAmount(live, "syringeStun") || !!debuffAmount(live, "needleParalysis") || !!debuffAmount(live, "coldcage") || !!debuffAmount(live, "ninjaParalysis") || !!debuffAmount(live, "targetShort") || !!debuffAmount(live,"targetParalysis") || debuffAmount(live, "arrowParalysis") > 0 || debuffAmount(live, "randomParalysis") > 0;
    const sealed = debuffAmount(live, "seal") > 0;
    const asleep = debuffAmount(live, "sleep") > 0 || debuffAmount(live, "syringeSleep") > 0;
    const trapped = !interrupted && generated.advancesTurn !== false && next.enemy.attacks && debuffAmount(live, "wire") > 0 &&
      debuffRoll(generated.mode, 30, random);
    const charmed = !interrupted && generated.advancesTurn !== false && next.enemy.attacks &&
      (sealed || asleep || paralyzed || trapped || debuffRoll(generated.mode, charmChance(live), random));
    let special = false;
    if (interrupted) {
      if (beforeCt && next.actionState) next.actionState.enemyCt = {
        ...beforeCt, current: beforeCt.current === beforeCt.max ? 0 : beforeCt.current,
      };
    } else if (charmed) {
      if (beforeCt && next.actionState) next.actionState.enemyCt = { ...beforeCt };
      appendEvent(next, { kind: "effect", actor: next.enemy.name, target: next.enemy.name, amount: null, note: sealed ? "五行封印・行動不能" : asleep ? "睡眠・行動不能" : stunned ? "気絶・行動不能" : petrified ? "石化・行動不能" : paralyzed ? "麻痺・行動不能" : trapped ? "牢問・行動不能" : "魅了・行動不能" });
    } else if (generated.advancesTurn !== false && beforeCt && next.actionState?.enemyCt) {
      const modeChanged = !options.fixedMode && wasBroken !== broken;
      const timedSpecial = beforeCt.gravity && options.actionSeconds && beforeCt.current === beforeCt.max && next.actionState.enemyCt.current === 0;
      const fear = debuffAmount(live, "arrowFear") > 0 || debuffAmount(live, "randomFear") > 0;
      if (modeChanged || timedSpecial || fear) {
        const ct = { ...beforeCt };
        const gravity = next.actionState.weaponDebuffs?.some((e: EnemyDebuff) =>
          e.kind === "gravity" && (e.expiresAt ?? 0) > (afterParty ?? 0));
        advanceEnemyCt(ct, { enemyInBreak: broken, enemyPetrified: fear || options.enemyPetrified }, gravity);
        next.actionState.enemyCt = ct;
      }
      special = beforeCt.max > 0 && beforeCt.current === beforeCt.max && next.actionState.enemyCt.current === 0;
      if (special)
        appendEvent(next, { kind: "effect", actor: next.enemy.name, target: next.enemy.name, amount: null,
          note: generated.incomingAttack?.specialTargets && options.rollEnemyAttack
            ? "CT満タン・特殊技発動" : "CT満タン・特殊技発動（特殊技ダメージ未計算）" });
    }
    if (next.actionState?.gale) next.actionState.gale.hits += hits;
    if (next.actionState?.weaponCasts?.danceHits !== undefined) next.actionState.weaponCasts.danceHits += hits;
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
    for (const slot of generated.guards ?? []) {
      const member = next.party.find(m => m.slot === slot);
      if (member) appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null,
        note: "ガード・攻撃行動なし／防御10倍" });
    }
    const reaction = apiReaction ? undefined : generated.incomingAttack;
    // Share a single result across the enemy action. A dodge or an ally hit must
    // not spend the roll, and a failed roll must not be retried on later hits.
    let jobCut: boolean | undefined;
    const cutChance = reaction?.undauntableChance ?? reaction?.greatShieldChance;
    const rollJobCut = () => jobCut ??= !!cutChance && resolveCritical(reaction.mode, cutChance, random);
    const target = next.party.find(member => member.slot === (reaction?.slot ?? 0));
    const enemyActs = generated.advancesTurn !== false && next.enemy.attacks && !charmed && !interrupted;
    const automatic = enemyActs && options.rollEnemyAttack && !options.enemyAttack && reaction;
    const mcDamage = automatic && (generated.protagonistCalculation ??
      generated.events.findLast((e: Payload) => e.kind === "normal" && e.actorPosition === 0)?.calculation)?.incomingDamage;
    const prediction = automatic && (reaction.slot ? reaction.incomingDamage : mcDamage);
    const od = next.enemy.hasModeGauge !== false &&
      (options.fixedMode ? options.fixedMode === "overdrive" : next.enemy.modeBar?.mode === 2);
    const rates = enemyMultiattackRates(live, reaction?.enemyDA, reaction?.enemyTA,
      (next.actionState?.weaponCasts?.ballroomUntil ?? 0) > next.turn);
    const normalCount = automatic && !special && prediction && !apiReaction
      ? debuffRoll(reaction.mode, rates.ta, random, true) ? 3 : debuffRoll(reaction.mode, rates.da, random, true) ? 2 : 1
      : 1;
    const rollNormal = () => enemyActs && target && target.hp > 0 && (options.enemyAttack ??
      (!special && prediction && rollIncomingDamage(prediction, 1, reaction.mode, random, reaction.elements,
        target.hp === target.maxHp, target.slot === 0 && od ? reaction.overdriveReductionPercent ?? 0 : 0, undefined, sealPenalty(next, target))));
    const attacked = target && rollNormal();
    if (attacked && (rates.da || rates.ta || reaction?.enemyDA || reaction?.enemyTA))
      appendEvent(next, { kind: "effect", actor: next.enemy.name, target: target.name, amount: null,
        note: "通常攻撃" + normalCount + "回（DA" + rates.da + "%・TA" + rates.ta + "%）" });
    if ((attacked || (automatic && !special)) && target?.af?.actions && target.hp > 0 && next.actionState)
      recordTarget(next.actionState, target.slot, next.turn);
    if (automatic && !special && target && target.hp > 0 && !prediction) {
      next.damageCompleteness = "partial";
      appendEvent(next, { kind: "unresolved", actor: next.enemy.name, target: target.name,
        amount: null, note: "通常攻撃・防御補正不明" });
    }
    const cathedralHp = next.party.map(m => m.hp);
    let dodgedSpecial = false;
    let singleCounter = false;
    let targeted = !!attacked && target?.slot === 0;
    let cavalryHits = 0;
    const coverSpecial = automatic && special && reaction.specialTargets && reaction.covered;
    if (target && ((attacked && (reaction?.covered || reaction?.substitute)) || coverSpecial))
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: null,
        note: generated.valorHit ? "シールド・オブ・ヴァラー・全体かばう" : reaction.enmity ? "アトラクト・エンミティ・全体かばう" : reaction.nobless ? "ノブレス・プロテジー・全体かばう" : reaction.covered ? "寂寞無為・全体かばう" : "かばう" });
    if (automatic && special && reaction.specialTargets) {
      const resolved = applyLignoidSpecial(next, reaction, mcDamage, od, random, generated.onDodge?.abilityId === "chaff", rollJobCut);
      dodgedSpecial = resolved.dodged;
      targeted = resolved.targeted;
      cavalryHits = resolved.hits;
      counterDamage(next, generated, resolved.hits, random);
      for (const member of next.party) {
        const hits = resolved.allyHits.get(member.slot);
        if (hits) counterMadVitality(next, generated, member, hits, random);
      }
      // Forest Bathing may have healed more than the special took away.
      protagonistHit = resolved.hits > 0;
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
    let avoided: ReturnType<typeof avoidIncoming> = false;
    let bladeCounter = reaction?.bladeDefense === "ushumgal";
    for (let i = 0; attacked && i < normalCount && target.hp > 0 && next.enemy.hp > 0; i++) {
      const hit = i ? rollNormal() : attacked;
      if (!hit) break;
      const missed = reaction && avoidIncoming(next, generated, target, random, !i && !hit.plain, bladeCounter && !hit.plain);
      if (missed === "blade") {
        bladeCounter = false;
        avoided = "dodge";
      }
      if (missed === "complete") {
        avoided = missed;
        break;
      }
      if (missed === "dodge") avoided = missed;
      if (missed) continue;
      const hpBefore = target.hp;
      receiveEnemyHit(next, target, hit, reaction, reaction?.gainModifier ?? 0, random, rollJobCut, apiReaction);
      if (target.slot === 0 && target.hp < hpBefore) {
        protagonistHit = true;
        cavalryHits++;
      }
      webIncomingApplied = true;
      const sharp = next.actionState?.assassin;
      const canRetaliate = reaction && !hit.plain && target.hp > 0 && target.hp < hpBefore;
      if (canRetaliate && !target.slot && !generated.heelSpecial && canCounterDamage(next)) {
        counterDamage(next, generated, 1, random);
      } else if (canRetaliate && !target.slot && (generated.heelSpecial || hasDiligence(next))) {
        singleCounter = true;
      } else if (canRetaliate && counterMadVitality(next, generated, target, 1, random)) {
        continue;
      } else if (target.hp > 0 && target.hp < hpBefore && sharp?.counterUntil[target.slot] > next.turn && reaction) {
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
    }
    if (singleCounter) counterDamage(next, generated, 1, random);
    // One reaction per enemy action. Incoming gauge was already awarded for each individual hit.
    if (!apiReaction && protagonistHit && !attacked?.plain && next.actionState?.fighterOrigin?.level === 5 &&
        next.party[0].hp > 0 && next.enemy.hp > 0)
      fighterCounter(next, generated, chargeGain(5, generated.fighterChargeModifier ?? 0), random);
    if (next.actionState?.statBuffs?.some((b:Payload) => b.frame === "cathedral")) {
      next.actionState.statBuffs = next.actionState.statBuffs.filter((b:Payload) => {
        if (b.frame !== "cathedral") return true;
        const i = next.party.findIndex(m => m.slot === b.slot);
        return i < 0 || next.party[i].hp >= cathedralHp[i] || --b.amount > 0;
      });
    }
    const augment = generated.autoAugment;
    const leader = next.party[0];
    // Compare HP at attack start with HP after the enemy action, before regeneration.
    if (augment && next.actionState && leader.hp > 0 && (state.party[0].hp - leader.hp) * 4 >= leader.maxHp) {
      const note = augmentMagia(next.actionState, next.turn + 1, augment.sword, augment.plus, leader.hp * 100 / leader.maxHp);
      appendEvent(next, { kind: "effect", actor: leader.name, target: leader.name, amount: null, note: "オーグメント・マギア自動発動・" + note });
      applyJobRecovery(next, leader, augment.heal, "オーグメント・マギア");
    }
    if (generated.shieldsworn && next.actionState && next.party[0].hp > 0) {
      const state = next.actionState;
      if (protagonistHit && generated.shieldsworn.track) {
        const casts = state.weaponCasts ??= { readyOnTurn: {} };
        casts.weaponCharge = Math.min(5, (casts.weaponCharge ?? 0) + 1);
      }
      const extraPledge = special && enemyActs && generated.fixedSkill === "suppressor";
      if (extraPledge) {
        const ready = state.weaponCasts?.readyOnTurn;
        const key = "class4-shieldsworn:fixed:1";
        if (ready && ready[key] > next.turn + 1) ready[key]--;
      }
      for (let i = 0; i < Number(!!targeted) + Number(!!extraPledge); i++) {
        const stats = state.statBuffs ??= [];
        const pledge = stats.find((b:Payload) => b.frame === "pledge");
        if (!pledge) stats.push({ frame: "pledge", status: "", slot: 0, amount: 1, expiresOnTurn: Number.MAX_SAFE_INTEGER });
        else if (pledge.amount < 5 && ++pledge.amount === 5) {
          const drain = stats.find((b:Payload) => b.frame === "jobDrain" && !b.slot);
          const effect = { frame: "jobDrain", status: "1180", slot: 0, amount: 1000, expiresOnTurn: Number.MAX_SAFE_INTEGER };
          if (drain) Object.assign(drain, effect);
          else stats.push(effect);
        }
      }
      if (targeted && state.statBuffs?.some((b: Payload) => b.frame === "pledge" && b.amount === 5))
        applyReactionSkill(next, generated, generated.shieldsworn.response, random, afterParty ?? 0);
    }
    if (generated.valorHit && reaction && next.party[0].hp > 0) {
      const valor = next.actionState?.weaponCasts?.valor;
      if (valor?.enhanced && valor.counters < 6) valor.counters = 0;
      const remaining = valor?.counters ?? 6;
      for (let i = remaining; i < 6 && next.enemy.hp > 0; i++)
        counterHit(next, generated, next.party[0], 2, "シールド・オブ・ヴァラー・被ダメージカウンター", random);
    }
    if (dodgedSpecial || (target?.slot === 0 && (avoided === "complete" || avoided === "dodge"))) {
      if (generated.muramasaDodge && next.actionState?.weaponCasts && next.party[0].hp > 0) {
        const ready = next.actionState.weaponCasts.readyOnTurn;
        for (const id of Object.keys(ready)) if (ready[id] > next.turn + 1) ready[id]--;
        appendEvent(next, { kind: "effect", actor: next.party[0].name, target: next.party[0].name,
          amount: null, note: "冥暗の妖刀・空蝉で回避、アビリティ再使用間隔1T短縮" });
      }
      if (reaction?.gauntlet && next.party[0].hp > 0 && !shorted(next.actionState, 0, next.turn)) {
        const hero = next.party[0];
        const before = hero.charge;
        hero.charge = Math.min(hero.chargeLimit ?? 100, before + chargeGain(5, reaction.gainModifier ?? 0));
        appendEvent(next, { kind: "effect", actor: hero.name, target: hero.name, amount: hero.charge - before, note: "鬼神の籠手・回避時ゲージUP" });
      }
      applyReactionSkill(next, generated, generated.onDodge, random, afterParty ?? 0);
      if (generated.onDodge?.abilityId === "kenbun" && next.actionState?.weaponCasts) {
        const casts = next.actionState.weaponCasts;
        casts.yashiori = Math.min(8, (casts.yashiori ?? 0) + 2);
        appendEvent(next, { kind: "effect", actor: next.party[0].name, target: next.party[0].name, amount: null, note: "後之閃・八塩折Lv" + casts.yashiori });
      }
      if (generated.dancerOnDodge && next.actionState) {
        gainDancerStack(next.actionState,"ferventDance");
        appendEvent(next, { kind:"effect", actor:next.party[0].name, target:next.party[0].name, amount:null, note:"情熱の舞・回避成功でDA率UP（累積）" });
      }
      if (generated.danceOnDodge && next.actionState) {
        for (const ally of next.party) if (ally.hp > 0) gainDance(next.actionState, ally.slot, 1);
        appendEvent(next, { kind: "effect", actor: next.party[0].name, target: "味方全体", amount: null, note: "回避・舞踏Lv＋1" });
      }
    }
    const incoming = reaction?.incomingChance ?? generated.weaponDefense?.incoming;
    const member = target;
    if (attacked && avoided !== "complete" && member && member.hp > 0 && next.enemy.hp > 0 && incoming !== undefined &&
        !next.actionState?.statBuffs?.some((b:Payload) => b.frame === "regiment" && b.slot === member.slot && b.expiresOnTurn > next.turn) &&
        !(member.slot === 0 && (generated.houndImmune || next.actionState?.weaponCasts?.panacea === "healing" || generated.endState?.fighterOrigin?.abilities?.endless ||
          next.turn < (generated.endState?.weaponCasts?.woolUntil ?? generated.endState?.fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0))) &&
        debuffRoll(generated.mode, incoming, options.random ?? Math.random, true)) {
      const debuff = generated.trainingDebuff ?? { name: "弱体（解除確認用）" };
      const immune = member.slot === 0 && debuff.immunity;
      const buffs = next.actionState?.statBuffs;
      const veil = buffs?.findIndex((b: Payload) => b.slot === member.slot && b.frame === "songVeil" && b.expiresOnTurn > next.turn) ?? -1;
      const blocked = veil >= 0 || member.veil;
      if (!immune && veil >= 0) buffs.splice(veil, 1);
      else if (!immune && blocked) delete member.veil;
      else if (!immune) {
        member.debuffs = member.debuffs.filter((d: Payload) => !d.training);
        member.debuffs.push({ name: debuff.name, ...(debuff.status ? { status: debuff.status } : {}),
          training: true, expiresOnTurn: next.turn + 3 });
      }
      appendEvent(next, { kind: "effect", actor: next.enemy.name, target: member.name, amount: null,
        note: immune ? immune + "・" + debuff.name + "を無効化" : blocked ? "弱体無効を消費" : debuff.name + "を付与" });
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
      target.charge = reaction.chargeAfterIncoming;
      if (reaction.counterActions)
        fighterCounter(next, generated, reaction.chargeAfterCounter - reaction.chargeAfterIncoming, random);
    }
    if (generated.advancesTurn !== false && next.enemy.hp > 0 && next.actionState) {
      const main = next.party[0];
      const active = (frame: string) => main.hp > 0 && next.actionState?.statBuffs?.some((b: Payload) =>
        b.slot === 0 && b.frame === frame && b.expiresOnTurn > next.turn);
      if (targeted && active("maverickGauge") && !shorted(next.actionState, 0, next.turn)) {
        const gain = Math.min(5, (main.chargeLimit ?? 100) - main.charge);
        main.charge += gain;
        appendEvent(next, { kind: "effect", actor: "メース", target: main.name, amount: null, note: "被弾・回避でゲージ＋" + gain + "%" });
      }
      if (active("jet")) {
        let total = 0;
        for (const ally of next.party) if (ally.slot && ally.hp > 0) {
          const amount = Math.min(ally.charge, 5);
          ally.charge -= amount;
          total += amount;
        }
        const gain = shorted(next.actionState, 0, next.turn) ? 0 : Math.min(total, (main.chargeLimit ?? 100) - main.charge);
        main.charge += gain;
        appendEvent(next, { kind: "effect", actor: "ジェット・トゥ・ジェット", target: main.name, amount: null, note: "ゲージ" + total + "%吸収・主人公＋" + gain + "%" });
      }
      if (next.actionState.weaponCasts?.moshUntil > next.turn) {
        const ct = next.actionState.enemyCt;
        if (ct && generated.events?.some((e: Payload) => e.kind === "charge-attack")) ct.current = Math.min(ct.max, ct.current + 1);
        if (special && enemyActs) for (const ally of next.party) if (ally.hp > 0) {
          const gain = grantEndCharge(next, generated, ally, 40);
          appendEvent(next, {kind:"effect",actor:"モッシュピット",target:ally.name,amount:null,note:"奥義ゲージ＋" + gain + "%"});
        }
      }
    }
    if (special && enemyActs && generated.fixedSkill === "kusanagi" && next.party[0].hp && next.actionState?.weaponCasts)
      delete next.actionState.weaponCasts.readyOnTurn["class4-yamato:fixed:1"];
    if (special && enemyActs && generated.omenType && next.party[0].hp > 0 && next.actionState?.weaponCasts) {
      const casts = next.actionState.weaponCasts;
      const stance = generated.omenType === "stance";
      const gauge = casts.fatalGauge ?? 0;
      if (stance) casts.guidance = true;
      else casts.fatalGauge = Math.min(100, gauge + 20);
      appendEvent(next,{kind:"effect",actor:next.party[0].name,target:next.party[0].name,amount:null,
        note:stance ? "天導の標・構え技で攻撃大幅UP（1回）" : "天導の標・詠唱技でFCゲージ＋" + (casts.fatalGauge - gauge) + "%"});
    }
    if (special && enemyActs && next.party[0].hp > 0 && next.actionState?.statBuffs?.some((b: Payload) => b.frame === "birdsong")) {
      for (const ally of next.party) cleanseMember(ally);
      appendEvent(next, { kind: "effect", actor: "薫風とさえずり", target: "味方全体", amount: null, note: "弱体効果を1つ回復" });
    }
    if (generated.rudolfina && next.party[0].hp > 0 && next.enemy.hp > 0 &&
        (dodgedSpecial || (target?.slot === 0 && (avoided === "complete" || avoided === "dodge"))))
      applyReactionSkill(next, generated, generated.rudolfina, random, afterParty ?? 0);
    if (generated.johnDoe && !protagonistHit && next.party[0].hp > 0 && next.enemy.hp > 0)
      applyReactionSkill(next, generated, generated.johnDoe, random, afterParty ?? 0);
    if (generated.sneak && !protagonistHit && next.party[0].hp > 0 && next.enemy.hp > 0 && next.actionState) {
      applyReactionSkill(next, generated, generated.sneak, random, afterParty ?? 0);
      if (debuffRoll(generated.mode, generated.sneakChance, random))
        putDebuff(next.actionState.weaponDebuffs ??= [], "parabellum", next.turn + 1, afterParty ?? 0);
      if (!shorted(next.actionState, 0, next.turn)) next.party[0].charge = Math.min(100, next.party[0].charge + 50);
    }
    if (generated.dawn && (protagonistHit || apiReaction?.hpLost > 0) && next.actionState && next.party[0].hp > 0 && next.enemy.hp > 0) {
      const state = next.actionState;
      applyReactionSkill(next, generated, generated.dawn, random, afterParty ?? 0);
      const casts = state.weaponCasts ??= { readyOnTurn: {} };
      casts.dawnStacks = (casts.dawnStacks ?? 0) + 1;
      if (debuffRoll(generated.mode, generated.dawnChance, random))
        putDebuff(state.weaponDebuffs ??= [], "dawn", next.turn, afterParty ?? 0);
      if (!shorted(state, 0, next.turn)) next.party[0].charge = Math.min(100, next.party[0].charge + (generated.dawnGain ?? 20));
    }
    if (generated.cavalry && next.actionState && next.party[0].hp > 0) {
      const { spear, command, shorten, response, chance } = generated.cavalry;
      const state = next.actionState;
      if (spear && reaction && cavalryHits) {
        const count = command ? 4 : Math.min(2, cavalryHits);
        for (let i = 0; i < count && next.enemy.hp; i++)
          counterHit(next, generated, next.party[0], 1.5, "重騎兵の勲・被ダメージカウンター", random);
      }
      if (spear ? targeted : !protagonistHit) {
        const stats = state.statBuffs ??= [];
        const mounted = stats.find((b:Payload) => b.frame === "mounted");
        const level = Math.min(3, (mounted?.amount ?? 0) + 1);
        if (mounted) mounted.amount = level;
        else stats.push({ frame: "mounted", slot: 0, status: "", amount: level, expiresOnTurn: Number.MAX_SAFE_INTEGER });
        const id = "class4-cavalier:fixed:1";
        const ready = state.weaponCasts?.readyOnTurn;
        if (shorten && level === 3 && ready && ready[id] > next.turn + 1) ready[id]--;
        if (response && next.enemy.hp) {
          applyReactionSkill(next, generated, response, random, afterParty ?? 0);
          for (const kind of ["toxinAttack","toxinDefense","pizzicato"] as const)
            if (next.enemy.hp && debuffRoll(generated.mode, chance, random))
              putDebuff(state.weaponDebuffs ??= [], kind, next.turn, afterParty ?? 0);
        }
      }
    }
    if (generated.woodcutter && next.party[0].hp > 0 && next.enemy.hp > 0) {
      const { songChance, special: response } = generated.woodcutter;
      if (protagonistHit) {
        const enhanced = debuffRoll(generated.mode, songChance, random);
        const heal = enhanced ? generated.woodcutter.rareHeal : generated.woodcutter.heal;
        for (const ally of next.party.filter(m => m.hp > 0)) {
          applyJobRecovery(next, ally, heal, "木こりのうた・被ダメージ時");
          if (enhanced) grantShield(ally, 2000, Number.MAX_SAFE_INTEGER, next.turn);
        }
      }
      if (special && enemyActs && response) applyReactionSkill(next, generated, response, random, afterParty ?? 0);
    }
    if (special && enemyActs && next.party[0].hp > 0 &&
        hasDiligence(next)) {
      for (const ally of next.party) if (ally.hp > 0) {
        applyJobRecovery(next, ally, generated.diligenceHeal, "孜孜忽忽");
        shortenDebuffs(ally, next.turn, 1);
      }
    }
    const therapy = next.actionState?.weaponCasts;
    if (special && enemyActs && next.actionState?.statBuffs) {
      const rows = next.actionState.statBuffs;
      for (const b of rows) {
        if (b.frame !== "heatReady" || b.expiresOnTurn <= next.turn) continue;
        if (!rows.some((other: Payload) => other.frame === "onceTA" && other.slot === b.slot))
          rows.push({frame:"onceTA", status:"1044", slot:b.slot, amount:0, singleTurn:true, expiresOnTurn:next.turn+2});
      }
      next.actionState.statBuffs = rows.filter((b: Payload) => b.frame !== "heatReady");
    }
    if (special && enemyActs && generated.therapy && therapy?.therapy && next.party[0].hp > 0) {

      const sage = generated.therapyShorten !== 1;
      const healAll = generated.therapyShorten === 2 ? "ヒールオールIII＋" : "ヒールオールIII";
      const name = "セラプティク・スタンス・" + (sage ? healAll : "ウィータ・ブレウィス");
      if (--therapy.therapy === 0) delete therapy.therapy;
      if (sage && generated.therapyRevive && !therapy.autoRevive) {
        const rows = next.actionState!.statBuffs ??= [];
        if (!rows.some((b: Payload) => b.frame === "reincarnation"))
          rows.push({ frame: "reincarnation", amount: 1, slot: 0, status: "", expiresOnTurn: Number.MAX_SAFE_INTEGER });
      }
      appendEvent(next, { kind: "effect", actor: next.party[0].name, target: "味方全体", note: name, amount: null });
      for (const ally of next.party) if (ally.hp > 0) {
        applyJobRecovery(next, ally, generated.therapy, name);
        if (!sage) cleanseMember(ally);
        shortenDebuffs(ally, next.turn, generated.therapyShorten);
      }
    }
    if (special && enemyActs && next.actionState?.weaponCasts?.readyOnTurn["203621"] > next.turn) {
      delete next.actionState!.weaponCasts.readyOnTurn["203621"];
      appendEvent(next,{kind:"effect", actor: next.party[0].name, target: next.party[0].name, amount:null, note:"セイスヘイヴン・即時使用可能"});
    }
    if (special && enemyActs && generated.skySplitter && next.party[0].hp && next.enemy.hp) {
      applyReactionSkill(next, generated, generated.skySplitter, random, afterParty ?? 0);
      dispelOne(next);
    }
    if (special && enemyActs && generated.heelSpecial && next.actionState && next.party[0].hp && next.enemy.hp) {
      applyReactionSkill(next, generated, generated.heelSpecial, random, afterParty ?? 0);
      for (const kind of ["toxicosis","heelBlind"] as const)
        if (debuffRoll(generated.mode, kind === "toxicosis" ? generated.heelToxinChance ?? generated.heelChance : generated.heelChance, random))
          putDebuff(next.actionState.weaponDebuffs ??= [],kind,next.turn,afterParty ?? 0);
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
    if (asleep && hits && generated.advancesTurn && next.actionState)
      next.actionState.weaponDebuffs = next.actionState.weaponDebuffs.filter((b: EnemyDebuff) => b.kind !== "sleep");
    // Enemy animation follows CT resolution. It cannot retroactively trigger a special.
    if (options.actionSeconds && (attacked || (automatic && special && reaction.specialTargets) || apiReaction)) {
      const { enemy, specialExtra = 0 } = options.actionSeconds;
      const duration = special ? addSeconds(enemy, specialExtra) : enemy;
      next.actionState!.elapsedSeconds = addSeconds(next.actionState!.elapsedSeconds, duration);
      if (next.enemy.modeBar?.mode === 3) settleMode(next, duration);
    }
    const ct = next.actionState?.enemyCt;
    if (ct && generated.advancesTurn !== false) {
      appendEvent(next, { kind: "effect", actor: next.enemy.name, target: next.enemy.name, amount: null,
        note: `敵行動後のCT ${ct.current}/${ct.max}` });
    }
  }
  next.warnings = warnings;
  if (generated.manaCounter && protagonistHit && next.party[0].hp > 0)
    applyReactionSkill(next,generated,generated.manaCounter,options.random ?? Math.random,afterParty ?? 0);
  if (generated.garroteBravery && generated.advancesTurn && !protagonistHit && next.party[0].hp > 0 && next.actionState) {
    const casts = next.actionState.weaponCasts ??= { readyOnTurn: {} };
    if ((casts.execution ?? 0) < 10) {
      casts.execution = (casts.execution ?? 0) + 1;
      appendEvent(next, { kind: "effect", actor: next.party[0].name, target: next.party[0].name,
        amount: null, note: "執行者の極み・英勇・執行Lv" + casts.execution });
    }
  }
  const fame = next.actionState?.weaponCasts;
  if (fame?.bloodRage && next.party[0].hp * 4 <= next.party[0].maxHp) delete fame.bloodRage;
  if (generated.advancesTurn && fame?.crownLevel !== undefined && next.party[0].hp > 0)
    fame.crownLevel = protagonistHit ? 0 : Math.min(5, fame.crownLevel + 1);
  if (generated.advancesTurn && fame?.infamy !== undefined && !protagonistHit && next.party[0].hp > 0 && fame.infamy < 5) {
    if (++fame.infamy === 5) {
      for (const key of Object.keys(fame.readyOnTurn)) if (!weaponAbilityActions[key]?.once) delete fame.readyOnTurn[key];
      appendEvent(next, { kind:"effect", actor:next.party[0].name,target:next.party[0].name,amount:null,note:"闇の名声Lv5・全アビリティ即時使用可能" });
    }
  }
  return { next, tookDamage: protagonistHit || next.party[0].hp < beforeIncoming };
}

export function finishGeneratedTurn(next: BattleState, generated: Payload, endPackets: Payload[] = [], random = Math.random, conditions: ArtifactConditions = {}) {
  const turn = resolveTurnEnd(next, generated, endPackets, random, conditions);
  let step = turn.next();
  while (!step.done) step = turn.next(generated.resolveThermopylae(step.value));
  return step.value;
}

// Pause only for damage that depends on the HP left after enemy attacks and periodic healing.
// Local simulation resolves it synchronously. The web client sends the same input to the server.
export function* resolveTurnEnd(next: BattleState, generated: Payload, endPackets: Payload[] = [], random = Math.random, conditions: ArtifactConditions = {}): Generator<Payload, BattleState, Payload> {
  if (generated.defender && next.party[0].hp > 0 && next.enemy.hp > 0 && next.actionState) {
    if (generated.valorHit) applyReactionSkill(next, generated, generated.valorHit, random, next.actionState.elapsedSeconds ?? 0);
    const casts = next.actionState.weaponCasts ??= { readyOnTurn: {} };
    if (generated.combatShield && casts.valor?.counters === 0)
      for (let i = 0; i < 6 && next.enemy.hp > 0; i++) {
        applyReactionSkill(next, generated, generated.combatShield, random, next.actionState.elapsedSeconds ?? 0);
        dispelOne(next);
      }
    if (generated.defiance) casts.defianceTurn = next.turn + 1;
    casts.defenderTurn = next.turn + 1;
    const id = "class4-shieldsworn:fixed:1";
    if (casts.readyOnTurn[id] > next.turn + 1) casts.readyOnTurn[id]--;
    const hero = next.party[0];
    applyJobRecovery(next, hero, generated.defender, "不動の勇武");
    appendEvent(next, { kind: "effect", actor: hero.name, target: hero.name, amount: null, note: generated.defiance ? "不動の勇武・次ターン3分割／3回行動" : "不動の勇武・次ターン2回行動" });
  }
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
  if (generated.mantraChance && next.actionState && next.party[0].hp > 0 && next.enemy.hp > 0) {
    for (const kind of ["mantraAttack", "mantraDefense"] as const) {
      if (debuffRoll(generated.mode, generated.mantraChance, random))
        putDebuff(next.actionState.weaponDebuffs ??= [], kind, next.turn, next.actionState.elapsedSeconds ?? 0);
    }
  }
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
        const cut = conditions.dispel === 2;
        const blocked = cut ? "・強化短縮を無効化" : "・強化消去を無効化";
        const note = member.slot === 0 && generated.shieldCommander
          ? "シールドコマンダー" + blocked
          : member.slot === 0 && generated.wellHonedBody ? "研ぎ澄まされし身体" + blocked
          : member.slot === 0 && (generated.houndImmune || generated.strongStyle)
          ? (generated.strongStyle ? "ストロングスタイル" : "ハウンド") + blocked
          : incomingDispel(next, member, generated.mode ?? "normal", random, cut);
        if (note) appendEvent(next, { kind: "effect", actor: next.enemy.name, target: member.name, amount: null, note });
      }
      const outperform = next.actionState?.statBuffs?.some((b: Payload) =>
        b.slot === member.slot && b.frame === "outperformLoss" && b.expiresOnTurn > next.turn);
      const loss = outperform ? Math.min(1000, Math.ceil(member.maxHp / 10)) : 0;
      const overheat = member.debuffs.find((d: Payload) => d.status === "1083" && d.expiresOnTurn > next.turn)?.overheatPercent;
      const slip = [1, 3, 5, 7, 10].includes(overheat) ? Math.ceil(member.maxHp * overheat / 100) : 0;
      for (const [base, label, actor] of [[loss, "トランセンド", "トランセンド"], [slip, "オーバーヒート", member.name], [conditions.turnDamage, "ターンダメージ", next.enemy.name]] as const) {
        if (!base || member.hp <= 0) continue;
        const reduction = Math.min(100, member.af?.turnReduction ?? 0);
        const before = member.hp;
        const reduced = Math.floor(base * (100 - reduction) / 100);
        if (next.actionState?.statBuffs?.some((b: Payload) => b.frame === "deathGrace" && b.slot === member.slot && b.expiresOnTurn > next.turn)) {
          applyRecovery(next, member, Math.min(reduced, member.maxHp - member.hp), "死の祝福・" + label + "を回復に変換");
          continue;
        }
        const absorbed = label === "トランセンド" && canShield(member) && next.turn < (member.shield?.expiresOnTurn ?? 0)
          ? Math.min(reduced, member.shield.amount) : 0;
        if (absorbed) member.shield.amount -= absorbed;
        const note = takeQuirkDamage(next, member, reduced - absorbed, random);
        if (note) appendEvent(next, { kind: "effect", actor: member.name, target: member.name, amount: null, note });
        const amount = before - member.hp;
        appendEvent(next, { kind: "effect", actor, target: member.name, amount,
          note: label + (absorbed ? "・バリア吸収 " + absorbed : "") + (reduction ? "・AF軽減" + reduction + "%" : "") });
      }
    }
    const protagonist = next.party[0];
    const mana = next.actionState?.weaponCasts?.mana;
    const crest = generated.restoreCrest && next.actionState?.allyBuffs?.[0]?.[generated.restoreCrest];
    if (protagonist.hp && mana?.key === "perfida" && !mana.restored && crest?.count >= 5 &&
        next.party.some(isInRedHp)) {
      if ((crest.count -= 5) === 0) delete next.actionState!.allyBuffs[0][generated.restoreCrest];
      mana.restored = true;
      for (const m of next.party) if (m.hp) applyRecovery(next,m,m.maxHp-m.hp,"ペルフィード・刻印5消費");
    }
    if (protagonist.hp && mana?.key === "rapture") {
      const cost = Math.min(protagonist.hp - 1, Math.floor(protagonist.maxHp / 10));
      loseHp(protagonist,cost,"hpCost");
      appendEvent(next,{kind:"effect",actor:protagonist.name,target:protagonist.name,amount:cost,note:"ダーク・ラプチャー・HP消費"});
    }
    if (generated.vinlandGain !== undefined && protagonist.hp > 0) {
      if (generated.vinlandRecast && next.actionState) {
        (next.actionState.weaponCasts ??= { readyOnTurn: {} }).recastCharge = true;
        appendEvent(next, { kind:"effect", actor: protagonist.name, target:protagonist.name, amount:null,
          note:"豪傑の極み・ヴィンランド終了時に奥義再発動1回" });
      }
      const before = protagonist.charge;
      grantEndCharge(next, generated, protagonist, generated.vinlandGain);
      appendEvent(next, { kind: "effect", actor: protagonist.name, target: protagonist.name, amount: null,
        note: `ヴィンランド・ターン終了時に奥義ゲージ${before}%→${protagonist.charge}%` });
    }
    if (tracking?.recoveries.length) applyWeaponRecoveries(next, tracking.recoveries);
    if (generated.kingsWisdom && next.rotation?.away && next.actionState && next.enemy.hp) {
      const { hit, extra, chance } = generated.kingsWisdom;
      const seconds = next.actionState.elapsedSeconds ?? 0;
      applyReactionSkill(next, generated, hit, random, seconds);
      if (extra) applyReactionSkill(next, generated, extra, random, seconds);
      if (next.enemy.hp && !generated.debuffImmune) {
        for (const kind of ["kingAttack","kingDefense","stackResistance","kingTaken"] as const) {
          if (kind === "kingTaken" && !extra) continue;
          if (debuffRoll(generated.mode, chance, random))
            putDebuff(next.actionState.weaponDebuffs ??= [], kind, next.turn + 1, seconds);
        }
      }
    }
    if (generated.rebellion && next.actionState && next.party[0].hp > 0 && next.enemy.hp > 0 && next.enemy.buffs.length >= 5) {
      applyReactionSkill(next, generated, generated.rebellion, random, next.actionState.elapsedSeconds ?? 0);
      dispelOne(next);
    }
    const artifactHits = finishPartySpending(next, generated.overdrive, generated.toughnessEnabled);
    const viking = next.actionState?.weaponCasts;
    if (viking?.nordenHits !== undefined) {
      const proc = generated.banahogg;
      if (proc && viking.nordenHits >= 40 && next.enemy.hp && protagonist.hp && next.actionState) {
        const seconds = next.actionState.elapsedSeconds ?? 0;
        applyReactionSkill(next, generated, proc.hit, random, seconds);
        if (next.enemy.hp && !generated.debuffImmune) {
          const effects = next.actionState.weaponDebuffs ??= [];
          if (debuffRoll(generated.mode, proc.defenseChance, random)) putDebuff(effects, "armorDefenseII", next.turn, seconds);
          if (proc.element && debuffRoll(generated.mode, proc.elementChance, random)) putDebuff(effects, proc.element, next.turn, seconds);
        }
      }
      viking.nordenHits = 0;
    }
    const gale = next.actionState?.gale;
    if (gale) {
      if (next.enemy.hp > 0 && gale.hits + endHits + artifactHits >= 30 && gale.level < 10 && next.party.some(m => m.slot === gale.slot && m.hp > 0)) {
        gale.level++;
        appendEvent(next, { kind: "effect", actor: "グリームニル", target: "自分", amount: null, note: "30hit以上・颶風Lv" + gale.level });
      }
      gale.hits = 0;
    }
    if (next.actionState?.assassin) next.actionState.assassin.hits += artifactHits;
    const dance = next.actionState?.weaponCasts;
    if (dance?.danceHits !== undefined) {
      if (next.actionState && next.enemy.hp && next.party[0].hp && dance.danceHits + endHits + artifactHits >= 30) {
        const rows = next.actionState.statBuffs ??= [];
        for (const member of next.party) if (member.hp > 0) {
          const buff = rows.find((b: Payload) => b.slot === member.slot && b.frame === "masquerade");
          if (buff) buff.amount = Math.min(30, buff.amount + 6);
          else rows.push({ frame: "masquerade", slot: member.slot, status: "", amount: 6, expiresOnTurn: Number.MAX_SAFE_INTEGER });
        }
        appendEvent(next, {kind:"effect",actor:next.party[0].name,target:"味方全体",amount:null,
          note:"仮面舞踏会・30hit以上で攻防UP（累積6%・最大30%）"});
        if (generated.martial) {
          applyReactionSkill(next, generated, generated.martial, random, next.actionState.elapsedSeconds ?? 0);
          if (!rows.some((b: Payload) => b.frame === "danceSharp"))
            rows.push({ slot: 0, frame: "danceSharp", status: "", amount: 30, expiresOnTurn: Number.MAX_SAFE_INTEGER });
        }
      }
      dance.danceHits = 0;
    }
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
    // Poison persists after the caster falls and never counts as an attack or a hit.
    if (next.actionState?.weaponDebuffs && next.enemy.hp > 0) {
      const live = activeDebuffs<EnemyDebuff>(next.actionState.weaponDebuffs, next.turn, next.actionState.elapsedSeconds);
      const wire = Math.min(debuffAmount(live, "wire"), Math.ceil(next.enemy.maxHp * .05));
      const toxins = debuffAmount(live, "toxicosis") * 10000;
      for (const [actor, amount] of [["自壊因子", debuffAmount(live,"autophagon")], ["侵食", debuffAmount(live,"corrosion") ? 20000 : 0], ["ホーリースパイク", Math.min(debuffAmount(live,"holySpike"), Math.ceil(next.enemy.maxHp * .05))], ["腐敗", debuffAmount(live,"chaosRot")], ["火傷", debuffAmount(live,"singed") * 10000], ["牢問", wire], ["劇毒", toxins]] as const) {
        if (!amount || next.enemy.hp <= 0) continue;
        next.enemy.hp = Math.max(0, next.enemy.hp - amount);
        appendEvent(next, { kind: "damage", actor, target: next.enemy.name, amount, note: "ターン終了時" });
      }
      const tuning = debuffAmount(live, "tuning") * 10000;
      if (tuning) {
        next.enemy.hp = Math.max(0, next.enemy.hp - tuning);
        appendEvent(next, { kind: "damage", actor: "調律", target: next.enemy.name, amount: tuning, note: "ターン終了時" });
      }
      const burn = Math.max(debuffAmount(live,"targetBurn"), debuffAmount(live, "randomBurn"));
      if (burn) {
        next.enemy.hp = Math.max(0, next.enemy.hp - burn);
        appendEvent(next, { kind: "damage", actor: "灼熱", target: next.enemy.name, amount: burn, note: "灼熱・ターン終了時" });
      }
      const poison = Math.max(debuffAmount(live,"syringePoison"), debuffAmount(live,"targetPoison"), debuffAmount(live, "poison"), debuffAmount(live, "hazePoison"));
      if (poison) {
        next.enemy.hp = Math.max(0, next.enemy.hp - poison);
        appendEvent(next, { kind: "damage", actor: "毒", target: next.enemy.name, amount: poison, note: (poison === 30000 ? "黒白分明" : poison === 9999 ? "ブラックヘイズ" : "ヴェノム") + "・ターン終了時" });
      }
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
      const pilot = next.party.find(m => !m.slot && m.hp > 0);
      if (pilot && generated.mechanicUnit === "heal")
        applyRecovery(next, pilot, percentRecovery(10, 800 + healCapBonus(next, 0), pilot.maxHp, pilot.hp), "コンパニオン・ヒール");
      if (pilot && generated.mechanicUnit === "clear") {
        for (const ally of next.party) if (ally.hp > 0) cleanseMember(ally);
      }
      if (pilot && generated.mechanicCharge && !shorted(next.actionState, 0, next.turn)) {
        const gain = Math.min(generated.mechanicCharge, (pilot.chargeLimit ?? 100) - pilot.charge);
        pilot.charge += gain;
        appendEvent(next, { kind: "effect", actor: "コンパニオン", target: pilot.name, amount: null, note: "奥義ゲージ＋" + gain + "%" });
      }
      for (const note of onKnockout(next, mode, random, next.turn + step))
        appendEvent(next, { kind: "effect", actor: "AF", target: "味方全体", amount: null, note });
      for (const buff of next.actionState?.statBuffs ?? []) {
        if (!["enthusiasm","vaccine","refresh","songRegen","broomRegen","uplift","revitalise"].includes(buff.frame) || buff.expiresOnTurn <= next.turn) continue;
        const ally = next.party.find(m => m.slot === buff.slot);
        if (!ally || ally.hp <= 0) continue;
        const baseHeal = periodicBase(buff.frame, buff.amount);
        const revitalize = buff.frame === "revitalise";
        if (baseHeal && (!revitalize || ally.hp < ally.maxHp)) {
          const profile = recipientHealing(next, generated, buff.frame, buff.slot) ?? baseHeal;
          const cap = profile.healingCap + healCapBonus(next, ally.slot);
          // Minstrel Song rounds up once, after recipient and Overture bonuses.
          const amount = buff.frame === "refresh"
            ? cappedRecovery(Math.ceil(ally.maxHp * Math.round(profile.healingPercent * 1e6) / 1e8), cap, ally.maxHp, ally.hp)
            : percentRecovery(profile.healingPercent, cap, ally.maxHp, ally.hp);
          applyRecovery(next, ally, amount, baseHeal.name);
          continue;
        }
        if (revitalize || buff.frame === "uplift") {
          const base = revitalize ? (buff.amount === 250 ? 5 : 10) : buff.amount;
          const gain = grantEndCharge(next, generated, ally, base);
          appendEvent(next, { kind: "effect", actor: revitalize ? "活性" : "高揚", target: ally.name, amount: null, note: "奥義ゲージ＋" + gain + "%" });
          continue;
        }
        const before = ally.debuffs.length;
        ally.debuffs = ally.debuffs.filter((d: Payload) => d.removable === false);
        if (ally.debuffs.length < before) appendEvent(next, { kind: "effect", actor: "ポーションリファイン",
          target: ally.name, amount: null, note: "弱体効果を" + (before - ally.debuffs.length) + "個解除" });
      }
      const hero = next.party[0];
      const casts = next.actionState?.weaponCasts;
      if (hero.hp && next.actionState && generated.fixedSkill === "selene" && next.turn % 3 === 0) {
        const cells = next.actionState.weaponCasts ??= { readyOnTurn: {} };
        cells.cells = Math.min(5, (cells.cells ?? 0) + 1);
        appendEvent(next, { kind: "effect", actor: hero.name, target: hero.name, amount: null,
          note: "セレン・マシンセル" + cells.cells + "個" });
      }
      if (isInRedHp(hero) && next.actionState && generated.fixedSkill === "suppressor" && !casts?.suppressorUsed) {
        (next.actionState.weaponCasts ??= { readyOnTurn: {} }).suppressorUsed = true;
        hero.debuffs = hero.debuffs.filter((d: Payload) => d.removable === false);
        applyRecovery(next, hero, hero.maxHp - hero.hp, "コンバットサプレッション・瀕死時全回復");
      }
      if (hero.hp && hero.charge >= 50 && next.actionState?.statBuffs?.some((b: Payload) => b.frame === "waltz" && b.expiresOnTurn > next.turn)) {
        setCharge(hero, hero.charge - 30, 30);
        for (const ally of next.party) if (ally.hp) {
          gainDance(next.actionState, ally.slot, 3);
          const rows = next.actionState.statBuffs;
          const stack = rows.find((b: Payload) => b.frame === "waltzLevel" && b.slot === ally.slot);
          if (stack) stack.amount = Math.min(5, stack.amount + 1);
          else rows.push({ slot: ally.slot, frame: "waltzLevel", status: "", amount: 1, expiresOnTurn: Number.MAX_SAFE_INTEGER });
        }
        appendEvent(next, { kind: "effect", actor: hero.name, target: "味方全体", amount: null, note: "ヴェニーズワルツ・30%消費、舞踏Lv＋3・属性攻撃／上限UP" });
      }
      if (next.actionState && casts && hero.hp) {
        const rows = next.actionState.statBuffs ?? [];
        if (casts.harmonyTurn) {
          const gain = grantEndCharge(next, generated, hero, 20);
          const count = (next.turn-casts.harmonyTurn+1)%7 === 0 ? 6 : 2;
          const frames = draw(["harmonyTA","harmonyEcho","harmonyAttack","harmonySupp","harmonyCap","harmonyGuard"] as const,count,mode,random);
          for (const member of next.party.slice(1)) if (member.hp) for (const frame of frames) {
            const prior = rows.find((b:Payload) => b.slot === member.slot && b.frame === frame);
            if (prior) prior.expiresOnTurn = next.turn+2;
            else rows.push({frame,slot:member.slot,amount:1,status:"",expiresOnTurn:next.turn+2,singleTurn:true});
          }
          appendEvent(next,{kind:"effect",actor:"ダイアトニック",target:"自分以外の味方",amount:null,note:"主人公ゲージ＋" + gain + "%・強化" + count + "種"});
        }
        if (generated.accelerando && next.enemy.hp) {
          applyReactionSkill(next,generated,generated.accelerando,random,next.actionState.elapsedSeconds ?? 0);
          dispelOne(next);
          const minuet = rows.find((b:Payload) => b.frame === "minuet");
          if (minuet) minuet.amount = 0;
        }
        const match = rows.find((b:Payload) => b.frame === "match");
        if (match?.amount === 7) {
          match.amount = 0;
          for (const id of Object.keys(casts.readyOnTurn)) if (jobCategories[id] === "ダメージ") delete casts.readyOnTurn[id];
          rows.push({ slot: 0, frame: "songSharp", status: "", amount: 50, expiresOnTurn: next.turn + 2 });
          appendEvent(next, {kind:"effect",actor:hero.name,target:hero.name,amount:null,note:"エキサイトマッチLv7・ダメージアビリティ再使用可能／攻撃大幅UP"});
        }
      }
      if (next.actionState && casts?.tagStart) {
        const rows = next.actionState.statBuffs ?? [];
        const pair = rows.filter((b:Payload) => b.frame === "tag");
        if (pair.length !== 2 || pair.some((b:Payload) => !next.party.some(p => p.slot === b.slot && p.hp))) {
          delete casts.tagStart;
          next.actionState.statBuffs = rows.filter((b:Payload) => b.frame !== "tag");
          appendEvent(next, {kind:"effect",actor:"タッグチーム",target:"前衛",amount:null,note:"タッグ解散"});
        } else {
          for (const tag of pair) {
            const member = next.party.find(p => p.slot === tag.slot)!;
            tag.amount = Math.min(100,tag.amount+10);
            grantEndCharge(next, generated, member, 15);
            if ((next.turn - casts.tagStart + 1) % 5 === 0) {
              if (!shorted(next.actionState, tag.slot, next.turn)) member.charge = Math.max(member.charge, 100);
              if (!tag.slot) casts.recastCharge = true;
              if (!rows.some((b:Payload) => b.frame === "tagCharge" && b.slot === tag.slot))
                rows.push({ slot: tag.slot, frame:"tagCharge",status:"",amount:1,expiresOnTurn:Number.MAX_SAFE_INTEGER });
              appendEvent(next,{kind:"effect",actor:"タッグチーム",target:member.name,amount:null,
                note:(shorted(next.actionState, tag.slot, next.turn) ? "ショートで充填不可" : "即時奥義") + "・奥義再発動1回"});
            }
          }
        }
      }
      if (next.actionState && generated.arcane) {
        const rows = next.actionState.statBuffs ?? [];
        const level = rows.find((b: Payload) => b.frame === "arcane" && !b.slot)?.amount;
        if (level && hero.hp && next.enemy.hp) {
          const cost = 30 + level * 10;
          applyReactionSkill(next, generated, { ...generated.arcane, hitCount: 5 + level }, random, next.actionState.elapsedSeconds ?? 0);
          const end = level >= 7 || hero.charge < cost;
          if (hero.charge >= cost) setCharge(hero, hero.charge - cost, cost);
          if (end) next.actionState.statBuffs = rows.filter((b: Payload) => b.frame !== "arcane");
          else for (const b of rows) if (b.frame === "arcane") b.amount++;
          appendEvent(next, { kind: "effect", actor: hero.name, target: "味方全体", amount: null,
            note: end ? "魔術結界・解除" : "魔術結界Lv" + (level + 1) + "・ゲージ" + cost + "%消費" });
        }
      }
      if (next.actionState && generated.brutal && hero.hp && next.enemy.hp && casts?.brutalCells >= 3) {
        casts.brutalCells -= 3;
        applyReactionSkill(next, generated, generated.brutal, random, next.actionState.elapsedSeconds ?? 0);
        dispelOne(next);
        if (next.actionState.enemyCt?.current && debuffRoll(mode, generated.brutalChance, random)) drainEnemyCt(next.actionState.enemyCt);
      }
      if (generated.reactiveSeal && hero.hp && next.enemy.hp)
        applyReactionSkill(next, generated, generated.reactiveSeal, random, next.actionState?.elapsedSeconds ?? 0);
      if (generated.tetraCircle && hero.hp && casts?.circles) {
        const lowest = Math.min(...casts.circles);
        const i = mode === "normal" ? Math.min(5, Math.floor(random() * 6)) :
          casts.circles.indexOf(mode === "upside" ? lowest : Math.max(...casts.circles));
        const capped = casts.circles[i] >= 2;
        if (!capped) casts.circles[i]++;
        appendEvent(next, { kind: "effect", actor: hero.name, target: hero.name, amount: null,
          note: "四元の賦性・" + "火水土風光闇"[i] + "の魔法陣" + (capped ? "上限" : "＋1") });
      }
      if (casts?.swellTurn && hero.hp > 0 && casts.circles) {
        const seventh = (next.turn - casts.swellTurn + 1) % 7 === 0;
        const i = mode === "normal" ? Math.min(5, Math.floor(random() * 6)) :
          mode === "upside" ? Math.max(0, casts.circles.indexOf(0)) : 0;
        const gained: string[] = [];
        for (let s = 0; s < 6; s++) {
          if ((!seventh && s !== i) || casts.circles[s] >= 2) continue;
          casts.circles[s]++;
          gained.push("火水土風光闇"[s]);
        }
        const elements = seventh && (!gained.length || gained.length === 6) ? "全属性" : gained.join("") || "火水土風光闇"[i];
        appendEvent(next, { kind: "effect", actor: hero.name, target: hero.name, amount: null,
          note: "スウェルマジック・" + elements + "の魔法陣" + (gained.length ? "＋1" : "上限") });
      }
      if (casts?.homingTurn && (next.turn - casts.homingTurn + 1) % 3 === 0 &&
          next.actionState?.weaponDebuffs?.some((b:Payload) => b.kind === "homing")) {
        const plain = Math.min(222222, Math.ceil(next.enemy.hp * .01));
        for (let i = 1; i <= 5 && next.enemy.hp > 0; i++) {
          next.enemy.hp = Math.max(0, next.enemy.hp - plain);
          appendEvent(next, { kind: "damage", actor: "ホーミングマーク", target: next.enemy.name, amount: plain, note: "無属性 " + i + "/5" });
        }
        dispelOne(next);
        putDebuff(next.actionState.weaponDebuffs, "pizzicato", next.turn + 1, next.actionState.elapsedSeconds ?? 0);
      }
      if (generated.hurl && hero.hp > 0 && casts && next.actionState?.statBuffs?.some((b:Payload) => b.frame === "pledge" && b.amount === 5)) {
        applyReactionSkill(next, generated, generated.hurl, random, next.actionState.elapsedSeconds ?? 0);
        casts.shieldHurl = Math.min(5, (casts.shieldHurl ?? 0) + 1);
      }
      if (generated.bomb && next.actionState?.weaponCasts) {
        delete next.actionState.weaponCasts.bombTurn;
        applyReactionSkill(next, generated, generated.bomb, random, next.actionState.elapsedSeconds ?? 0);
      }
      if (isInRedHp(hero) && generated.thermopylae) {
        const input = generated.thermopylae;
        const before = input.protagonistCurrentHpPercent ?? 100;
        const hp = hero.hp * 100 / hero.maxHp;
        const effects = { ...input.battleEffects };
        const rows = activeStats(next.actionState ?? {}, 0, next.turn);
        const delta = spearHpBonus(rows, hp) - spearHpBonus(rows, before);
        if (delta) effects.uniqueBuffPercent = (effects.uniqueBuffPercent ?? 0) + delta;
        if (rows.some(b => b.frame === "braveSoul"))
          effects.normalBuffPercent = (effects.normalBuffPercent ?? 0) + braveSoulPercent(hero.maxHp, hp) - braveSoulPercent(hero.maxHp, before);
        const skill = yield { ...input, protagonistCurrentHpPercent: hp, battleEffects: effects };
        applyReactionSkill(next, generated, skill, random, next.actionState?.elapsedSeconds ?? 0);
        const applied = grantShield(hero, 2000, Number.MAX_SAFE_INTEGER, next.turn);
        const cleansed = cleanseMember(hero);
        appendEvent(next, {kind:"effect", actor:hero.name, target:hero.name, amount:null,
          note:"テルモピュライ・" + (applied ? "バリア2000" : "既存バリア" + hero.shield.amount + "を維持") +
            (cleansed ? "・弱体1つ解除" : "・解除対象なし") });
      }
      if (hero.hp && next.actionState?.weaponCasts?.fatalGauge !== undefined &&
          next.actionState.statBuffs?.some((b:Payload) => b.frame === "sombrero" && b.expiresOnTurn > next.turn)) {
        const casts = next.actionState.weaponCasts;
        const gain = Math.min(20, 100 - casts.fatalGauge);
        casts.fatalGauge += gain;
        if (gain) appendEvent(next,{kind:"effect",actor:hero.name,target:"味方全体",amount:null,note:"ソンブレロ・FCゲージ＋"+gain+"%"});
      }
      if (next.actionState?.statBuffs?.some((b:Payload) => b.frame === "regiment" && b.expiresOnTurn > next.turn)) {
        for (const ally of next.party) if (ally.hp > 0) ally.charge = Math.max(100, ally.charge);
        if (next.actionState.weaponCasts) next.actionState.weaponCasts.fatalGauge = 100;
        appendEvent(next, { kind: "effect", actor: hero.name, target: "味方全体", amount: null, note: "レジメント・ウォール・即座に奥義発動可能・FCゲージ100%" });
      }
      if (hero.hp > 0 && hero.charge >= 50 && next.actionState?.weaponCasts?.mystic &&
          next.actionState.statBuffs?.some((b: Payload) => b.frame === "catnip")) {
        setCharge(hero, hero.charge - 30, 30);
        const magic = next.actionState.weaponCasts.mystic;
        const restored = Math.min(5, 15 - magic.mp);
        magic.mp += restored;
        const rows = next.actionState.statBuffs.filter((b: Payload) => b.frame !== "catnipEcho");
        rows.push({ slot: 0, frame: "catnipEcho", status: "", amount: 30, expiresOnTurn: next.turn + 2 });
        next.actionState.statBuffs = rows;
        for (const ally of next.party) if (ally.hp > 0) applyRecovery(next, ally,
          percentRecovery(10, 2000 + healCapBonus(next, ally.slot), ally.maxHp, ally.hp), "木天蓼");
        appendEvent(next, { kind: "effect", actor: "木天蓼", target: hero.name, amount: null, note: "ゲージ30%消費・MP＋" + restored + "・追撃30%" });
      }
      const leaf = hero.hp > 0 && hero.shield?.leaf && hero.shield.amount > 0;
      const birdsong = hero.hp > 0 && generated.birdsongHeal && next.actionState?.statBuffs?.find((b: Payload) => b.frame === "birdsong");
      const guard = !!birdsong && (next.turn - birdsong.amount + 1) % 5 === 0;
      if (next.actionState && (leaf || birdsong)) {
        for (const ally of next.party) if (ally.hp > 0) {
          lumberjackBuffs(next.actionState, ally.slot, !!leaf, guard);
          if (leaf && !shorted(next.actionState, ally.slot, next.turn)) ally.charge = Math.min(ally.chargeLimit ?? 100, ally.charge + 10);
          if (birdsong) {
            applyJobRecovery(next, ally, generated.birdsongHeal, "薫風とさえずり");
          }
        }
        if (leaf) appendEvent(next, { kind: "effect", actor: "落葉焚き", target: "味方全体", amount: null, note: "累積攻防UP・高揚" });
      }
      if (isInRedHp(hero) && next.actionState?.statBuffs?.some((b: Payload) => b.frame === "revival")) {
        next.actionState.statBuffs = next.actionState.statBuffs.filter((b: Payload) => b.frame !== "revival");
        hero.debuffs = hero.debuffs.filter((d: Payload) => d.removable === false);
        applyRecovery(next, hero, hero.maxHp - hero.hp, "回生の極意");
        const cooldowns = next.actionState.weaponCasts.readyOnTurn;
        for (const id of Object.keys(cooldowns)) if (jobCategories[id] === "ダメージ") delete cooldowns[id];
        hero.charge = 100;
        appendEvent(next, { kind: "effect", actor: hero.name, target: hero.name, amount: null,
          note: "回生の極意・弱体全回復、ダメージアビリティ即時使用可能、即座に奥義発動可能" });
      }
      if (next.actionState) endCombatBuffs(next.actionState, next.turn, next.party[0].hp, next.party[0].maxHp, mode, random);
      if (generated.lifeSaving && next.party[0].hp > 0 && next.party.some(isInRedHp)) {
        for (const ally of next.party) if (ally.hp > 0)
          applyJobRecovery(next, ally, generated.lifeSaving, "ライフセービング");
      }
    }
    const rangerCasts = next.actionState?.weaponCasts;
    const ranger = rangerCasts?.ranger;
    if (ranger && rangerCasts && next.enemy.hp && next.actionState) {
      const ready = rangerCasts.readyOnTurn;
      if (ranger.reset) delete ready["204601"];
      ranger.reset = false;
      if (ready["204621"]) for (const id of Object.keys(ready))
        if (jobCategories[id] === "弱体" && !weaponAbilityActions[id]?.once) delete ready[id];
      const marks = next.actionState.weaponDebuffs ?? [];
      const mark = marks.find((b: EnemyDebuff) => b.kind === "azureMark");
      if (mark && ranger.criticals >= 40 && (mark.expiresOnTurn ?? 0) > next.turn) {
        marks.splice(marks.indexOf(mark),1);
        const amount = Math.min(3000000,next.enemy.hp);
        next.enemy.hp -= amount;
        appendEvent(next,{kind:"damage",actor:"蒼箭傷",target:next.enemy.name,amount,note:"クリティカル40hit・無属性／被ダメージ30%UP（1T）"});
        putDebuff(marks,"azureAmp",next.turn + 1,0);
      }
      if (!mark || (mark.expiresOnTurn ?? 0) <= next.turn + 1 || ranger.criticals >= 40) ranger.criticals = 0;
    }
    if (next.enemy.hp) finishBout(next, step, generated.saltHeal);
    next.turn += step;
    if (next.actionState) advanceJobBuffs(next.actionState, next.turn, next.party.filter(m => m.hp > 0).map(m => m.slot));
    if (step > 1 && next.actionState) next.actionState.turn = next.turn;
  }
  if (generated.exchange && next.actionState && next.enemy.hp) {
    const note = exchangeMembers(next, generated.exchange);
    appendEvent(next, { kind: "effect", actor: next.party[0].name, target: "編成", amount: null, note });
  }
  // Victory can interrupt the action before its effects and CT updates are committed.
  if (next.enemy.hp === 0 && next.actionState?.elapsedSeconds !== undefined)
    next.finishedAtSeconds ??= next.actionState.elapsedSeconds;
  if (next.actionState) {
    const sage = next.party[0];
    // Rotation also represents an absent MC with HP 0. Only King's feigned death
    // counts as a knockout, and neither move can revive the MC into the front row.
    const away = next.rotation?.away;
    const knockedOut = !sage.hp && (!away || away.id === "202751");
    if (knockedOut && next.actionState.statBuffs?.some((b: Payload) => b.frame === "arcane")) {
      next.actionState.statBuffs = next.actionState.statBuffs.filter((b: Payload) => b.frame !== "arcane");
      appendEvent(next, { kind: "effect", actor: sage.name, target: "味方全体", amount: null,
        note: "魔術結界・主人公の戦闘不能で解除" });
    }
    if (knockedOut && !next.actionState.tripleZeroLost &&
        next.summons.some(s => tripleZeroMain(s.summonId, s.id, s.uncapLevel, s.level))) {
      next.actionState.tripleZeroLost = true;
      appendEvent(next, { kind: "effect", actor: sage.name, target: sage.name, amount: null,
        note: "トリプルゼロ・戦闘不能で羽を喪失" });
    }
    const reincarnation = next.actionState.statBuffs?.find((b: Payload) => b.frame === "reincarnation");
    if (!sage.hp && !away && (next.actionState.weaponCasts?.autoRevive || reincarnation) && !sage.quirk?.noRevive && next.enemy.hp) {
      if (reincarnation) next.actionState.statBuffs = next.actionState.statBuffs.filter((b: Payload) => b !== reincarnation);
      else next.actionState.weaponCasts.autoRevive = false;
      const healingAura = next.actionState.weaponCasts?.panacea === "healing";
      // Heavenly Call removed both the one-use Veil and the undispellable Stance.
      // The other party members and the manual recast timers are unaffected.
      if (!reincarnation && !healingAura) {
        delete sage.veil;
        delete next.actionState.weaponCasts.therapy;
      }
      const percent = reincarnation ? generated.reincarnationPercent ?? 25 : healingAura ? generated.revivePercent ?? 50 : 100;
      sage.hp = Math.max(1, Math.ceil(sage.maxHp * percent / 100));
      // Both Heavenly Call and Healing Aura retained a full gauge in the trial battles.
      const lapin = next.actionState.statBuffs?.find((b: Payload) => b.frame === "lapin");
      if (lapin) lapin.frame = "lapinBack";
      appendEvent(next, { kind: "heal", actor: reincarnation ? "武器の自動復活" : healingAura ? "治癒の波動" : "ヘヴンリィコール", target: sage.name, amount: sage.hp,
        note: lapin ? "自動復活・ブランシュラパン発動（ルヴニールラパン付与）" : "自動復活" });
    }
    expireAllyBuffs(next.actionState, next.turn);
    if (next.actionState.artifactTaken?.expiresOnTurn <= next.turn) delete next.actionState.artifactTaken;
    const defeated = next.party.filter((member: Payload) => member.hp <= 0).map((member: Payload) => member.slot);
    const ilsa = next.party.find((member: Payload) => ["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id));
    if (updateOaths(next.actionState, defeated, generated.advancesTurn !== false && next.enemy.hp > 0)) {
      const protagonist = next.party[0];
      const amount = Math.floor(protagonist.hp / 2);
      protagonist.hp -= amount;
      appendEvent(next, { kind: "effect", actor: "血の誓印", target: protagonist.name, amount,
        note: "血の誓印を全解除・現在HPの50%の無属性ダメージ（暫定）" });
    }
    const fame = next.actionState.weaponCasts;
    if (fame?.infamy !== undefined && !fame.infamyReset && next.party[0].hp > 0 &&
        defeated.some((slot: number) => slot > 0 && !next.actionState?.defeatedPositions?.includes(slot))) {
      fame.infamyReset = true;
      const hero = next.party[0];
      hero.debuffs = hero.debuffs.filter((d: Payload) => d.removable === false);
      applyRecovery(next, hero, hero.maxHp - hero.hp, "復讐の鎮魂歌・弱体全回復");
      delete fame.readyOnTurn["class5-boogeyman:fixed:1"];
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
    if (generated.advancesTurn !== false && casts?.martialLevel && next.party[0].hp * 4 < next.party[0].maxHp)
      casts.martialLevel = Math.max(0, casts.martialLevel - (generated.fixedSkill === "armguards" ? 2 : 5));
    const levels = next.actionState.weaponLevels;
    const seconds = next.finishedAtSeconds ?? next.actionState.elapsedSeconds ?? generated.nextElapsedSeconds ?? generated.elapsedSeconds ?? 0;
    const list: EnemyDebuff[] | undefined = next.actionState.weaponDebuffs;
    if (list) {
      const live = activeDebuffs(list, next.turn, seconds);
      next.actionState.weaponDebuffs = live;
      if (levels && list.some(e => e.kind === "shock")) levels.thunderstruck = debuffAmount(live, "shock");
      if (levels && list.some(e => e.kind === "singed")) levels.burn = debuffAmount(live, "singed");
    }
    for (const member of next.party) member.debuffs = activeDebuffs(member.debuffs, next.turn, seconds);
    if (next.actionState.weaponCasts?.panacea === "aiding" && next.party[0].hp && next.enemy.hp &&
        generated.advancesTurn !== false && next.party.some(m => m.hp && m.debuffs.length) &&
        debuffRoll(generated.mode, 30, random)) {
      for (const member of next.party) {
        const removed = cleanseMember(member);
        if (removed) appendEvent(next, { kind: "effect", actor: "扶翼の波動", target: member.name, amount: null,
          note: (removed.name ?? "弱体効果") + "を解除" });
      }
    }
    const chance = generated.weaponDefense?.cleanse;
    const main = next.party[0];
    if (next.enemy.hp > 0 && generated.advancesTurn !== false && main.hp > 0 && chance &&
        main.debuffs.some((d: Payload) => d.removable !== false) && debuffRoll(generated.mode, chance, random)) {
      const removed = cleanseMember(main);
      appendEvent(next, { kind: "effect", actor: "暁の結界", target: main.name, amount: null,
        note: (removed?.name ?? "弱体効果") + "を解除" });
    }
  }
  if (next.enemy.hp > 0 && generated.advancesTurn !== false) {
    if (next.rotation) rotateAfterTurn(next, note => appendEvent(next, { kind: "effect", actor: "交代", target: "前衛", amount: null, note }));
    else promoteReserves(next);
  }
  // The dispellable party debuff controls the matching calculation modifier, including shortened durations.
  if (next.actionState?.statBuffs?.some((b: Payload) => b.frame === "abyssDown")) {
    next.actionState.statBuffs = next.actionState.statBuffs.filter((b: Payload) => {
      if (b.frame !== "abyssDown") return true;
      const debuff = next.party.find(m => m.slot === b.slot)?.debuffs.find((d: Payload) => d.status === "1406");
      if (!debuff) return false;
      b.expiresOnTurn = debuff.expiresOnTurn;
      return true;
    });
  }
  // Keep the attack-start display through the enemy action and refresh from the resulting state.
  refreshEnemyDebuffDisplay(next, next.finishedAtSeconds ?? next.actionState?.elapsedSeconds ?? generated.nextElapsedSeconds ?? generated.elapsedSeconds ?? 0);
  settleRewards(next, conditions, random);
  return next;
}

function refreshEnemyDebuffDisplay(state: BattleState, seconds: number) {
  const action = state.actionState;
  if (!action) return;
  const effects = resolveEnemyDebuffs(action, state.turn, seconds);
  if (!state.enemy.hp) {
    delete effects.intrinsic.chocolate;
    delete effects.intrinsic.deathSentence;
  }
  const list: Payload[] = enemyDebuffDisplay(effects, state.turn, seconds);
  list.push(...breakStatuses(state.enemy.modeBar));
  if (state.enemy.bounty) list.push({ status: "1036_" + state.enemy.bounty, name: "トレハンLv" + state.enemy.bounty });
  if (action.weaponCasts?.surplus) list.push({ status: "1036_2_" + action.weaponCasts.surplus, name: "トレハンプラスLv" + action.weaponCasts.surplus });
  const taken = action.artifactTaken;
  if (taken && state.enemy.hp > 0) list.push({ name: takenSource(taken) +
    "・被ダメージ+" + taken.percent + "%", remaining: taken.remaining ? taken.remaining + "回" : "あと" + (taken.expiresOnTurn - state.turn) + "T" });
  const levels = action.weaponLevels;
  if (levels?.burn && !action.weaponDebuffs?.some((e: EnemyDebuff) => e.kind === "singed")) list.push({ name: "火傷Lv" + levels.burn });
  if (levels?.thunderstruck && !action.weaponDebuffs?.some((e: EnemyDebuff) => e.kind === "shock")) list.push({ name: "感電Lv" + levels.thunderstruck });
  if (levels?.retribution) list.push({ name: "天譴Lv" + levels.retribution });
  state.enemy.debuffs = list;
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
    if (!initial.party.some((p: Payload) => p.slot === Number(slot)) &&
        !(initial.rotation && initial.reserves?.some(p => p.slot === Number(slot))))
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
    if (Array.isArray(s?.actionState?.statBuffs)) splitSavedHoplites(s.actionState.statBuffs, s.turn);
    if (
      !s ||
      !Number.isInteger(s.turn) ||
      s.turn < 1 ||
      s.turn > 101 ||
      (s.enemy?.bounty !== undefined && (!Number.isInteger(s.enemy.bounty) || s.enemy.bounty < 0 || s.enemy.bounty > 10)) ||
      (s.potionGauge !== undefined && (!Number.isInteger(s.potionGauge) || s.potionGauge < 0 || s.potionGauge > 100)) ||
      (s.rewards !== undefined && (s.enemy?.hp !== 0 || !initial.rewardRules || !rewardsSchema.safeParse(s.rewards).success)) ||
      !Array.isArray(s.party) ||
      s.party.length !== initial.party.length + Number(!!s.rotation?.away) ||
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
    if (initial.alchemist) s.alchemist = true;
    else delete s.alchemist;
    if (initial.doctorMasterLevel !== undefined) s.doctorMasterLevel = initial.doctorMasterLevel;
    else delete s.doctorMasterLevel;
    if (initial.doctorChargeModifiers) s.doctorChargeModifiers = initial.doctorChargeModifiers;
    else delete s.doctorChargeModifiers;
    if (initial.syringe) s.syringe = true;
    else delete s.syringe;
    if (s.actionState) {
      validateOriginLevels(setup.request.deckConfig.protagonist.jobLevel ?? 1, s.actionState.mythicalLancerLevel, s.actionState.fighterOrigin);
      s.actionState.elapsedSeconds ??= elapsedAtStart(s, settings.secondsPerTurn);
      refreshEnemyDebuffDisplay(s, s.finishedAtSeconds ?? s.actionState.elapsedSeconds);
    }
    if (
      expectedLoadout !== undefined &&
      s.actionState?.fighterOrigin?.abilities &&
      !matchesLoadout(s.actionState.fighterOrigin.abilities.loadout)
    )
      throw new Error("保存した戦闘状態のアビリティ装備が編成と一致しません");
    if (initial.rewardRules) s.rewardRules = initial.rewardRules;
    else delete s.rewardRules;
    const used = new Set<number>();
    if (s.rotation && !initial.rotation) throw Error("交代が装備されていません");
    if (initial.rotation) {
      s.rotation ??= copy(initial.rotation);
      s.reserves ??= copy(initial.reserves);
      const { front, away } = s.rotation;
      const slots = new Set(s.party.map((m: Payload) => m.slot));
      if (!Array.isArray(front) || !Array.isArray(s.reserves) || slots.size !== s.party.length ||
          s.party[0].slot !== 0 || front.length !== initial.party.length || new Set(front).size !== front.length ||
          front.some((slot: number) => !slots.has(slot)) || !!away === front.includes(0) ||
          (away && (!swapAbilities.some(id => id === away.id) || !setup.request.deckConfig.protagonist.abilityIds?.includes(away.id) ||
            !front.includes(away.replacement) || !Number.isInteger(away.hp) || away.hp < 1 || away.hp > initial.party[0].maxHp ||
            s.party[0].hp !== 0 || (away.id === "203111" ? !Number.isInteger(away.until) || away.until <= s.turn || away.until > s.turn + 5 : away.until !== undefined))))
        throw Error("交代記録が不正です");
      if (initial.rotation.fallen) s.rotation.fallen ??= [];
      const fallen = s.rotation.fallen;
      if (fallen !== undefined && (!initial.rotation.fallen || !Array.isArray(fallen))) throw Error("戦闘不能の保存状態が不正です");
      for (const member of [...s.reserves, ...(fallen ?? [])]) {
        const original = [...initial.party,...initial.reserves!].find(m => m.slot === member.slot);
        if (!original || original.id !== member.id || slots.has(member.slot) || member.maxHp !== original.maxHp ||
            !Number.isInteger(member.hp) || (fallen?.includes(member) ? member.hp !== 0 : member.hp <= 0) || member.hp > member.maxHp ||
            !Number.isFinite(member.charge) || member.charge < 0 || member.charge > 100)
          throw Error("控えの保存状態が不正です");
        slots.add(member.slot);
        for (const field of ["hasStats","af","period"]) {
          if (original[field] === undefined) delete member[field];
          else member[field] = original[field];
        }
        if (member.quirk) member.quirk = quirkStateSchema.parse(member.quirk);
      }
    } else if (initial.reserves) {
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
    // Older saves omit the summon level and uncap needed for The Sun's first call.
    const savedSummons = Array.isArray(s.summons) ? s.summons : [];
    s.summons = initial.summons.map(slot => ({
      ...slot, used: savedSummons.some((old: Payload) => old?.id === slot.id && old.used === true),
    }));
    s.party.forEach((p: Payload, i: number) => {
      const original = s.rotation ? [...initial.party,...initial.reserves!].find(m => m.slot === p.slot) :
        p.backSlot === undefined ? initial.party[i] : initial.reserves?.find(r => r.slot === p.backSlot);
      if (!original || (p.backSlot !== undefined && (s.rotation || !i || used.has(p.backSlot) || s.reserves.some((r: Payload) => r.slot === p.backSlot))) ||
          (p.entryUntil !== undefined && ((!p.backSlot && !s.rotation) || !original.af?.entry || !Number.isInteger(p.entryUntil) || p.entryUntil > s.turn + 2)) ||
          (p.rescue !== undefined && !rescueSchema.safeParse(p.rescue).success) ||
          (p.knockoutUsed !== undefined && typeof p.knockoutUsed !== "boolean")) throw Error("保存した戦闘のAF状態が不正です");
      if (p.backSlot !== undefined) used.add(p.backSlot);
      if (p.quirk !== undefined) p.quirk = quirkStateSchema.parse(p.quirk);
      if (original.salsaBaseHp) p.salsaBaseHp = original.salsaBaseHp;
      else delete p.salsaBaseHp;
      const mad = s.actionState?.statBuffs?.find((b:Payload) => b.frame === "madHealth" && b.slot === p.slot);
      if (mad) {
        if (!p.slot || mad.amount < 10 || mad.amount > 90 || mad.amount % 10 || !setup.request.deckConfig.protagonist.abilityIds?.includes("200461"))
          throw new Error("保存した最大HP減少量が不正です");
        p.madBaseHp = original.maxHp;
        // Older saves rounded the remaining HP down instead of rounding the loss down.
        if (p.maxHp === Math.max(1, Math.floor(original.maxHp * (100 - mad.amount) / 100)))
          p.maxHp = reducedMaxHp(original.maxHp, mad.amount / 10);
      } else delete p.madBaseHp;
      const salsa = s.actionState?.weaponCasts?.salsa ?? 0;
      if (!Number.isInteger(salsa) || salsa < 0 || salsa > 10 || (salsa && !initial.party[0].salsaBaseHp))
        throw Error("保存したサルサの累積回数が不正です");
      if (original.chargeLimit === 200) p.chargeLimit = 200;
      else delete p.chargeLimit;
      if (original.af) p.af = original.af;
      else delete p.af;
      if (
        (p.turnSpending !== undefined && !turnSpendingSchema.safeParse(p.turnSpending).success) ||
        (p.chargeSpentLastTurn !== undefined && (!Number.isSafeInteger(p.chargeSpentLastTurn) || p.chargeSpentLastTurn < 0)) ||
        p.id !== original.id ||
        (!s.rotation && p.slot !== initial.party[i].slot) ||
        p.maxHp !== (mad ? reducedMaxHp(original.maxHp, mad.amount / 10) : original.salsaBaseHp ? reducedMaxHp(original.salsaBaseHp, salsa) : original.maxHp) ||
        !Number.isFinite(p.hp) ||
        p.hp < 0 ||
        p.hp > p.maxHp ||
        !Number.isFinite(p.charge) ||
        p.charge < 0 ||
        p.charge > (p.chargeLimit ?? 100)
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
  else protagonist.charge = clamp(protagonist.charge + 10, 0, protagonist.chargeLimit ?? 100);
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
  if (state.actionState?.weaponCasts?.bout) return state;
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
  const potion = item.inventoryKey === "curePotion" || item.potion === "all" || item.inventoryKey === "allPotion";
  const doctor = potion && next.doctorMasterLevel !== undefined && next.party[0].hp > 0;
  const alchemist = potion && next.alchemist && next.party[0].hp > 0 && (item.scope === "all" || targets[0].slot === 0);
  const alchemistCure = next.alchemist && item.inventoryKey === "curePotion" && next.party[0].hp > 0;
  const healPercent = doctor || alchemist ? item.healPercent * 1.2 : item.healPercent;
  if (potion) {
    const bonus = strongestFront(next, "potion");
    if (bonus) {
      const before = next.potionGauge ?? 0;
      const casts = next.actionState?.weaponCasts;
      const gain = casts?.fatalGauge === undefined ? bonus : Math.min(bonus, 100 - casts.fatalGauge);
      if (casts?.fatalGauge !== undefined) casts.fatalGauge += gain;
      next.potionGauge = Math.min(100, before + gain);
      appendEvent(next, { kind: "effect", actor: item.name, target: "味方全体", amount: null,
        note: "AF・FCゲージ+" + (next.potionGauge - before) + "%（AF分累計 " + next.potionGauge + "%）" });
    }
  }
  let recovered = 0;
  for (const target of targets) {
    if ((next.rotation?.away && !target.slot) || target.quirk?.noRevive || (potion && target.hp <= 0)) continue;
    if (doctor && next.syringe) {
      // A potion may be the opening action, before a battle turn has been generated.
      const action = next.actionState ??= { turn: next.turn, protagonistHitCount: 0, mythicalLancerLevel: 0,
        otherSelfReady: false, chocolateStacks: 0, chocolateExpiresAt: 0, deathSentenceExpiresOnTurn: 0 };
      grantSyringePotion(action, target.slot, next.turn);
      appendEvent(next, { kind: "effect", actor: "医術の賦性", target: target.name, amount: null,
        note: "攻防UP（累積）・弱体耐性UPと活性（3T）" });
    }
    if (doctor && (next.doctorMasterLevel ?? 0) >= 20 && !shorted(next.actionState, target.slot, next.turn)) {
      const passive = next.doctorChargeModifiers?.[target.backSlot ?? target.slot] ?? 0;
      const active = target.slot ? drumGaugeBoost(next.actionState, target.slot, next.turn) : jobGaugeBoost(next.actionState, next.turn);
      const gain = Math.min((target.chargeLimit ?? 100) - target.charge, boostedCharge(30, passive + active));
      target.charge += gain;
      if (gain) appendEvent(next, { kind: "effect", actor: "ポーションモディファイ", target: target.name,
        amount: null, note: "奥義ゲージ＋" + gain + "%" });
    }
    const before = target.hp;
    target.hp = item.fullHeal
      ? target.maxHp
      : clamp(target.hp + (alchemistCure ? Math.floor : Math.ceil)((target.maxHp * healPercent) / 100), 0, target.maxHp);
    if (item.fullCharge) target.charge = Math.max(100, target.charge);
    recovered += target.hp - before;
  }
  appendEvent(next, {
    kind: "heal",
    actor: item.name,
    target: item.scope === "all" ? "味方全体" : targets[0].name,
    amount: recovered,
    note: alchemistCure ? "錬金術の知見・最大HPの" + healPercent + "%回復" : alchemist ? "錬金術の知見・最大HPの42%回復（暫定）" : doctor ? "医療の心得・最大HPの" + healPercent + "%回復" + ((next.doctorMasterLevel ?? 0) >= 20 ? "・ゲージ＋30%" : "") : item.note,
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
