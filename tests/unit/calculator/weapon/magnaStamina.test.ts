import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateHpDependentAttack } from "../../../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const horn = "1040309300";
const harp = "1040808300";
const pillar = "1040215200";
const bow = "1040708400";
const lumi = "2040047000";
const catalog = loadIncrementalWeaponCatalog();

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ slot: i + 1, position: i ? "grid" : "main", weaponId,
      level: 150, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function resolve(input: CalculatorDeckConfig, summonId?: string) {
  return resolveCalculatorDeckConfig(summonId ? { ...input, summons: [
    { slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 },
  ] } : input).deck;
}

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + " vs " + expected);
}

for (const [id, weaponId, element, omega, primal] of [
  ["933", horn, "3", "2040027000", "2040084000"],
  ["938", harp, "4", "2040020000", "2040098000"],
  ["944", pillar, "5", lumi, "2040080000"],
  ["944", bow, "5", lumi, "2040080000"],
]) {
  test("Omega Stamina II " + id + " on " + weaponId + " starts at Lv1 and only takes matching Omega boosts", () => {
    const rows = catalog.skills.get(id)!.effects;
    assert.equal(rows.length, 15);
    for (let sl = 1; sl <= 15; sl++) {
      const row = rows.find(e => e.skillLevel === sl)!;
      assert.equal(row.kind, "magna-stamina-up");
      assert.equal(row.elementCode, element);
      assert.equal(row.boostGroup, "magna");
      assert.deepEqual(row.hpDependentCurve, { kind: "stamina", coefficient: 60.4 });
      assert.equal(row.amountPercent, Number((2.1 + (100 / (60.4 - sl)) ** 2.9).toFixed(2)));
    }
    const input = config(weaponId);
    Object.assign(input.weapons[0], { level: 1, skillLevel: 1 });
    const first = calculateHpDependentAttack(resolve(input));
    assert.equal(first.magnaStaminaContributions[0].sourceSkillId, id);
    assert.equal(first.totalEffectiveMagnaStaminaPercent.toFixed(2), "6.63");
    assert.ok(first.issues.includes("unverified-magna-stamina"));
    const sl15 = config(weaponId);
    for (const stone of [primal, "2040034000", omega]) {
      const hp = calculateHpDependentAttack(resolve(sl15, stone), 75);
      close(hp.totalEffectiveMagnaStaminaPercent, (2.1 + (75 / 45.4) ** 2.9) * (stone === omega ? 2.7 : 1));
      assert.equal(hp.normalStaminaMultiplier, 1);
    }
  });
}

test("Omega Stamina II uses the current HP, with a discontinuity at exactly 25%", () => {
  const input = config(horn);
  for (const [sl, expected] of [[10, [0, 2.23, 3.08, 5.27, 9.39]], [15, [0, 2.28, 3.42, 6.39, 11.98]]] as const) {
    input.weapons[0].skillLevel = sl;
    const deck = resolve(input);
    assert.deepEqual([24.99, 25, 50, 75, 100].map(hp =>
      Number(calculateHpDependentAttack(deck, hp).totalEffectiveMagnaStaminaPercent.toFixed(2))), expected);
  }
  input.weapons[0].skillLevel = 16;
  const unknown = resolveCalculatorDeckConfig(input);
  assert.ok(unknown.issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("933")));
  assert.equal(calculateHpDependentAttack(unknown.deck).magnaStaminaMultiplier, 1);
});

test("duplicate weapons and distinct light weapons with 944 add, excluding other elements", () => {
  const deck = resolve(config(pillar, bow, pillar, horn, harp, "1040516900"), lumi);
  const hp = calculateHpDependentAttack(deck, 50);
  assert.deepEqual(hp.magnaStaminaContributions.map(e => e.sourceWeaponId), [pillar, bow, pillar]);
  // 170% summon plus 20% Magna Boost, applied to unrounded values.
  close(hp.totalEffectiveMagnaStaminaPercent, 3 * (2.1 + (50 / 45.4) ** 2.9) * 2.9);
  const fire = resolve(config("1040500500", horn, harp, bow));
  assert.equal(calculateHpDependentAttack(fire).magnaStaminaMultiplier, 1);
});

for (const calculationModel of ["article-2026-07", "defense-first-provisional"]) {
  test(calculationModel + " multiplies normal and Omega medium Stamina separately with double Omega", () => {
    const input = config(bow, "1040207000", pillar);
    input.summons = [{ slot: 1, position: "main", summonId: lumi, level: 250, uncapLevel: 6 }];
    input.weapons[2].skillLevel = 10;
    const { result } = calculateNormalAttackFromRequest({
      schemaVersion: 1, calculationModel, deckConfig: input, protagonistCurrentHpPercent: 100,
      supportSummon: { summonId: lumi }, enemy: { elementCode: "6", defense: 10, maxHp: 1e9 }, modifiers: {},
    });
    const normal = result.baseDamage.stages.find(s => s.stage === "normal-stamina")!;
    const magna = result.baseDamage.stages.find(s => s.stage === "magna-stamina")!;
    const expected = (2.1 + (100 / 45.4) ** 2.9 + 2.1 + (100 / 50.4) ** 2.9) * 4.4;
    const normalExpected = 2.1 + (100 / 50) ** 2.9;
    close(result.hpDependentAttack.totalEffectiveNormalStaminaPercent, normalExpected);
    close(result.hpDependentAttack.totalEffectiveMagnaStaminaPercent, expected);
    // The provisional model rounds each damage stage, not the HP-dependent totals.
    const stageValue = (x: number) => calculationModel === "article-2026-07" ? x : Math.round(x * 1e6) / 1e6;
    close(normal.totalPercent, stageValue(normalExpected));
    close(magna.totalPercent, stageValue(expected));
    assert.equal(magna.inputDamage, normal.outputDamage);
    const multiplier = stageValue(1 + stageValue(expected) / 100);
    close(magna.rawOutputDamage, stageValue(magna.inputDamage * multiplier));
  });
}
