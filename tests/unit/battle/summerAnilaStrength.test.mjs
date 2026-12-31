import assert from "node:assert/strict";
import test from "node:test";
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { createInitialBattleState, applyGeneratedTurn } from "../../../packages/battle/battleState.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { battleActionStateSchema } from "../../../packages/battle/battleActionGenerator.ts";
import { countActiveBuffs, expireAllyBuffs, grantSummerStrength, rhomphaiaEffects, rhomphaiaStatuses } from "../../../packages/battle/weaponBuffs.ts";
import { bodyDamageForMultiplier } from "../../../packages/battle/battleHitDamage.ts";

// 2026-12-30, neutral Used Lignoid. Anila's 54 attack turns before KO.
// [current HP, mode before attack, [body, ...echoes] per swing, optional mode before skill 1, six elements].
// T49 changes from OD to break between the two actions.
const observed = [
  [11565,1,[[135122,67490,67004],[131738,67210,67085],[133798,67659,67387]],1,[134780,134941,135021,149111,134981,135221]], // T1
  [11565,2,[[140655,67602]]], // T2
  [11565,2,[[153450,69086]]], // T3
  [11565,3,[[119074,65890],[117573,65843]]], // T4
  [11565,3,[[116418,66057]]], // T5
  [11565,3,[[144405,68399]]], // T6
  [11565,3,[[137035,67151,67600],[130193,67284,67652],[130561,67585,67357]],3,[137522,137745,140193,162920,136676,139703]], // T7
  [11565,1,[[134092,67541]]], // T8
  [11565,2,[[148846,68867]]], // T9
  [11565,2,[[120936,66318],[118390,66069]]], // T10
  [11565,3,[[125556,66272,66423],[121970,66121,66373],[121782,66102,66467]]], // T11
  [11565,3,[[140152,68113],[139007,68293]]], // T12
  [11565,3,[[130046,67497,67438],[135490,67019,67210],[129972,67563,67652]],3,[138679,138412,136988,159941,137077,138101]], // T13
  [11565,3,[[128276,66989]]], // T14
  [11565,1,[[144808,68753]]], // T15
  [11565,1,[[120964,66039]]], // T16
  [11565,2,[[124210,66335]]], // T17
  [11565,3,[[142524,67949]]], // T18
  [11565,3,[[127398,66618,67043],[130234,66827,66537],[125305,66469,66928]],3,[135146,134533,136086,160167,136249,134615]], // T19
  [10455,3,[[124893,66603,66429],[125898,66589,66690],[125898,66790,66670]]], // T20
  [10455,3,[[151248,69428,69286],[152101,69608,69807],[150299,69798,69210]]], // T21
  [10455,3,[[120431,66323]]], // T22
  [8899,1,[[123958,66451,66260],[121808,66137,65910],[124327,65861,66229]]], // T23
  [8899,1,[[132283,67155]]], // T24
  [7597,2,[[126662,67078,67154],[125767,67017,66948],[125905,66631,67120]],2,[136586,135088,136004,158921,136295,136254]], // T25
  [6500,3,[[131695,67148]]], // T26
  [6500,3,[[153848,69587,68759],[149891,69375,69550],[148235,69568,68768]]], // T27
  [6500,3,[[121615,65848],[120773,66245]]], // T28
  [6500,3,[[116112,65699]]], // T29
  [6500,3,[[130650,67344],[134738,67194]]], // T30
  [6500,1,[[132828,67141,67035],[128510,66844,66886],[131271,67049,66836]],1,[134782,138165,137137,162070,137950,135467]], // T31
  [6500,2,[[131490,67728],[133348,67312]]], // T32
  [6500,3,[[155412,69384]]], // T33
  [5404,3,[[116147,65368]]], // T34
  [5404,3,[[113034,65603,65412],[116747,65669,65281],[115273,65341,65281]]], // T35
  [5404,3,[[140451,68122,67859],[137357,67596,67642],[140761,67465,67635]]], // T36
  [5404,3,[[127237,66667,66954],[131286,67212,67282],[130518,67142,67226]],3,[137691,137395,135917,158331,134692,134692]], // T37
  [5404,1,[[131705,67009]]], // T38
  [5404,1,[[144893,68314]]], // T39
  [5404,2,[[119872,65866]]], // T40
  [5404,3,[[121469,66093]]], // T41
  [5055,3,[[139805,67332],[135178,67841]]], // T42
  [5055,3,[[130968,66812,66701],[127503,66757,67110],[130137,66923,67166]],3,[136108,135228,134096,157959,136108,136863]], // T43
  [5055,3,[[126792,66564,66176],[122276,66176,66303],[121576,66157,66043]]], // T44
  [5055,3,[[140959,67889,68501],[141951,68004,68509],[139553,68393,68029]]], // T45
  [2810,1,[[117490,65574]]], // T46
  [2659,1,[[119553,65642,65514],[118915,65839,65734],[120596,65723,65561]]], // T47
  [2659,2,[[136589,67779],[135308,67206],[137871,67372]]], // T48
  [1582,3,[[121442,65961],[120205,65702],[121678,65938]],2,[129197,129384,130357,152118,130881,132191]], // T49
  [473,3,[[116259]]], // T50
  [473,3,[[140821]]], // T51
  [249,3,[[115464],[115124]]], // T52
  [249,3,[[114331]]], // T53
  [249,3,[[129222]]], // T54
];

