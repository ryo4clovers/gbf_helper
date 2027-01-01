import assert from "node:assert/strict";
import { test } from "node:test";
import { addModeDamage, breakStatuses, extendBreak, finishModePhase, initialModeBar, modeBarSchema, modePercent } from "../../../packages/battle/enemyMode.ts";
import { applyGeneratedTurn, createInitialBattleState, restoreBattleSession, serializeBattleSession } from "../../../packages/battle/battleState.ts";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";

test("Break extension: Keep stacks with standard duration and damage boosts only once in either order", () => {
  for (const order of [["sedative","break-keep"],["break-keep","sedative"]]) {
    const bar = initialModeBar({name:"ユーズド・木人"});
    extendBreak(bar, 60, order[0]);
    assert.deepEqual(breakStatuses(bar), []);
    bar.mode = 2;
    finishModePhase(bar,0);
    for (const key of order) extendBreak(bar,60,key);
    assert.equal(bar.remainingSeconds,180);
    assert.equal(breakStatuses(bar).length,4);
    assert.deepEqual(modeBarSchema.parse(bar),bar);
    finishModePhase(bar,70.5);
    for (const key of order) extendBreak(bar,60,key);
    assert.equal(bar.remainingSeconds,109.5);
    finishModePhase(bar,109.5);
    assert.deepEqual(bar,initialModeBar({name:"ユーズド・木人"}));
    assert.equal(modeBarSchema.safeParse({...bar,breakKeep:true}).success,false);
    bar.mode=2;
    finishModePhase(bar,0);
    extendBreak(bar,30,"extend-break");
    extendBreak(bar,60,"sedative");
    assert.equal(bar.remainingSeconds,90);
    assert.deepEqual(breakStatuses(bar).map(s=>s.status),["1055","1056"]);
  }
});
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";
import { actionTimingFields, defaultTurnSeconds, predictedRelease, readTiming, trialDurations } from "../../../apps/web/battle/timing.ts";
import { castSeconds, validActionSeconds } from "../../../packages/battle/battleTime.ts";
import { chargeFromDamage } from "../../../packages/battle/lignoidAttack.ts";
import { calculateNormalAttackFromRequest } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";

const setup = windExample("?example=rhomphaia-off").setup;
test("legacy action settings keep the shared duration and do not add special time", () => {
  const legacy = { ability: 1.5, sa: 1, da: 1.5, ta: 2, charge: 4, enemy: 1 };
  assert.ok(validActionSeconds(legacy));
  const fields = { "time-mode": "actions", ...actionTimingFields(legacy) };
  const timing = readTiming(fields).actionSeconds;
  assert.equal(castSeconds(timing, "220181"), 1.5);
  assert.equal(timing.automaticAbility, 1.5);
  assert.equal(timing.specialExtra, 0);
  assert.equal(validActionSeconds({ ...legacy, useCastMedians: "true" }), false);
  assert.equal(readTiming({ ...fields, "seconds-specialExtra": -1 }), undefined);
  assert.equal(readTiming({ ...fields, "seconds-automaticAbility": 61 }), undefined);
});
const settings = { secondsPerTurn: 8, characters: {} };
const effects = (state, options = {}) =>
  buildBattleTurnRequest(setup, state, "downside", { ...settings, ...options }).calculation.battleEffects;
function step(state, amounts, seconds = 8, advance = true) {
  const packets = amounts.map((damage, actorPosition) => ({
    kind: advance ? "damage" : "manual-ability", damage, actorPosition,
  }));
  return applyGeneratedTurn(state, { endState: { turn: state.turn + Number(advance) }, secondsPerTurn: seconds,
    advancesTurn: advance, warnings: [] }, packets);
}

test("measured intervals predict both break exits on each wind trial, including the neutral pause", () => {
  for (const [name, element, length, base, boundaries] of [
    ["オールド・木人", "3", 29, 8, [[4,12],[16,25]]],
    ["ユーズド・木人", "3", 26, 9, [[4,11],[15,22]]],
    ["ユーズド・木人", "7", 23, 9, [[5,11],[15,22]]],
  ]) {
    assert.equal(defaultTurnSeconds(name), base);
    const durations = trialDurations(name, element);
    assert.equal(durations.length, length);
    for (const [enter, exit] of boundaries) {
      assert.equal(predictedRelease(enter + 1, 60, base, durations), exit);
      const bar = initialModeBar({ name });
      Object.assign(bar, { mode: 2, points: 0 });
      for (let turn = enter; turn <= exit; turn++) {
        finishModePhase(bar, durations[turn - 1]);
        assert.equal(bar.mode, turn === exit ? 1 : 3);
      }
    }
  }
  assert.equal(defaultTurnSeconds("別の敵"), 15);
  assert.equal(predictedRelease(100, 60, 15, []), undefined);
  assert.equal(predictedRelease(1, 60, 9, [59.8, 0.1, 0.1]), 3);
});

