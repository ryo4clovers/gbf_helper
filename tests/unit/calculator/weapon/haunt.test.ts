import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateProtagonistMultiattackRates as rates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateWeaponOverskills } from "../../../../packages/calculator/weapon/weaponOverskills.ts";
import type { CalculatorDeckConfig, EffectiveWeaponSkillEffect } from "../../../../packages/calculator/types/types.ts";

const water = "1040018700", earth = "1040803600", wind = "1040009400", dark = "1040516400";
function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, index) => ({ weaponId, slot: index + 1, position: index ? "grid" : "main",
      level: 100, uncapLevel: 3, skillLevel: 10, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

for (const [id, weapon, element, aura] of [
  ["383", water, "2", "2040100000"], ["384", earth, "3", "2040084000"],
  ["385", wind, "4", "2040098000"], ["387", dark, "6", "2040090000"],
] as const) {
  test("Haunt " + id + " gives boosted Medium normal ATK and a fixed unboosted DA penalty", () => {
    const input = config(weapon);
    input.summons = [{ slot: 1, position: "main", summonId: aura, level: 250, uncapLevel: 6 }];
    for (const [level, uncapLevel, skillLevel, base] of [
      [1, 0, 1, 3], [100, 3, 10, 12], ...(weapon === earth ? [[150, 4, 15, 14.5]] : []),
    ]) {
      Object.assign(input.weapons[0], { level, uncapLevel, skillLevel });
      const { deck, issues } = resolveCalculatorDeckConfig(input);
      assert.equal(deck.protagonist.elementCode, element);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id);
      const attack = effects.find(e => e.kind === "normal-attack-up")!;
      assert.equal(attack.baseAmountPercent, base);
      assert.equal(attack.effectiveAmountPercent, Number((base * 2.7).toFixed(2)));
      const penalty = effects.find(e => e.kind === "double-attack-rate-down")!;
      assert.deepEqual(penalty.appliedModifiers, []);
      assert.equal(penalty.effectiveAmountPercent, 10);
      assert.ok(!issues.some(i => i.code === "weapon-skill-partially-supported" && i.message.includes(id)));
      const result = rates(deck);
      assert.equal(result.weaponSkillDoubleAttackRatePercent, -10);
      assert.equal(result.weaponSkillTripleAttackRatePercent, 0);
      assert.deepEqual(result.contributions.filter(c => c.sourceType === "weapon-skill").map(c => c.doubleAttackRatePercent), [-10]);
      deck.protagonist.elementCode = "5";
      assert.equal(rates(deck).weaponSkillDoubleAttackRatePercent, 0);
      assert.equal(calculateNormalAttackPower(deck).totalEffectiveNormalAttackPercent, 0);
    }
  });
}

test("two Perseus copies stack with their Majesty and reduce base DA before the final floor", () => {
  const { deck } = resolveCalculatorDeckConfig(config(earth, earth, wind));
  deck.protagonist.job = { masterId: "test", weaponKindCodes: [], baseDoubleAttackRate: 14.8, baseTripleAttackRate: 8.7 };
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveNormalAttackPercent, 44);
  const result = rates(deck);
  assert.equal(result.weaponSkillDoubleAttackRatePercent, -20);
  assert.equal(result.uncappedDoubleAttackRatePercent, -5.2);
  assert.equal(result.doubleAttackRatePercent, 0);
  assert.equal(result.tripleAttackRatePercent, 8);
  deck.protagonist.memorialDoubleAttackRatePercent = 12;
  assert.equal(rates(deck).doubleAttackRatePercent, 6);
  deck.protagonist.job.masterId = "100501";
  assert.equal(rates(deck).doubleAttackRatePercent, 100);
  assert.equal(rates(deck).guaranteedMinimumAttackCount, 2);
});

test("Haunt offsets the weapon frame before its 75% ceiling and added-hit overskill", () => {
  const { deck } = resolveCalculatorDeckConfig(config(water));
  const bonus = (amount: number, kind: EffectiveWeaponSkillEffect["kind"]): EffectiveWeaponSkillEffect => ({
    kind, sourceWeaponSlot: 2, sourceWeaponId: "test", sourceSkillId: "bonus", sourceSkillName: "bonus",
    elementCode: "2", baseAmountPercent: amount, effectiveAmountPercent: amount,
    verificationStatus: "下書き", appliedModifiers: [],
  });
  for (const [boost, net, added] of [[7, -3, 0], [84, 74, 0], [85, 75, 0], [90, 75, 2]]) {
    const input = { ...deck, effectiveWeaponSkillEffects: [...deck.effectiveWeaponSkillEffects!,
      bonus(boost, "double-attack-rate-up"), bonus(80, "triple-attack-rate-up")] };
    assert.equal(rates(input).weaponSkillDoubleAttackRatePercent, net);
    assert.equal(rates(input).uncappedWeaponSkillDoubleAttackRatePercent, boost - 10);
    assert.equal(rates(input).weaponSkillTripleAttackRatePercent, 75);
    assert.equal(calculateWeaponOverskills(input).addedHitRatePercent, added + 3);
  }
});

test("unknown SLv only excludes ATK and the API still applies Haunt to the matching protagonist", () => {
  const deckConfig = config(water);
  delete deckConfig.weapons[0].skillLevel;
  const { deck, issues } = resolveCalculatorDeckConfig(deckConfig);
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveNormalAttackPercent, 0);
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("383")));
  const calc = () => calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig,
    enemy: { elementCode: "1", defense: 10 }, modifiers: {} }).result.multiattackRates!;
  const actual = calc();
  deckConfig.weapons[0].weaponId = "1040400900";
  const control = calc();
  assert.equal(actual.uncappedDoubleAttackRatePercent, control.uncappedDoubleAttackRatePercent - 10);
  assert.equal(actual.tripleAttackRatePercent, control.tripleAttackRatePercent);
});
