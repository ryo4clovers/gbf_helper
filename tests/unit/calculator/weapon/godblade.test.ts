import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

const rows = [
  ["2620", "1040028900", "1", 200, "2040094000"],
  ["2623", "1040122300", "2", 200, "2040028000"],
  ["2626", "1040220300", "3", 200, "2040084000"],
  ["2628", "1040621200", "4", 150, "2040098000"],
  ["2631", "1040714700", "5", 150, "2040080000"],
  ["2635", "1040817900", "6", 200, "2040027000"],
] as const;

function config(weaponId: string, level?: number): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 10000, hpOverride: 1000 },
    weapons: [{ weaponId, slot: 1, position: "main", level, attackOverride: 2000, hpOverride: 200 }],
    characters: [], summons: [],
  };
}

function attack(deckConfig: CalculatorDeckConfig, ally = false) {
  return calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig,
    ...(ally ? { attacker: { characterSlot: 1 } } : {}),
    enemy: { elementCode: "5", defense: 10, maxHp: 1000000 }, modifiers: {},
    random: { minimum: 1, maximum: 1, step: 1 },
  }).result;
}

for (const [id, weaponId, element, observed, aura] of rows) {
  test("Godblade " + id + " replaces stages without borrowing another tier's ID or aura", () => {
    for (const level of [99, 100, 149, 150, 199, 200]) {
      const input = config(weaponId, level);
      input.summons.push({ slot: 1, position: "main", summonId: aura, level: 250, uncapLevel: 6 });
      const { deck, issues } = resolveCalculatorDeckConfig(input);
      const known = level >= observed && (observed === 200 || level < 200);
      const first = deck.weapons[0].skills.find(s => s.sourceKey === "skill1");
      assert.equal(first?.id, known ? id : undefined);
      assert.equal(issues.some(i => i.message.includes("本家IDは未照合")), level >= 100 && !known);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.kind === "ex-attack-up" || e.kind === "destruction-pursuit");
      assert.deepEqual(effects.map(e => [e.kind, e.effectiveAmountPercent]), level < 100 ? [] : [
        ["ex-attack-up", level === 200 ? 35 : 25], ["destruction-pursuit", level === 200 ? 20 : 15],
      ]);
      for (const effect of effects) {
        assert.equal(effect.elementCode, element);
        assert.equal(!!effect.protagonistOnly, level < 150);
        assert.equal(effect.sourceSkillId, known ? id : "unknown");
      }
      assert.equal(calculateNormalAttackPower(deck).totalEffectiveExAttackPercent, level < 100 ? 0 : level < 200 ? 25 : 35);
    }
    const result = attack(config(weaponId, observed));
    assert.equal(result.destructionPursuitDamage?.effectivePursuitPercentage, observed === 200 ? 20 : 15);
    assert.equal(result.destructionPursuitDamage?.pursuitEffect.sourceSkillId, id);
  });
}

test("Godblade I affects only the MC, II and III affect allies and coexist with elemental pursuit", () => {
  const input = config("1040315100", 250);
  input.characters.push({ slot: 1, position: "front", characterId: "3040456000", elementCode: "6", attackOverride: 10000 });
  input.weapons.push({ slot: 2, position: "grid", weaponId: "1040916700", level: 150, skillLevel: 15 });
  const baseline = attack(input, true);
  const mc = attack(input);
  input.weapons.push({ slot: 3, position: "grid", weaponId: "1040817900", skillLevel: 1 });
  for (const level of [100, 149, 150, 199, 200]) {
    input.weapons[2].level = level;
    const ally = attack(input, true);
    const protagonist = attack(input);
    assert.equal(protagonist.attackPower.totalEffectiveExAttackPercent - mc.attackPower.totalEffectiveExAttackPercent, level === 200 ? 35 : 25);
    assert.equal(protagonist.destructionPursuitDamage?.effectivePursuitPercentage, level === 200 ? 20 : 15);
    assert.equal(ally.attackPower.totalEffectiveExAttackPercent - baseline.attackPower.totalEffectiveExAttackPercent, level < 150 ? 0 : level === 200 ? 35 : 25);
    assert.equal(ally.destructionPursuitDamage?.effectivePursuitPercentage, level < 150 ? undefined : level === 200 ? 20 : 15);
    assert.ok(ally.pursuitDamage);
    assert.equal(ally.pursuitDamage.effectivePursuitPercentage, baseline.pursuitDamage!.effectivePursuitPercentage);
  }
  input.weapons[2].weaponId = "1040621200";
  for (const result of [attack(input), attack(input, true)]) {
    assert.equal(result.destructionPursuitDamage, undefined);
    assert.equal(result.attackPower.totalEffectiveExAttackPercent, baseline.attackPower.totalEffectiveExAttackPercent);
  }
});

test("the first Destroyer slot wins across elements, independently of Opus", () => {
  const input = config("1040028900", 150);
  input.weapons.unshift({ slot: 3, position: "grid", weaponId: "1040028900", level: 200 },
    { slot: 2, position: "grid", weaponId: "1040122300", level: 200 },
    { slot: 4, position: "grid", weaponId: "1040310600", level: 250, skillLevel: 25 });
  const { deck, issues } = resolveCalculatorDeckConfig(input);
  assert.equal(issues.filter(i => i.message.includes("破壊の標は編成")).length, 2);
  const effects = deck.effectiveWeaponSkillEffects!;
  assert.equal(effects.filter(e => e.kind === "destruction-pursuit").length, 1);
  assert.equal(effects.filter(e => e.sourceSkillId === "2192").length, 3);
  assert.equal(attack(input).destructionPursuitDamage?.effectivePursuitPercentage, 15);
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveExAttackPercent, 25);
});

test("missing Lv disables Godblade and an explicit uncap bounds the tier", () => {
  const input = config("1040621200");
  const missing = resolveCalculatorDeckConfig(input);
  assert.ok(missing.issues.some(i => i.message.includes("武器Lv不明のため破壊の神刃")));
  assert.equal(attack(input).destructionPursuitDamage, undefined);
  input.weapons[0].level = 200;
  input.weapons[0].uncapLevel = 4;
  assert.equal(attack(input).destructionPursuitDamage?.pursuitEffect.sourceSkillId, "2628");
  input.weapons[0].uncapLevel = 5;
  assert.equal(attack(input).destructionPursuitDamage?.effectivePursuitPercentage, 20);
});