function trialSetup() {
  // No start response in this recording. Reuse the prior neutral trial's setup.
  const { setup } = windExample("?example=rhomphaia-off");
  setup.protagonistMaxHp = 28154;
  setup.characterMaxHp = { 1: 11565, 2: 10933, 3: 10514 };
  const { enemy, modifiers, deckConfig } = setup.request;
  Object.assign(enemy, { name: "ユーズド・木人", elementCode: "7" });
  Object.assign(modifiers, { damageDealtPercent: 3.8, targetElementDamagePercent: 0, incomingElementalDamageReductionPercents: [] });
  deckConfig.protagonist.memorialItems.items["9015"].amountPercent = 3.8;
  deckConfig.protagonist.abilityIds = ["15", "41"];
  deckConfig.summons.push({ slot: 1, position: "grid", summonId: "2040021000", level: 150, uncapLevel: 4 });
  return setup;
}

const anila = abilityId => ({ kind: "wind-ability", characterSlot: 1, abilityId });
const rage = { kind: "weapon-ability", abilityId: "15" };

function candidates(c, pursuitPercent) {
  const options = pursuitPercent ? {
    pursuitPercent, finalRounding: "floor", attenuation: { ...c.bodyDamageAttenuation, beforePursuitRounding: "ceil" },
  } : {};
  const critical = c.criticalBodyDamage.criticalDamageBonusPercent + c.protagonistNormalAttackSupport.criticalDamageBonusPercent;
  return new Set(Array.from({ length: 101 }, (_, i) => bodyDamageForMultiplier(c, (950 + i) / 1000, critical, options)));
}

test("Summer Anila: current HP Strength and OD LB match 306 recorded hits", () => {
  const setup = trialSetup();
  let state = createInitialBattleState(setup);
  const matched = { body: 0, echo: 0, ability: 0 };
  for (const [index, [hp, mode, swings, skillMode, elements]] of observed.entries()) {
    const turn = index + 1;
    assert.equal(state.turn, turn);
    state.party[1].hp = hp;
    if (turn === 48) state.party[3].hp = 0; // Narmaya's critical echo ends after T47.
    // Replay only damage-relevant casts. The party triggered Rhomphaia's 40-hit condition every turn.
    const settings = { secondsPerTurn: 10, characters: { 1: { rates: exampleRates(swings.length) } },
      weaponSkillState: { targetHits: 40 } };
    function run(action) {
      const request = buildBattleTurnRequest(setup, state, "normal", settings, action);
      const generated = calculateBattleTurn(request, () => 0.5);
      state = applyGeneratedTurn(state, generated, generated.events.filter(e => e.kind === "effect"));
      return generated.events;
    }
    if (index % 5 === 0) run(rage);
    if (elements) {
      run(anila("222331"));
      state.enemy.modeBar.mode = skillMode;
      const hits = run(anila("222311")).filter(e => e.damage);
      assert.equal(hits.length, elements.length, "T" + turn);
      hits.forEach((hit, i) => {
        assert.ok(hit.damage.predictions.some(p => p.damage === elements[i]), `T${turn} ability hit ${i + 1}`);
        matched.ability++;
      });
    }
    state.enemy.modeBar.mode = mode;
    const attack = run().find(e => e.kind === "normal" && e.actorPosition === 1);
    assert.equal(attack.attackCount, swings.length, "T" + turn);
    const c = attack.calculation;
    const wind = c.protagonistNormalAttackSupport.wind;
    const pools = [candidates(c)];
    if (attack.attackCount === 3) pools.push(candidates(c, wind.tripleEcho));
    if (wind.criticalEcho) pools.push(candidates(c, wind.criticalEcho));
    for (const [j, swing] of swings.entries()) {
      assert.equal(swing.length, pools.length, "T" + turn);
      swing.forEach((value, i) => {
        assert.ok(pools[i].has(value), `T${turn} swing ${j + 1}, ${i ? "echo " + i : "body"}`);
        matched[i ? "echo" : "body"]++;
      });
    }
  }
  assert.deepEqual(matched, { body: 102, echo: 150, ability: 54 });
});

