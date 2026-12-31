import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { applyGeneratedTurn, createInitialBattleState, restoreBattleSession, serializeBattleSession } from "../../../packages/battle/battleState.ts";
import { calculateTurnEndWeaponAbilities } from "../../../packages/battle/weaponAutomaticAbilities.ts";
import { quirks } from "../../../packages/calculator/character/quirkArtifact.ts";

function request() {
  const example = JSON.parse(readFileSync(new URL("../../../data/examples/battle-actions-request.v1.json", import.meta.url), "utf8"));
  return { calculation: { schemaVersion: 1, deckConfig: example.deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1_000_000_000 } },
    mode: "downside", secondsPerTurn: 15, characters: [1, 2, 3].map((characterSlot) => ({ characterSlot, currentHpPercent: 100 })) };
}

test("composition turn calculates every actor and automatic ability in actual action order", () => {
  const input = request(), original = structuredClone(input);
  const first = calculateBattleTurn(input);
  assert.deepEqual(input, original);
  const normal = first.events.filter((event) => event.kind === "normal");
  assert.deepEqual(normal.map((event) => event.actorPosition), [0, 1, 2, 2, 2, 3]);
  assert.ok(normal.every((event) => event.calculation.bodyDamageDistribution));
  assert.ok(first.events.filter((event) => event.kind === "automatic-ability").every((event) => event.damage?.predictions.length === 101));
  const second = calculateBattleTurn({ ...input, state: first.endState });
  assert.equal(second.turn, 2);
  const protagonist = second.events.find((event) => event.kind === "normal")!;
  assert.equal(protagonist.kind === "normal" && protagonist.calculationPatch.battleEffects?.enemyDefenseDownPercent, 10);
  assert.ok(second.warnings.some((warning) => warning.includes("実測未一致")));
});

test("enemy effects expire on the same second and turn boundaries in damage and the battle display", () => {
  const input = request();
  const setup = { request: input.calculation, enemyMaxHp: 1_000_000_000 };
  let battle = createInitialBattleState(setup);
  const step = (action?: { kind: "ilsa-ability"; characterSlot: number; ability: number }) => {
    const turn = calculateBattleTurn({ ...input, state: battle.actionState, action });
    battle = applyGeneratedTurn(battle, turn, turn.events.filter(e => e.kind === "effect"));
    return turn.events.find(e => e.kind === "normal")?.calculation.battleDamageEffects;
  };
  const debuff = (name: string) => battle.enemy.debuffs.find(d => d.name.startsWith(name));
  step({ kind: "ilsa-ability", characterSlot: 3, ability: 2 });
  const ilsaRemaining = debuff("攻防25%DOWN")?.remaining;
  step();
  const firstDeathSentence = debuff("刑死")?.remaining;
  const firstChocolate = debuff("菓製猛虎")?.remaining;
  while (battle.turn < 5) step();
  const lastDeathSentence = debuff("刑死")?.remaining;
  assert.equal(step()!.totalDefenseDownPercent, 60);
  assert.equal(debuff("刑死"), undefined);
  assert.equal(debuff("攻防25%DOWN"), undefined);
  input.secondsPerTurn = 135;
  assert.equal(step()!.totalDefenseDownPercent, 30);
  assert.equal(debuff("菓製猛虎"), undefined);
  assert.equal(step()!.totalDefenseDownPercent, 0);
  assert.deepEqual([ilsaRemaining, firstDeathSentence, firstChocolate, lastDeathSentence], ["5T", "4T", "165秒", "1T"]);
});

test("restoring a legacy session rebuilds enemy debuffs and reads the former weapon timers", () => {
  const input = request();
  const setup = { request: input.calculation, enemyMaxHp: 1_000_000_000 };
  const initial = createInitialBattleState(setup);
  const turn = calculateBattleTurn(input);
  const battle = applyGeneratedTurn(initial, turn, []);
  battle.enemy.debuffs = [{ name: "刑死" }];
  battle.actionState!.deathSentenceExpiresOnTurn = 2;
  battle.actionState!.weaponCasts = { readyOnTurn: {}, accuracyUntil: 5, resistanceUntil: 180 };
  const saved = serializeBattleSession(setup, battle, [], { secondsPerTurn: 15, characters: {} }, "downside");
  const restored = restoreBattleSession(saved, setup, initial).state;
  assert.deepEqual(restored.enemy.debuffs, [
    { name: "菓製猛虎 1", remaining: "165秒" },
    { name: "命中率50%DOWN", remaining: "3T" },
    { name: "弱体耐性20%DOWN", remaining: "165秒" },
  ]);
  assert.deepEqual(calculateBattleTurn({ ...input, state: restored.actionState }).endState.weaponDebuffs, [
    { kind: "accuracy", count: 1, expiresOnTurn: 5 },
    { kind: "resistance", count: 1, expiresAt: 180 },
  ]);
});