test("varying turn times accumulate, casts take no time and 180s debuffs expire at the boundary", () => {
  const timing = readTiming({ "seconds-per-turn": "0.1", "turn-durations": "１３、 120,59.9" });
  const initial = createInitialBattleState(setup);
  let state = initial;
  function act(action) {
    const request = buildBattleTurnRequest(setup, state, "upside", { ...settings, ...timing }, action);
    const turn = calculateBattleTurn(request, () => 0);
    state = applyGeneratedTurn(state, turn, turn.events.filter(e => e.kind === "effect"));
    return turn;
  }
  act();
  const cast = act({ kind: "wind-ability", characterSlot: 1, abilityId: "222311" });
  assert.equal(cast.elapsedSeconds, 13);
  assert.equal(state.actionState.elapsedSeconds, 13);
  assert.equal(state.turn, 2);
  const saved = serializeBattleSession(setup, state, [initial], { ...settings, ...timing }, "upside");
  const restored = restoreBattleSession(saved, setup, initial);
  assert.deepEqual(restored.settings.turnDurations, [13,120,59.9]);
  state = restored.state;
  assert.equal(act().elapsedSeconds, 13);
  assert.equal(act().elapsedSeconds, 133);
  assert.ok(state.actionState.weaponDebuffs.some(d => d.expiresAt === 193));
  assert.equal(act().elapsedSeconds, 192.9);
  assert.equal(state.actionState.elapsedSeconds, 193);
  assert.equal(state.actionState.weaponDebuffs.length, 0);
  const legacy = JSON.parse(saved);
  delete legacy.settings.turnDurations;
  delete legacy.state.actionState.elapsedSeconds;
  legacy.settings.secondsPerTurn = 13;
  assert.equal(restoreBattleSession(JSON.stringify(legacy), setup, initial).state.actionState.elapsedSeconds, 13);
  legacy.settings.turnDurations = [0];
  assert.throws(() => restoreBattleSession(JSON.stringify(legacy), setup, initial), /戦闘設定/);
  legacy.settings.turnDurations = [];
  legacy.state.actionState.elapsedSeconds = -1;
  assert.throws(() => restoreBattleSession(JSON.stringify(legacy), setup, initial), /戦闘状態/);
});

test("Used Lignoid: break stalls full CT before enemy action, release consumes it immediately", () => {
  const used = structuredClone(setup);
  used.request.enemy.name = "ユーズド・木人";
  let state = createInitialBattleState(used);
  // 2026-12-28. Elapsed seconds, MC damage, other damage, mode after attacks, CT after enemy.
  // While broken, damage does not move the bar, including on the turn break ends.
  const rows = [
    [8,1326520,2791884,1,1], [9,1325569,2763315,2,2],
    [11,1328255,3129149,2,3], [9,1327092,2785173,3,3],
    ...[10,10,9,9,9,10].map(s => [s,0,0,3,3]), [9,1324248,3298618,1,0],
    [12,1327316,3110703,1,1], [9,1324705,2766556,2,2],
    [10,1324125,2748097,2,3], [9,1325145,2928820,3,3],
    ...[10,9,9,9,10,9].map(s => [s,0,0,3,3]), [9,1325624,2762973,1,0],
    [13,1326224,1362439,1,1], [8,1326798,901104,1,2],
    [6,1268643,1026827,1,3], [7,1326284,801223,2,0],
  ];
  // Observed normal targets and Anila swing counts. Reconstructed damage rolls in thousandths.
  const targets = [2,0,0,1,2,1,3,2,0,3,null,2,0,0,0,2,0,3,1,2,2,null,3,1,1,null];
  const swings = [1,1,2,1,1,1,1,1,1,1,3,2,1,1,1,2,1,1,3,3,2,1,3,1,2,1];
  const rolls = [1023,973,1041,1034,1026,993,959,1024,959,1002,1012,994,979,996,1013,1036,1027,
    982,1041,1027,991,1034,1019,1018,986,1026,1020,994,954,1044,961,1030,974,962,987,951,1038,1039,1039,955,992];
  const lowStrikeTargets = [0.1,0.65,0.95,0.1,0.65,0.95,0.1,0.65,0.1,0.1];
  for (const [i, [secondsPerTurn, mc, allies, mode, ct]] of rows.entries()) {
    const request = buildBattleTurnRequest(used, state, "normal", { secondsPerTurn: 9,
      turnDurations: trialDurations(used.request.enemy.name, "3"),
      characters: { 1: { rates: exampleRates(swings[i]) } },
      reactionSettings: { target: targets[i] === null ? "auto" : String(targets[i]), dodge: { 0: 0 }, undauntableChance: 0 } });
    const turn = calculateBattleTurn(request, () => 0.5);
    assert.equal(turn.secondsPerTurn, secondsPerTurn);
    assert.equal(turn.elapsedSeconds, rows.slice(0, i).reduce((sum, row) => sum + row[0], 0));
    const randoms = [];
    const hitCount = i === 25 ? 10 : targets[i] === null ? 4 : 1;
    for (let hit = 0; hit < hitCount; hit++) {
      if (i === 25) randoms.push(lowStrikeTargets[hit]);
      randoms.push((rolls.shift() - 950 + 0.5) / 101);
    }
    state = applyGeneratedTurn(state, turn, [
      ...turn.events.filter(event => event.kind === "effect"),
      { kind: "damage", actorPosition: 0, damage: mc },
      { kind: "damage", actorPosition: 1, damage: allies },
    ], { rollEnemyAttack: true, random: () => randoms.shift() });
    assert.equal(randoms.length, 0);
    if (turn.turn === 1) assert.equal(state.party[2].charge, 59);
    if (turn.turn === 2) assert.equal(state.party[0].charge, 88);
    if (turn.turn === 4) assert.equal(state.party[1].charge, 97);
    if (turn.turn === 11) assert.equal(state.party[3].charge, 50);
    if (turn.turn === 22) assert.equal(state.party[2].hp, 0);
    assert.equal(state.enemy.modeBar.mode, mode, "mode on T" + turn.turn);
    assert.deepEqual(state.actionState.enemyCt, { current: ct, max: 3 }, "CT on T" + turn.turn);
    if (turn.turn === 1) assert.equal(modePercent(state.enemy.modeBar), 52);
    if (turn.turn === 3) assert.equal(modePercent(state.enemy.modeBar), 36);
  }
  assert.deepEqual(state.events.filter(e => e.note?.startsWith("CT満タン")).map(e => e.turn).sort((a,b) => a-b), [11,22,26]);
  const hits = state.events.filter(e => e.kind === "enemy-damage").reverse();
  assert.deepEqual(hits.map(e => e.amount), [
    884,550,597,958,887,920,777,885,556,812, 1172,1841,1692,1613,
    876,594,589,569,900,595,803,958,881,880, 1142,1901,1763,1610,
    773,967,890, 355,542,468,340,529,505,358,578,329,342,
  ]);
  assert.equal(hits.filter(e => e.note.includes("遠距離攻撃")).length, 8);
  assert.equal(hits.filter(e => e.note.includes("下段攻撃")).length, 10);
  assert.deepEqual(state.party.map(p => p.hp), [17879,0,0,1330]);
  assert.equal(state.party[3].charge, 76);
});