// 2026-12-30, neutral Used Lignoid. Recreate the relevant casts and observed
// charge gauges, mode and HP around the two consecutive uses of Summer Anila S2.
test("Summer Anila: self and party Strength add on T88–89 (21 hits) and expire separately", () => {
  const setup = trialSetup();
  let state = createInitialBattleState(setup);
  function run(action, charged = []) {
    for (const m of state.party) m.charge = charged.includes(m.slot) ? 100 : 0;
    const settings = { secondsPerTurn: 10, characters: { 1: { rates: exampleRates(3) } } };
    const request = buildBattleTurnRequest(setup, state, "normal", settings, action, !!charged.length);
    const generated = calculateBattleTurn(request, () => 0.5);
    state = applyGeneratedTurn(state, generated, generated.events.filter(e => e.kind === "effect"));
    return generated.events.find(e => e.kind === "normal" && e.actorPosition === 1)?.calculation;
  }
  function labels(slot = 1) {
    return rhomphaiaStatuses(state.actionState, slot, state.turn, state.party[slot].hp / state.party[slot].maxHp * 100)
      .filter(e => e.status === "1240").map(e => e.label).sort();
  }
  function check(c, echoes, swings) {
    const pools = [candidates(c), ...echoes.map(p => candidates(c, p))];
    for (const swing of swings) {
      assert.equal(swing.length, pools.length);
      swing.forEach((value, i) => assert.ok(pools[i].has(value), `T${state.turn - 1} hit ${value}`));
    }
  }
  state.party[1].hp = 5632;
  run(anila("222311")); // Wind defense DOWN was already active.
  state.turn = state.actionState.turn = 86;
  run(rage);
  run();
  run(anila("222331"));
  run(undefined, [1]);
  assert.equal(state.turn, 88);
  run(anila("222331"));
  state.actionState = battleActionStateSchema.parse(JSON.parse(JSON.stringify(state.actionState)));
  assert.deepEqual(labels(), ["ストレングス（全体）・攻撃19.74%UP あと3T", "ストレングス（自己）・攻撃19.74%UP あと2T"]);
  assert.deepEqual(labels(2), ["ストレングス（全体）・攻撃20%UP あと3T"]);
  state.enemy.modeBar.mode = 3;
  check(run(), [10, 10], [
    [139551, 67914, 68181], [140681, 68035, 67769], [137373, 68415, 67842],
  ]);
  state.party[1].hp = 3974;
  assert.deepEqual(labels(), ["ストレングス（全体）・攻撃16.87%UP あと2T", "ストレングス（自己）・攻撃16.87%UP あと1T"]);
  state.actionState.assassin.fullTurn = [0, 1, 2, 3];
  state.enemy.modeBar.mode = 3;
  check(run(undefined, [0, 2]), [15, 10, 10], [
    [197520, 106784, 100631, 100752], [198285, 106390, 100839, 101233], [204301, 106292, 100959, 101091],
  ]);
  assert.equal(state.turn, 90);
  assert.deepEqual(labels(), ["ストレングス（全体）・攻撃16.87%UP あと1T"]);
  run();
  assert.deepEqual(labels(), []);
});

test("Strength refreshes only the same frame, including when loading legacy 1240 saves", () => {
  const state = { allyBuffs: { 1: { "1240": { count: 1, expiresOnTurn: 4 } } } };
  const count = turn => countActiveBuffs(state, { slot: 1 }, turn);
  assert.deepEqual(rhomphaiaEffects(state, 1, 1), { summerStrength: true });
  grantSummerStrength(state, [0, 1], "party", 2);
  assert.equal(count(2), 2);
  grantSummerStrength(state, [1], "single", 3);
  assert.equal(count(3), 2);
  assert.deepEqual(rhomphaiaEffects(state, 1, 4), { summerStrength: true, summerPartyStrength: true });
  expireAllyBuffs(state, 5);
  assert.equal(count(5), 1);
  assert.deepEqual(rhomphaiaEffects(state, 1, 5), { summerStrength: true });
  expireAllyBuffs(state, 6);
  assert.equal(count(6), 0);

  const legacyParty = { allyBuffs: { 0: { "1240": { count: 1, expiresOnTurn: 4 } },
    1: { "1240": { count: 1, expiresOnTurn: 4 } } } };
  grantSummerStrength(legacyParty, [0, 1], "party", 2);
  for (const slot of [0, 1]) {
    assert.deepEqual(rhomphaiaEffects(legacyParty, slot, 2), { summerPartyStrength: true });
    assert.equal(countActiveBuffs(legacyParty, { slot }, 2), 1);
  }
});