test("turn-end weapon damage uses chocolate and death sentence applied after the protagonist attacks", () => {
  const input = request();
  input.calculation.deckConfig.weapons[0] = { slot: 1, position: "main", weaponId: "1040213600", level: 150, uncapLevel: 4, skillLevel: 15 };
  input.calculation.deckConfig.protagonist.jobId = "110001";
  input.calculation.deckConfig.protagonist.elementCode = "4";
  const calculation = { ...input.calculation, battleEffects: { enemySupplementalDamage: 500 } };
  const state = { turn: 1, protagonistHitCount: 0, mythicalLancerLevel: 0, otherSelfReady: false,
    chocolateStacks: 0, chocolateExpiresAt: 0, deathSentenceExpiresOnTurn: 0, windField: "5031" };
  const output = calculateBattleTurn({ ...input, calculation, state });
  const opening = output.events.find(e => e.kind === "normal" && e.actorPosition === 0);
  assert.equal(opening?.calculation.battleDamageEffects.totalDefenseDownPercent, 0);
  const end = output.weaponTurnEnd!;
  assert.equal(end.battleEffects?.enemyDefenseDownPercent, 10);
  assert.equal(end.battleEffects?.enemyDefenseDownBeyondCapPercent, 10);
  assert.equal(end.battleEffects?.enemySupplementalDamage, 33500);
  assert.equal(end.battleEffects?.supportSkillSupplementalDamage, 30000);
  const initialEffects = opening?.calculationPatch.battleEffects;
  const [before] = calculateTurnEndWeaponAbilities({ ...calculation, ...end, battleEffects: initialEffects }).events;
  const [after] = calculateTurnEndWeaponAbilities({ ...calculation, ...end }).events;
  assert.ok(after.damage!.predictions[0].damage > before.damage!.predictions[0].damage);
});

test("Brave Soul uses post-hit HP for turn-end weapons and Power Raise gets a separate roll", () => {
  const input = request();
  input.calculation.deckConfig.weapons[0] = { slot: 1, position: "main", weaponId: "1040213600", level: 150, uncapLevel: 4, skillLevel: 15 };
  input.calculation.deckConfig.protagonist.jobId = "110001";
  input.calculation.deckConfig.protagonist.elementCode = "4";
  input.calculation.enemy.elementCode = "3";
  // Inject the active frames independently of the weapon's job restrictions.
  const state = { turn: 1, protagonistHitCount: 0, mythicalLancerLevel: 0, otherSelfReady: false,
    chocolateStacks: 0, chocolateExpiresAt: 0, deathSentenceExpiresOnTurn: 0, statBuffs: [
      { frame: "braveSoul", slot: 0, amount: 0, status: "1240", expiresOnTurn: 4 },
      { frame: "powerRaise", slot: 0, amount: 50, status: "1279", expiresOnTurn: 4 },
    ] };
  let calls = 0;
  const turn = calculateBattleTurn({ ...input, mode: "normal", state, protagonistMaxHp: 25123 }, () => calls++ ? .1 : .9);
  const end = turn.weaponTurnEnd!;
  assert.equal(end.braveSoulMaxHp, 25123);
  const normal = turn.events.find(e => e.kind === "normal" && !e.actorPosition);
  assert.equal(normal?.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent, 0);
  const current = { ...input.calculation, ...end, protagonistCurrentHpPercent: 80 };
  const actual = calculateTurnEndWeaponAbilities(current).events[0].damage!;
  assert.equal(actual.criticalDamageBonusPercent, 50);
  const expected = calculateTurnEndWeaponAbilities({ ...current, braveSoulMaxHp: undefined,
    battleEffects: { ...end.battleEffects, normalBuffPercent: 130 } }).events[0].damage!;
  assert.deepEqual(actual.predictions, expected.predictions);
});