function neutralUsedLignoid() {
  const used = structuredClone(setup);
  used.request.enemy.name = "ユーズド・木人";
  used.request.enemy.elementCode = "7";
  // The example was saved against Earth. Resolve the crest on each actual hit instead.
  used.request.modifiers.incomingElementalDamageReductionPercents = [];
  return used;
}

function mcTurn(used, state, reactionSettings = {}, mode = "normal") {
  return calculateBattleTurn(buildBattleTurnRequest(used, state, mode, {
    ...settings, characters: { 1: { rates: exampleRates(1) } }, reactionSettings: { target: "0", ...reactionSettings },
  }), () => 0.5);
}

test("Rampart starts at Spartan ML20, affects the whole party once and leaves the input attack intact", () => {
  const used = neutralUsedLignoid();
  const pc = used.request.deckConfig.protagonist;
  for (const [ml, reduction, mc, ally] of [[19,0,986,1600], [20,10,887,1440], [30,10,887,1440]]) {
    pc.masterLevel = ml;
    pc.perfectionProofLevel = 0;
    const prediction = calculateNormalAttackFromRequest(used.request).result.incomingDamage;
    assert.equal(prediction.enemyAttack, 2000);
    assert.equal(prediction.rampartReductionPercent ?? 0, reduction);
    assert.equal(prediction.nominalDamage, mc);
    const initial = createInitialBattleState(used);
    const turn = mcTurn(used, initial, { target: "1" });
    assert.equal(turn.incomingAttack.incomingDamage.nominalDamage, ally);
    const next = applyGeneratedTurn(initial, turn, [], { rollEnemyAttack: true, random: () => 0.5 });
    assert.equal(initial.party[1].hp - next.party[1].hp, ally);
  }
  used.request.enemy.attack = 3000;
  const initial = createInitialBattleState(used);
  assert.equal(mcTurn(used, initial, { target: "1" }).incomingAttack.incomingDamage.nominalDamage, 2160);
  initial.party[0].hp = 0;
  assert.equal(mcTurn(used, initial, { target: "1" }).incomingAttack.incomingDamage.nominalDamage, 2400);
});

// Replay actual targets and outgoing totals with compatible per-hit rolls in thousandths.
function replayNeutralTurn(used, state, [secondsPerTurn, mc, allies, ct, swings, hits], { undauntableChance = 0 } = {}) {
  const turn = calculateBattleTurn(buildBattleTurnRequest(used, state, "normal", {
    secondsPerTurn, characters: { 1: { rates: exampleRates(swings || 1) } },
    reactionSettings: { target: hits.length > 1 ? "auto" : String(hits[0][0]), dodge: { 0: 0 }, undauntableChance },
  }), () => 0.5);
  const draws = [];
  for (const [slot, element, roll] of hits) {
    if (hits.length === 10) draws.push((slot + 0.5) / 4);
    draws.push((element - 0.5) / 6, (roll - 949.5) / 101);
  }
  state = applyGeneratedTurn(state, turn, [
    ...turn.events.filter(e => e.kind === "effect"),
    ...(mc ? [{ kind: "damage", actorPosition: 0, damage: mc }] : []),
    { kind: "damage", actorPosition: 2, damage: allies },
  ], { rollEnemyAttack: true, random: () => draws.shift() });
  const actual = state.events.filter(e => e.turn === turn.turn && e.kind === "enemy-damage").reverse();
  assert.deepEqual(actual.map(e => [e.target, e.amount]), hits.map(([slot,,,d]) => [state.party[slot].name,d]), "T" + turn.turn);
  assert.equal(draws.length, 0);
  assert.equal(state.actionState.enemyCt.current, ct);
  return state;
}

function neutralSpartanSetup() {
  const used = neutralUsedLignoid();
  used.protagonistMaxHp = 28154;
  used.characterMaxHp = { 1: 11565, 2: 10933, 3: 10514 };
  used.request.deckConfig.protagonist.abilityIds = ["15", "41"];
  used.request.deckConfig.summons.push({ slot: 1, position: "grid", summonId: "2040021000", level: 150, uncapLevel: 4 });
  return used;
}

