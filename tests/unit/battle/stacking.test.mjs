import assert from "node:assert/strict";
import { test } from "node:test";
import { applyGeneratedTurn, createInitialBattleState } from "../../../packages/battle/battleState.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { countActiveBuffs, mitigateHit } from "../../../packages/battle/weaponBuffs.ts";
import { applyStats, grantStats, statBuffsSchema } from "../../../packages/battle/statBuffs.ts";
import { calculateNormalAttackFromRequest } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";

const job = abilityId => ({ kind: "weapon-ability", abilityId });
const phalanx = job("class4-spartan:fixed:1");
const athena = { kind: "summon", slot: "deck:grid:1" };

function trial(second = "1000", masterLevel = 30, protagonist = {}, oldLignoid = false) {
  const { setup } = windExample("?example=rhomphaia-off");
  Object.assign(setup.request.enemy, { name: oldLignoid ? "オールド・木人" : "ユーズド・木人", elementCode: "7", attack: oldLignoid ? 0 : 2000 });
  // The example targets Earth. A neutral Lignoid resolves the crest separately on each hit.
  setup.request.modifiers.incomingElementalDamageReductionPercents = [];
  Object.assign(setup.request.deckConfig.protagonist, { abilityIds: Array.isArray(second) ? second : ["1600", second], masterLevel, ...protagonist });
  setup.request.deckConfig.summons.push({ slot: 1, position: "grid", summonId: "2040021000", level: 150, uncapLevel: 4 });
  let state = createInitialBattleState(setup);
  function step(action, options = {}) {
    const request = buildBattleTurnRequest(setup, state, "normal", {
      secondsPerTurn: 15, characters: { 1: { rates: exampleRates(1) } }, weaponSkillState: options.weaponSkillState,
      reactionSettings: { target: "0", dodge: { 0: 0 }, ...options.reactionSettings }, debuffSettings: options.debuffSettings,
    }, action);
    const result = calculateBattleTurn(request, options.random ?? (() => 0.5));
    state = applyGeneratedTurn(state, result, result.events.filter(e => e.kind === "effect"), {
      rollEnemyAttack: true, fixedMode: options.fixedMode, random: options.hitRandom ?? (() => 0.5),
    });
    return result.events.filter(e => e.kind === "normal").map(e => e.calculation);
  }
  return { step, get state() { return state; } };
}

const stage = (m, name) => m.baseDamage.stages.find(s => s.stage === name)?.totalPercent ?? 0;
const attack = m => stage(m, "normal-weapon-skill");

test("Rage uses only the stronger party buff; a weaker recast does not extend it", () => {
  const baseline = trial().step().map(attack);
  for (const [first, second, expiry] of [["15", "11", 4], ["11", "15", 5]]) {
    const b = trial([first, second]);
    b.step(job(first));
    b.step();
    b.step(job(second));
    const rows = b.state.actionState.statBuffs;
    assert.equal(rows.length, 4);
    assert.ok(rows.every(r => r.amount === 30 && r.expiresOnTurn === expiry));
    while (b.state.turn < expiry) assert.deepEqual(b.step().map(attack), baseline.map(n => n + 30));
    assert.deepEqual(b.step().map(attack), baseline);
  }
});

test("Rage stacks additively with Taking Chances II only for MC, Phalanx multiplies for one turn", () => {
  const baseline = trial().step();
  const b = trial(["15", "41"]);
  b.step(job("41"));
  b.step(job("15"));
  assert.equal(countActiveBuffs(b.state.actionState, { slot: 0 }, 1), 2);
  b.step(phalanx);
  const hits = b.step();
  assert.deepEqual(hits.map(attack), baseline.map((m, i) => attack(m) + (i ? 30 : 90)));
  assert.equal(hits[0].incomingDamage.defensePercent, baseline[0].incomingDamage.defensePercent - 20 + 30);
  assert.deepEqual(hits.map(m => stage(m, "unique-attack-buff")), [10, 0, 0, 0]);
  assert.equal(stage(b.step()[0], "unique-attack-buff"), 0);
});

