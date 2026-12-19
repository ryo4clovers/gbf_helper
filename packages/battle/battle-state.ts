import { calculateCrewSupportEffects } from "@gbf/calculator/environment/crew-support-config.js";
import { resolveFighterOriginIncoming } from "@gbf/calculator/protagonist/fighter-origin-reactions.js";
import { fighterLoadoutFromDeck } from "@gbf/calculator/protagonist/protagonist-abilities.js";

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
    debuffs: Payload[];
  };
  party: Payload[];
  items: Record<string, number>;
  summons: Payload[];
  events: Payload[];
  nextEventId: number;
  actionState?: Payload;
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
  const characters = deck.characters
    .filter((character: Payload) => character.position === "front")
    .sort((left: Payload, right: Payload) => left.slot - right.slot)
    .map((character: Payload) =>
      combatantFromDeck(
        character,
        `キャラクター${character.slot}`,
        deck.protagonist.elementCode,
        crewSupportEffects.battleStartChargeGaugePercent,
        setup.characterMaxHp?.[character.slot],
      ),
    );
  for (const member of [protagonist, ...characters]) {
    const initialHp = member.slot === 0 ? setup.protagonistInitialHp : setup.characterInitialHp?.[member.slot];
    if (Number.isSafeInteger(initialHp) && initialHp > 0) member.hp = Math.min(member.maxHp, initialHp);
  }
  const enemyMaxHp = Math.max(1, Math.floor(setup.enemyMaxHp ?? 1_000_000));
  const summons = [
    ...deck.summons
      .filter((summon: Payload) => summon.position === "main" || summon.position === "grid")
      .map((summon: Payload) => ({
        id: `deck:${summon.position}:${summon.slot}`,
        name: summon.nameHint ?? summon.summonId,
        used: false,
      })),
    ...(setup.request.supportSummon
      ? [
          {
            id: "support",
            name: setup.request.supportSummon.nameHint ?? setup.request.supportSummon.summonId,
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

/** Apply ordered party packets atomically. Never execute later hits/effects after victory. */
export function applyGeneratedTurn(
  state: BattleState,
  generated: Payload,
  packets: Payload[],
  options: { enemyAttack?: Payload; consumeCharge?: boolean } = {},
) {
  const next = copy(state);
  if (next.enemy.hp <= 0) return state;
  const warnings = [...(generated.warnings ?? [])];
  for (const packet of packets) {
    if (next.enemy.hp <= 0) break;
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
      if (packet.effect === "charge-ready") member.charge = packet.value;
      if (packet.effect === "fighter-full-heal") {
        const healed = member.maxHp - member.hp;
        member.hp = member.maxHp;
        member.debuffs = [];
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
      next.enemy.hp = clamp(next.enemy.hp - amount, 0, next.enemy.maxHp);
      appendEvent(next, {
        kind: packet.kind,
        actor: member.name,
        target: next.enemy.name,
        amount,
        note: packet.note,
      });
    }
  }
  if (next.enemy.hp > 0) {
    next.actionState = copy(generated.endState);
    const activeChocolate = generated.endState.chocolateExpiresAt > generated.elapsedSeconds;
    next.enemy.debuffs = [
      ...(activeChocolate && generated.endState.chocolateStacks
        ? [{ name: `菓製猛虎 ${generated.endState.chocolateStacks}` }]
        : []),
      ...(generated.endState.deathSentenceExpiresOnTurn > generated.turn ? [{ name: "刑死" }] : []),
    ];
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
    if (generated.advancesTurn !== false && next.enemy.attacks && options.enemyAttack && next.party[0].hp > 0) {
      const target = next.party[0];
      const incoming = Math.max(0, Math.floor(options.enemyAttack.damage));
      const absorbed =
        next.turn < (target.shield?.expiresOnTurn ?? 0) ? Math.min(incoming, target.shield.amount) : 0;
      if (apiReaction?.barrier && absorbed !== apiReaction.barrier.absorbed)
        throw new Error("Web incoming damage disagrees with the API barrier absorption observation");
      if (absorbed) target.shield.amount -= absorbed;
      const amount = incoming - absorbed;
      const hpBefore = target.hp;
      target.hp = clamp(target.hp - amount, 0, target.maxHp);
      webIncomingApplied = true;
      if (apiReaction && target.hp !== apiReaction.hpAfter)
        throw new Error("Web incoming damage disagrees with the API HP observation");
      appendEvent(next, {
        kind: "enemy-damage",
        actor: next.enemy.name,
        target: target.name,
        amount,
        note: `${options.enemyAttack.note ?? ""}${absorbed ? `・バリア吸収 ${absorbed}` : ""}`,
      });
      if (next.actionState?.fighterOrigin && !generated.incomingReaction) {
        const reaction = resolveFighterOriginIncoming({
          level: next.actionState.fighterOrigin.level,
          hpBefore,
          hpAfter: target.hp,
          maxHp: target.maxHp,
          chargeBefore: target.charge,
          incomingChargeGain: options.enemyAttack.incomingChargeGain,
        });
        target.charge = reaction.chargeAfterCounter;
        if (reaction.counterActions)
          appendEvent(next, {
            kind: "effect",
            actor: target.name,
            target: next.enemy.name,
            amount: null,
            note: "闘心Lv5カウンター1行動・ゲージ+5（ダメージ未加算）",
          });
        warnings.push(...reaction.warnings);
      }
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
          note: "闘心Lv5カウンター1行動・ゲージ+5（ダメージ未加算）",
        });
    }
  }
  next.warnings = warnings;
  if (generated.damageCompleteness) next.damageCompleteness = generated.damageCompleteness;
  if (generated.advancesTurn !== false) next.turn += 1;
  if (next.actionState) {
    const defeated = next.party.filter((member: Payload) => member.hp <= 0).map((member: Payload) => member.slot);
    const ilsa = next.party.find((member: Payload) => ["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id));
    const newDeaths = defeated.filter(
      (position: number) => position !== ilsa?.slot && !next.actionState?.defeatedPositions?.includes(position),
    );
    if (ilsa?.hp > 0 && next.actionState.ilsa && newDeaths.length) {
      next.actionState.ilsa.flowers = Math.min(3, next.actionState.ilsa.flowers + newDeaths.length);
      next.actionState.ilsa.readyOnTurn = [next.turn, next.turn, next.turn];
    }
    if (defeated.length || next.actionState.defeatedPositions) next.actionState.defeatedPositions = defeated;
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
    !Number.isFinite(settings.secondsPerTurn) ||
    settings.secondsPerTurn <= 0 ||
    settings.secondsPerTurn > 3600 ||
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
      !Number.isSafeInteger(s.nextEventId) ||
      !Number.isFinite(s.enemy?.hp) ||
      s.enemy.hp < 0 ||
      s.enemy.hp > s.enemy.maxHp ||
      s.enemy.maxHp !== value.state.enemy.maxHp
    )
      throw new Error("保存した戦闘状態が不正です");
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
  options: { enemyAttack?: Payload; consumeCharge?: boolean } = {},
) {
  const next = copy(state);
  const totalDamage = packets.reduce(
    (sum: number, packet: Payload) => sum + Math.max(0, Math.floor(packet.damage)),
    0,
  );
  next.enemy.hp = clamp(next.enemy.hp - totalDamage, 0, next.enemy.maxHp);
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