// 2026-12-28. Independent four-turn runs, without Taking Chances II.
// Each row: seconds, MC / ally damage, CT, Anila swings, [slot, element, compatible roll, damage].
const spartanControls = [
  {
    name: "Low Strike hits the full-HP MC for 534 light damage",
    turns: [
      [3,1270828,2604171,1,1, [[3,4,994,1252]]],
      [9,1270782,2644119,2,1, [[1,4,965,1390]]],
      [10,1272407,2733460,3,1, [[3,4,1013,1276]]],
      [10,1271686,2643078,0,1, [
        [3,4,1003,758],[0,5,1012,534],[1,3,999,556],[3,1,1015,1150],[1,1,1047,1357],
        [3,5,1043,788],[3,4,953,720],[2,4,966,779],[3,4,1043,788],[3,1,956,1084],
      ]],
    ],
    modes: [1,1,2,2], hp: [27620,8262,10154,2698],
    charge: [[58,50,55,36],[86,67,80,36],[100,77,100,43],[100,96,100,71]],
  },
  {
    name: "early OD leads to a normal fire hit and preserves full CT in break",
    turns: [
      [2,1271685,3148083,1,3, [[3,4,1025,1291]]],
      [10,1272233,2659752,2,1, [[2,4,980,1317]]],
      [10,1273187,2739974,3,1, [[3,3,1047,848]]],
      [10,1271693,3122153,3,3, [[2,1,1046,2108]]],
    ],
    modes: [1,2,2,3], hp: [28154,11565,7508,8375],
    charge: [[58,77,55,37],[86,87,85,37],[100,97,100,42],[100,100,100,42]],
  },
  {
    name: "Low Strike hits the injured MC for 513 wind and 840 fire damage",
    // Force the inferred half damage only on the T2 water hit. No proc rate is inferred.
    halfDamageTurn: 2,
    turns: [
      [2,1270827,2608285,1,1, [[2,1,1026,2068]]],
      [10,1272597,2608960,2,1, [[0,2,988,439]]],
      [9,1270741,3282938,3,3, [[1,2,1041,1500]]],
      [11,1273216,3155009,0,3, [
        [0,4,958,513],[3,4,1005,760],[1,4,1007,871],[0,1,1047,840],[2,1,1006,1217],
        [2,1,950,1149],[3,5,1017,769],[3,3,974,474],[1,4,955,826],[3,5,996,753],
      ]],
    ],
    modes: [1,1,2,2], hp: [26362,8368,6499,7758],
    charge: [[58,50,62,30],[87,60,87,30],[100,100,100,30],[100,100,100,45]],
  },
];

for (const run of spartanControls) {
  test("Spartan without Taking Chances II: " + run.name, () => {
    const used = neutralSpartanSetup();
    let state = createInitialBattleState(used);
    for (const [i, row] of run.turns.entries()) {
      state = replayNeutralTurn(used, state, row, { undauntableChance: run.halfDamageTurn === i + 1 ? 100 : 0 });
      assert.equal(state.enemy.modeBar.mode, run.modes[i], "T" + (i + 1));
      assert.deepEqual(state.party.map(p => p.charge), run.charge[i], "T" + (i + 1));
    }
    assert.deepEqual(state.party.map(p => p.hp), run.hp);
  });
}

test("Spartan without Taking Chances II: T3 OD, T4 Low Strike hits only allies, T5 MC dodges in break", () => {
  const used = neutralSpartanSetup();
  let state = createInitialBattleState(used);
  // 2026-12-28. SA/SA for Anila delays OD by one turn compared with the DA/TA run.
  const turns = [
    [4,1271731,2627141,1,1, [[1,2,1047,1508]]],
    [9,1270637,2656552,2,1, [[0,3,993,567]]],
    [9,1269693,3283162,3,3, [[2,5,1042,1400]]],
    [12,1270726,2606021,0,1, [
      [2,4,984,794],[2,4,1020,823],[2,2,1024,826],[1,4,953,824],[3,4,972,735],
      [1,4,972,840],[3,4,1047,791],[1,5,1018,880],[3,5,992,750],[3,4,1041,787],
    ]],
  ];
  const charge = [[58,57,55,30],[88,67,80,30],[100,100,100,30],[100,100,100,46]];
  for (const [i, row] of turns.entries()) {
    state = replayNeutralTurn(used, state, row);
    assert.equal(state.enemy.modeBar.mode, [1,1,2,2][i]);
    assert.deepEqual(state.party.map(p => p.charge), charge[i]);
  }
  assert.deepEqual(state.party.map(p => p.hp), [27587,7513,7090,7451]);
  const turn = calculateBattleTurn(buildBattleTurnRequest(used, state, "normal", {
    secondsPerTurn: 11, characters: { 1: { rates: exampleRates(3) } }, reactionSettings: { target: "0" },
  }), () => 0.5);
  // miss=4 on the water hit. Force a dodge; the damage roll is unobservable.
  const draws = [1.5 / 6, 0.5, 0.029];
  const after = applyGeneratedTurn(state, turn, [
    ...turn.events.filter(e => e.kind === "effect"),
    { kind: "damage", actorPosition: 0, damage: 1273532 },
    { kind: "damage", actorPosition: 2, damage: 3200084 },
  ], { rollEnemyAttack: true, random: () => draws.shift() });
  assert.equal(draws.length, 0);
  assert.equal(after.enemy.modeBar.mode, 3);
  assert.equal(after.actionState.enemyCt.current, 0);
  assert.ok(after.events.some(e => e.turn === 5 && e.note === "通常攻撃を回避"));
  assert.deepEqual(after.party.map(p => p.hp), state.party.map(p => p.hp));
  assert.deepEqual(after.party.map(p => p.charge), charge[3]);
});

test("Spartan without Taking Chances II: T4 breaks at full CT and T11 ranged attack hits all four", () => {
  const used = neutralSpartanSetup();
  let state = createInitialBattleState(used);
  // 2026-12-28: seconds, MC / ally damage, CT, Anila swings, [slot, element, roll, damage].
  const turns = [
    [4,1274244,2817162,1,2, [[3,5,1038,1307]]],
    [10,1271873,3181256,2,3, [[1,1,962,2078]]],
    [11,1270628,2753715,3,1, [[3,1,971,1834]]],
    [9,1270776,2676118,3,1, [[0,1,1003,1335]]],
    [11,1270275,2638835,3,1, [[3,3,962,779]]],
    [9,1272248,2762406,3,1, [[2,3,978,845]]],
    [9,1270821,3142056,3,3, [[2,1,954,1923]]],
    [10,1269932,2778981,3,2, [[3,4,997,1255]]],
    [10,1272229,2743321,3,1, [[3,3,956,774]]],
    [9,1273840,2571174,3,1, [[3,4,958,1206]]],
    [10,1275106,2593711,0,1, [[0,5,1014,1826],[1,5,1047,3016],[2,5,963,2588],[3,5,982,2473]]],
    [12,1272846,2769365,1,1, [[2,6,1012,1360]]],
    [9,1270845,3115852,2,3, [[3,5,993,1250]]],
  ];
  const modes = [1,2,2,3,3,3,3,3,3,3,1,1,2];
  const hp = state.party.map(p => p.hp);
  const narmayaCharge = [37,37,46,46,50,50,50,56,60,66,78,78,84];
  for (const [i, row] of turns.entries()) {
    state = replayNeutralTurn(used, state, row);
    assert.equal(state.enemy.modeBar.mode, modes[i], "T" + (i + 1));
    for (const [slot,,,damage] of row[5]) hp[slot] = Math.max(0, hp[slot] - damage);
    assert.deepEqual(state.party.map(p => p.hp), hp, "T" + (i + 1));
    assert.deepEqual(state.party.map(p => p.charge), [
      [58,86][i] ?? 100, i === 0 ? 62 : 100, [55,80][i] ?? 100, narmayaCharge[i],
    ], "T" + (i + 1));
  }
  assert.deepEqual(state.party.map(p => p.hp), [24993,6471,4217,0]);
});

