import { addSeconds, elapsedAtStart, validActionSeconds, validDuration, validDurations, type ActionSeconds } from "./battleTime.js";
import { chargeFromDamage, rollIncomingDamage, selectLowStrikeTarget } from "./lignoidAttack.js";
import { divineStampBookEnabled, receivesDivineStampBook } from "@gbf/calculator/character/characterIdentity.js";
import { advanceEnemyCt, enemyCtSchema } from "./enemyCt.js";
import { finishAssassin } from "./weaponAssassin.js";
import { addModeDamage, finishModePhase, initialModeBar, modeBarSchema, modeNames, type ModeBar } from "./enemyMode.js";
import { countActiveBuffs, expireAllyBuffs, updateOaths, mitigateHit } from "./weaponBuffs.js";
import { activeDebuffs, cleanseLatest, debuffAmount, debuffEffects, debuffName, debuffRoll, putDebuff, removableEnemyDebuff, type EnemyDebuff } from "./battleDebuffs.js";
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
    overdriveRemaining?: number;
    hasModeGauge?: boolean;
    modeBar?: ModeBar;
    debuffs: Payload[];
  };
  party: Payload[];
  items: Record<string, number>;
  summons: Payload[];
  events: Payload[];
  turnSummaries?: { turn: number; members: { label: string; gauge: number }[]; normalHits: number; burst?: number }[];
  nextEventId: number;
  actionState?: Payload;
  finishedAtSeconds?: number;
  warnings?: string[];
  damageCompleteness?: string;
}

