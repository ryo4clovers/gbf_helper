import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateIncomingDamagePrediction, garrisonDefensePercent } from "../../../../packages/calculator/damage/common/incomingDamageCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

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


function incoming(deckConfig: CalculatorDeckConfig, protagonistCurrentHpPercent = 50, turn = 1) {
  return calculateNormalAttackFromRequest({
    schemaVersion: 1, deckConfig, protagonistCurrentHpPercent, turn,
    enemy: { elementCode: "5", defense: 10, maxHp: 1e9, attack: 10000 }, modifiers: {},
  }).result.incomingDamage!;
}
function boost(deck: CalculatorDeckConfig, summonId: string) {
  deck.summons = [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }];
  return deck;
}

const catalog = loadIncrementalWeaponCatalog();
const small = [0.5, 6, 7];
const medium = [1, 8, 10, 11];
const big = [3, 10, 12.5, 13.5];
for (const [id, element, values] of [
  ["414", "1", small], ["415", "2", small], ["416", "3", small], ["417", "4", small],
  ["418", "5", small], ["419", "6", small], ["420", "1", medium], ["421", "2", medium],
  ["422", "3", medium], ["424", "5", medium], ["425", "6", medium], ["426", "1", big],
  ["427", "2", big], ["428", "3", big], ["429", "4", big], ["430", "5", big], ["431", "6", big],
  ["2325", "3", medium], ["2327", "5", medium], ["2328", "6", medium], ["2332", "4", small],
] as const) {
  test("Garrison " + id + " uses only documented coefficients and the matching aura group", () => {
    const effects = catalog.skills.get(id)!.effects;
    assert.deepEqual(effects.map(e => [e.kind, e.skillLevel, e.elementCode, e.boostGroup, e.amountPercent]),
      values.map((v, i) => ["weapon-garrison", [1, 10, 15, 20][i], element, +id < 2000 ? "normal" : "magna", v]));
  });
}

test("Garrison uses the cubic HP curve without rounding displayed values or mutating deck effects", () => {
  assert.equal(garrisonDefensePercent(10, 0), 30);
  const deck = config(weapon("1040705200"));
  for (const [hp, expected] of [[100, 0], [50, 23.4375], [80, 9.9], [1, 37.3712625]]) {
    const result = incoming(deck, hp);
    assert.ok(Math.abs(result.weaponDefensePercent - expected) < 1e-9);
    assert.equal(result.nominalDamage, Math.ceil(10000 / (1 + expected / 100)));
  }
  assert.equal(incoming(config(weapon("1040705200", 11))).weaponDefensePercent, 0);
});

test("Only the twelve documented sources require level 120, including side slots", () => {
  const gated = ["1040029600", "1040112600", "1040114900", "1040217100", "1040219300", "1040305700",
    "1040419300", "1040420100", "1040422600", "1040505900", "1040605700", "1040818400"];
  for (const id of [...gated, "1040025700"]) {
    for (const level of [undefined, 119, 120]) {
      const input = config(weapon("1040705200"), weapon(id, 10));
      input.weapons[1].level = level;
      const { deck } = resolveCalculatorDeckConfig(input);
      assert.equal(deck.effectiveWeaponSkillEffects!.some(e => e.sourceWeaponId === id && e.kind === "weapon-garrison"),
        level === 120 || !gated.includes(id), id + " Lv" + level);
    }
  }
});

test("Belfast replaces 414 with 426 at Lv120 without stacking the two", () => {
  for (const level of [119, 120]) {
    const result = incoming(config(weapon("1040216400", 10, level)));
    assert.deepEqual(result.weaponDefenseContributions.map(e => e.sourceSkillId), [level === 119 ? "414" : "426"]);
    assert.equal(result.weaponDefensePercent, (level === 119 ? 6 : 10) * 1.875);
  }
});

test("Normal and Omega boost independently, stack duplicate copies and ignore other elements", () => {
  const wind = weapon("1040705200");
  const grid = config(wind, wind, weapon("1040119200"), weapon("1040704800"));
  assert.equal(incoming(grid).weaponDefensePercent, 60);
  assert.equal(incoming(boost(grid, "2040020000")).weaponDefensePercent, (25 + 18.9) * 1.875);
  assert.equal(incoming(boost(grid, "2040098000")).weaponDefensePercent, (67.5 + 7) * 1.875);
});

test("Shared weapon DEF cap includes active walls but excludes summon and base defense", () => {
  const fire = weapon("1040612400");
  const input = boost(config(fire, fire, fire, fire, weapon("1040004400", 10)), "2040094000");
  const eighth = incoming(input, 15, 8);
  const ninth = incoming(input, 15, 9);
  assert.equal(eighth.weaponDefensePercent, 400);
  assert.equal(ninth.weaponDefensePercent, 376.093125);
  const wall = eighth.weaponDefenseContributions.find(e => e.kind === "weapon-defense-up")!;
  for (const amount of [399.99, 400, 400.01]) {
    const result = calculateIncomingDamagePrediction(5400, 30, [], {}, [{ ...wall, effectiveAmountPercent: amount }], 10);
    assert.equal(result.defensePercent, Math.min(400, amount) + 40);
    assert.equal(result.nominalDamage, amount < 400 ? 1001 : 1000);
  }
});