test("Bishop vs neutral Used Lignoid: 17 turns, both specials and charge before knockout", () => {
  const used = neutralUsedLignoid();
  Object.assign(used.request.deckConfig.protagonist, {
    jobId: "120201", jobNameHint: "ビショップ", masterLevel: 1, perfectionProofLevel: 0,
    attackOverride: 28627, hpOverride: 5314,
  });
  used.request.modifiers.protagonistDefensePercent = 25 + 13 + 5;
  used.protagonistMaxHp = 10416;
  let state = createInitialBattleState(used);
  // 2026-12-28. Seconds, outgoing MC / ally totals, CT, Anila swings, then
  // [target, element, reconstructed roll in thousandths, observed damage] per hit.
  const turns = [
    [5,1226503,2588416,1,1, [[0,4,980,1343]]],
    [10,1225187,2608000,2,1, [[1,1,971,2331]]],
    [9,1226300,3220824,3,3, [[0,5,1020,1413]]],
    [11,1225467,2621174,0,1, [
      [2,2,993,890],[0,4,1038,863],[2,3,966,557],[1,2,1016,976],[3,1,1036,1305],
      [1,2,1022,982],[0,5,1044,868],[3,6,991,832],[1,3,992,613],[0,3,993,531],
    ]],
    [10,1228685,2566994,0,1, [[1,1,1000,2400]]],
    [10,1224653,2866657,0,2, [[1,3,1014,1044]]],
    [10,1224249,3145023,0,3, [[2,1,1038,2324]]],
    [9,1226109,2564088,0,1, [[0,4,955,1336]]],
    [9,1223504,2681766,0,1, [[3,2,996,1394]]],
    [9,1225383,2537865,0,1, [[1,3,961,989]]],
    [9,1227227,2608927,0,1, [[3,2,1012,1416]]],
    [9,1225551,2685927,1,1, [[1,1,967,2321]]],
    [10,841231,1636273,2,0, [[3,6,980,1371]]],
    [8,839454,1676971,3,0, [[2,4,1021,1524]]],
    [8,842933,1811143,0,0, [[0,2,986,2759],[2,2,954,2848],[3,2,1017,2845]]],
    [12,470730,683337,1,0, [[0,2,1019,1411]]],
    [7,0,665360,2,0, [[2,4,1004,1499]]],
  ];
  for (const row of turns) {
    const turn = state.turn;
    state = replayNeutralTurn(used, state, row);
    if (turn === 1) assert.equal(state.party[0].charge, 63);
    if (turn === 14) assert.deepEqual([state.party[3].hp, state.party[3].charge], [2373,69]);
    if (turn === 15) assert.deepEqual([state.party[3].hp, state.party[3].charge], [0,86]);
  }
  assert.deepEqual(state.party.map(p => p.hp), [0,0,0,0]);
});

test("Doctor, Elysian and dodge LB follow selected jobs, current HP and explicit overrides", () => {
  const used = neutralUsedLignoid();
  const pc = used.request.deckConfig.protagonist;
  const preview = (hp, od = true) => calculateNormalAttackFromRequest({
    ...used.request, protagonistCurrentHpPercent: hp, battleEffects: { enemyInOverdrive: od },
  }).result.incomingDamage;
  assert.equal(preview(100).nominalDamage, 878);
  assert.equal(preview(99.99).nominalDamage, 891);
  assert.equal(preview(100, false).nominalDamage, 887);
  const initial = createInitialBattleState(used);
  assert.equal(mcTurn(used, initial).incomingAttack.dodge, 3);
  pc.otherLimitBonusLevels = { "59": 3 };
  assert.equal(mcTurn(used, initial).incomingAttack.dodge, 6);
  assert.equal(mcTurn(used, initial, { dodge: { 0: 0 } }).incomingAttack.dodge, 0);
  assert.throws(() => mcTurn(used, initial, { undauntableChance: 101 }));
  used.request.enemy.hasModeGauge = false;
  assert.equal(preview(100).nominalDamage, 887);
  delete used.request.enemy.hasModeGauge;
  pc.completedJobIds = [];
  assert.equal(preview(100).nominalDamage, 900);
  assert.equal(mcTurn(used, initial).incomingAttack.dodge, 3);
  pc.jobId = "110001";
  assert.equal(mcTurn(used, initial, { undauntableChance: 100 }).incomingAttack.undauntableChance, undefined);
});

