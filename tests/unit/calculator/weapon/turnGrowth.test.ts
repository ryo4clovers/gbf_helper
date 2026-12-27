import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateProtagonistMultiattackRates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveBattleSupportSummon } from "../../../../packages/calculator/summon/summonCatalog.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import { calculateWeaponOverskills } from "../../../../packages/calculator/weapon/weaponOverskills.ts";

function weapon(weaponId: string, skillLevel = 15, level = 150) {
  return { weaponId, level, skillLevel, attackOverride: 2000, hpOverride: 200 };
}

function config(...items: ReturnType<typeof weapon>[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: items.map((item, i) => ({ ...item, slot: i + 1, position: i ? "grid" : "main" })),
    characters: [{ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 10000, hpOverride: 1000 }],
    summons: [],
  };
}

function resolve(input: CalculatorDeckConfig, summonId?: string) {
  return resolveCalculatorDeckConfig(summonId ? { ...input, summons: [
    { slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 },
  ] } : input).deck;
}

const dark = weapon("1040014300");
const medium = weapon("1040115500");
const big = weapon("1040312900");
const storm = weapon("1040210500");
const attack = (deck: ReturnType<typeof resolve>, turn?: number) =>
  calculateNormalAttackPower(deck, { turn }).totalWeaponElementalAttackPercent;

for (const [id, weaponId, element] of [
  ["1352", "1040416300", "1"], ["1353", "1040314200", "2"], ["1354", "1040426300", "3"],
  ["1355", "1040315400", "4"], ["1356", "1040711600", "5"], ["1357", "1040115500", "6"],
]) {
  test(`medium progression ${id} starts immediately and caps per weapon`, () => {
    const deck = resolve(config(weapon(weaponId)));
    const effect = deck.effectiveWeaponSkillEffects?.find(e => e.sourceSkillId === id);
    assert.equal(effect?.elementCode, element);
    assert.equal(attack(deck), .8);
    assert.equal(attack(deck, 12), 9.6);
    assert.equal(attack(deck, 13), 10);
    assert.equal(attack(deck, 100), 10);
    assert.equal(attack(deck, 1), .8);
  });
}

test("progression unlock depends on weapon as well as skill ID, with no SLv interpolation", () => {
  for (const id of ["1040416300", "1040416900", "1040314200", "1040416100", "1040816800"]) {
    const input = config(weapon(id, 10, 119));
    assert.equal(attack(resolve(input)), 0);
    delete input.weapons[0].level;
    assert.equal(attack(resolve(input)), 0);
    input.weapons[0].level = 120;
    assert.equal(attack(resolve(input)), .7);
  }
  assert.equal(attack(resolve(config(weapon("1040811700", 10, 100)))), .7);
  const { issues, deck } = resolveCalculatorDeckConfig(config(weapon("1040312900", 11)));
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("1201")));
  assert.equal(attack(deck), 0);
});

test("Optimus boosts both slope and maximum, then all matching copies share 75%", () => {
  const titan = "2040084000";
  const deck = resolve(config(big, medium), titan);
  assert.equal(attack(deck, 1), 3.24);
  assert.equal(attack(deck, 12), 38.88);
  assert.equal(attack(deck, 13), 40.5);
  const pair = resolve(config(big, big), titan);
  assert.equal(attack(pair, 11), 71.28);
  assert.equal(attack(pair, 12), 75);
  assert.equal(attack(pair, 40), 75);
  assert.equal(attack(resolve(config(big), "2040020000"), 13), 15);
  assert.equal(attack(resolve(config(big, weapon("1040426300"))), 13), 25);
});

test("existing weapon elemental bonuses retain their own 40% ceiling", () => {
  const deck = resolve(config(medium));
  const example = deck.effectiveWeaponSkillEffects!.find(e => e.sourceSkillId === "1357")!;
  const other = { ...example, sourceSkillId: "other", effectiveAmountPercent: 50, turnGrowthCapPercent: undefined };
  assert.equal(attack({ ...deck, effectiveWeaponSkillEffects: [example, other] }, 13), 50);
});

