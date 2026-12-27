import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import { calculateHpDependentAttack } from "../../../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

function weapon(weaponId: string, skillLevel = 15, level = 150) {
  return { weaponId, level, skillLevel, attackOverride: 2000, hpOverride: 200 };
}

function config(...items: ReturnType<typeof weapon>[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: items.map((item, i) => ({ ...item, slot: i + 1, position: i ? "grid" : "main" })),
    characters: [],
    summons: [],
  };
}

function resolve(input: CalculatorDeckConfig, summonId?: string) {
  return resolveCalculatorDeckConfig(summonId ? { ...input, summons: [
    { slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 },
  ] } : input).deck;
}

const catalog = loadIncrementalWeaponCatalog();
const fire = weapon("1040902700");
const small = [0.5, 6, 7];
for (const [skillId, weaponId, aura, values] of [
  ["292", fire.weaponId, "2040034000", [0.83, 10, 12.5, 13.5]],
  ["365", "1040007000", "2040034000", small],
  ["1312", "1040111300", "2040028000", small],
  ["73", "1040700600", "2040027000", [0.83, 10, 12.5, 13.5]],
  ["287", "1040502600", "2040020000", [...small, 7.5]],
  ["943", "1040703400", "2040047000", small],
  ["318", "1040604300", "2040046000", [...small, 7.5]],
  ["318", "1040309400", "2040046000", small],
  ["943", "1040110400", "2040047000", small],
  ["950", "1040020600", "2040027000", small],
  ["950", "1040110300", "2040027000", small],
  ["1572", "1040614100", "2040028000", [0.66, 8, 10]],
] as const) {
  test("Magna Enmity " + skillId + " on " + weaponId + " scales with matching Omega only", () => {
    const effects = catalog.skills.get(skillId)!.effects;
    const checkpoints = [1, 10, 15, 20].slice(0, values.length);
    for (const [i, sl] of checkpoints.entries()) {
      const rows = effects.filter(e => e.skillLevel === sl);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].kind, "magna-enmity-up");
      assert.equal(rows[0].amountPercent, values[i]);
      assert.equal(rows[0].hpDependentCurve?.kind, "enmity");
      assert.equal(rows[0].boostGroup, "magna");
    }
    const input = config(weapon(weaponId, 15));
    const deck = resolve(input, aura);
    assert.equal(calculateHpDependentAttack(deck).totalEffectiveMagnaEnmityPercent, 0);
    const half = calculateHpDependentAttack(deck, 50);
    assert.equal(half.totalEffectiveMagnaEnmityPercent, values[2] * 27 / 10);
    assert.equal(half.magnaEnmityContributions[0].sourceSkillId, skillId);
    assert.ok(half.issues.includes("unverified-magna-enmity"));
    assert.equal(half.normalEnmityMultiplier, 1);
  });
}

test("grid copies add, follow current HP, and do not receive Agni or off-element Omega", () => {
  const input = config(fire, fire, weapon("1040110400"));
  for (const summon of [undefined, "2040094000", "2040047000"]) {
    const deck = resolve(input, summon);
    assert.equal(calculateHpDependentAttack(deck, 75).totalEffectiveMagnaEnmityPercent, 9.375);
    assert.equal(calculateHpDependentAttack(deck, 25).totalEffectiveMagnaEnmityPercent, 46.875);
    assert.equal(calculateHpDependentAttack(deck, 0.5).totalEffectiveMagnaEnmityPercent, 74.37625);
    assert.equal(calculateHpDependentAttack(deck, 100).totalEffectiveMagnaEnmityPercent, 0);
  }
  const source = resolve(config(weapon("1040614100", 1, 1)));
  assert.equal(calculateHpDependentAttack(source, 50).totalEffectiveMagnaEnmityPercent, 0.66);
  assert.ok(resolveCalculatorDeckConfig(config(weapon(fire.weaponId, 16, 200))).issues.some(i =>
    i.code === "weapon-skill-level-unresolved" && i.message.includes("292")));
});

test("Normal and Magna Enmity each have an independent 800% cap", () => {
  const deck = resolve(config(fire, weapon("1040007100")));
  const source = deck.effectiveWeaponSkillEffects!.find(e => e.kind === "magna-enmity-up")!;
  const normal = deck.effectiveWeaponSkillEffects!.find(e => e.kind === "normal-enmity-up")!;
  for (const amount of [799.99, 800, 800.01]) {
    deck.effectiveWeaponSkillEffects = [normal, { ...source, effectiveAmountPercent: 400 },
      { ...source, sourceWeaponSlot: 3, effectiveAmountPercent: amount - 400 }];
    const hp = calculateHpDependentAttack(deck, 50);
    assert.equal(hp.totalEffectiveMagnaEnmityPercent, Math.min(800, amount));
    assert.equal(hp.totalEffectiveNormalEnmityPercent, 7);
  }
});