test("Spartan trial: one Undauntable result per low strike, individual dodges and damage rolls", () => {
  const used = neutralUsedLignoid();
  const initial = createInitialBattleState(used);
  const attack = mcTurn(used, initial);
  assert.equal(attack.incomingAttack.undauntableChance, 15);
  const draws = [(5 - 0.5) / 6, 5.5 / 101, 0.03, 0.15];
  const after = applyGeneratedTurn(initial, attack, [{ kind: "damage", actorPosition: 1, damage: 8_000_000 }],
    { rollEnemyAttack: true, random: () => draws.shift() });
  assert.equal(after.party[0].maxHp - after.party[0].hp, 839);
  assert.match(after.events.find(e => e.kind === "enemy-damage").note, /HP最大時防御UP・ランパート10%軽減・OD軽減1%/);
  after.actionState.enemyCt.current = 3;
  // The wind trial grouped all reduced hits in the same special. Force both outcomes
  // here on the neutral dummy to check that the result survives element changes.
  const special = mcTurn(used, after, { undauntableChance: 50 });
  for (const [roll,half] of [[.4999,true],[.5,false]]) {
    draws.push(0.029, 0.5, 0.05, 82.5 / 101, roll);
    for (let i = 0; i < 8; i++) draws.push(0.5, 0.75, 0.5);
    const next = applyGeneratedTurn(after, special, [], { rollEnemyAttack: true, random: () => {
      assert.ok(draws.length,"unexpected extra draw");
      return draws.shift();
    } });
    assert.equal(draws.length, 0);
    const events = next.events.filter(e => e.turn === special.turn && e.note?.includes("下段攻撃")).reverse();
    assert.match(events[0].note, /回避/);
    assert.equal(events[1].amount,half ? 414 : 828);
    assert.deepEqual(events.slice(2).map(e=>e.amount),Array(8).fill(half ? 268 : 535));
    assert.equal(events.filter(e => e.note.includes("窮地への抗拒")).length,half ? 9 : 0);
  }
});

test("Spartan trial: provisional 15% cut chance, override and simulation mode boundaries", () => {
  const used = neutralUsedLignoid();
  const state = createInitialBattleState(used);
  for (const [mode,chance,roll,expected] of [
    ["normal",undefined,.14999,501], ["normal",undefined,.15,1001],
    ["upside",undefined,0,501], ["downside",undefined,0,1001],
    ["upside",0,0,1001], ["downside",100,0,501],
  ]) {
    const turn = mcTurn(used,state,{undauntableChance:chance,dodge:{0:0}},mode);
    const result = applyGeneratedTurn(state,turn,[],{enemyAttack:{damage:1001},random:()=>roll});
    assert.equal(result.events.find(e=>e.kind==="enemy-damage").amount,expected);
  }
});

test("Spartan trial: a triple attack shares one cut roll and the next turn rolls again", () => {
  const used = neutralUsedLignoid();
  used.request.enemy.elementCode = "4";
  let state = createInitialBattleState(used);
  for (const half of [true, false]) {
    const attack = mcTurn(used, state, { undauntableChance: 50, enemyTA: 100, dodge: { 0: 0 } });
    let count = 0;
    state = applyGeneratedTurn(state, attack, [], {
      rollEnemyAttack: true, random: () => { count++; return half ? .4999 : .5; },
    });
    const hits = state.events.filter(e => e.turn === attack.turn && e.kind === "enemy-damage");
    assert.equal(hits.length, 3);
    assert.deepEqual(hits.map(e => e.note.includes("窮地への抗拒")), [half, half, half]);
    assert.equal(count, 4); // three damage rolls, one cut roll
  }
});

test("a shield preserves Doctor until HP actually drops in the middle of a special", () => {
  const used = neutralUsedLignoid();
  const initial = createInitialBattleState(used);
  const state = applyGeneratedTurn(initial, mcTurn(used, initial), []);
  state.actionState.enemyCt.current = 3;
  state.enemy.modeBar.mode = 2;
  state.enemy.modeBar.points = 7150000;
  state.party[0].shield = { amount: 527, expiresOnTurn: 4 };
  const next = applyGeneratedTurn(state, mcTurn(used, state), [], { rollEnemyAttack: true, random: () => 0.5 });
  const hits = next.events.filter(e => e.kind === "enemy-damage").reverse();
  assert.deepEqual(hits.map(e => e.amount), [0, 527, ...Array(8).fill(535)]);
  assert.doesNotMatch(hits[0].note, /被弾ゲージ/);
  const dodged = applyGeneratedTurn(state, mcTurn(used, state, { dodge: { 0: 100 }, undauntableChance: 100 }),
    [], { rollEnemyAttack: true, random: () => assert.fail("guaranteed dodge") });
  assert.equal(dodged.party[0].shield.amount, 527);
  assert.equal(dodged.events.filter(e => e.note?.includes("・回避")).length, 10);
});

test("neutral Used Lignoid resolves affinity, crest reductions and charge separately per hit", () => {
  const used = neutralUsedLignoid();
  let state = createInitialBattleState(used);
  function attack(slot, swings, rolls) {
    const request = buildBattleTurnRequest(used, state, "normal", {
      ...settings, characters: { 1: { rates: exampleRates(swings) } }, reactionSettings: { target: String(slot), undauntableChance: 0 },
    });
    const turn = calculateBattleTurn(request, () => 0.5);
    const randoms = rolls.flatMap(([element, roll]) => [(element - 0.5) / 6, (roll - 949.5) / 101]);
    state = applyGeneratedTurn(state, turn, turn.events.filter(e => e.kind === "effect"),
      { rollEnemyAttack: true, random: () => randoms.shift() });
    assert.equal(randoms.length, 0);
    return state.events.filter(e => e.turn === turn.turn && e.kind === "enemy-damage").reverse();
  }
  // Reconstructed rolls, 2026-12-28. T1 wind, T2 fire, then the MC's T20 earth hit.
  assert.equal(attack(2, 2, [[4,1039]])[0].amount, 1396);
  assert.equal(state.party[2].charge, 61);
  assert.equal(attack(1, 1, [[1,1050]])[0].amount, 2268);
  assert.equal(state.party[1].charge, 84);
  assert.equal(attack(0, 3, [[3,1042]])[0].amount, 595);
  state.enemy.modeBar.mode = 2;
  state.enemy.modeBar.points = 7150000;
  // Isolate Narmaya's two observed hits from T4. The other eight are synthetic.
  const hits = attack(3, 1, [[1,1032],[5,1017], ...Array(8).fill([3,1000])]);
  assert.deepEqual(hits.map(h => h.amount), [1170,769, ...Array(8).fill(486)]);
  assert.match(hits[0].note, /火属性・ランパート10%軽減・被弾ゲージ\+7%/);
  assert.match(hits[1].note, /光属性・ランパート10%軽減・被弾ゲージ\+5%/);
  assert.equal(state.party[3].charge, 42 + 8 * 3);
});