test("Old Lignoid: 1077 switches Summer Anila support only for MC until Taking Chances II expires", () => {
  const nominal = m => m.bodyDamageDistribution.preparedNominalDamage;
  const old = ids => trial(ids, 30, {}, true);
  const base = nominal(old(["15", "41"]).step()[0]);
  // Compare ratios before the 40,000 flat damage. The capture does not specify displayed ATK.
  const observed = { 0: 17739, 30: 19326, 60: 19013, 90: 20456 };
  for (const [id, boost] of [["15", 30], ["41", 60]]) {
    const single = old([id]);
    single.step(job(id));
    assert.ok(Math.abs(nominal(single.step()[0]) / base * observed[0] - observed[boost]) < 1);
  }
  for (const order of [["15", "41"], ["41", "15"]]) {
    const b = old(order);
    for (const id of order) b.step(job(id));
    const rows = b.state.actionState.statBuffs;
    assert.equal(rows.filter(r => r.slot === 0 && r.status === "1001").length, 2);
    assert.equal(rows.find(r => r.status === "1077").expiresOnTurn, 6);
    for (let turn = 1; turn <= 6; turn++) {
      // The helper only applies effect packets. Supply the hit threshold for Rhomphaia's next turn.
      const hits = b.step(undefined, { weaponSkillState: { targetHits: 65 } });
      const rage = turn <= 3 ? 30 : 0;
      const takingChances = turn <= 5;
      assert.equal(attack(hits[0]), 235.2 + rage + (takingChances ? 60 : 0));
      assert.equal(stage(hits[0], "job-support-attack"), takingChances ? 0 : 10);
      assert.ok(hits.slice(1).every(m => attack(m) === 235.2 + rage));
      assert.ok(hits.slice(1).every(m => m.protagonistNormalAttackSupport.wind.attack === 10));
      assert.ok(Math.abs(nominal(hits[0]) / base * observed[0] - observed[rage + (takingChances ? 60 : 0)]) < 1);
    }
  }
});

test("Used Lignoid: Taking Chances II and Anila defense expire together and return on recast", () => {
  const b = trial(["41"]);
  // Isolate MC hits using their observed elements. Rolls are compatible candidates, not recorded RNG.
  const draws = (attr, roll) => [(attr - 0.5) / 6, (roll - 949.5) / 101];
  const hit = (attr, roll, fixedMode) => {
    const values = draws(attr, roll);
    const before = b.state.party[0].hp;
    b.step(undefined, { fixedMode, hitRandom: () => values.shift() });
    assert.equal(values.length, 0);
    return before - b.state.party[0].hp;
  };
  b.step(job("41"));
  b.step(undefined, { reactionSettings: { target: "3" } });
  assert.equal(hit(6, 968), 819); // T2, full HP
  b.step(undefined, { reactionSettings: { target: "2" } });
  // T4: isolate the three compatible MC hits. The first fire hit (360) remains unresolved.
  const special = [[4, 975], [1, 969], [3, 1002], ...Array(7).fill([4, 1000])];
  const rolls = special.flatMap(([attr, roll]) => draws(attr, roll));
  b.step(undefined, { fixedMode: "overdrive", reactionSettings: { undauntableChance: 100 }, hitRandom: () => rolls.shift() });
  const hits = b.state.events.filter(e => e.turn === 4 && e.kind === "enemy-damage").reverse();
  assert.deepEqual(hits.slice(0, 3).map(h => h.amount), [249, 371, 165]);
  assert.equal(b.step()[0].incomingDamage.defensePercent, 110);
  for (let turn = 6; turn <= 8; turn++) {
    const [mc] = b.step(undefined, { fixedMode: "break", reactionSettings: { target: "1" } });
    assert.equal(mc.incomingDamage.defensePercent, 100);
  }
  b.step(job("41"));
  assert.equal(b.step(undefined, { fixedMode: "break", reactionSettings: { target: "1" } })[0].incomingDamage.defensePercent, 110);
  assert.equal(hit(3, 1040, "break"), 574); // T10, below full HP
});

test("Aura and Chi add defense for the MC, only Aura protects allies; Chi defaults to 50 and accepts zero", () => {
  const b = trial(["20", "3050"]);
  const base = trial().step()[0].incomingDamage.defensePercent;
  b.step(job("20"));
  b.step(job("3050"), { reactionSettings: { chiDefense: 20 } });
  assert.equal(applyStats(b.state.actionState, 1, 1).defenseBuffPercent, 15);
  assert.equal(b.step()[0].incomingDamage.defensePercent, base + 35);
  const unknown = trial(["3050"]);
  unknown.step(job("3050"));
  assert.equal(countActiveBuffs(unknown.state.actionState, { slot: 0 }, 1), 1);
  assert.equal(unknown.step()[0].incomingDamage.defensePercent, base + 50);
  const off = trial(["3050"]);
  off.step(job("3050"), { reactionSettings: { chiDefense: 0 } });
  assert.equal(off.step()[0].incomingDamage.defensePercent, base);
});

test("Ally incoming hit uses party defense but ignores protagonist defense", () => {
  function hit(abilities) {
    const b = trial(["20", "3050"]);
    for (const id of abilities) b.step(job(id), { reactionSettings: { chiDefense: 35 } });
    b.step(undefined, { reactionSettings: { target: "1" } });
    return b.state.events.find(e => e.kind === "enemy-damage").amount;
  }
  const aura = hit(["20"]);
  assert.ok(aura < hit([]));
  assert.equal(hit(["20", "3050"]), aura);
});