for (const calculationModel of ["article-2026-07", "defense-first-provisional"]) {
  test(calculationModel + " multiplies normal and Magna Enmity in separate stages after aura scaling", () => {
    const input = config(weapon(fire.weaponId, 20, 200), weapon("1040007100"));
    input.summons = [{ slot: 1, position: "main", summonId: "2040034000", level: 250, uncapLevel: 6 }];
    const { result } = calculateNormalAttackFromRequest({
      schemaVersion: 1, calculationModel, deckConfig: input, protagonistCurrentHpPercent: 50,
      supportSummon: { summonId: "2040034000" }, enemy: { elementCode: "4", defense: 10, maxHp: 1e9 }, modifiers: {},
    });
    const normal = result.baseDamage.stages.find(s => s.stage === "normal-enmity")!;
    const magna = result.baseDamage.stages.find(s => s.stage === "magna-enmity")!;
    assert.equal(normal.totalPercent, 7);
    assert.equal(magna.totalPercent, 59.4);
    assert.equal(magna.inputDamage, normal.outputDamage);
    assert.equal(magna.rawOutputDamage, magna.inputDamage * 1.594);
  });
}

test("ally HP is independent from MC HP, including ability and weapon charge damage", () => {
  const deckConfig = config(weapon("1040014300"), weapon("1040309400"));
  deckConfig.characters = [{ slot: 1, position: "front", characterId: "3040456000",
    level: 80, attackOverride: 10000, hpOverride: 1000 }];
  const input = { schemaVersion: 1 as const, deckConfig, protagonistCurrentHpPercent: 100,
    enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} };
  const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 50 } };
  assert.equal(calculateNormalAttackFromRequest(ally).result.hpDependentAttack.totalEffectiveMagnaEnmityPercent, 7);
  const ability = () => calculateIlsaDamage(ally, "ability", 1).trace.commonPreAbilityDamage;
  const charge = () => calculateWeaponChargeDamage({ ...input, protagonistCurrentHpPercent: 50 }).trace.commonPreAbilityDamage;
  const boosted = [ability(), charge()];
  deckConfig.weapons[1].skillLevel = 1;
  assert.ok(boosted[0] > ability());
  assert.ok(boosted[1] > charge());
});

test("Winter's Frostnettle requires Lv120 in either position, other small Enmity weapons do not", () => {
  const water = weapon("1040614100", 10);
  for (const level of [undefined, 119, 120]) {
    const winter = weapon("1040111300", 10);
    for (const input of [config(winter, water), config(water, winter)]) {
      input.weapons.find(w => w.weaponId === winter.weaponId)!.level = level;
      const result = calculateHpDependentAttack(resolve(input), 50);
      assert.equal(result.totalEffectiveMagnaEnmityPercent, level === 120 ? 14 : 8);
    }
  }
  assert.equal(calculateHpDependentAttack(resolve(config(weapon("1040007000", 1, 1))), 50)
    .totalEffectiveMagnaEnmityPercent, 0.5);
});

test("Tiamat Bolt and Celeste Claw retain Might and have fixed SLv20 Enmity in slot two", () => {
  for (const [id, might, enmity] of [["1040502600", "41", "287"], ["1040604300", "114", "318"]]) {
    const deck = resolve(config(weapon(id, 20, 200)));
    assert.deepEqual(deck.weapons[0].skills.map(s => [s.sourceKey, s.id]), [["skill1", might], ["skill2", enmity]]);
    assert.equal(deck.weapons[0].skills[0].name?.endsWith("攻刃II"), true);
    assert.equal(calculateHpDependentAttack(deck, 50).totalEffectiveMagnaEnmityPercent, 7.5);
    assert.equal(calculateHpDependentAttack(deck, 20).totalEffectiveMagnaEnmityPercent, 15.6);
  }
  const dark = resolve(config(weapon("1040604300", 20, 200), weapon("1040309400")));
  assert.equal(calculateHpDependentAttack(dark, 50).totalEffectiveMagnaEnmityPercent, 14.5);
  const earth = resolve(config(weapon("1040700600", 20, 200), weapon("1040020600")));
  assert.equal(calculateHpDependentAttack(earth, 50).totalEffectiveMagnaEnmityPercent, 20.5);
});

test("newly identified first slots apply alongside Enmity and receive the matching Omega aura", () => {
  for (const [id, skill, aura] of [["1040007000", "364", "2040034000"], ["1040111300", "1311", "2040028000"],
    ["1040703400", "101", "2040047000"]]) {
    const deck = resolve(config(weapon(id)), aura);
    const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === skill);
    assert.equal(effects.find(e => e.kind === "magna-attack-up")?.effectiveAmountPercent, skill === "101" ? 48.6 : 39.15);
    assert.equal(effects.find(e => e.kind === "critical-rate-up")?.effectiveAmountPercent, skill === "101" ? undefined : 17.55);
    assert.equal(calculateHpDependentAttack(deck, 50).totalEffectiveMagnaEnmityPercent, 18.9);
  }
});
