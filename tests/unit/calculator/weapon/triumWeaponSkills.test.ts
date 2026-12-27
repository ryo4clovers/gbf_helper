import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateProtagonistMultiattackRates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const ancient = "1040106400";
const cortana = "1040106500";
const horn = "1040313000";
const celeste = "2040046000";
const hades = "2040090000";
const zeus = "2040080000";
const luminiera = "2040047000";

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, skillLevel: 15, uncapLevel: 4, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function rates(input: CalculatorDeckConfig, summonId?: string) {
  const { deck } = resolveCalculatorDeckConfig(summonId ? { ...input,
    summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] } : input);
  const result = calculateProtagonistMultiattackRates(deck);
  return [result.weaponSkillDoubleAttackRatePercent, result.weaponSkillTripleAttackRatePercent];
}

const { skills } = loadIncrementalWeaponCatalog();
const large = [1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.6, 4, 4.4, 5, 5.4, 5.8, 6.2, 6.6, 7];
for (const [id, weapon, element, group, rows] of [
  ["402", ancient, "6", "magna", large.map((value, i) => [i + 1, value])],
  ["1553", horn, "5", undefined, [[1, 2.8], [10, 10], [15, 14]]],
] as const) {
  test("Trium " + id + " has matching DA and TA rows with no actor or slot restriction", () => {
    const skill = skills.get(id)!;
    assert.equal(skill.unsupportedEffects, undefined);
    for (const kind of ["double-attack-rate-up", "triple-attack-rate-up"]) {
      const effects = skill.effects.filter(e => e.kind === kind);
      assert.deepEqual(effects.map(e => [e.skillLevel, e.amountPercent]), rows);
      assert.ok(effects.every(e => e.elementCode === element && e.boostGroup === group &&
        !e.protagonistOnly && !e.mainWeaponOnly && !e.activationCondition && e.verificationStatus === "下書き" && e.source));
    }
  });

  test("Trium " + id + " is active from Lv1 and uses the 3-star SLv10 limit", () => {
    const input = config(weapon);
    for (const [level, skillLevel, uncapLevel, expected] of [
      [1, 1, 0, rows[0][1]], [100, 15, 3, id === "402" ? 5 : 10], [150, 15, 4, id === "402" ? 7 : 14],
    ]) {
      Object.assign(input.weapons[0], { level, skillLevel, uncapLevel });
      assert.deepEqual(rates(input), [expected, expected]);
    }
  });
}

test("Ancient Cortana stacks with ordinary Cortana, with matching boosts only", () => {
  assert.deepEqual(rates(config(ancient, horn), hades), [7, 7]);
  assert.deepEqual(rates(config(ancient, horn), celeste), [18.9, 18.9]);
  assert.deepEqual(rates(config(cortana, ancient), celeste), [25.9, 25.9]);
  assert.deepEqual(rates(config(ancient, "1040618800"), celeste), [20.3, 20.3]);
});

test("two Omega auras stack additively for both rates in the normal attack result", () => {
  const deckConfig = config(ancient, ancient);
  deckConfig.summons = [{ slot: 1, position: "main", summonId: celeste, level: 250, uncapLevel: 6 }];
  const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig,
    supportSummon: { summonId: celeste }, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} });
  assert.equal(result.multiattackRates!.weaponSkillDoubleAttackRatePercent, 61.6);
  assert.equal(result.multiattackRates!.weaponSkillTripleAttackRatePercent, 61.6);
});

test("Authority's Trium stacks per copy without primal or Omega scaling", () => {
  const input = config(horn, ancient, horn);
  for (const aura of [undefined, zeus, luminiera]) assert.deepEqual(rates(input, aura), [28, 28]);
});

test("Trium shares independent DA and TA caps with other weapon skills", () => {
  const five = Array<string>(5).fill(horn);
  assert.deepEqual(rates(config(...five, "1040116900")), [75, 70]); // DA only
  assert.deepEqual(rates(config(...five, "1040916200")), [73.5, 75]); // Omega Trium + Fandango
  const exact = config(...five, "1040708800");
  exact.weapons[5].skillLevel = 10;
  assert.deepEqual(rates(exact), [75, 75]);
  const grid = config(ancient, ancient, ancient, ancient);
  assert.deepEqual(rates(grid, celeste), [75, 75]);
});

test("unlisted Authority's Trium levels warn once per slot without affecting other copies", () => {
  const input = config(horn, horn);
  for (const sl of [2, 9, 11, 14]) {
    input.weapons[1].skillLevel = sl;
    const { deck, issues } = resolveCalculatorDeckConfig(input);
    assert.equal(issues.filter(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("1553")).length, 1);
    const result = calculateProtagonistMultiattackRates(deck);
    assert.equal(result.weaponSkillDoubleAttackRatePercent, 14);
    assert.equal(result.weaponSkillTripleAttackRatePercent, 14);
  }
});