test("Both damage models include the same additive and multiplicative attack buffs", () => {
  const { request } = windExample("?example=rhomphaia-off").setup;
  for (const calculationModel of ["article-2026-07", "defense-first-provisional"]) {
    const calculate = battleEffects => calculateNormalAttackFromRequest({ ...request, calculationModel, battleEffects }).result;
    const base = calculate({});
    const boosted = calculate({ normalBuffPercent: 30, uniqueBuffPercent: 10, stackedBuffPercent: 20, perpetuityBuffPercent: 50 });
    assert.equal(attack(boosted), attack(base) + 30);
    assert.equal(stage(boosted, "job-support-attack"), stage(base, "job-support-attack") + 50);
    assert.equal(stage(boosted, "unique-attack-buff"), 10);
    assert.equal(stage(boosted, "stacked-attack-buff"), 20);
  }
});

test("Testudo accumulates on recast, refreshes at cap, and expires independently of Aura", () => {
  const b = trial(["20", "610"]);
  b.step(job("20"));
  for (const [turn, defense] of [[1, 30], [3, 40], [5, 25]]) {
    b.step(job("610"), { reactionSettings: { testudoDefense: 15, testudoMaximum: 25 } });
    assert.equal(applyStats(b.state.actionState, 0, turn).defenseBuffPercent, defense);
    assert.equal(b.state.actionState.statBuffs.find(r => r.frame === "stackedDefense").expiresOnTurn, turn + 5);
    b.step();
    b.step();
  }
  assert.equal(applyStats(b.state.actionState, 0, 10), undefined);
});

test("Rage IV spends gauge once, builds fighter spirit and grants a separate party cap", () => {
  const b = trial(["9292"], 30, { jobId: "100501", jobLevel: 50 });
  b.state.party[0].charge = 29;
  assert.throws(() => b.step(job("9292")), /ゲージ30%/);
  b.state.party[0].charge = 30;
  b.step(job("9292"));
  assert.equal(b.state.party[0].charge, 0);
  assert.equal(b.state.actionState.fighterOrigin.consumedGaugeRemainder, 30);
  assert.equal(applyStats(b.state.actionState, 2, 1).damageCapPercent, 5);
  assert.equal(applyStats(b.state.actionState, 0, 1).normalBuffPercent, 40);
});

test("Grant skips defeated and backline actors, refreshes equal amounts and caps unique stacks", () => {
  const s = { turn: 1 };
  const deck = { characters: [{ slot: 1, position: "front" }, { slot: 4, position: "sub" }] };
  const grant = id => grantStats(s, deck, [1], id, {}, new Set());
  grant("10");
  s.turn++;
  grant("10");
  assert.deepEqual(s.statBuffs.map(r => [r.slot, r.expiresOnTurn]), [[0, 5]]);
  for (let i = 0; i < 6; i++) grant("243");
  assert.equal(applyStats(s, 0, 2).stackedBuffPercent, 50);
  assert.equal(statBuffsSchema.safeParse([...s.statBuffs, s.statBuffs[0]]).success, false);
  s.turn = 7;
  grant("243");
  assert.equal(applyStats(s, 0, 7).stackedBuffPercent, 10);
});

test("Mist rolls separately, Rain of Arrows shares 1010 and caps enemy attack DOWN at 50%", () => {
  const battle = trial("4122");
  const rolls = [.99, .1];
  battle.step(job("1600"), { random: () => rolls.shift() });
  assert.deepEqual(battle.state.enemy.debuffs.map(d => d.status), ["1020"]);
  battle.step(job("4122"));
  assert.equal(battle.step()[0].incomingDamage.enemyAttack, 1500);
  const both = trial("4122");
  both.step(job("1600"));
  both.step(job("4122"));
  assert.equal(both.state.enemy.debuffs.filter(d => d.status === "1010").length, 2);
  assert.equal(both.step()[0].incomingDamage.enemyAttack, 1000);
  both.state.actionState.weaponDebuffs.push({ kind: "tempestAttack", count: 1, expiresOnTurn: 6 });
  assert.equal(both.step()[0].incomingDamage.enemyAttack, 1000);
  const immune = trial();
  immune.step(job("1600"), { debuffSettings: { immune: 1 } });
  assert.deepEqual(immune.state.enemy.debuffs, []);
});

