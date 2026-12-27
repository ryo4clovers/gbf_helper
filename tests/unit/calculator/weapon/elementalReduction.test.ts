import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveWeaponDamageReductions } from "../../../../packages/calculator/damage/common/incomingDamageCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { convertDeckResponseToCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckConfig.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const ice = "1040400900", staff = "1040401000", dark = "1040403800", spear = "1040212800";
const katana = "1040915600";
const rows = [
  ["472", ice, "2", "1", 120, 15, 10, "2040100000"],
  ["508", staff, "5", "6", 120, 15, 7.5, "2040080000"],
  ["801", dark, "6", "5", 120, 15, 10, "2040090000"],
  ["1284", spear, "3", "2", 120, 15, 10, "2040084000"],
  ["1452", katana, "5", "6", 200, 20, 30, "2040080000"],
] as const;

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 10000, hpOverride: 1000 }, characters: [], summons: [],
    weapons: ids.map((weaponId, index) => ({ slot: index + 1, position: index ? "grid" : "main", weaponId,
      level: weaponId === katana ? 200 : 150, uncapLevel: weaponId === katana ? 5 : 4,
      skillLevel: weaponId === katana ? 20 : 15, attackOverride: 2000, hpOverride: 200 })),
  };
}

function predict(deckConfig: CalculatorDeckConfig, elementCode: string, manual: number[] = []) {
  const summonId = deckConfig.summons[0]?.summonId;
  return calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig,
    ...(summonId ? { supportSummon: { summonId } } : {}),
    enemy: { elementCode, attack: 10000, defense: 10, maxHp: 1e9 },
    modifiers: { incomingElementalDamageReductionPercents: manual, incomingDamageModifierMode: "additional" },
  }).result.incomingDamage!;
}

for (const [id, weapon, actor, incoming, unlock, slv, amount, summonId] of rows) {
  test("elemental reduction " + id + " checks weapon level, uncap, actor and incoming element without aura scaling", () => {
    const input = config(weapon);
    input.summons.push({ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 });
    for (const level of [undefined, unlock - 1, unlock]) {
      input.weapons[0].level = level;
      const { deck } = resolveCalculatorDeckConfig(input);
      assert.equal(deck.protagonist.elementCode, actor);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id);
      assert.deepEqual(effects.map(e => [e.skillLevel, e.effectiveAmountPercent, e.appliedModifiers]),
        level === unlock ? [[slv, amount, []]] : []);
      assert.deepEqual(resolveWeaponDamageReductions(deck, incoming), level === unlock ? [amount] : []);
      for (const other of [undefined, actor, "0"]) assert.deepEqual(resolveWeaponDamageReductions(deck, other), []);
      deck.protagonist.elementCode = incoming;
      assert.deepEqual(resolveWeaponDamageReductions(deck, incoming), level === unlock && id === "1452" ? [amount] : []);
    }
    input.weapons[0].uncapLevel = unlock === 200 ? 4 : 3;
    assert.deepEqual(predict(input, incoming).elementalDamageReductionPercents, []);
  });
}

test("SLv anchors and interpolated amounts stay separate by weapon", () => {
  const skills = loadIncrementalWeaponCatalog().skills;
  for (const [id, levels] of [
    ["472", [[1, 3], [2, 3.5], [10, 7.5], [11, 8], [15, 10]]],
    ["508", [[1, 2], [2, 2.5], [10, 6.5], [11, 6.7], [15, 7.5]]],
    ["1284", [[1, 3], [2, 3.5], [10, 7.5], [14, 9.5], [15, 10]]],
    ["1452", [[10, 20], [14, 24], [15, 25], [16, 26], [20, 30]]],
  ] as const) {
    for (const [slv, value] of levels) {
      assert.equal(skills.get(id)!.effects.find(e => e.skillLevel === slv)?.amountPercent, value);
    }
  }
});