test("neutral Used Lignoid compares actual post-reduction damage without drawing random elements", () => {
  const used = neutralUsedLignoid();
  for (const [mode, element, expected] of [["upside", "土", 880], ["downside", "火", 2268]]) {
    const initial = createInitialBattleState(used);
    const turn = calculateBattleTurn(buildBattleTurnRequest(used, initial, mode, {
      ...settings, reactionSettings: { target: "1" },
    }));
    const state = applyGeneratedTurn(initial, turn, [], { rollEnemyAttack: true, random: () => assert.fail("unexpected draw") });
    const hit = state.events.find(e => e.kind === "enemy-damage");
    assert.ok(hit.note.includes(element + "属性"));
    assert.equal(hit.amount, expected);
  }
});

test("incoming charge rounds before and after modifiers, and a fully absorbed hit grants none", () => {
  assert.equal(chargeFromDamage(0, 10000, 20), 0);
  assert.equal(chargeFromDamage(200, 10000, 0), 1);
  assert.equal(chargeFromDamage(201, 10000, 0), 2);
  assert.equal(chargeFromDamage(550, 25967, -35), 2);
  assert.equal(chargeFromDamage(884, 9111, -35), 4);
  assert.equal(chargeFromDamage(1000, 10000, -200), 0);
});

test("Long-Range Attack respects individual barriers and complete dodge before awarding charge", () => {
  const used = structuredClone(setup);
  used.request.enemy.name = "ユーズド・木人";
  const initial = createInitialBattleState(used);
  const request = buildBattleTurnRequest(used, initial, "downside", settings);
  const state = applyGeneratedTurn(initial, calculateBattleTurn(request), []);
  state.actionState.enemyCt.current = 3;
  state.party[0].shield = { amount: 1500, expiresOnTurn: 4 };
  state.party[1].shield = { amount: 1000, expiresOnTurn: 4 };
  state.actionState.allyBuffs ??= {};
  state.actionState.allyBuffs[2] = { "1405_21": { count: 1, expiresOnTurn: 4 } };
  const turn = calculateBattleTurn(buildBattleTurnRequest(used, state, "downside", settings));
  const next = applyGeneratedTurn(state, turn, [], { rollEnemyAttack: true });
  assert.equal(next.party[0].hp, state.party[0].hp);
  assert.equal(next.party[0].charge, state.party[0].charge);
  assert.equal(next.party[1].hp, state.party[1].hp - 945);
  assert.equal(next.party[1].charge, state.party[1].charge + 5);
  assert.equal(next.party[2].hp, state.party[2].hp);
  assert.equal(next.party[2].charge, state.party[2].charge);
  assert.equal(next.actionState.allyBuffs?.[2]?.["1405_21"], undefined);
  assert.equal(next.party[3].charge, state.party[3].charge + 10);
});

test("Used Lignoid keeps CT without a mode bar and cannot be forced into break when disabled", () => {
  const used = structuredClone(setup);
  used.request.enemy.name = "ユーズド・木人";
  used.request.enemy.hasModeGauge = false;
  let state = createInitialBattleState(used);
  for (const current of [1,2,3,0]) {
    const request = buildBattleTurnRequest(used, state, "downside", { ...settings, enemyInBreak: true });
    const turn = calculateBattleTurn(request);
    state = applyGeneratedTurn(state, turn, [{ kind: "damage", actorPosition: 0, damage: 9000000 }]);
    assert.equal(state.enemy.modeBar, undefined);
    assert.equal(state.actionState.enemyCt.current, current);
  }
});

test("Old Lignoid: per-actor gauge percentages and phase boundaries from the first four turns", () => {
  let state = createInitialBattleState(setup);
  // Aggregated damage per actor, including split hits and echoes (2026-12-28).
  const rows = [
    [[1326533,757212,1881479,643904], [16,26,50,58], 1],
    [[1324453,186586,1911649,675266], [74,76,100,100], 2],
    [[1324722,819000,1937403,725833], [79,68,41,31], 2],
    [[1326037,375940,1913301,681565], [11,6,0,0], 3],
  ];
  for (const [amounts, expected, mode] of rows) {
    const bar = structuredClone(state.enemy.modeBar);
    const start = bar.mode;
    amounts.forEach((amount, slot) => {
      addModeDamage(bar, amount, slot);
      assert.equal(modePercent(bar), expected[slot]);
      assert.equal(bar.mode, start);
    });
    state = step(state, amounts);
    assert.equal(state.enemy.modeBar.mode, mode);
    assert.equal(!!effects(state)?.enemyInOverdrive, mode === 2);
    assert.equal(!!effects(state)?.enemyInBreak, mode === 3);
  }
  assert.equal(state.enemy.modeBar.remainingSeconds, 60);
  assert.equal(state.events.filter(e => e.note?.includes(" → ")).length, 2);
  const afterCast = step(state, [9_000_000], 30, false);
  assert.equal(afterCast.enemy.modeBar.remainingSeconds, 60);
  const waiting = step(afterCast, [9_000_000], 59);
  assert.equal(waiting.enemy.modeBar.remainingSeconds, 1);
  const save = serializeBattleSession(setup, waiting, [state], settings, "downside");
  const restored = restoreBattleSession(save, setup, createInitialBattleState(setup));
  assert.equal(restored.history[0].enemy.modeBar.remainingSeconds, 60);
  assert.equal(restored.state.enemy.modeBar.remainingSeconds, 1);
  const invalid = JSON.parse(save);
  invalid.state.enemy.modeBar.remainingSeconds = -1;
  assert.throws(() => restoreBattleSession(JSON.stringify(invalid), setup, createInitialBattleState(setup)), /戦闘状態/);
  const normal = step(restored.state, [8_000_000], 1);
  assert.equal(normal.enemy.modeBar.mode, 1);
  assert.equal(modePercent(normal.enemy.modeBar), 0);
  assert.equal(step(normal, [0,78000]).enemy.modeBar.points, 78000);
});

