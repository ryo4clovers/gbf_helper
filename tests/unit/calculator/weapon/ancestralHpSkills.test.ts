import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateHpDependentAttack } from "../../../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const finger = "1040613800";
const spine = "1040020300";
const agni = "2040094000";
const hades = "2040090000";
const { skills } = loadIncrementalWeaponCatalog();

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, skillLevel: 15, uncapLevel: 4, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function resolve(input: CalculatorDeckConfig, summonId?: string) {
  return resolveCalculatorDeckConfig(summonId ? { ...input,
    summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] } : input).deck;
}

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + " vs " + expected);
}

for (const [id, weapon, element, kind, primal, omega] of [
  ["1545", finger, "1", "normal-enmity-up", agni, "2040034000"],
  ["1555", spine, "6", "normal-stamina-up", hades, "2040046000"],
]) {
  test(id + " starts at Lv1 and never takes primal or Omega boosts, in either slot", () => {
    const rows = skills.get(id)!.effects;
    assert.equal(rows.length, 15);
    assert.ok(rows.every(e => e.kind === kind && e.elementCode === element && !e.boostGroup &&
      !e.protagonistOnly && !e.mainWeaponOnly && !e.activationCondition && e.verificationStatus === "下書き"));
    const input = config(weapon, weapon);
    Object.assign(input.weapons[0], { level: 1, skillLevel: 1, uncapLevel: 0 });
    Object.assign(input.weapons[1], { level: 100, uncapLevel: 3 });
    for (const aura of [undefined, primal, omega]) {
      const hp = calculateHpDependentAttack(resolve(input, aura), 50);
      const effects = [...hp.enmityContributions, ...hp.staminaContributions];
      assert.deepEqual(effects.map(e => [e.sourceSkillId, e.skillLevel, e.appliedModifiers]), [[id, 1, []], [id, 10, []]]);
      if (id === "1545") assert.equal(hp.totalEffectiveNormalEnmityPercent, 21);
      else close(hp.totalEffectiveNormalStaminaPercent, 4.2 + (50 / 47.4) ** 2.9 + (50 / 38.4) ** 2.9);
    }
  });
}

test("Firestorm's Enmity uses the HP50% row and scales with missing HP", () => {
  assert.deepEqual(skills.get("1545")!.effects.map(e => e.amountPercent),
    [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 15.75, 16.5, 17.25, 18, 18.75]);
  const input = config(finger, spine);
  for (const [sl, expected] of [[10, [0, 5.625, 15, 28.125, 44.253]], [15, [0, 7.03125, 18.75, 35.15625, 55.31625]]] as const) {
    input.weapons[0].skillLevel = sl;
    const deck = resolve(input);
    assert.deepEqual([100, 75, 50, 25, 1].map(p => calculateHpDependentAttack(deck, p).totalEffectiveNormalEnmityPercent), expected);
    assert.equal(calculateHpDependentAttack(deck, 100).normalStaminaMultiplier, 1);
  }
});

test("Eclipse's Stamina changes slope after SLv10 and activates at exactly HP25%", () => {
  const input = config(spine, finger);
  assert.deepEqual(skills.get("1555")!.effects.map(e => e.amountPercent),
    [10.81, 11.37, 11.98, 12.63, 13.35, 14.14, 15, 15.95, 17, 18.15, 18.9, 19.7, 20.55, 21.45, 22.42]);
  for (const [sl, expected] of [
    [9, [0, 2.37, 4.1, 8.57, 17]],
    [10, [0, 2.39, 4.25, 9.07, 18.15]],
    [11, [0, 2.4, 4.35, 9.39, 18.9]],
    [15, [0, 2.46, 4.82, 10.92, 22.42]],
  ] as const) {
    input.weapons[0].skillLevel = sl;
    const deck = resolve(input);
    assert.deepEqual([24.99, 25, 50, 75, 100].map(p =>
      Number(calculateHpDependentAttack(deck, p).totalEffectiveNormalStaminaPercent.toFixed(2))), expected);
    assert.equal(calculateHpDependentAttack(deck, 50).normalEnmityMultiplier, 1);
  }
});

test("Firestorm adds to boosted normal Enmity within its 800% cap, separately from Omega", () => {
  const deck = resolve(config(finger, finger, "1040007100", "1040007000"), agni);
  const hp = calculateHpDependentAttack(deck, 50);
  close(hp.totalEffectiveNormalEnmityPercent, 2 * 18.75 + 7 * 2.7);
  close(hp.totalEffectiveMagnaEnmityPercent, 7);
  const [first, second, ordinary] = hp.enmityContributions;
  deck.effectiveWeaponSkillEffects = [first, second, { ...ordinary, effectiveAmountPercent: 763 }];
  assert.equal(calculateHpDependentAttack(deck, 50).totalEffectiveNormalEnmityPercent, 800);
});

test("Eclipse adds unrounded copies to boosted normal Stamina, separately from Omega", () => {
  const deck = resolve(config(spine, spine, "1040014300", "1040813100"), hades);
  const hp = calculateHpDependentAttack(deck, 100);
  close(hp.totalEffectiveNormalStaminaPercent, 2 * (2.1 + (100 / 35.4) ** 2.9) + 2.7 * (2.1 + 2 ** 2.9));
  close(hp.totalEffectiveMagnaStaminaPercent, 2.1 + (100 / 41.4) ** 2.9);
});

for (const calculationModel of ["article-2026-07", "defense-first-provisional"]) {
  test(calculationModel + " includes both Ancestral HP curves in the corresponding damage stages", () => {
    const deckConfig = config(finger, spine);
    const request = { schemaVersion: 1 as const, calculationModel, deckConfig, protagonistCurrentHpPercent: 25,
      enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} };
    const mc = calculateNormalAttackFromRequest(request).result;
    close(mc.baseDamage.stages.find(s => s.stage === "normal-enmity")!.totalPercent, 35.15625);
    const dark = calculateNormalAttackFromRequest({ ...request, deckConfig: config(spine, finger), protagonistCurrentHpPercent: 75 }).result;
    assert.equal(dark.baseDamage.stages.find(s => s.stage === "normal-stamina")!.totalPercent.toFixed(2), "10.92");
  });
}

test("the attacking ally's element and HP select Eclipse independently of the MC", () => {
  const deckConfig = config(finger, spine);
  deckConfig.characters = [{ slot: 1, position: "front", characterId: "3040456000",
    level: 80, attackOverride: 10000, hpOverride: 1000 }];
  const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, calculationModel: "article-2026-07",
    deckConfig, protagonistCurrentHpPercent: 25, attacker: { characterSlot: 1, currentHpPercent: 75 },
    enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} });
  close(result.hpDependentAttack.totalEffectiveNormalStaminaPercent, 2.1 + (75 / 35.4) ** 2.9);
  assert.equal(result.hpDependentAttack.normalEnmityMultiplier, 1);
});