test("crest damage after the party matches the result with the same debuffs already applied", () => {
  const input = request();
  const artifact = quirks.find(q => q.key === "crest")!;
  input.calculation.deckConfig.characters[2].artifact = { skills: artifact.effects.map((name, i) =>
    ({ name, slot: i + 1, skillId: "0", effectValue: artifact.name })) };
  const first = calculateBattleTurn({ ...input, quirks: { 3: { crestStart: 1 } } });
  const skipped = { 1: { stoneTurn: 1 }, 2: { stoneTurn: 1 }, 3: { crestStart: 1 } };
  const without = calculateBattleTurn({ ...input, quirks: skipped });
  const state = { ...first.endState, turn: 1, elapsedSeconds: 0 };
  const preapplied = calculateBattleTurn({ ...input, quirks: skipped, state });
  assert.equal(first.crestPackets?.length, 6);
  assert.ok(preapplied.crestPackets![0].damage > without.crestPackets![0].damage);
  assert.deepEqual(first.crestPackets, preapplied.crestPackets);
});

test("removing a character removes both its attacks and its debuff from subsequent actors", () => {
  const input = request();
  input.calculation.deckConfig.characters.splice(0, 1);
  input.characters = input.characters.filter((character) => character.characterSlot !== 1);
  const output = calculateBattleTurn(input);
  assert.equal(output.events.some((event) => event.actorPosition === 1), false);
  assert.equal(output.events.some((event) => event.kind === "automatic-ability" && event.abilityId === "mission-chocolate"), false);
  assert.equal(output.endState.chocolateStacks, 0);
});

test("dark allies sample automatically, effective overrides win and unknown artifact outcomes require input", () => {
  const input = request(); input.mode = "normal";
  const automatic = calculateBattleTurn(input, () => 0.99);
  assert.equal(automatic.events.find(e => e.kind === "normal" && e.actorPosition === 1)?.attackCount, 2);
  const withRates = { ...input, characters: input.characters.map((entry) => ({ ...entry, rates: { doubleAttackRatePercent: 100, tripleAttackRatePercent: 100 } })) };
  const output = calculateBattleTurn(withRates, () => 0.5);
  assert.equal(output.events.filter((event) => event.kind === "normal" && event.actorPosition > 0).every((event) => event.attackCount === 3), true);
  input.mode = "downside";
  input.calculation.deckConfig.characters[0].artifact = { skills: [{ skillId: "50211", name: "バトル開始時に自分に一定個数ランダムな強化効果", effectValue: "+3" }] };
  assert.throws(() => calculateBattleTurn(input), /AFの開始時ランダム強化/);
});

test("ordinary protagonist-only composition uses the same endpoint", () => {
  const input = request(); input.calculation.deckConfig.characters = [];
  input.calculation.deckConfig.weapons = []; input.calculation.deckConfig.summons = [];
  input.calculation.deckConfig.protagonist.jobId = "110001";
  input.characters = [];
  const result = calculateBattleTurn(input);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].kind, "normal");
  assert.equal(result.endState.mythicalLancerLevel, 0);
});

test("Sariel's opening guaranteed TA precedes DA/TA LB sampling and explicit rates are already final", () => {
  const input = request();
  input.mode = "normal";
  const dark = input.calculation.deckConfig;
  dark.weapons = [{ slot: 1, position: "main", weaponId: "1040014300", level: 1, skillLevel: 1 }];
  dark.summons = [];
  dark.protagonist = { elementCode: "6", jobId: "190501", jobLevel: 50, attackOverride: 10000, hpOverride: 2000 };
  dark.characters = [{ slot: 1, position: "front", level: 80, characterId: "3040611000", elementCode: "6",
    attackOverride: 1000, hpOverride: 1000, limitBonuses: { slotLevels: [0,0,3,0,0,0,0,0,0,0,3] } }];
  input.characters = [input.characters[0]];
  const first = calculateBattleTurn(input, () => 0.99);
  const attacks = (turn: ReturnType<typeof calculateBattleTurn>) => turn.events.filter(e => e.kind === "normal" && e.actorPosition === 1)
    .map(e => e.attackCount);
  assert.deepEqual(attacks(first), [3,3,3]);
  const next = { ...input, state: first.endState };
  assert.deepEqual(attacks(calculateBattleTurn(next, () => 0.109)), [3]);
  assert.deepEqual(attacks(calculateBattleTurn(next, () => 0.11)), [2]);
  assert.deepEqual(attacks(calculateBattleTurn(next, () => 0.18)), [1]);
  const explicit = { ...next, characters: [{ ...input.characters[0], rates: { doubleAttackRatePercent: 0, tripleAttackRatePercent: 0 } }] };
  assert.deepEqual(attacks(calculateBattleTurn(explicit, () => 0.01)), [1]);
});