for (const [i, id] of ["1040815900", "1040316500", "1040712800", "1040422200", "1040915600", "1040516500"].entries()) {
  test(`draconic ${1453 + i} is unboosted EX, not progression`, () => {
    const item = weapon(id, 20, 200);
    const deck = resolve(config(item, item), ["2040094000", "2040100000", "2040084000", "2040098000", "2040080000", "2040090000"][i]);
    for (const [turn, amount] of [[1, 2], [12, 24], [13, 25], [80, 25]]) {
      const power = calculateNormalAttackPower(deck, { turn });
      const matches = power.regularExAttackContributions.filter(e => e.sourceSkillId === String(1453 + i));
      assert.equal(matches.length, 1);
      assert.deepEqual(matches[0].appliedModifiers, []);
      assert.equal(matches[0].effectiveAmountPercent, amount);
      assert.equal(power.totalWeaponElementalAttackPercent, 0);
    }
    const low = resolve(config(weapon(id, 7, 100)));
    assert.equal(calculateNormalAttackPower(low, { turn: 3 }).regularExAttackContributions[0].effectiveAmountPercent, 2.1);
  });
}

test("Abandon scales DA and TA with Magna for ten turns, then flows into overskills", () => {
  const tia = "2040020000";
  const deck = resolve(config(storm), tia);
  for (const [turn, value] of [[1, .675], [9, 6.075], [10, 6.75], [11, 6.75]]) {
    const rates = calculateProtagonistMultiattackRates(deck, turn);
    assert.equal(rates.weaponSkillDoubleAttackRatePercent, value);
    assert.equal(rates.weaponSkillTripleAttackRatePercent, value);
  }
  assert.equal(calculateProtagonistMultiattackRates(resolve(config(storm, storm)), 10).weaponSkillTripleAttackRatePercent, 5);
  assert.equal(calculateProtagonistMultiattackRates(resolve(config(weapon(storm.weaponId, 10, 119))), 10).weaponSkillTripleAttackRatePercent, 0);
  const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "940");
  const capped = { ...deck, effectiveWeaponSkillEffects: [...effects, ...effects.map(e =>
    ({ ...e, turnGrowthCapPercent: undefined, effectiveAmountPercent: 74 }))] };
  assert.equal(calculateWeaponOverskills(capped, 1).addedHitRatePercent, 0);
  assert.equal(calculateWeaponOverskills(capped, 10).addedHitRatePercent, 5.75);
  assert.equal(calculateProtagonistMultiattackRates(capped, 10).weaponSkillDoubleAttackRatePercent, 75);
});

test("charge, ally ability and resumed turns use the current turn without changing the deck", () => {
  const calculation = { schemaVersion: 1 as const, deckConfig: config(dark, medium),
    enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} };
  const ally = { ...calculation, attacker: { characterSlot: 1, currentHpPercent: 100 } };
  const ability = (turn: number) => calculateIlsaDamage({ ...ally, turn }, "ability", 1).trace.commonPreAbilityDamage;
  const charge = (turn: number) => calculateWeaponChargeDamage({ ...calculation, turn }).trace.commonPreAbilityDamage;
  assert.ok(ability(2) > ability(1));
  assert.ok(charge(2) > charge(1));
  const input = { calculation, mode: "downside", secondsPerTurn: 15, characters: [{ characterSlot: 1, currentHpPercent: 100 }] };
  const first = calculateBattleTurn(input);
  const second = calculateBattleTurn({ ...input, state: first.endState });
  for (const turn of [first, second]) {
    const hits = turn.events.filter(e => e.kind === "normal");
    assert.ok(hits.length > 0);
    for (const hit of hits) assert.equal(hit.calculation.attackPower.totalWeaponElementalAttackPercent, turn.turn * .8);
  }
});

test("Crystal Edge SLv1: retain full precision until the party display, including double Varuna", () => {
  const item = weapon("1040116500", 1, 120);
  const input = config(item);
  const plain = resolve(input);
  assert.equal(attack(plain), .32);
  const one = resolve(input, "2040100000");
  assert.equal(attack(one), .864);
  assert.equal(attack(one).toFixed(2), "0.86");
  const support = resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId: "2040100000" } });
  input.summons = [{ slot: 1, position: "main", summonId: "2040100000", level: 250, uncapLevel: 6 }];
  const both = resolveCalculatorDeckConfig(input, support).deck;
  assert.equal(attack(both), 1.408);
  assert.equal(attack(both).toFixed(2), "1.41");
  assert.equal(attack(both, 5), 7.04);
  assert.equal(attack(both, 10), 14.08);
  assert.equal(attack(both, 11), 15.488);
  assert.equal(attack(both, 21), 29.568);
  for (const turn of [22, 34, 100]) {
    assert.equal(attack(plain, turn), 7);
    assert.equal(attack(one, turn), 18.9);
    assert.equal(attack(both, turn), 30.8);
  }
});