test("Used Lignoid 2026-12-28: two 1020 entries plus Anila, then independent 180s expiries", () => {
  const battle = trial();
  const check = expected => assert.deepEqual(battle.step().map(m => m.battleDamageEffects.standardDefenseDownPercent),
    Array(4).fill(expected));
  battle.step(job("1600"));
  check(25);
  battle.step(job("1000"));
  assert.equal(battle.state.enemy.debuffs.filter(e => e.status === "1020").length, 2);
  check(45);
  battle.step({ kind: "wind-ability", characterSlot: 1, abilityId: "222311" });
  check(50);
  assert.throws(() => battle.step(job("1000")), /再使用待ち/);
  battle.state.turn = battle.state.actionState.turn = 13;
  battle.state.actionState.elapsedSeconds = 180;
  check(40);
  check(20);
  check(0);
});

test("Fang and Armor Break share a defense frame in the list and damage, with Mist independent", () => {
  const battle = trial(["1600", "1000", "202071"], 30, { jobId: "100501", jobLevel: 50 });
  battle.step(job("1600"));
  battle.state.actionState.fighterOrigin.abilities.fangDebuffExpiresAt = 15;
  battle.step(job("1000"));
  battle.state.actionState.weaponDebuffs.find(d => d.kind === "armorDefense").expiresAt = 30;
  const check = expected => assert.deepEqual(battle.step().map(m => m.battleDamageEffects.standardDefenseDownPercent),
    Array(4).fill(expected));
  assert.deepEqual(battle.state.enemy.debuffs.map(d => d.name), [
    "攻撃（両面）25%DOWN", "防御（両面）25%DOWN", "ビーストファング 攻防25%DOWN（片面）",
  ]);
  assert.equal(battle.state.enemy.debuffs.at(-1).remaining, "15秒");
  check(50);
  assert.deepEqual(battle.state.enemy.debuffs.map(d => d.name), [
    "攻撃（両面）25%DOWN", "防御（両面）25%DOWN", "防御（片面）20%DOWN",
  ]);
  check(45);
  assert.equal(battle.state.enemy.debuffs.some(d => d.name === "防御（片面）20%DOWN"), false);
});

test("Phalanx III+ blocks separately for one enemy phase, before shield and charge gain", () => {
  const battle = trial();
  battle.step(phalanx);
  for (const buffs of Object.values(battle.state.actionState.allyBuffs)) {
    assert.equal(mitigateHit(1000, buffs, 1, 0).damage, 210);
    assert.equal(mitigateHit(1000, buffs, 1, 35).damage, 0);
  }
  assert.throws(() => battle.step(phalanx), /再使用待ち/);
  battle.step();
  const first = battle.state.events.find(e => e.kind === "enemy-damage");
  const baseline = trial();
  baseline.step();
  const raw = baseline.state.events.find(e => e.kind === "enemy-damage").amount;
  assert.equal(first.amount, Math.floor(raw * 21 / 100));
  assert.match(first.note, /合計カット70%・ブロック30%/);
  battle.step();
  assert.doesNotMatch(battle.state.events.find(e => e.kind === "enemy-damage").note, /ブロック|合計カット/);
  const basic = trial("1000", 29);
  basic.step(phalanx);
  assert.equal(mitigateHit(1000, basic.state.actionState.allyBuffs[0], 1, 0).damage, 300);
});

test("Athena and Phalanx negate a normal attack and all ten OD hits in either order", () => {
  const battle = trial();
  assert.throws(() => battle.step(athena), /召喚待ち/);
  assert.throws(() => battle.step({ kind: "summon", slot: "deck:main:1" }), /アテナが必要/);
  battle.step();
  battle.state.turn = battle.state.actionState.turn = 10;
  battle.step(phalanx);
  battle.step(athena);
  assert.equal(battle.state.turn, 10);
  const mc = battle.state.party[0];
  mc.shield = { amount: 500, expiresOnTurn: 12 };
  const before = mc.hp;
  battle.step();
  assert.equal(battle.state.party[0].hp, before);
  assert.equal(battle.state.party[0].shield.amount, 500);
  const normal = battle.state.events.find(e => e.kind === "enemy-damage");
  assert.equal(normal.amount, 0);
  assert.doesNotMatch(normal.note, /被弾ゲージ|バリア吸収/);
  assert.equal(battle.state.actionState.athenaReadyOnTurn[athena.slot], 19);
  assert.throws(() => battle.step(athena), /召喚待ち/);
  battle.state.turn = battle.state.actionState.turn = 23;
  battle.state.actionState.enemyCt.current = 3;
  battle.step(athena);
  battle.step(phalanx);
  battle.step(undefined, { fixedMode: "overdrive" });
  const hits = battle.state.events.filter(e => e.kind === "enemy-damage" && e.turn === 23);
  assert.equal(hits.length, 10);
  assert.ok(hits.every(e => e.amount === 0 && e.note.includes("合計カット100%")));
});