test("neutral Used Lignoid matches each incoming element and never grants personal reductions to the MC", () => {
  const input = request();
  Object.assign(input.calculation.enemy, { name: "ユーズド・木人", elementCode: "7", attack: 2000 });
  const actor = input.calculation.deckConfig.characters[0];
  const hit = (target: string) => calculateBattleTurn({ ...input, reactionSettings: { target } }).incomingAttack!;
  const before = hit("1");
  const mc = hit("0");
  actor.limitBonuses = { elementalLevels: { 火属性軽減: [1], 水属性軽減: [2], 土属性軽減: [3],
    風属性軽減: [1,2], 光属性軽減: [3,1], 闇属性軽減: [2,3] } };
  const result = hit("1");
  assert.equal(result.elements?.length, 6);
  for (const [i, percent] of [2,4,5,6,7,9].entries()) {
    const previous = before.elements![i].elementalDamageReductionPercents;
    const current = [...result.elements![i].elementalDamageReductionPercents];
    const index = current.indexOf(percent);
    assert.ok(index >= 0);
    current.splice(index, 1);
    assert.deepEqual(current, previous);
  }
  assert.deepEqual(hit("0").elements, mc.elements);
});

test("Cidala's accuracy LB applies once before enemy resistance; immunity still wins", () => {
  const input = request();
  const roll = (resistance: number, immune = 0) => calculateBattleTurn({
    ...input, debuffSettings: { enemyResistance: resistance, immune },
  }).endState.chocolateStacks;
  assert.equal(roll(5), 0);
  input.calculation.deckConfig.characters[0].limitBonuses = { slotLevels: [...Array(13).fill(0), 3] };
  assert.equal(roll(5), 1);
  assert.equal(roll(10), 0);
  assert.equal(roll(0, 1), 0);
});

test("AFのクリティカル2枠は有利・無属性の通常攻撃と自動アビで個別抽選する", () => {
  const input = request();
  const actor = input.calculation.deckConfig.characters[0];
  // The legacy example has no explicit element. Both paths must infer dark.
  Object.assign(actor, { mastery: { ring: [], earring: [] }, limitBonuses: {}, artifact: { skills: [
    { skillId: "30011", name: "クリティカル確率", effectValue: "+13.2%" },
    { skillId: "0", name: "クリティカル確率", effectValue: "+18%" },
    { skillId: "0", name: "クリティカル発動時、ダメージ上限UP", effectValue: "+4.2%" },
  ] } });
  function actions(elementCode: string, mode: string, roll = 0.5) {
    input.calculation.enemy.elementCode = elementCode;
    input.mode = mode;
    const result = calculateBattleTurn(input, () => roll);
    const own = result.events.filter(e => e.actorPosition === 1);
    const normal = own.find(e => e.kind === "normal")!;
    const skill = own.find(e => e.kind === "automatic-ability")!;
    assert.equal(result.events.some(e => e.actorPosition === 0 && e.lbCriticalPercent), false);
    return [normal.lbCriticalPercent ?? 0, skill.damage.criticalDamageBonusPercent,
      skill.damage.trace.capContributions.artifactCriticalCap ?? 0];
  }
  assert.deepEqual(actions("5", "upside"), [60, 60, 4.2]);
  assert.deepEqual(actions("7", "upside"), [60, 60, 4.2]);
  assert.deepEqual(actions("4", "upside"), [0, 0, 0]);
  assert.deepEqual(actions("5", "downside"), [0, 0, 0]);
  assert.deepEqual(actions("5", "normal", .15), [30, 30, 4.2]);
  assert.deepEqual(actions("5", "normal", .18), [0, 0, 0]);
});