export function createInitialBattleState(setup: Payload): BattleState {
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
  for (const member of [protagonist, ...characters]) {
    const shield = setup.initialShields?.[member.slot];
    if (Number.isSafeInteger(shield) && shield > 0) member.shield = { amount: shield, expiresOnTurn: Number.MAX_SAFE_INTEGER };
    const initialHp = member.slot === 0 ? setup.protagonistInitialHp : setup.characterInitialHp?.[member.slot];
    if (Number.isSafeInteger(initialHp) && initialHp > 0) member.hp = Math.min(member.maxHp, initialHp);
  }
  const enemyMaxHp = Math.max(1, Math.floor(setup.enemyMaxHp ?? 1_000_000));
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
    enemy: {
      name: setup.request.enemy.name ?? "敵",
      elementCode: setup.request.enemy.elementCode,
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
  const damage = bodyDamageForMultiplier(result, multiplier * resolveDamageMultiplier(reaction.mode, .95, 1.05, .001, random),
    criticalBonus, { attenuation: { ...result.bodyDamageAttenuation, randomTargetHitCount: 1 } });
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
  } else if (roll(r.dodge)) {
    log("通常攻撃を回避");
  } else {
    const stance = r.stance && casts?.counter;
    const gem = !stance && r.gemBarrier && generated.events.some((e: Payload) =>
      e.kind === "normal" && e.actorPosition === 0 && roll(gemBarrier.chancePercent));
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
  return finishGeneratedTurn(next, generated, [], options.random);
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

function applyPackets(next: BattleState, packets: Payload[], overdrive?: { capacity?: number; party: number; mc: number }) {
  let seconds = 0;
  const initial = next.enemy.overdriveRemaining ?? overdrive?.capacity;
  let hits = 0;
  let drainDamage = 0;
  let castTotal = 0, castHits = 0;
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
        member.hp -= amount;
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
        for (const ally of next.party) if (ally.hp > 0) ally.charge = Math.min(100, ally.charge + packet.value);
      }
      if (packet.effect === "charge-ready") member.charge = packet.value;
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
      if (packet.effect === "dispel-all")
        next.enemy.buffs = next.enemy.buffs.filter((buff: Payload) => buff.removable === false);
      if (packet.effect === "party-shield") {
        for (const ally of next.party.filter((entry: Payload) => entry.hp > 0)) {
          if (next.turn >= (ally.shield?.expiresOnTurn ?? 0) || packet.value >= ally.shield.amount) {
            ally.shield = { amount: packet.value, expiresOnTurn: packet.expiresOnTurn };
          }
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
      const amount = Math.max(0, Math.floor(packet.damage));
      if (!Number.isFinite(amount)) throw new Error("ダメージが不正です");
      const bonus = overdrive && packet.kind !== "chain-burst" ? overdrive.party + (member.slot === 0 ? overdrive.mc : 0) : 0;
      if (next.enemy.modeBar) addModeDamage(next.enemy.modeBar, amount, member.slot, bonus);
      if (overdrive?.capacity && packet.kind !== "chain-burst" && next.enemy.hasModeGauge !== false) {
        const loss = Math.floor(amount * (100 + bonus) / 100);
        next.enemy.overdriveRemaining = Math.max(0, (next.enemy.overdriveRemaining ?? overdrive.capacity) - loss);
      }
      if (amount > 0) hits++;
      next.enemy.hp = clamp(next.enemy.hp - amount, 0, next.enemy.maxHp);
      appendEvent(next, {
        kind: packet.kind,
        actor: member.name,
        target: next.enemy.name,
        amount,
        note: packet.note,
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

function receiveEnemyHit(next: BattleState, target: Payload, attacked: Payload, reaction: Payload | undefined,
  gainModifier: number, random: () => number, apiReaction?: Payload) {
  const undauntable = target.slot === 0 && reaction?.undauntableChance &&
    resolveCritical(reaction.mode, reaction.undauntableChance, random);
  const cut = target.slot === 0 && reaction?.cut && resolveCritical(reaction.mode, cursedHalberd.chancePercent, random);
  const field = reaction && next.actionState?.windField;
  const enemyCrit = field && debuffRoll(reaction.mode, 10, random, true);
  const raw = Math.floor(attacked.damage * (enemyCrit ? 1.5 : 1)) + (field ? Math.min(1000, Math.ceil(target.maxHp / 100)) : 0);
  const buffs = reaction && next.actionState?.allyBuffs?.[target.slot];
  const reflect = buffs?.["1045"];
  const { damage: incoming, cutPercent, blockPercent } = mitigateHit(undauntable ? Math.ceil(raw / 2) : raw,
    next.actionState?.allyBuffs?.[target.slot], next.turn,
    (reaction?.extraCut ?? 0) + (cut ? cursedHalberd.cutPercent : 0) + (reflect ? 50 : 0));
  if (reflect && raw > 0) {
    if (--reflect.count === 0) delete buffs["1045"];
    const reflected = Math.floor(raw / 2);
    next.enemy.hp = Math.max(0, next.enemy.hp - reflected);
    appendEvent(next, { kind: "damage", actor: target.name, target: next.enemy.name, amount: reflected, note: "寂寞無為・反射（暫定）" });
  }
  const absorbed =
    next.turn < (target.shield?.expiresOnTurn ?? 0) ? Math.min(incoming, target.shield.amount) : 0;
  if (apiReaction?.barrier && absorbed !== apiReaction.barrier.absorbed)
    throw new Error("Web incoming damage disagrees with the API barrier absorption observation");
  if (absorbed) target.shield.amount -= absorbed;
  const amount = incoming - absorbed;
  const hpBefore = target.hp;
  target.hp = clamp(target.hp - amount, 0, target.maxHp);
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
    note: `${attacked.note ?? ""}${enemyCrit ? "・フィールドクリティカル" : ""}${undauntable ? "・窮地への抗拒50%カット" : ""}${cut ? "・呪われし矜持30%カット" : ""}${cutPercent ? "・合計カット" + cutPercent + "%" : ""}${blockPercent ? "・ブロック30%" : ""}${absorbed ? `・バリア吸収 ${absorbed}` : ""}${gain ? "・被弾ゲージ+" + gain + "%" : ""}`,
  });
}

function applyLignoidSpecial(next: BattleState, reaction: Payload, mcDamage: Payload | undefined,
  overdrive: boolean, random: () => number) {
  const targets: Payload[] = reaction.specialTargets;
  const count = overdrive ? 10 : targets.length;
  const name = overdrive ? "下段攻撃 ×３" : "遠距離攻撃";
  const evaded = new Set<number>();
  for (let i = 0; i < count && next.enemy.hp > 0; i++) {
    const living = next.party.filter(m => m.hp > 0).map(m => m.slot);
    if (!living.length) break;
    const slot = reaction.covered && living.includes(reaction.slot) ? reaction.slot
      : overdrive ? selectLowStrikeTarget(living, reaction.probabilities, reaction.slot, reaction.weighted, random)
      : targets[i].slot;
    const target = next.party.find(m => m.slot === slot);
    const profile = targets.find(p => p.slot === slot);
    if (!target || !profile || target.hp <= 0 || evaded.has(slot)) continue;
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
    if (slot === 0 && reaction.protagonistDodge && resolveCritical(reaction.mode, reaction.protagonistDodge, random)) {
      appendEvent(next, { kind: "effect", actor: target.name, target: target.name, amount: 0, note: label + "・回避" });
      continue;
    }
    const hit = rollIncomingDamage(prediction, overdrive ? 0.6 : 2, reaction.mode, random,
      profile.elements, target.hp === target.maxHp, slot === 0 && overdrive ? reaction.overdriveReductionPercent ?? 0 : 0, label);
    receiveEnemyHit(next, target, hit, reaction, profile.gainModifier, random);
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
  for (const member of next.party) {
    if (member.hp > 0 && generated.weaponDefense?.veil.includes(member.slot)) member.veil = true;
  }
  const { hits, seconds } = applyPackets(next, packets, generated.overdrive);
  const partySeconds = options.actionSeconds ? seconds : generated.advancesTurn === false ? 0 : generated.secondsPerTurn ?? 15;
  const afterParty = options.actionSeconds ? addSeconds(generated.elapsedSeconds ?? 0, seconds) : generated.endState?.elapsedSeconds;
  if (next.enemy.hp === 0 && afterParty !== undefined) next.finishedAtSeconds = afterParty;
  const beforeIncoming = next.party[0].hp;
  let protagonistHit = false;
  if (next.enemy.hp > 0) {
    next.actionState = copy(generated.endState);
    if (afterParty !== undefined) next.actionState!.elapsedSeconds = afterParty;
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
    next.enemy.debuffs = [];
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

export function finishGeneratedTurn(next: BattleState, generated: Payload, endPackets: Payload[] = [], random = Math.random) {
  const tracking = generated.weaponBattle;
  const { hits: endHits, seconds: endSeconds } = applyPackets(next, endPackets, generated.overdrive);
  if (endSeconds && next.actionState)
    next.actionState.elapsedSeconds = addSeconds(next.actionState.elapsedSeconds, endSeconds);
  if (endHits || endSeconds) settleMode(next, endSeconds);
  if (next.actionState?.assassin) next.actionState.assassin.hits += endHits;
  if (generated.advancesTurn !== false && next.enemy.hp > 0) {
    const gale = next.actionState?.gale;
    if (gale) {
      if (gale.hits + endHits >= 30 && gale.level < 10 && next.party.some(m => m.slot === gale.slot && m.hp > 0)) {
        gale.level++;
        appendEvent(next, { kind: "effect", actor: "グリームニル", target: "自分", amount: null, note: "30hit以上・颶風Lv" + gale.level });
      }
      gale.hits = 0;
    }
    for (const loss of generated.turnEndHpDamage ?? []) {
      const member = next.party.find((entry: Payload) => entry.slot === loss.slot);
      if (!member || member.hp <= 0) continue;
      const damage = Math.floor(member.maxHp * loss.percent / 100);
      const absorbed = next.turn < (member.shield?.expiresOnTurn ?? 0)
        ? Math.min(damage, member.shield.amount) : 0;
      if (absorbed) member.shield.amount -= absorbed;
      const amount = Math.min(member.hp, damage - absorbed);
      member.hp -= amount;
      appendEvent(next, {
        kind: "effect", actor: loss.name, target: member.name, amount,
        note: `ターン終了時HP消費${absorbed ? `・バリア吸収 ${absorbed}` : ""}`,
      });
    }
    if (tracking?.recoveries.length) applyWeaponRecoveries(next, tracking.recoveries);
    if (generated.assassin && next.actionState?.assassin) {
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
  if (generated.advancesTurn !== false) next.turn += 1;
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
    if (ilsa?.hp > 0 && next.actionState.ilsa && newDeaths.length) {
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
  return next;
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
      !Array.isArray(s.party) ||
      s.party.length !== initial.party.length ||
      !Array.isArray(s.events) ||
      (s.enemy?.modeBar !== undefined && (s.enemy.hasModeGauge !== true || !initial.enemy.modeBar || !modeBarSchema.safeParse(s.enemy.modeBar).success ||
        s.enemy.modeBar.suppression !== initial.enemy.modeBar.suppression)) ||
      (s.enemy?.hasModeGauge === true && initial.enemy.modeBar && !s.enemy.modeBar) ||
      (s.enemy?.hasModeGauge !== undefined && s.enemy.hasModeGauge !== initial.enemy.hasModeGauge) ||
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
    s.party.forEach((p: Payload, i: number) => {
      if (
        p.id !== initial.party[i].id ||
        p.slot !== initial.party[i].slot ||
        p.maxHp !== initial.party[i].maxHp ||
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
  if (options.consumeCharge) protagonist.charge = 0;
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
      target.hp = clamp(target.hp - damage, 0, target.maxHp);
      appendEvent(next, {
        kind: "enemy-damage",
        actor: next.enemy.name,
        target: target.name,
        amount: damage,
        note: options.enemyAttack.note,
      });
    }
  }
  next.turn += 1;
  return next;
}

export function applyItem(state: BattleState, item: Payload) {
  if (item.inventoryKey && (state.items?.[item.inventoryKey] ?? 0) <= 0) return state;
  const next = copy(state);
  if (item.inventoryKey) next.items[item.inventoryKey] -= 1;
  const targets =
    item.scope === "all"
      ? next.party
      : [next.party.find((member: Payload) => member.id === next.selectedPartyId) ?? next.party[0]];
  let recovered = 0;
  for (const target of targets) {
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