test("a lone Lv150 Spymur's Clause at SLv1 reproduces the observed 3% water reduction", () => {
  const input = convertDeckResponseToCalculatorDeckConfig({ deck: { npc: {}, pc: {
    param: {}, summons: {}, sub_summons: {}, weapons: {
      1: { master: { id: spear }, param: { id: "instance", level: 150, skill_level: 1 },
        skill2: { id: "1284" } },
    },
  } } });
  assert.equal(input.weapons[0].skill2Id, "1284");
  input.protagonist.attackOverride = 10000;
  input.protagonist.hpOverride = 1000;
  assert.deepEqual(predict(input, "2").elementalDamageReductionPercents, [3]);
  assert.deepEqual(predict(input, "1").elementalDamageReductionPercents, []);
});

test("unregistered SLvs do not silently borrow the highest value", () => {
  for (const [id, weapon, slv] of [["801", dark, 14], ["1452", katana, 9]] as const) {
    const input = config(weapon);
    input.weapons[0].skillLevel = slv;
    const { deck, issues } = resolveCalculatorDeckConfig(input);
    assert.ok(!deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === id));
    assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes(id)));
  }
});

test("weapon reductions add up to 30% before multiplying independent reductions", () => {
  for (const count of [1, 2, 3, 4]) {
    const result = predict(config(...Array<string>(count).fill(ice)), "1", [10]);
    const amount = Math.min(30, count * 10);
    assert.deepEqual(result.elementalDamageReductionPercents, [10, amount]);
    assert.equal(result.nominalDamage, Math.ceil(10000 * (0.9 * (1 - amount / 100))));
  }
  for (const ids of [[staff, katana], [katana, staff]]) {
    const input = config(...ids);
    const teluma = input.weapons.find(w => w.weaponId === katana)!;
    for (const [skillLevel, expected] of [[10, 27.5], [12, 29.5], [13, 30], [20, 30]]) {
      teluma.skillLevel = skillLevel;
      assert.deepEqual(predict(input, "6").elementalDamageReductionPercents, [expected]);
    }
  }
  assert.equal(predict(config(ice, katana), "6", [30]).nominalDamage, 4900);
  assert.deepEqual(predict(config(ice, staff), "6").elementalDamageReductionPercents, []);
});

test("Godstrike and Ice Cage Aura share the weapon cap when the 280% condition turns on", () => {
  const input = config(ice, "1040122300");
  Object.assign(input.weapons[1], { uncapLevel: 5, level: 200, skillLevel: 1 });
  assert.deepEqual(predict(input, "1").elementalDamageReductionPercents, [10]);
  input.summons.push({ slot: 1, position: "main", summonId: "2040100000", level: 250, uncapLevel: 6 });
  assert.deepEqual(predict(input, "1").elementalDamageReductionPercents, [30]);
  assert.deepEqual(predict(input, "3").elementalDamageReductionPercents, []);
});

test("the imported skill2 ID selects Black Barrier on Draconic weapons only", () => {
  for (const [weaponId, skill_id, active] of [
    [katana, "1452", true], [katana, "2053", false], ["1040815900", "1452", true],
    ["1040316500", "1452", true], [ice, "1452", false],
  ] as const) {
    const input = convertDeckResponseToCalculatorDeckConfig({ deck: { npc: {}, pc: {
      param: {}, summons: {}, sub_summons: {}, weapons: {
        1: { master: { id: weaponId }, param: { id: "instance", evolution: 5, level: 200, skill_level: 20 },
          skill2: { skill_id } },
      },
    } } });
    assert.equal(input.weapons[0].skill2Id, skill_id);
    const { deck, issues } = resolveCalculatorDeckConfig(input);
    assert.deepEqual(resolveWeaponDamageReductions(deck, "6"), active ? [30] : []);
    assert.equal(issues.some(i => i.path === "weapons.0.skill2Id"), skill_id !== "1452");
  }
  const duplicate = config(katana, katana);
  duplicate.weapons[0].skillLevel = 10;
  assert.deepEqual(predict(duplicate, "6").elementalDamageReductionPercents, [20]);
});