test("charge attacks and chain burst advance the same gauge with the initiating actor's suppression", () => {
  const state = createInitialBattleState(setup);
  const packets = [
    { actorPosition: 0, kind: "charge-attack", damage: 762387 },
    { actorPosition: 1, kind: "charge-attack", damage: 429001 },
    { actorPosition: 3, kind: "charge-attack", damage: 1508934 },
    { actorPosition: 0, kind: "chain-burst", damage: 1375603 },
  ];
  const next = applyGeneratedTurn(state, { endState: { turn: 2 }, advancesTurn: true, warnings: [] }, packets);
  assert.equal(modePercent(next.enemy.modeBar), 51);
});

test("display rounding does not trigger mode changes, excess damage never carries over", () => {
  const bar = initialModeBar(setup.request.enemy);
  addModeDamage(bar, 7799999, 0);
  finishModePhase(bar, 15);
  assert.equal(modePercent(bar), 100);
  assert.equal(bar.mode, 1);
  addModeDamage(bar, 1, 0);
  finishModePhase(bar, 0);
  assert.equal(bar.mode, 2);
  assert.equal(modePercent(bar), 100);
  addModeDamage(bar, 7149999, 1);
  finishModePhase(bar, 15);
  assert.equal(modePercent(bar), 0);
  assert.equal(bar.mode, 2);
  addModeDamage(bar, 10000000, 1);
  finishModePhase(bar, 15);
  assert.equal(bar.mode, 3);
  assert.equal(bar.remainingSeconds, 60);
});

test("ability can enter OD immediately, an explicit override only affects the damage conditions", () => {
  const state = step(createInitialBattleState(setup), [0,0,8000000], 15, false);
  assert.equal(state.turn, 1);
  assert.equal(effects(state).enemyInOverdrive, true);
  assert.equal(!!effects(state, { enemyInOverdrive: false })?.enemyInOverdrive, false);
  assert.equal(effects(state).enemyInOverdrive, true);
  addModeDamage(state.enemy.modeBar, 1000000, 1, 20);
  assert.equal(state.enemy.modeBar.points, 5950000);
});

test("explicitly absent and unknown gauges never inherit Old Lignoid transitions", () => {
  const noBar = structuredClone(setup);
  noBar.request.enemy.hasModeGauge = false;
  const state = step(createInitialBattleState(noBar), [10000000]);
  assert.equal(state.enemy.modeBar, undefined);
  assert.equal(state.enemy.hasModeGauge, false);
  assert.equal(!!effects(state, { enemyInOverdrive: true })?.enemyInOverdrive, false);
  noBar.request.enemy = { ...noBar.request.enemy, name: "未調査", hasModeGauge: undefined };
  const unknown = step(createInitialBattleState(noBar), [10000000]);
  assert.equal(unknown.enemy.modeBar, undefined);
  assert.equal(unknown.enemy.hasModeGauge, undefined);
  assert.equal(effects(unknown, { enemyInOverdrive: true }).enemyInOverdrive, true);
});

test("ally LB hostility, dodge, reflection and mode cut apply to their own target only", () => {
  const used = neutralUsedLignoid();
  const member = used.request.deckConfig.characters[0];
  member.limitBonuses = { extraLevels: { 敵対心UP: [3], 回避: [3], 反射: [3], モードゲージ減少量: [3] } };
  const state = createInitialBattleState(used);
  const attack = mcTurn(used, state, { target: "1" });
  const expected = attack.incomingAttack.probabilities.find(p => p.slot === 1);
  assert.equal(expected.percent, 40);
  assert.equal(attack.incomingAttack.lbDodge, 3);
  assert.equal(attack.incomingAttack.lbReflect, 5);
  assert.equal(mcTurn(used, state, { target: "1", dodge: { 1: 0 } }).incomingAttack.lbDodge, undefined);
  assert.equal(mcTurn(used, state).incomingAttack.lbReflect, undefined);
  const normal = applyGeneratedTurn(state, attack, [{ kind: "damage", actorPosition: 1, damage: 1000 }], {
    enemyAttack: { damage: 1000 }, random: (() => { const draws = [.5, .01]; return () => draws.shift() ?? .5; })(),
  });
  assert.ok(normal.events.some(e => e.note?.includes("LB・反射") && e.amount === 990));
  assert.equal(normal.enemy.modeBar.points, 1000);
  state.enemy.modeBar.mode = 2;
  state.enemy.modeBar.points = 10000;
  const after = applyGeneratedTurn(state, attack, [{ kind: "damage", actorPosition: 1, damage: 1000 }]);
  assert.equal(after.enemy.modeBar.points, 8900);
  after.actionState.enemyCt.current = 3;
  const special = mcTurn(used, after, { target: "1" });
  const next = applyGeneratedTurn(after, special, [], { rollEnemyAttack: true, random: () => .01 });
  assert.equal(next.events.filter(e => e.note?.includes("LB回避")).length, 1);
  assert.equal(next.party[1].hp, state.party[1].hp);
});