test("Crystal Edge SLv10 follows unboosted 5/1/5/10T observations and the provisional SLv1 cap", () => {
  const input = config(weapon("1040116500", 10));
  const plain = resolve(input);
  assert.deepEqual([5, 1, 5, 10].map(turn => attack(plain, turn)), [2.5, 0.5, 2.5, 5]);
  assert.deepEqual([13, 14, 15].map(turn => attack(plain, turn)), [6.5, 7, 7]);
  const one = resolve(input, "2040100000");
  assert.equal(attack(one, 10), 13.5);
  assert.equal(attack(one, 14), 18.9);
});

test("Crystal Edge SLv15 follows unboosted displays and the inferred turn 13 plateau through turn 69", () => {
  const input = config(weapon("1040116500", 15));
  const plain = resolve(input);
  assert.deepEqual([1, 5, 10, 1].map(turn => attack(plain, turn)), [0.55, 2.75, 5.5, 0.55]);
  assert.equal(attack(plain, 12), 6.6);
  for (let turn = 13; turn <= 69; turn++) assert.equal(attack(plain, turn), 7);
  const one = resolve(input, "2040100000");
  assert.deepEqual([1, 12, 13].map(turn => attack(one, turn)), [1.485, 17.82, 18.9]);
});

test("the two small progression weapons unlock at Lv120 and apply only to matching allies", () => {
  for (const [id, skill, element] of [["1040116500", "2356", "2"], ["1040122700", "2357", "3"]]) {
    const input = config(weapon(id, 1, 119));
    assert.equal(attack(resolve(input)), 0);
    input.weapons[0].level = 120;
    const deck = resolve(input);
    assert.equal(deck.effectiveWeaponSkillEffects?.find(e => e.sourceSkillId === skill)?.elementCode, element);
    assert.equal(attack(deck, 5), 1.6);
    assert.equal(attack(resolve(config(dark, weapon(id, 1))), 5), 0);
    input.weapons[0].skillLevel = 2;
    assert.ok(resolveCalculatorDeckConfig(input).issues.some(i =>
      i.code === "weapon-skill-level-unresolved" && i.message.includes(skill)));
  }
});

for (const [level, increment, capTurn, beforeCap] of [
  [1, 0.32, 22, 6.72], [10, 0.50, 14, 6.50], [15, 0.55, 13, 6.60],
]) {
  test(`Earth small progression SLv${level} uses Water estimates with Titan and no turn-ten cutoff`, () => {
    const input = config(weapon("1040122700", level, 120));
    const plain = resolve(input);
    const water = resolve(config(weapon("1040116500", level, 120)));
    const titan = resolve(input, "2040084000");
    assert.equal(attack(plain), increment);
    assert.equal(attack(plain, capTurn - 1), beforeCap);
    for (const turn of [1, 10, 11, capTurn - 1, capTurn, capTurn + 1, 69]) {
      assert.equal(attack(plain, turn), attack(water, turn));
      assert.ok(Math.abs(attack(titan, turn) - attack(plain, turn) * 2.7) < 1e-9);
    }
    assert.equal(attack(titan, capTurn), 18.9);
    const response = calculateNormalAttackFromRequest({
      schemaVersion: 1, turn: capTurn, deckConfig: input,
      enemy: { elementCode: "2", defense: 10, maxHp: 1e9 }, modifiers: {},
    });
    assert.equal(response.result.attackPower.totalWeaponElementalAttackPercent, 7);
    assert.ok(!response.deckResolutionIssues.some(i => i.path === "turn"));
    assert.ok(response.deckResolutionIssues.some(i =>
      i.code === "unverified-weapon-skill-effect" && i.message.includes("2357")));
  });
}
